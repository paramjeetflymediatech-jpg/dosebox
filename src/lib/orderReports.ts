import {
  ORDER_WORKFLOW_STEPS,
  OrderStatusType,
  OrderWorkflowStep,
  STEP_METADATA,
  normalizeOrderStatus,
} from './orderWorkflow';
import { PermissionKey, getAllowedOrderStatusesToView } from './rbac';

export interface ReportDepartmentDefinition {
  key: string;
  label: string;
  description: string;
  statuses: OrderStatusType[];
}

export const REPORT_DEPARTMENTS: ReportDepartmentDefinition[] = [
  {
    key: 'order_confirmation',
    label: 'Order Verification & Confirmation',
    description: 'Newly placed orders awaiting or passing initial confirmation.',
    statuses: ['Order Pending', 'Order Confirmed'],
  },
  {
    key: 'prescription_review',
    label: 'Prescription Review Team',
    description: 'Orders under pharmacist prescription validation.',
    statuses: ['Prescription Review'],
  },
  {
    key: 'stock_replenishment',
    label: 'Stock Replenishment / Inventory',
    description: 'Orders paused for out-of-stock medicine procurement.',
    statuses: ['Stock Replenishment'],
  },
  {
    key: 'packaging',
    label: 'Packaging Team',
    description: 'Orders queued for or completed cold-chain / pharmacy packaging.',
    statuses: ['Packaging Pending', 'Packed'],
  },
  {
    key: 'dispatch',
    label: 'Dispatch & Logistics Team',
    description: 'Orders awaiting courier handover, in transit, or delivered.',
    statuses: ['Dispatch Pending', 'Dispatched', 'Delivered'],
  },
  {
    key: 'cancelled',
    label: 'Cancelled Orders',
    description: 'Cancelled orders requiring audit or refund settlement.',
    statuses: ['Cancelled'],
  },
];

export function expandStatusAliases(statuses: OrderStatusType[]): string[] {
  const expanded = new Set<string>(statuses);
  if (statuses.includes('Order Pending')) {
    expanded.add('Pending');
    expanded.add('Payment Pending');
  }
  if (statuses.includes('Order Confirmed')) expanded.add('Confirmed');
  if (statuses.includes('Packaging Pending')) expanded.add('Packaging');
  if (statuses.includes('Dispatch Pending')) expanded.add('Dispatch');
  if (statuses.includes('Dispatched')) {
    expanded.add('Shipped');
    expanded.add('Out For Delivery');
  }
  return Array.from(expanded);
}

export function getDepartmentForOrderStatus(status?: string | null): string {
  const norm = normalizeOrderStatus(status);
  if (norm === 'Cancelled') return 'Cancelled Orders';
  if (norm === 'Order Pending' || norm === 'Order Confirmed') return 'Order Verification & Confirmation';
  if (norm === 'Prescription Review') return 'Prescription Review Team';
  if (norm === 'Stock Replenishment') return 'Stock Replenishment / Inventory';
  if (norm === 'Packaging Pending' || norm === 'Packed') return 'Packaging Team';
  if (norm === 'Dispatch Pending' || norm === 'Dispatched' || norm === 'Delivered') {
    return 'Dispatch & Logistics Team';
  }
  return STEP_METADATA[norm as OrderWorkflowStep]?.department || 'Operations';
}

export function getAvailableDepartmentsForUser(
  roleName?: string | null,
  permissions?: PermissionKey[] | null
): ReportDepartmentDefinition[] {
  const allowed = getAllowedOrderStatusesToView(roleName, permissions);
  if (allowed === null) return REPORT_DEPARTMENTS;

  return REPORT_DEPARTMENTS.map((dept) => ({
    ...dept,
    statuses: dept.statuses.filter((s) => allowed.includes(s)),
  })).filter((dept) => dept.statuses.length > 0);
}

export function getAvailableStatusesForUser(
  roleName?: string | null,
  permissions?: PermissionKey[] | null
): OrderStatusType[] {
  const allStatuses: OrderStatusType[] = [...ORDER_WORKFLOW_STEPS, 'Cancelled'];
  const allowed = getAllowedOrderStatusesToView(roleName, permissions);
  if (allowed === null) return allStatuses;
  return allStatuses.filter((s) => allowed.includes(s));
}

/**
 * Computes the strictly role-scoped list of Order statuses for report/export queries.
 * Prevents any department team from exporting orders outside its assigned queue.
 */
