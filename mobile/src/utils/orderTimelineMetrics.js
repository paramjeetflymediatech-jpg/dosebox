import {
  ORDER_WORKFLOW_STEPS,
  STEP_METADATA,
  normalizeOrderStatus,
  parseTrackingTimeline,
  doesOrderNeedStockReplenishment,
} from './orderWorkflow';

export const WORKFLOW_SLA_MINUTES = {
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

export function formatDuration(ms) {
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

function toMs(val) {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function makeDelayBucket(durationMs, slaMinutes, active) {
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

export function computeOrderTimingMetrics(order, referenceNowMs = Date.now()) {
  const nowMs = referenceNowMs;
  const currentStatus = normalizeOrderStatus(order?.status);
  const isCancelled = currentStatus === 'Cancelled';
  const isDelivered = currentStatus === 'Delivered';
  const isTerminal = isCancelled || isDelivered;

  const createdMs = toMs(order?.createdAt) ?? nowMs;
  const updatedMs = toMs(order?.updatedAt) ?? createdMs;

  const rawEvents = parseTrackingTimeline(order?.trackingTimeline)
    .map((ev) => {
      const timeMs = toMs(ev?.time || ev?.timestamp || ev?.createdAt);
      if (timeMs === null) return null;
      return { status: normalizeOrderStatus(ev?.status), timeMs };
    })
    .filter(Boolean)
    .sort((a, b) => a.timeMs - b.timeMs);

  const enteredAt = new Map();
  enteredAt.set('Order Pending', createdMs);
  for (const ev of rawEvents) {
    if (!enteredAt.has(ev.status)) {
      enteredAt.set(ev.status, Math.max(createdMs, ev.timeMs));
    }
  }
  if (!enteredAt.has(currentStatus) && !isCancelled) {
    enteredAt.set(currentStatus, Math.max(createdMs, updatedMs));
  }

  const cancelledAtMs =
    rawEvents.find((e) => e.status === 'Cancelled')?.timeMs ??
    (isCancelled ? Math.max(createdMs, updatedMs) : null);

  const currentIdx = isCancelled ? -1 : ORDER_WORKFLOW_STEPS.indexOf(currentStatus);
  const needsStock = doesOrderNeedStockReplenishment(order) || enteredAt.has('Stock Replenishment');

  const stages = ORDER_WORKFLOW_STEPS.map((step, idx) => {
    const meta = STEP_METADATA[step];
    const slaMinutes = WORKFLOW_SLA_MINUTES[step] || 0;
    const startMs = enteredAt.get(step) ?? null;

    if (step === 'Stock Replenishment' && !needsStock && startMs === null) {
      return {
        stepNumber: meta.stepNumber,
        step,
        department: meta.department,
        durationMs: null,
        durationLabel: 'N/A',
        isOngoing: false,
        isDelayed: false,
      };
    }

    let nextMs = null;
    if (startMs !== null) {
      for (let j = idx + 1; j < ORDER_WORKFLOW_STEPS.length; j += 1) {
        const candidate = enteredAt.get(ORDER_WORKFLOW_STEPS[j]);
        if (candidate !== undefined && candidate >= startMs) {
          nextMs = candidate;
          break;
        }
      }
      if (nextMs === null && isCancelled && cancelledAtMs !== null) {
        nextMs = Math.max(startMs, cancelledAtMs);
      }
    }

    const isOngoing =
      !isTerminal &&
      currentStatus === step &&
      startMs !== null &&
      nextMs === null;

    let durationMs = null;
    if (startMs !== null) {
      if (step === 'Delivered') {
        durationMs = 0;
      } else if (nextMs !== null) {
        durationMs = Math.max(0, nextMs - startMs);
      } else if (isOngoing) {
        durationMs = Math.max(0, nowMs - startMs);
      } else if (isDelivered && idx < currentIdx) {
        durationMs = 0;
      }
    }

    const isDelayed =
      durationMs !== null && slaMinutes > 0 && durationMs > slaMinutes * 60_000;

    return {
      stepNumber: meta.stepNumber,
      step,
      department: meta.department,
      durationMs,
      durationLabel: startMs === null ? (isDelivered && idx < currentIdx ? 'Skipped' : 'Pending') : formatDuration(durationMs),
      isOngoing,
      isDelayed,
    };
  });

  const currentStageStart = !isTerminal ? (enteredAt.get(currentStatus) ?? updatedMs ?? createdMs) : createdMs;
  const currentStageWaitMs = isTerminal ? 0 : Math.max(0, nowMs - currentStageStart);
  const openPendingAgeMs = isTerminal ? 0 : Math.max(0, nowMs - createdMs);

  const rxBucket = makeDelayBucket(
    stages.find((s) => s.step === 'Prescription Review')?.durationMs ?? null,
    WORKFLOW_SLA_MINUTES['Prescription Review'],
    currentStatus === 'Prescription Review'
  );
  const pkgPendingStart = enteredAt.get('Packaging Pending') ?? null;
  const packedStart = enteredAt.get('Packed') ?? null;
  const pkgDurationMs =
    pkgPendingStart !== null
      ? packedStart !== null
        ? Math.max(0, packedStart - pkgPendingStart)
        : currentStatus === 'Packaging Pending'
        ? Math.max(0, nowMs - pkgPendingStart)
        : null
      : null;
  const pkgBucket = makeDelayBucket(
    pkgDurationMs,
    WORKFLOW_SLA_MINUTES['Packaging Pending'],
    currentStatus === 'Packaging Pending'
  );

  const dispatchStart = enteredAt.get('Dispatch Pending') ?? enteredAt.get('Packed') ?? null;
  const dispatchedMs = enteredAt.get('Dispatched') ?? null;
  const dispatchWaitMs =
    dispatchStart !== null
      ? dispatchedMs !== null
        ? Math.max(0, dispatchedMs - dispatchStart)
        : currentStatus === 'Packed' || currentStatus === 'Dispatch Pending'
        ? Math.max(0, nowMs - dispatchStart)
        : null
      : null;
  const dispatchBucket = makeDelayBucket(
    dispatchWaitMs,
    WORKFLOW_SLA_MINUTES['Dispatch Pending'],
    currentStatus === 'Packed' || currentStatus === 'Dispatch Pending'
  );

  const deliveredMs = enteredAt.get('Delivered') ?? null;
  const totalProcessingMs =
    dispatchedMs !== null
      ? Math.max(0, dispatchedMs - createdMs)
      : Math.max(0, (isCancelled ? cancelledAtMs ?? updatedMs : nowMs) - createdMs);

  const dispatchToDeliveryMs =
    dispatchedMs !== null
      ? deliveredMs !== null
        ? Math.max(0, deliveredMs - dispatchedMs)
        : currentStatus === 'Dispatched'
        ? Math.max(0, nowMs - dispatchedMs)
        : null
      : null;

  const delayReasons = [];
  if (rxBucket.delayed) delayReasons.push(`Rx Review (+${formatDuration(rxBucket.delayOverMs)} over SLA)`);
  if (pkgBucket.delayed) delayReasons.push(`Packaging (+${formatDuration(pkgBucket.delayOverMs)} over SLA)`);
  if (dispatchBucket.delayed) delayReasons.push(`Dispatch (+${formatDuration(dispatchBucket.delayOverMs)} over SLA)`);

  return {
    currentStatus,
    currentDepartment: isCancelled ? 'Cancelled' : STEP_METADATA[currentStatus]?.department || 'Operations',
    isTerminal,
    currentStageWaitLabel: isTerminal ? 'Completed' : formatDuration(currentStageWaitMs),
    openPendingAgeLabel: isTerminal ? 'Closed' : formatDuration(openPendingAgeMs),
    totalProcessingLabel: formatDuration(totalProcessingMs),
    dispatchToDeliveryLabel: formatDuration(dispatchToDeliveryMs),
    stages,
    hasAnyDelay: delayReasons.length > 0,
    delayReasons,
  };
}
