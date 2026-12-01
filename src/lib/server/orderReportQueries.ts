import { Op } from 'sequelize';
import { Order, User, OrderItem, Medicine, Address, Prescription } from '../../models';
import { ensureOrderWorkflowColumns } from '../orderWorkflowSchema';
import { normalizeOrderStatus } from '../orderWorkflow';
import {
  expandStatusAliases,
  getAvailableDepartmentsForUser,
  getAvailableStatusesForUser,
  resolveScopedReportStatuses,
  summarizeOrdersByStatusAndDepartment,
} from '../orderReports';
import { PermissionKey, getAllowedOrderStatusesToView } from '../rbac';

export interface ScopedReportQueryParams {
  roleName?: string | null;
  permissions?: PermissionKey[] | null;
  department?: string | null;
  status?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  paymentStatus?: string | null;
  search?: string | null;
}

export async function fetchScopedOrdersForReport(params: ScopedReportQueryParams) {
  await ensureOrderWorkflowColumns();

  const scope = resolveScopedReportStatuses({
    roleName: params.roleName,
    permissions: params.permissions,
    department: params.department,
    status: params.status,
  });

  if (!scope.allowed) {
    return { allowed: false as const, reason: scope.reason };
  }

  const where: any = {};

  if (scope.statuses !== null) {
    const expanded = expandStatusAliases(scope.statuses);
    where.status = { [Op.in]: expanded };
  }

  if (params.paymentStatus && params.paymentStatus !== 'all') {
    where.paymentStatus = params.paymentStatus;
  }

  if (params.startDate || params.endDate) {
    const dateCond: any = {};
    if (params.startDate) {
      const start = new Date(params.startDate);
      if (!Number.isNaN(start.getTime())) {
        start.setHours(0, 0, 0, 0);
        dateCond[Op.gte] = start;
      }
    }
    if (params.endDate) {
      const end = new Date(params.endDate);
      if (!Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        dateCond[Op.lte] = end;
      }
    }
    if (Object.keys(dateCond).length > 0 || Object.getOwnPropertySymbols(dateCond).length > 0) {
      where.createdAt = dateCond;
    }
  }

  const rawOrders = await Order.findAll({
    where,
    include: [
      { model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] },
      {
        model: OrderItem,
        as: 'items',
        include: [{ model: Medicine, as: 'medicine', attributes: ['id', 'name', 'stock', 'papOffer'] }],
      },
      { model: Address, as: 'shippingAddress' },
      { model: Prescription, as: 'prescription', attributes: ['id', 'status'] },
    ],
    order: [['createdAt', 'DESC']],
  });

  let filteredOrders = rawOrders.map((o) => {
    const plain = o.toJSON() as any;
    plain.normalizedStatus = normalizeOrderStatus(plain.status);
    return plain;
  });

  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    filteredOrders = filteredOrders.filter((ord) => {
      const haystacks = [
        `od-${ord.id}`,
        String(ord.id),
        ord.user?.name || '',
        ord.user?.phone || '',
        ord.user?.email || '',
        ord.courierName || '',
        ord.trackingId || '',
        ord.remarks || '',
        ord.normalizedStatus || '',
      ];
      return haystacks.some((h) => h.toLowerCase().includes(q));
    });
  }

  const availableDepartments = getAvailableDepartmentsForUser(params.roleName, params.permissions);
  const availableStatuses = getAvailableStatusesForUser(params.roleName, params.permissions);
  const fullSummary = summarizeOrdersByStatusAndDepartment(filteredOrders);

  // Filter department breakdown to only departments the caller is permitted to view
  const allowedRoleStatuses = getAllowedOrderStatusesToView(params.roleName, params.permissions);
  const scopedDepartments = fullSummary.byDepartment.filter(
    (d) => allowedRoleStatuses === null || d.statuses.some((s) => allowedRoleStatuses.includes(s as any))
  );

  return {
    allowed: true as const,
    orders: filteredOrders,
    summary: {
      ...fullSummary,
      byDepartment: scopedDepartments,
    },
    availableDepartments,
    availableStatuses,
  };
}
