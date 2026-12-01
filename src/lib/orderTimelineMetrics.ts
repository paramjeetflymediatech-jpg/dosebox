import {
  ORDER_WORKFLOW_STEPS,
  OrderWorkflowStep,
  STEP_METADATA,
  normalizeOrderStatus,
  parseTrackingTimeline,
  doesOrderNeedStockReplenishment,
} from './orderWorkflow';

/**
 * Target SLA thresholds (in minutes) for key workflow stages.
 * Orders exceeding these thresholds in active wait or stage duration are flagged as delayed.
 */
export const WORKFLOW_SLA_MINUTES: Record<OrderWorkflowStep, number> = {
  'Order Pending': 30,
  'Order Confirmed': 30,
  'Prescription Review': 120,
  'Stock Replenishment': 1440,
  'Packaging Pending': 120,
  Packed: 60,
  'Dispatch Pending': 180,
  Dispatched: 4320,
  Delivered: 0,
};

export interface StageTimingDetail {
  stepNumber: number;
  step: OrderWorkflowStep;
  label: string;
  department: string;
  startedAt?: string;
  endedAt?: string;
  durationMs: number | null;
  durationLabel: string;
  isOngoing: boolean;
  slaMinutes: number;
  isDelayed: boolean;
  delayOverMs: number;
}

export interface DelayBucket {
  durationMs: number | null;
  durationLabel: string;
  slaMinutes: number;
  delayed: boolean;
  delayOverMs: number;
  active: boolean;
}

export interface OrderTimingSummary {
  orderId: number;
  currentStatus: string;
  currentDepartment: string;
  isTerminal: boolean;
  isCancelled: boolean;
  createdAt?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  currentStageWaitMs: number;
  currentStageWaitLabel: string;
  openPendingAgeMs: number;
  openPendingAgeLabel: string;
  totalProcessingMs: number | null;
  totalProcessingLabel: string;
  dispatchToDeliveryMs: number | null;
  dispatchToDeliveryLabel: string;
  totalLifecycleMs: number | null;
  totalLifecycleLabel: string;
  stages: StageTimingDetail[];
  delays: {
    prescriptionReview: DelayBucket;
    packaging: DelayBucket;
    dispatch: DelayBucket;
  };
  hasAnyDelay: boolean;
  delayReasons: string[];
}