export function resolveScopedReportStatuses(params: {
  roleName?: string | null;
  permissions?: PermissionKey[] | null;
  department?: string | null;
  status?: string | null;
}):
  | { allowed: true; statuses: OrderStatusType[] | null }
  | { allowed: false; reason: string } {
  const roleAllowed = getAllowedOrderStatusesToView(params.roleName, params.permissions);
  if (roleAllowed !== null && roleAllowed.length === 0) {
    return { allowed: false, reason: 'Your role does not have order report permissions.' };
  }

  let candidateStatuses: OrderStatusType[] | null = roleAllowed;

  const deptParam = String(params.department || '').trim().toLowerCase();
  if (deptParam && deptParam !== 'all') {
    const deptDef = REPORT_DEPARTMENTS.find(
      (d) => d.key.toLowerCase() === deptParam || d.label.toLowerCase() === deptParam
    );
    if (!deptDef) {
      return { allowed: false, reason: `Unknown department filter: ${params.department}` };
    }
    const intersection =
      candidateStatuses === null
        ? deptDef.statuses
        : deptDef.statuses.filter((s) => candidateStatuses!.includes(s));
    if (intersection.length === 0) {
      return {
        allowed: false,
        reason: `Your role is not authorized to export reports for ${deptDef.label}.`,
      };
    }
    candidateStatuses = intersection;
  }

  const statusParam = String(params.status || '').trim();
  if (statusParam && statusParam.toLowerCase() !== 'all') {
    const normStatus = normalizeOrderStatus(statusParam);
    if (candidateStatuses !== null && !candidateStatuses.includes(normStatus)) {
      return {
        allowed: false,
        reason: `Your role is not authorized to export orders in status "${normStatus}".`,
      };
    }
    candidateStatuses = [normStatus];
  }

  return { allowed: true, statuses: candidateStatuses };
}

export function buildOrderReportRow(order: any): Record<string, any> {
  const normStatus = normalizeOrderStatus(order.status);
  const deptLabel = getDepartmentForOrderStatus(normStatus);
  const itemsList = Array.isArray(order.items)
    ? order.items
        .map((i: any) => `${i.medicine?.name || `Medicine #${i.medicineId}`} x${i.quantity}`)
        .join('; ')
    : '';
  const totalUnits = Array.isArray(order.items)
    ? order.items.reduce((sum: number, i: any) => sum + Number(i.quantity || 0), 0)
    : 0;

  const addr = order.shippingAddress;
  const fullAddress = addr
    ? [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ')
    : 'N/A';

  return {
    'Order ID': `OD-${order.id}`,
    'Order Date': order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : '',
    'Order Status': normStatus,
    'Department': deptLabel,
    'Customer Name': order.user?.name || 'Guest',
    'Customer Phone': order.user?.phone || 'N/A',
    'Customer Email': order.user?.email || 'N/A',
    'Items': itemsList || 'N/A',
    'Total Units': totalUnits,
    'Payment Method': order.paymentMethod || 'N/A',
    'Payment Status': order.paymentStatus || 'N/A',
    'Subtotal (INR)': Number(order.totalAmount || 0),
    'Discount (INR)': Number(order.discountAmount || 0),
    'GST (INR)': Number(order.gstAmount || 0),
    'Final Amount (INR)': Number(order.finalAmount || 0),
    'Stock Replenishment': order.stockReplenishmentRequired ? 'Required' : 'No',
    'Prescription Status': order.prescription?.status || 'N/A',
    'Latest Remarks': order.remarks || '',
    'Courier Name': order.courierName || '',
    'Tracking AWB': order.trackingId || '',
    'City': addr?.city || '',
    'State': addr?.state || '',
    'Pincode': addr?.zipCode || '',
    'Delivery Address': fullAddress,
  };
}

export function summarizeOrdersByStatusAndDepartment(orders: any[]) {
  const byStatusMap = new Map<string, { status: string; department: string; count: number; totalAmount: number; paidCount: number }>();
  const byDeptMap = new Map<string, { key: string; label: string; count: number; totalAmount: number; statuses: string[] }>();

  for (const dept of REPORT_DEPARTMENTS) {
    byDeptMap.set(dept.key, {
      key: dept.key,
      label: dept.label,
      count: 0,
      totalAmount: 0,
      statuses: dept.statuses,
    });
  }

  let totalAmount = 0;

  for (const ord of orders) {
    const normStatus = normalizeOrderStatus(ord.status);
    const amount = Number(ord.finalAmount || 0);
    totalAmount += amount;

    const deptLabel = getDepartmentForOrderStatus(normStatus);
    const existingStatus = byStatusMap.get(normStatus) || {
      status: normStatus,
      department: deptLabel,
      count: 0,
      totalAmount: 0,
      paidCount: 0,
    };
    existingStatus.count += 1;
    existingStatus.totalAmount += amount;
    if (ord.paymentStatus === 'Paid') existingStatus.paidCount += 1;
    byStatusMap.set(normStatus, existingStatus);

    const deptDef = REPORT_DEPARTMENTS.find((d) => d.statuses.includes(normStatus));
    if (deptDef) {
      const deptEntry = byDeptMap.get(deptDef.key)!;
      deptEntry.count += 1;
      deptEntry.totalAmount += amount;
    }
  }

  const orderedStatuses = [...ORDER_WORKFLOW_STEPS, 'Cancelled'];
  const byStatus = orderedStatuses
    .filter((s) => byStatusMap.has(s))
    .map((s) => byStatusMap.get(s)!);

  const byDepartment = Array.from(byDeptMap.values());

  return {
    totalOrders: orders.length,
    totalAmount,
    byStatus,
    byDepartment,
  };
}
