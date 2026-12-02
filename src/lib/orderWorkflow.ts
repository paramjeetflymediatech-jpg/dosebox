export const ORDER_WORKFLOW_STEPS = [
  'Order Pending',
  'Order Confirmed',
  'Prescription Review',
  'Stock Replenishment',
  'Packaging Pending',
  'Packed',
  'Dispatch Pending',
  'Dispatched',
  'Delivered',
] as const;

export type OrderWorkflowStep = (typeof ORDER_WORKFLOW_STEPS)[number];
export type OrderStatusType = OrderWorkflowStep | 'Cancelled';

export const ORDER_DEPARTMENTS = [
  'General',
  'Order Verification',
  'Pharmacy / Rx Review',
  'Inventory / Stock',
  'Packaging',
  'Dispatch / Logistics',
  'Delivery',
] as const;

export type OrderDepartment = (typeof ORDER_DEPARTMENTS)[number];

export const STEP_METADATA: Record<
  OrderWorkflowStep,
  {
    stepNumber: number;
    label: string;
    department: OrderDepartment;
    description: string;
    isActionPendingState: boolean;
  }
> = {
  'Order Pending': {
    stepNumber: 1,
    label: 'Order Pending',
    department: 'Order Verification',
    description: 'Order received and awaiting confirmation / payment verification.',
    isActionPendingState: true,
  },
  'Order Confirmed': {
    stepNumber: 2,
    label: 'Order Confirmed',
    department: 'Order Verification',
    description: 'Order verified and confirmed for processing.',
    isActionPendingState: false,
  },
  'Prescription Review': {
    stepNumber: 3,
    label: 'Prescription Review',
    department: 'Pharmacy / Rx Review',
    description: 'Licensed pharmacist review of prescription / order compliance.',
    isActionPendingState: true,
  },
  'Stock Replenishment': {
    stepNumber: 4,
    label: 'Stock Replenishment',
    department: 'Inventory / Stock',
    description: 'Triggered automatically when one or more medicines are out of stock.',
    isActionPendingState: true,
  },
  'Packaging Pending': {
    stepNumber: 5,
    label: 'Packaging Pending',
    department: 'Packaging',
    description: 'Order queued for safe pharmacy & cold-chain packaging.',
    isActionPendingState: true,
  },
  Packed: {
    stepNumber: 6,
    label: 'Packed',
    department: 'Packaging',
    description: 'Medicines verified, sealed, and packed for handover.',
    isActionPendingState: false,
  },
  'Dispatch Pending': {
    stepNumber: 7,
    label: 'Dispatch Pending',
    department: 'Dispatch / Logistics',
    description: 'Parcel ready and awaiting courier pickup / dispatch.',
    isActionPendingState: true,
  },
  Dispatched: {
    stepNumber: 8,
    label: 'Dispatched',
    department: 'Dispatch / Logistics',
    description: 'Handed over to courier partner and in transit.',
    isActionPendingState: false,
  },
  Delivered: {
    stepNumber: 9,
    label: 'Delivered',
    department: 'Delivery',
    description: 'Order successfully delivered to the customer.',
    isActionPendingState: false,
  },
};