export function formatDuration(ms?: number | null): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  const clamped = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(clamped / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}h ${remMinutes}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function toMs(val?: string | Date | null): number | null {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function makeDelayBucket(
  durationMs: number | null,
  slaMinutes: number,
  active: boolean
): DelayBucket {
  const slaMs = slaMinutes * 60_000;
  const over = durationMs !== null && durationMs > slaMs ? durationMs - slaMs : 0;
  return {
    durationMs,
    durationLabel: formatDuration(durationMs),
    slaMinutes,
    delayed: over > 0,
    delayOverMs: over,
    active,
  };
}

/**
 * Computes complete per-stage durations, pending wait time, department delays
 * (Prescription Review, Packaging, Dispatch), total processing time, and dispatch-to-delivery time.
 */
export function computeOrderTimingMetrics(
  order: any,
  nowMs: number = Date.now()
): OrderTimingSummary {
  const currentStatus = normalizeOrderStatus(order?.status);
  const isCancelled = currentStatus === 'Cancelled';
  const isDelivered = currentStatus === 'Delivered';
  const isTerminal = isCancelled || isDelivered;

  const createdMs = toMs(order?.createdAt) ?? nowMs;
  const updatedMs = toMs(order?.updatedAt) ?? createdMs;
  const currentIdx = isCancelled
    ? -1
    : ORDER_WORKFLOW_STEPS.indexOf(currentStatus as OrderWorkflowStep);

  const timeline = parseTrackingTimeline(order?.trackingTimeline)
    .map((entry) => ({
      ...entry,
      ms: toMs(entry.time),
      rawLower: String(entry.status || '').trim().toLowerCase(),
      norm:
        String(entry.status || '').trim().toLowerCase() === 'shipping initiated'
          ? null
          : normalizeOrderStatus(entry.status),
    }))
    .sort((a, b) => (a.ms ?? createdMs) - (b.ms ?? createdMs));

  const enteredAt = new Map<OrderWorkflowStep, number>();
  enteredAt.set('Order Pending', createdMs);

  let cancelledAtMs: number | null = null;
  for (const entry of timeline) {
    if (!entry.ms) continue;
    if (entry.norm === 'Cancelled') {
      cancelledAtMs = cancelledAtMs ?? entry.ms;
    } else if (entry.norm) {
      const step = entry.norm as OrderWorkflowStep;
      if (!enteredAt.has(step)) {
        enteredAt.set(step, entry.ms);
      }
    }
  }

  if (!isCancelled && currentStatus !== 'Order Pending' && !enteredAt.has(currentStatus as OrderWorkflowStep)) {
    enteredAt.set(currentStatus as OrderWorkflowStep, updatedMs);
  }

  const stockTriggered =
    doesOrderNeedStockReplenishment(order) ||
    currentStatus === 'Stock Replenishment' ||
    enteredAt.has('Stock Replenishment');

  const activeSteps: OrderWorkflowStep[] = ORDER_WORKFLOW_STEPS.filter((step) => {
    if (step === 'Stock Replenishment' && !stockTriggered) return false;
    return true;
  });

  // Ensure monotonic timestamps for any intermediate stages inferred by workflow progress
  let maxCancelledReachedIdx = 0;
  if (isCancelled) {
    for (const step of activeSteps) {
      if (enteredAt.has(step)) {
        const idx = ORDER_WORKFLOW_STEPS.indexOf(step);
        if (idx > maxCancelledReachedIdx) maxCancelledReachedIdx = idx;
      }
    }
  }

  const effectiveLimitIdx = isCancelled ? maxCancelledReachedIdx : currentIdx;

  // Build stage timing list
  const stages: StageTimingDetail[] = ORDER_WORKFLOW_STEPS.map((step) => {
    const meta = STEP_METADATA[step];
    const stepIdx = ORDER_WORKFLOW_STEPS.indexOf(step);
    const slaMinutes = WORKFLOW_SLA_MINUTES[step];

    if (step === 'Stock Replenishment' && !stockTriggered) {
      return {
        stepNumber: meta.stepNumber,
        step,
        label: meta.label,
        department: meta.department,
        durationMs: null,
        durationLabel: 'Not Required',
        isOngoing: false,
        slaMinutes,
        isDelayed: false,
        delayOverMs: 0,
      };
    }

    const startMs = enteredAt.get(step) ?? null;

    // Find next subsequent workflow step that has a timestamp
    let nextStartMs: number | null = null;
    for (let j = stepIdx + 1; j < ORDER_WORKFLOW_STEPS.length; j++) {
      const candidate = enteredAt.get(ORDER_WORKFLOW_STEPS[j]);
      if (candidate !== undefined) {
        nextStartMs = candidate;
        break;
      }
    }

    let endMs: number | null = null;
    let isOngoing = false;

    if (startMs !== null) {
      if (nextStartMs !== null) {
        endMs = Math.max(startMs, nextStartMs);
      } else if (isCancelled) {
        endMs = Math.max(startMs, cancelledAtMs ?? updatedMs);
      } else if (!isTerminal && step === currentStatus) {
        endMs = Math.max(startMs, nowMs);
        isOngoing = true;
      } else if (step === 'Delivered' && isDelivered) {
        endMs = startMs;
      }
    } else if (stepIdx < effectiveLimitIdx) {
      // Stage passed silently via auto-advance without explicit timeline entry
      return {
        stepNumber: meta.stepNumber,
        step,
        label: meta.label,
        department: meta.department,
        durationMs: null,
        durationLabel: 'Completed',
        isOngoing: false,
        slaMinutes,
        isDelayed: false,
        delayOverMs: 0,
      };
    }

    const durationMs =
      startMs !== null && endMs !== null && step !== 'Delivered'
        ? Math.max(0, endMs - startMs)
        : null;

    const slaMs = slaMinutes * 60_000;
    const delayOverMs =
      slaMinutes > 0 && durationMs !== null && durationMs > slaMs
        ? durationMs - slaMs
        : 0;

    return {
      stepNumber: meta.stepNumber,
      step,
      label: meta.label,
      department: meta.department,
      startedAt: startMs ? new Date(startMs).toISOString() : undefined,
      endedAt: endMs ? new Date(endMs).toISOString() : undefined,
      durationMs,
      durationLabel:
        step === 'Delivered' && isDelivered
          ? 'Delivered'
          : durationMs !== null
            ? formatDuration(durationMs)
            : 'Pending',
      isOngoing,
      slaMinutes,
      isDelayed: delayOverMs > 0,
      delayOverMs,
    };
  });

  // Current pending / waiting duration in active stage
  const currentStage = !isTerminal
    ? stages.find((s) => s.step === currentStatus)
    : undefined;
  const currentStageWaitMs = !isTerminal
    ? currentStage?.durationMs ?? Math.max(0, nowMs - updatedMs)
    : 0;
  const openPendingAgeMs = !isTerminal ? Math.max(0, nowMs - createdMs) : 0;

  // Specific Delay Buckets: Prescription Review, Packaging, Dispatch
  const rxStage = stages.find((s) => s.step === 'Prescription Review');
  const rxBucket = makeDelayBucket(
    rxStage?.durationMs ?? null,
    WORKFLOW_SLA_MINUTES['Prescription Review'],
    currentStatus === 'Prescription Review'
  );

  // Packaging spans Packaging Pending -> Packed (or live wait in Packaging Pending)
  const pkgPendingStart = enteredAt.get('Packaging Pending') ?? null;
  const packedStart = enteredAt.get('Packed') ?? null;
  let pkgDurationMs: number | null = null;
  if (pkgPendingStart !== null) {
    if (packedStart !== null) {
      pkgDurationMs = Math.max(0, packedStart - pkgPendingStart);
    } else if (currentStatus === 'Packaging Pending') {
      pkgDurationMs = Math.max(0, nowMs - pkgPendingStart);
    }
  }
  const pkgBucket = makeDelayBucket(
    pkgDurationMs,
    WORKFLOW_SLA_MINUTES['Packaging Pending'],
    currentStatus === 'Packaging Pending'
  );

  // Dispatch queue delay spans Packed / Dispatch Pending -> Dispatched (or live wait before Dispatched)
  const dispatchQueueStart =
    enteredAt.get('Dispatch Pending') ?? enteredAt.get('Packed') ?? null;
  const dispatchedMs = enteredAt.get('Dispatched') ?? null;
  let dispatchWaitMs: number | null = null;
  if (dispatchQueueStart !== null) {
    if (dispatchedMs !== null) {
      dispatchWaitMs = Math.max(0, dispatchedMs - dispatchQueueStart);
    } else if (currentStatus === 'Packed' || currentStatus === 'Dispatch Pending') {
      dispatchWaitMs = Math.max(0, nowMs - dispatchQueueStart);
    }
  }
  const dispatchBucket = makeDelayBucket(
    dispatchWaitMs,
    WORKFLOW_SLA_MINUTES['Dispatch Pending'],
    currentStatus === 'Packed' || currentStatus === 'Dispatch Pending'
  );

  // Total processing time (Placement -> Dispatch, or live age before Dispatch)
  const deliveredMs = enteredAt.get('Delivered') ?? null;
  const totalProcessingMs =
    dispatchedMs !== null
      ? Math.max(0, dispatchedMs - createdMs)
      : isCancelled
        ? cancelledAtMs
          ? Math.max(0, cancelledAtMs - createdMs)
          : Math.max(0, updatedMs - createdMs)
        : Math.max(0, nowMs - createdMs);

  // Time between Dispatch and Final Delivery
  let dispatchToDeliveryMs: number | null = null;
  if (dispatchedMs !== null) {
    if (deliveredMs !== null) {
      dispatchToDeliveryMs = Math.max(0, deliveredMs - dispatchedMs);
    } else if (currentStatus === 'Dispatched') {
      dispatchToDeliveryMs = Math.max(0, nowMs - dispatchedMs);
    }
  }

  // Total lifecycle time (Placement -> Delivery / Cancelled / Live)
  const totalLifecycleMs = isDelivered
    ? Math.max(0, (deliveredMs ?? updatedMs) - createdMs)
    : isCancelled
      ? Math.max(0, (cancelledAtMs ?? updatedMs) - createdMs)
      : Math.max(0, nowMs - createdMs);

  const delayReasons: string[] = [];
  if (rxBucket.delayed) {
    delayReasons.push(`Prescription Review (+${formatDuration(rxBucket.delayOverMs)} over SLA)`);
  }
  if (pkgBucket.delayed) {
    delayReasons.push(`Packaging (+${formatDuration(pkgBucket.delayOverMs)} over SLA)`);
  }
  if (dispatchBucket.delayed) {
    delayReasons.push(`Dispatch (+${formatDuration(dispatchBucket.delayOverMs)} over SLA)`);
  }

  const currentDepartment = isCancelled
    ? 'Cancelled'
    : STEP_METADATA[currentStatus as OrderWorkflowStep]?.department || 'Operations';

  return {
    orderId: Number(order?.id || 0),
    currentStatus,
    currentDepartment,
    isTerminal,
    isCancelled,
    createdAt: order?.createdAt ? new Date(createdMs).toISOString() : undefined,
    dispatchedAt: dispatchedMs ? new Date(dispatchedMs).toISOString() : undefined,
    deliveredAt: deliveredMs ? new Date(deliveredMs).toISOString() : undefined,
    currentStageWaitMs,
    currentStageWaitLabel: isTerminal ? 'Completed' : formatDuration(currentStageWaitMs),
    openPendingAgeMs,
    openPendingAgeLabel: isTerminal ? 'Closed' : formatDuration(openPendingAgeMs),
    totalProcessingMs,
    totalProcessingLabel: formatDuration(totalProcessingMs),
    dispatchToDeliveryMs,
    dispatchToDeliveryLabel: formatDuration(dispatchToDeliveryMs),
    totalLifecycleMs,
    totalLifecycleLabel: formatDuration(totalLifecycleMs),
    stages,
    delays: {
      prescriptionReview: rxBucket,
      packaging: pkgBucket,
      dispatch: dispatchBucket,
    },
    hasAnyDelay: delayReasons.length > 0,
    delayReasons,
  };
}