const LEGACY_STATUS_MAP: Record<string, OrderStatusType> = {
  pending: 'Order Pending',
  'payment pending': 'Order Pending',
  'order pending': 'Order Pending',
  confirmed: 'Order Confirmed',
  'order confirmed': 'Order Confirmed',
  'prescription review': 'Prescription Review',
  'stock replenishment': 'Stock Replenishment',
  packaging: 'Packaging Pending',
  'packaging pending': 'Packaging Pending',
  packed: 'Packed',
  dispatch: 'Dispatch Pending',
  'dispatch pending': 'Dispatch Pending',
  shipped: 'Dispatched',
  'out for delivery': 'Dispatched',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/**
 * Normalizes both canonical and legacy order statuses into the 9-step workflow status (or 'Cancelled').
 */
export function normalizeOrderStatus(status?: string | null): OrderStatusType {
  if (!status) return 'Order Pending';
  const key = String(status).trim().toLowerCase();
  return LEGACY_STATUS_MAP[key] || 'Order Pending';
}

export interface TimelineEntry {
  status?: string;
  time?: string;
  desc?: string;
  department?: string;
  remark?: string;
  updatedBy?: string;
}

export function parseTrackingTimeline(raw?: string | TimelineEntry[] | null): TimelineEntry[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Checks whether any medicine in the order is currently out of stock (stock <= 0)
 * or was flagged for stock replenishment when placed.
 */
export function getOutOfStockItems(order: any): Array<{ medicineId: number; name: string; stock: number }> {
  const items = Array.isArray(order?.items) ? order.items : [];
  return items
    .filter((item: any) => item?.medicine && Number(item.medicine.stock ?? 0) <= 0)
    .map((item: any) => ({
      medicineId: Number(item.medicine.id || item.medicineId),
      name: item.medicine.name || `Medicine #${item.medicineId}`,
      stock: Number(item.medicine.stock ?? 0),
    }));
}

export function doesOrderNeedStockReplenishment(order: any): boolean {
  if (!order) return false;
  if (Boolean(order.stockReplenishmentRequired)) return true;
  return getOutOfStockItems(order).length > 0;
}

/**
 * Checks if an order does NOT require manual Prescription Review because either:
 * 1) its attached prescription is already Approved / Verified, or
 * 2) all ordered medicines are OTC (prescriptionRequired = false).
 */
export function isOrderPrescriptionAlreadyVerified(order: any): boolean {
  if (!order) return false;
  const rxStatus = String(order?.prescription?.status || '').trim().toLowerCase();
  if (rxStatus === 'approved' || rxStatus === 'verified') {
    return true;
  }
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length > 0 && items.every((item: any) => item?.medicine && !item.medicine.prescriptionRequired)) {
    return true;
  }
  return false;
}

/**
 * Audit control point: prevents marking any order (especially COD) as Delivered unless Paid.
 */
export function validateDeliveryPaymentAuditControl(
  order: any,
  requestedStatus?: string | null,
  incomingPaymentStatus?: string | null
): { allowed: boolean; message?: string } {
  if (!requestedStatus) return { allowed: true };
  const target = normalizeOrderStatus(requestedStatus);
  if (target !== 'Delivered') return { allowed: true };

  const effectivePayment = String(incomingPaymentStatus || order?.paymentStatus || 'Unpaid').trim();
  if (effectivePayment !== 'Paid') {
    const isCod = String(order?.paymentMethod || '').toUpperCase() === 'COD';
    return {
      allowed: false,
      message: isCod
        ? `Audit Control Block: COD Order #OD-${order?.id} cannot be marked Delivered while payment status is "${effectivePayment}". Collect COD payment and confirm paymentStatus = "Paid" (codCollected: true) first.`
        : `Audit Control Block: Prepaid/Online Order #OD-${order?.id} cannot be marked Delivered while payment status is "${effectivePayment}". Payment verification must be "Paid" first.`,
    };
  }

  return { allowed: true };
}

/**
 * Returns the strictly allowed next status(es) from the current order state.
 * Admins cannot jump randomly across steps.
 */
export function getNextAllowedStatuses(order: any): OrderStatusType[] {
  const current = normalizeOrderStatus(order?.status);
  const rxVerified = isOrderPrescriptionAlreadyVerified(order);

  switch (current) {
    case 'Order Pending':
      return ['Order Confirmed', 'Cancelled'];
    case 'Order Confirmed':
      if (rxVerified) {
        return doesOrderNeedStockReplenishment(order)
          ? ['Stock Replenishment', 'Cancelled']
          : ['Packaging Pending', 'Cancelled'];
      }
      return ['Prescription Review', 'Cancelled'];
    case 'Prescription Review':
      return doesOrderNeedStockReplenishment(order)
        ? ['Stock Replenishment', 'Cancelled']
        : ['Packaging Pending', 'Cancelled'];
    case 'Stock Replenishment':
      return ['Packaging Pending', 'Cancelled'];
    case 'Packaging Pending':
      return ['Packed', 'Cancelled'];
    case 'Packed':
      return ['Dispatch Pending', 'Cancelled'];
    case 'Dispatch Pending':
      return ['Dispatched', 'Cancelled'];
    case 'Dispatched':
      return ['Delivered'];
    case 'Delivered':
    case 'Cancelled':
    default:
      return [];
  }
}

/**
 * Returns the primary next workflow step (excluding Cancelled).
 */
export function getNextWorkflowStep(order: any): OrderWorkflowStep | null {
  const allowed = getNextAllowedStatuses(order).filter((s): s is OrderWorkflowStep => s !== 'Cancelled');
  return allowed[0] || null;
}

/**
 * Validates whether transitioning an order to `requestedStatus` follows the strict business workflow.
 */
export function validateStatusTransition(
  order: any,
  requestedStatus: string
): { valid: boolean; normalizedTarget: OrderStatusType; message?: string } {
  const current = normalizeOrderStatus(order?.status);
  const target = normalizeOrderStatus(requestedStatus);

  // Also check if someone sent an unrecognized raw status string
  const rawLower = String(requestedStatus || '').trim().toLowerCase();
  if (!(rawLower in LEGACY_STATUS_MAP)) {
    return {
      valid: false,
      normalizedTarget: target,
      message: `Invalid status "${requestedStatus}". Must follow the defined 9-step order workflow.`,
    };
  }

  if (target === current) {
    return { valid: true, normalizedTarget: target };
  }

  // Explicit guard for Stock Replenishment rule
  if (target === 'Stock Replenishment' && !doesOrderNeedStockReplenishment(order)) {
    return {
      valid: false,
      normalizedTarget: target,
      message: 'Stock Replenishment can only be triggered automatically when a medicine in the order is out of stock.',
    };
  }

  const allowed = getNextAllowedStatuses(order);
  if (!allowed.includes(target)) {
    const allowedLabel = allowed.length > 0 ? allowed.join(' or ') : 'None (terminal status)';
    return {
      valid: false,
      normalizedTarget: target,
      message: `Invalid workflow transition from "${current}" to "${target}". Next allowed step: ${allowedLabel}.`,
    };
  }

  return { valid: true, normalizedTarget: target };
}

export interface ActivityItem {
  stepNumber: number;
  step: OrderWorkflowStep;
  label: string;
  department: OrderDepartment;
  description: string;
  state: 'completed' | 'pending' | 'not_required' | 'cancelled';
  stateLabel: 'Completed' | 'Pending' | 'Not Required' | 'Cancelled';
  isCurrent: boolean;
  time?: string;
  remarks: TimelineEntry[];
}

/**
 * Builds the 9-step activity checklist clearly showing Pending vs Completed for every activity.
 */
export function getOrderActivityChecklist(order: any): ActivityItem[] {
  const current = normalizeOrderStatus(order?.status);
  const timeline = parseTrackingTimeline(order?.trackingTimeline);
  const isCancelled = current === 'Cancelled';
  const currentIdx = isCancelled ? -1 : ORDER_WORKFLOW_STEPS.indexOf(current as OrderWorkflowStep);

  const stockTriggered =
    doesOrderNeedStockReplenishment(order) ||
    current === 'Stock Replenishment' ||
    timeline.some((t) => normalizeOrderStatus(t.status) === 'Stock Replenishment');

  // If cancelled, determine the furthest workflow step reached in timeline
  let maxReachedWhenCancelled = 0;
  if (isCancelled) {
    for (const entry of timeline) {
      const entryNorm = normalizeOrderStatus(entry.status);
      if (entryNorm !== 'Cancelled') {
        const idx = ORDER_WORKFLOW_STEPS.indexOf(entryNorm as OrderWorkflowStep);
        if (idx > maxReachedWhenCancelled) maxReachedWhenCancelled = idx;
      }
    }
  }

  const rxAlreadyVerified = isOrderPrescriptionAlreadyVerified(order);
  const rxItems = Array.isArray(order?.items) ? order.items : [];
  const isPureOtc = rxItems.length > 0 && rxItems.every((i: any) => i?.medicine && !i.medicine.prescriptionRequired);

  return ORDER_WORKFLOW_STEPS.map((step, index) => {
    const meta = STEP_METADATA[step];
    const matchingEntries = timeline.filter(
      (t) =>
        normalizeOrderStatus(t.status) === step ||
        (t.department && t.department.toLowerCase() === meta.department.toLowerCase())
    );
    const stepSpecificEntries = timeline.filter((t) => normalizeOrderStatus(t.status) === step);
    const latestTime =
      stepSpecificEntries[stepSpecificEntries.length - 1]?.time ||
      (index === 0 ? order?.createdAt : undefined);

    // Determine Pending vs Completed state
    let state: ActivityItem['state'] = 'pending';
    let stateLabel: ActivityItem['stateLabel'] = 'Pending';
    let isCurrent = !isCancelled && index === currentIdx;

    if (step === 'Stock Replenishment' && !stockTriggered) {
      state = 'not_required';
      stateLabel = 'Not Required';
      isCurrent = false;
    } else if (step === 'Prescription Review' && isPureOtc) {
      state = 'not_required';
      stateLabel = 'Not Required';
      isCurrent = false;
    } else if (step === 'Prescription Review' && rxAlreadyVerified && !isCancelled) {
      state = 'completed';
      stateLabel = 'Completed';
      isCurrent = false;
    } else if (isCancelled) {
      if (index < maxReachedWhenCancelled) {
        state = 'completed';
        stateLabel = 'Completed';
      } else {
        state = 'cancelled';
        stateLabel = 'Cancelled';
      }
    } else if (index < currentIdx) {
      state = 'completed';
      stateLabel = 'Completed';
    } else if (index === currentIdx) {
      if (meta.isActionPendingState) {
        state = 'pending';
        stateLabel = 'Pending';
      } else {
        state = 'completed';
        stateLabel = 'Completed';
      }
    } else {
      state = 'pending';
      stateLabel = 'Pending';
    }

    return {
      stepNumber: meta.stepNumber,
      step,
      label: meta.label,
      department: meta.department,
      description: meta.description,
      state,
      stateLabel,
      isCurrent,
      time: latestTime,
      remarks: matchingEntries.filter((e) => e.remark || e.desc),
    };
  });
}

export const CUSTOMER_ORDER_STEPS = [
  'Order Confirmed',
  'Order In Progress',
  'Dispatched',
  'Delivered',
] as const;

export type CustomerOrderStep = (typeof CUSTOMER_ORDER_STEPS)[number];
export type CustomerOrderStatus = CustomerOrderStep | 'Cancelled';

const IN_PROGRESS_INTERNAL_STEPS = new Set<string>([
  'Prescription Review',
  'Stock Replenishment',
  'Packaging Pending',
  'Packed',
  'Dispatch Pending',
]);

/**
 * Maps internal 9-step workflow statuses to high-level customer-facing statuses.
 * Customers never see internal pharmacy operations like Prescription Review,
 * Stock Replenishment, Packaging Pending, Packed, or Dispatch Pending.
 */
export function mapOrderStatusForCustomer(rawStatus?: string | null): CustomerOrderStatus {
  const rawLower = String(rawStatus || '').trim().toLowerCase();
  if (rawLower === 'order in progress' || rawLower === 'in progress') {
    return 'Order In Progress';
  }
  if (rawLower === 'shipping initiated') {
    return 'Order In Progress';
  }

  const normalized = normalizeOrderStatus(rawStatus);
  if (normalized === 'Cancelled') return 'Cancelled';
  if (normalized === 'Delivered') return 'Delivered';
  if (normalized === 'Dispatched') return 'Dispatched';
  if (IN_PROGRESS_INTERNAL_STEPS.has(normalized)) return 'Order In Progress';
  return 'Order Confirmed';
}

function getCustomerMilestoneDescription(
  status: CustomerOrderStatus,
  order?: { courierName?: string | null; trackingId?: string | null }
): string {
  switch (status) {
    case 'Order Confirmed':
      return 'Your order has been confirmed and received by our pharmacy team.';
    case 'Order In Progress':
      return 'Your order is currently being processed and prepared for dispatch.';
    case 'Dispatched':
      return order?.courierName
        ? `Your order has been dispatched via ${order.courierName}${order?.trackingId ? ` (AWB: ${order.trackingId})` : ''}.`
        : order?.trackingId
          ? `Your order has been dispatched (AWB: ${order.trackingId}).`
          : 'Your order has been dispatched and is on the way.';
    case 'Delivered':
      return 'Your order has been delivered successfully.';
    case 'Cancelled':
      return 'Your order has been cancelled.';
  }
}

/**
 * Produces a clean, deduplicated customer-facing timeline without internal
 * remarks, departments, or internal workflow statuses.
 */
export function sanitizeTimelineForCustomer(
  rawTimeline: string | TimelineEntry[] | null | undefined,
  order?: {
    status?: string | null;
    createdAt?: string | Date | null;
    courierName?: string | null;
    trackingId?: string | null;
  }
): Array<{ status: CustomerOrderStatus; time: string; desc: string }> {
  const entries = parseTrackingTimeline(rawTimeline);
  const milestoneMap = new Map<CustomerOrderStatus, { status: CustomerOrderStatus; time: string; desc: string }>();

  const fallbackTime = order?.createdAt
    ? new Date(order.createdAt).toISOString()
    : new Date().toISOString();

  for (const entry of entries) {
    const mapped = mapOrderStatusForCustomer(entry.status);
    if (!milestoneMap.has(mapped)) {
      milestoneMap.set(mapped, {
        status: mapped,
        time: entry.time || fallbackTime,
        desc: getCustomerMilestoneDescription(mapped, order),
      });
    }
  }

  const currentMapped = mapOrderStatusForCustomer(order?.status);
  if (!milestoneMap.has('Order Confirmed')) {
    milestoneMap.set('Order Confirmed', {
      status: 'Order Confirmed',
      time: fallbackTime,
      desc: getCustomerMilestoneDescription('Order Confirmed', order),
    });
  }

  if (!milestoneMap.has(currentMapped)) {
    milestoneMap.set(currentMapped, {
      status: currentMapped,
      time: fallbackTime,
      desc: getCustomerMilestoneDescription(currentMapped, order),
    });
  }

  const orderedKeys: CustomerOrderStatus[] = [
    ...CUSTOMER_ORDER_STEPS,
    'Cancelled',
  ];

  const currentStepIdx = CUSTOMER_ORDER_STEPS.indexOf(currentMapped as CustomerOrderStep);

  return orderedKeys
    .filter((key) => {
      if (!milestoneMap.has(key)) return false;
      if (key === 'Cancelled') return currentMapped === 'Cancelled';
      if (currentMapped === 'Cancelled') return key === 'Order Confirmed';
      const idx = CUSTOMER_ORDER_STEPS.indexOf(key as CustomerOrderStep);
      return idx <= currentStepIdx;
    })
    .map((key) => milestoneMap.get(key)!);
}
