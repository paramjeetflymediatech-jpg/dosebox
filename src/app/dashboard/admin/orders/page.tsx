'use client';

import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Eye,
  Edit2,
  Search,
  XCircle,
  Package,
  Truck,
  CheckCircle,
  CreditCard,
  FileText,
  ExternalLink,
  ZoomIn,
  Gift,
  Clock,
  ArrowRight,
  AlertTriangle,
  MessageSquarePlus,
  CheckCircle2,
  MinusCircle,
  Printer,
  Download,
} from 'lucide-react';
import api from '../../../../lib/api';
import { formatCurrency } from '@/lib/utils';
import Pagination from '../../../../components/admin/Pagination';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows, mapOrdersToExportRows } from '@/lib/exportUtils';
import {
  isInvoiceReadyForPrint,
  downloadOrderInvoicePdf,
  printOrderInvoicePdf,
} from '@/lib/invoiceActions';
import {
  computeOrderTimingMetrics,
  formatDuration,
} from '@/lib/orderTimelineMetrics';
import { calculatePapBenefit } from '@/lib/papHelper';
import { useAuth } from '@/context/AuthContext';
import {
  canPerformOrderTransition,
  getAllowedOrderStatusesToView,
} from '@/lib/rbac';
import {
  ORDER_WORKFLOW_STEPS,
  ORDER_DEPARTMENTS,
  STEP_METADATA,
  normalizeOrderStatus,
  getNextAllowedStatuses,
  getNextWorkflowStep,
  getOrderActivityChecklist,
  doesOrderNeedStockReplenishment,
  getOutOfStockItems,
  parseTrackingTimeline,
  OrderWorkflowStep,
} from '@/lib/orderWorkflow';

export default function AdminOrdersPage() {
  const { user, effectivePermissions, hasPermission, canonicalRole } = useAuth();
  const allowedViewStatuses = getAllowedOrderStatusesToView(user?.role, effectivePermissions);
  const canEditPayment = hasPermission('orders.step.confirm') || hasPermission('orders.view_all');
  const canCollectCodOnDelivery = hasPermission('orders.step.dispatch');
  const canAddRemarks = hasPermission('orders.remarks');

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [papOnlyFilter, setPapOnlyFilter] = useState(false);
  const [delayedOnlyFilter, setDelayedOnlyFilter] = useState(false);
  const [dateFilter, setDateFilter] = useState('');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Update Workflow & Remarks Modal State
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');
  const [updatePayment, setUpdatePayment] = useState('');
  const [updateDepartment, setUpdateDepartment] = useState<string>('General');
  const [updateRemarks, setUpdateRemarks] = useState('');
  const [trackingMessage, setTrackingMessage] = useState('');
  const [courierName, setCourierName] = useState('');
  const [trackingId, setTrackingId] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [updateError, setUpdateError] = useState<string | null>(null);

  // View Modal State + Inline Remarks
  const [viewOrder, setViewOrder] = useState<any>(null);
  const [previewRxUrl, setPreviewRxUrl] = useState<string | null>(null);
  const [inlineDept, setInlineDept] = useState<string>('General');
  const [inlineRemark, setInlineRemark] = useState('');
  const [savingInlineRemark, setSavingInlineRemark] = useState(false);
  const [advancingOrderId, setAdvancingOrderId] = useState<number | null>(null);

  const getSafeFileUrl = (url: any) => {
    let finalUrl = '';
    if (!url) return '';
    if (typeof url === 'string') {
      try {
        const parsed = JSON.parse(url);
        if (Array.isArray(parsed) && parsed.length > 0) finalUrl = parsed[0];
        else finalUrl = url;
      } catch {
        finalUrl = url;
      }
    } else if (Array.isArray(url) && url.length > 0) {
      finalUrl = url[0];
    } else {
      finalUrl = url;
    }

    if (typeof finalUrl === 'string') {
      return finalUrl.replace(/^\/uploads\//, '/api/file/');
    }
    return finalUrl;
  };

  const fetchOrders = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/orders?limit=1000');
      if (res.data?.success) {
        const list = res.data.data || [];
        setOrders(list);
        if (viewOrder) {
          const refreshedView = list.find((o: any) => o.id === viewOrder.id);
          if (refreshedView) setViewOrder(refreshedView);
        }
      }
    } catch (err) {
      console.error('Failed to fetch orders', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(() => {
      fetchOrders(true);
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    setIsUpdating(true);
    setUpdateError(null);
    try {
      const payload: any = {
        paymentStatus: updatePayment,
        department: updateDepartment,
        remarks: updateRemarks.trim() || undefined,
        trackingMessage: trackingMessage.trim() || undefined,
        courierName: courierName.trim() || undefined,
        trackingId: trackingId.trim() || undefined,
      };

      const currentNorm = normalizeOrderStatus(selectedOrder.status);
      if (updateStatus && updateStatus !== currentNorm) {
        payload.status = updateStatus;
        if (updateStatus === 'Cancelled') {
          payload.cancelReason = cancelReason.trim() || 'Cancelled by DoseBox Admin';
        }
      }

      const res = await api.put(`/orders/${selectedOrder.id}`, payload);
      if (res.data?.success) {
        setTrackingMessage('');
        setUpdateRemarks('');
        await fetchOrders(true);
        setSelectedOrder(null);
      } else {
        setUpdateError(res.data?.message || 'Failed to update order');
      }
    } catch (err: any) {
      console.error('Failed to update order', err);
      setUpdateError(err?.response?.data?.message || err?.message || 'Failed to update order');
    } finally {
      setIsUpdating(false);
    }
  };

  /**
   * Advances an order strictly to its single allowed next step in the business workflow.
   */
  const handleAdvanceStep = async (order: any) => {
    const nextStep = getNextWorkflowStep(order);
    if (!nextStep) return;

    const payload: any = {
      status: nextStep,
      department: STEP_METADATA[nextStep].department,
    };

    // Audit control point: block advancing to Delivered if Unpaid unless COD cash/UPI collection is confirmed
    if (nextStep === 'Delivered' && order.paymentStatus !== 'Paid') {
      const isCod = String(order.paymentMethod || '').toUpperCase() === 'COD';
      if (!isCod) {
        alert(`Audit Control Block: Online/Prepaid order #OD-${order.id} is "${order.paymentStatus}". Payment must be "Paid" before marking Delivered.`);
        return;
      }
      const confirmed = window.confirm(
        `Audit Control Check (COD Order #OD-${order.id}):\n\nThis COD order is currently UNPAID. Confirm that ₹${formatCurrency(Number(order.finalAmount || 0))} has been collected to mark both PAID and DELIVERED?`
      );
      if (!confirmed) return;
      payload.paymentStatus = 'Paid';
      payload.remarks = 'COD payment collected and verified at delivery';
    }

    setAdvancingOrderId(order.id);
    try {
      const res = await api.put(`/orders/${order.id}`, payload);
      if (res.data?.success) {
        await fetchOrders(true);
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Unable to advance order step.');
      await fetchOrders(true);
    } finally {
      setAdvancingOrderId(null);
    }
  };

  const handleInlinePaymentUpdate = async (orderId: number, newPayment: string) => {
    setOrders(orders.map(o => o.id === orderId ? { ...o, paymentStatus: newPayment } : o));
    try {
      await api.put(`/orders/${orderId}`, { paymentStatus: newPayment });
    } catch (err) {
      console.error('Failed to update payment', err);
      fetchOrders();
    }
  };

  const handleSaveInlineRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewOrder || !inlineRemark.trim()) return;

    setSavingInlineRemark(true);
    try {
      const res = await api.put(`/orders/${viewOrder.id}`, {
        department: inlineDept,
        remarks: inlineRemark.trim(),
      });
      if (res.data?.success) {
        setInlineRemark('');
        await fetchOrders(true);
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to save remark');
    } finally {
      setSavingInlineRemark(false);
    }
  };

  const openUpdateModal = (order: any) => {
    const currentNorm = normalizeOrderStatus(order.status);
    const nextStep = getNextWorkflowStep(order);
    setSelectedOrder(order);
    setUpdateStatus(nextStep || currentNorm);
    setUpdatePayment(order.paymentStatus);
    setUpdateDepartment(
      nextStep ? STEP_METADATA[nextStep].department : 'General'
    );
    setUpdateRemarks(order.remarks || '');
    setTrackingMessage('');
    setCourierName(order.courierName || '');
    setTrackingId(order.trackingId || '');
    setCancelReason('');
    setUpdateError(null);
  };

  const openViewModal = (order: any) => {
    setViewOrder(order);
    const currentNorm = normalizeOrderStatus(order.status);
    setInlineDept(
      currentNorm !== 'Cancelled' ? STEP_METADATA[currentNorm as OrderWorkflowStep].department : 'General'
    );
    setInlineRemark('');
  };

  const getStatusBadgeStyle = (status: string, isColdChain: boolean) => {
    const norm = normalizeOrderStatus(status);
    if (norm === 'Delivered') return 'bg-emerald-50 border-emerald-200 text-emerald-700';
    if (norm === 'Cancelled') return 'bg-rose-50 border-rose-200 text-rose-700';
    if (norm === 'Stock Replenishment') return 'bg-orange-50 border-orange-200 text-orange-700';
    if (norm === 'Dispatched' || norm === 'Dispatch Pending') return 'bg-indigo-50 border-indigo-200 text-indigo-700';
    if (isColdChain) return 'bg-blue-50 border-blue-200 text-blue-700';
    return 'bg-amber-50 border-amber-200 text-amber-800';
  };

  const filteredOrders = orders.filter(o => {
    const matchesSearch =
      `OD-${o.id}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (o.user?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
    const normStatus = normalizeOrderStatus(o.status);
    const matchesStatus = statusFilter ? normStatus === statusFilter : true;
    const matchesPayment = paymentFilter ? o.paymentStatus === paymentFilter : true;
    const matchesPap = papOnlyFilter
      ? (o.items || []).some((i: any) => calculatePapBenefit(i.quantity, i.medicine?.papOffer).freeUnits > 0)
      : true;
    const matchesDelayed = delayedOnlyFilter ? computeOrderTimingMetrics(o).hasAnyDelay : true;

    let matchesDate = true;
    if (dateFilter) {
      const orderDate = new Date(o.createdAt);
      const today = new Date();
      if (dateFilter === 'Today') {
        matchesDate = orderDate.toDateString() === today.toDateString();
      } else if (dateFilter === 'This Week') {
        const firstDayOfWeek = new Date(today);
        firstDayOfWeek.setDate(firstDayOfWeek.getDate() - firstDayOfWeek.getDay());
        firstDayOfWeek.setHours(0, 0, 0, 0);
        matchesDate = orderDate >= firstDayOfWeek;
      } else if (dateFilter === 'This Month') {
        matchesDate = orderDate.getMonth() === today.getMonth() && orderDate.getFullYear() === today.getFullYear();
      } else if (dateFilter === 'Custom') {
        const start = customStartDate ? new Date(customStartDate) : null;
        const end = customEndDate ? new Date(customEndDate) : null;
        if (start) start.setHours(0, 0, 0, 0);
        if (end) end.setHours(23, 59, 59, 999);

        if (start && end) matchesDate = orderDate >= start && orderDate <= end;
        else if (start) matchesDate = orderDate >= start;
        else if (end) matchesDate = orderDate <= end;
      }
    }

    return matchesSearch && matchesStatus && matchesPayment && matchesPap && matchesDelayed && matchesDate;
  });

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
            <ShoppingBag className="w-8 h-8 text-brand-600" /> Order Management
          </h1>
          <p className="text-slate-500 mt-1 font-medium">
            Step-by-step order fulfillment workflow with activity tracking and department remarks.
          </p>
        </div>
        <ExportButtons
          disabled={filteredOrders.length === 0}
          onExport={(fmt: ExportFormat) => {
            const suffix = statusFilter
              ? `_${statusFilter.toLowerCase().replace(/\s+/g, '_')}`
              : '';
            exportRows(
              mapOrdersToExportRows(filteredOrders),
              `dosebox_orders${suffix}`,
              fmt,
              'Orders'
            );
          }}
        />
      </div>

      {allowedViewStatuses !== null && (
        <div className="bg-brand-50/70 border border-brand-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
          <div>
            <span className="font-extrabold text-brand-900">Department Queue ({canonicalRole}): </span>
            <span className="text-brand-800">
              Showing orders assigned to your team ({allowedViewStatuses.join(', ')}).
            </span>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white text-brand-700 border border-brand-200 self-start sm:self-auto">
            Role-Scoped View
          </span>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl"><Package className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Pending & Review</p>
            <p className="text-xl font-bold text-slate-900">
              {orders.filter(o => ['Order Pending', 'Order Confirmed', 'Prescription Review', 'Stock Replenishment'].includes(normalizeOrderStatus(o.status))).length}
            </p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl"><Truck className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Packing & Dispatch</p>
            <p className="text-xl font-bold text-slate-900">
              {orders.filter(o => ['Packaging Pending', 'Packed', 'Dispatch Pending', 'Dispatched'].includes(normalizeOrderStatus(o.status))).length}
            </p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl"><CheckCircle className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Delivered</p>
            <p className="text-xl font-bold text-slate-900">
              {orders.filter(o => normalizeOrderStatus(o.status) === 'Delivered').length}
            </p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-brand-50 text-brand-600 rounded-xl"><CreditCard className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Unpaid</p>
            <p className="text-xl font-bold text-slate-900">{orders.filter(o => o.paymentStatus === 'Unpaid').length}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-slate-50/50">
          <div className="relative w-full md:w-80 flex-shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Order ID or Name..."
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium"
            />
          </div>
          <div className="flex w-full md:w-auto gap-3 flex-wrap md:flex-nowrap">
            <select
              value={dateFilter}
              onChange={e => { setDateFilter(e.target.value); setCurrentPage(1); }}
              className="w-full md:w-36 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium"
            >
              <option value="">All Time</option>
              <option value="Today">Today</option>
              <option value="This Week">This Week</option>
              <option value="This Month">This Month</option>
              <option value="Custom">Custom Range</option>
            </select>

            {dateFilter === 'Custom' && (
              <div className="flex gap-2 items-center animate-in fade-in zoom-in-95 duration-200">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={e => { setCustomStartDate(e.target.value); setCurrentPage(1); }}
                  className="w-full md:w-32 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium text-slate-600"
                />
                <span className="text-slate-400 font-medium">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={e => { setCustomEndDate(e.target.value); setCurrentPage(1); }}
                  className="w-full md:w-32 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium text-slate-600"
                />
              </div>
            )}

            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}
              className="w-full md:w-48 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium"
            >
              <option value="">All Workflow Statuses</option>
              {ORDER_WORKFLOW_STEPS.map((step, i) => (
                <option key={step} value={step}>
                  {i + 1}. {step}
                </option>
              ))}
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              value={paymentFilter}
              onChange={e => { setPaymentFilter(e.target.value); setCurrentPage(1); }}
              className="w-full md:w-36 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium"
            >
              <option value="">All Payments</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Paid">Paid</option>
              <option value="Failed">Failed</option>
            </select>

            {(() => {
              const papCount = orders.filter(o => (o.items || []).some((i: any) => calculatePapBenefit(i.quantity, i.medicine?.papOffer).freeUnits > 0)).length;
              return (
                <button
                  type="button"
                  onClick={() => { setPapOnlyFilter(!papOnlyFilter); setCurrentPage(1); }}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-2xs ${
                    papOnlyFilter
                      ? 'bg-purple-600 border-purple-600 text-white shadow-sm ring-2 ring-purple-200'
                      : 'bg-white border-purple-200 text-purple-700 hover:bg-purple-50 hover:border-purple-300'
                  }`}
                  title="Filter orders containing Patient Assistance Program (PAP) free units"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>PAP Orders {papCount > 0 ? `(${papCount})` : ''}</span>
                </button>
              );
            })()}

            {(() => {
              const delayedCount = orders.filter(o => computeOrderTimingMetrics(o).hasAnyDelay).length;
              return (
                <button
                  type="button"
                  onClick={() => { setDelayedOnlyFilter(!delayedOnlyFilter); setCurrentPage(1); }}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-2xs ${
                    delayedOnlyFilter
                      ? 'bg-rose-600 border-rose-600 text-white shadow-sm ring-2 ring-rose-200'
                      : 'bg-white border-rose-200 text-rose-700 hover:bg-rose-50 hover:border-rose-300'
                  }`}
                  title="Filter orders with Prescription Review, Packaging, or Dispatch SLA delays"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Delays {delayedCount > 0 ? `(${delayedCount})` : ''}</span>
                </button>
              );
            })()}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1000px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500 font-bold">
                <th className="p-4">Order ID</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Prescription</th>
                <th className="p-4">Date</th>
                <th className="p-4">Total Amount</th>
                <th className="p-4">Workflow Status & Next Step</th>
                <th className="p-4">Payment Status</th>
                <th className="p-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500 font-medium">Loading orders...</td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500 font-medium">No orders found matching criteria.</td>
                </tr>
              ) : (
                filteredOrders.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((order) => {
                  const totalFreePapUnits = (order.items || []).reduce((acc: number, item: any) => {
                    const benefit = calculatePapBenefit(item.quantity, item.medicine?.papOffer);
                    return acc + (benefit.freeUnits || 0);
                  }, 0);
                  const isColdChain = order.items?.some((i: any) => i.medicine?.isColdChain);
                  const normStatus = normalizeOrderStatus(order.status);
                  const nextStep = getNextWorkflowStep(order);
                  const needsStock = doesOrderNeedStockReplenishment(order);
                  const stepIdx = ORDER_WORKFLOW_STEPS.indexOf(normStatus as OrderWorkflowStep);
                  const timing = computeOrderTimingMetrics(order);

                  return (
                    <tr key={order.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                      <td className="p-4 font-bold text-slate-900">
                        <div>#OD-{order.id}</div>
                        {totalFreePapUnits > 0 && (
                          <div className="mt-1">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-300 shadow-2xs whitespace-nowrap"
                              title={`Patient Assistance Program: Include ${totalFreePapUnits} Free Unit(s) in Package`}
                            >
                              <Gift className="w-3 h-3 text-purple-600 flex-shrink-0" />
                              <span>+{totalFreePapUnits} Free PAP</span>
                            </span>
                          </div>
                        )}
                        {order.remarks && (
                          <p className="mt-1 text-[11px] font-medium text-slate-500 max-w-[150px] truncate" title={order.remarks}>
                            📝 {order.remarks}
                          </p>
                        )}
                      </td>
                      <td className="p-4">
                        <p className="font-bold text-slate-800 text-sm">{order.user?.name}</p>
                        <p className="text-xs text-slate-500">{order.user?.phone || order.user?.email}</p>
                      </td>
                      <td className="p-4">
                        {order.prescription ? (
                          <button
                            type="button"
                            onClick={() => {
                              const url = getSafeFileUrl(order.prescription?.fileUrl);
                              if (url) setPreviewRxUrl(url);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 hover:border-teal-300 transition-all cursor-pointer shadow-xs group"
                            title="Click to preview uploaded prescription"
                          >
                            <FileText className="w-3.5 h-3.5 text-teal-600 group-hover:scale-110 transition-transform" />
                            <span>Rx Attached</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-400 bg-slate-50 border border-slate-200/60">
                            OTC (No Rx)
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-sm text-slate-600 font-medium">
                        {new Date(order.createdAt).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="p-4 font-extrabold text-slate-900">₹{formatCurrency(Number(order.finalAmount))}</td>
                      <td className="p-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isColdChain && <span title="Cold Chain Requirement" className="text-blue-500 text-sm">❄️</span>}
                            <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border ${getStatusBadgeStyle(normStatus, isColdChain)}`}>
                              {stepIdx >= 0 && <span className="opacity-70">{stepIdx + 1}/9</span>}
                              <span>{normStatus}</span>
                            </span>
                            {needsStock && stepIdx <= 3 && normStatus !== 'Cancelled' && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300"
                                title="One or more medicines are out of stock — Stock Replenishment will trigger automatically"
                              >
                                <AlertTriangle className="w-3 h-3" /> Low/Out of Stock
                              </span>
                            )}
                          </div>
                          {nextStep && canPerformOrderTransition(user?.role, effectivePermissions, normStatus, nextStep).allowed && (
                            <button
                              type="button"
                              disabled={advancingOrderId === order.id}
                              onClick={() => handleAdvanceStep(order)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 transition-colors cursor-pointer disabled:opacity-50"
                              title={`Move sequentially to next step: ${nextStep}`}
                            >
                              <ArrowRight className="w-3 h-3" />
                              <span>{advancingOrderId === order.id ? 'Updating...' : `Next: ${nextStep}`}</span>
                            </button>
                          )}
                          {isInvoiceReadyForPrint(normStatus) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 ml-1">
                              <Printer className="w-3 h-3" /> Invoice Ready
                            </span>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {!timing.isTerminal ? (
                              <span>
                                Wait: <strong className="text-slate-700">{timing.currentStageWaitLabel}</strong> • Age:{' '}
                                <strong className="text-slate-700">{timing.openPendingAgeLabel}</strong>
                              </span>
                            ) : (
                              <span>
                                Processed: <strong className="text-slate-700">{timing.totalProcessingLabel}</strong>
                                {timing.dispatchToDeliveryMs !== null && (
                                  <>
                                    {' '}• Transit: <strong className="text-indigo-700">{timing.dispatchToDeliveryLabel}</strong>
                                  </>
                                )}
                              </span>
                            )}
                            {timing.delays.prescriptionReview.delayed && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10px]">
                                Rx Delay
                              </span>
                            )}
                            {timing.delays.packaging.delayed && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10px]">
                                Pkg Delay
                              </span>
                            )}
                            {timing.delays.dispatch.delayed && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10px]">
                                Dispatch Delay
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <select
                          value={order.paymentStatus}
                          disabled={!canEditPayment}
                          onChange={(e) => handleInlinePaymentUpdate(order.id, e.target.value)}
                          className={`text-xs font-bold px-2 py-1.5 rounded-lg border outline-none transition-colors ${
                            !canEditPayment ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            order.paymentStatus === 'Paid' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                            order.paymentStatus === 'Failed' ? 'bg-rose-50 border-rose-200 text-rose-700' :
                            'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <option value="Unpaid">Unpaid</option>
                          <option value="Paid">Paid</option>
                          <option value="Failed">Failed</option>
                        </select>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center justify-center gap-2">
                          {(isInvoiceReadyForPrint(normStatus) || hasPermission('orders.view_all')) && (
                            <>
                              <button
                                type="button"
                                onClick={() => printOrderInvoicePdf(order.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-xs font-bold shadow-xs"
                                title={`Print Invoice for #OD-${order.id}`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">Print</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadOrderInvoicePdf(order.id)}
                                className="p-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                                title={`Download Invoice PDF (#OD-${order.id})`}
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button onClick={() => openViewModal(order)} className="p-2 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 transition-colors" title="View Workflow Activities & Remarks">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button onClick={() => openUpdateModal(order)} className="p-2 bg-brand-50 text-brand-600 rounded-lg hover:bg-brand-100 transition-colors" title="Update Step / Add Remarks">
                            <Edit2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="-mx-4 md:-mx-8 mt-6">
          <Pagination
            currentPage={currentPage}
            totalPages={Math.ceil(filteredOrders.length / itemsPerPage)}
            totalItems={filteredOrders.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      </div>

      {/* View Order Modal with Full 9-Step Activity Checklist & Department Remarks */}
      {viewOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50 sticky top-0 z-10">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900">Order Workflow & Details</h3>
                <p className="text-sm font-medium text-slate-500 mt-1">
                  #OD-{viewOrder.id} • Current Status: <strong className="text-brand-700">{normalizeOrderStatus(viewOrder.status)}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(isInvoiceReadyForPrint(viewOrder.status) || hasPermission('orders.view_all')) && (
                  <>
                    <button
                      type="button"
                      onClick={() => printOrderInvoicePdf(viewOrder.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
                    >
                      <Printer className="w-4 h-4" /> Print Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadOrderInvoicePdf(viewOrder.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-700 text-xs font-bold shadow-xs transition-colors"
                    >
                      <Download className="w-4 h-4" /> Download PDF
                    </button>
                  </>
                )}
                <button onClick={() => setViewOrder(null)} className="text-slate-400 hover:text-slate-600 transition-colors p-1 bg-white rounded-full shadow-sm">
                  <XCircle className="w-8 h-8" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-8 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                  <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-4 flex items-center gap-2"><CheckCircle className="w-4 h-4 text-brand-500" /> Status Overview</h4>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-500 font-medium">Order Status</span>
                      <span className="text-sm font-bold text-slate-900">{normalizeOrderStatus(viewOrder.status)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-500 font-medium">Payment Status</span>
                      <span className="text-sm font-bold text-slate-900">{viewOrder.paymentStatus}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-500 font-medium">Payment Method</span>
                      <span className="text-sm font-bold text-slate-900">{viewOrder.paymentMethod}</span>
                    </div>
                    {viewOrder.courierName && (
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-slate-500 font-medium">Courier / AWB</span>
                        <span className="text-sm font-bold text-slate-900">{viewOrder.courierName} {viewOrder.trackingId ? `(${viewOrder.trackingId})` : ''}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                  <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-4 flex items-center gap-2"><Truck className="w-4 h-4 text-brand-500" /> Shipping Info</h4>
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-slate-900">{viewOrder.user?.name}</p>
                    <p className="text-sm text-slate-600 font-medium">{viewOrder.shippingAddress?.street}, {viewOrder.shippingAddress?.city}</p>
                    <p className="text-sm text-slate-600 font-medium">{viewOrder.shippingAddress?.state} - {viewOrder.shippingAddress?.zipCode}</p>
                    <p className="text-sm text-slate-600 font-medium mt-2">Phone: {viewOrder.user?.phone}</p>
                  </div>
                </div>
              </div>

              {/* Order Timing, Pending Duration & SLA Delay Breakdown */}
              {(() => {
                const timing = computeOrderTimingMetrics(viewOrder);
                return (
                  <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                        <Clock className="w-4 h-4 text-brand-600" /> Timing &amp; SLA Delay Summary
                      </h4>
                      {timing.hasAnyDelay ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-3.5 h-3.5" /> Delay Flagged
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Within SLA
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                        <p className="text-[11px] font-bold uppercase text-slate-400">Pending In Current Stage</p>
                        <p className="text-lg font-black text-amber-700 mt-0.5">{timing.currentStageWaitLabel}</p>
                        <p className="text-[11px] text-slate-500">
                          Open Order Age: <strong>{timing.openPendingAgeLabel}</strong>
                        </p>
                      </div>
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                        <p className="text-[11px] font-bold uppercase text-slate-400">Total Processing Time</p>
                        <p className="text-lg font-black text-slate-900 mt-0.5">{timing.totalProcessingLabel}</p>
                        <p className="text-[11px] text-slate-500">Order Placed → Dispatch</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                        <p className="text-[11px] font-bold uppercase text-slate-400">Dispatch → Delivery</p>
                        <p className="text-lg font-black text-indigo-700 mt-0.5">{timing.dispatchToDeliveryLabel}</p>
                        <p className="text-[11px] text-slate-500">
                          End-to-End: <strong>{timing.totalLifecycleLabel}</strong>
                        </p>
                      </div>
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                        <p className="text-[11px] font-bold uppercase text-slate-400">Stage Delays (vs SLA)</p>
                        <div className="text-[11px] flex justify-between">
                          <span className="text-slate-600">Rx Review (2h):</span>
                          <span className={timing.delays.prescriptionReview.delayed ? 'font-bold text-rose-600' : 'font-semibold text-slate-800'}>
                            {timing.delays.prescriptionReview.durationLabel}
                            {timing.delays.prescriptionReview.delayed ? ` (+${formatDuration(timing.delays.prescriptionReview.delayOverMs)})` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] flex justify-between">
                          <span className="text-slate-600">Packaging (2h):</span>
                          <span className={timing.delays.packaging.delayed ? 'font-bold text-rose-600' : 'font-semibold text-slate-800'}>
                            {timing.delays.packaging.durationLabel}
                            {timing.delays.packaging.delayed ? ` (+${formatDuration(timing.delays.packaging.delayOverMs)})` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] flex justify-between">
                          <span className="text-slate-600">Dispatch (3h):</span>
                          <span className={timing.delays.dispatch.delayed ? 'font-bold text-rose-600' : 'font-semibold text-slate-800'}>
                            {timing.delays.dispatch.durationLabel}
                            {timing.delays.dispatch.delayed ? ` (+${formatDuration(timing.delays.dispatch.delayOverMs)})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Out-of-Stock Replenishment Alert */}
              {(() => {
                const oosItems = getOutOfStockItems(viewOrder);
                const needsStock = doesOrderNeedStockReplenishment(viewOrder);
                if (!needsStock) return null;

                return (
                  <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-orange-600 mt-0.5 shrink-0" />
                    <div className="text-xs sm:text-sm">
                      <p className="font-bold text-orange-950">Automatic Stock Replenishment Triggered</p>
                      <p className="text-orange-800 mt-0.5">
                        One or more medicines in this order reached out-of-stock status (`stock ≤ 0`). Step 4 (<strong>Stock Replenishment</strong>) is automatically required before packaging.
                      </p>
                      {oosItems.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs font-semibold text-orange-900">
                          {oosItems.map((m) => (
                            <li key={m.medicineId}>• {m.name} (Current Stock: {m.stock})</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 9-Step Activity Tracker (Clearly showing Pending vs Completed for every activity) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">Order Workflow Activities</h4>
                    <p className="text-xs text-slate-500 mt-0.5">Each activity strictly follows the business process and shows Pending or Completed status.</p>
                  </div>
                  {(() => {
                    const nextStep = getNextWorkflowStep(viewOrder);
                    const canAdvance =
                      nextStep &&
                      canPerformOrderTransition(user?.role, effectivePermissions, viewOrder.status, nextStep).allowed;
                    if (!canAdvance) return null;
                    return (
                      <button
                        type="button"
                        disabled={advancingOrderId === viewOrder.id}
                        onClick={() => handleAdvanceStep(viewOrder)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>{advancingOrderId === viewOrder.id ? 'Advancing...' : `Advance to ${nextStep}`}</span>
                      </button>
                    );
                  })()}
                </div>

                <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                  {(() => {
                    const orderTiming = computeOrderTimingMetrics(viewOrder);
                    return getOrderActivityChecklist(viewOrder).map((activity) => {
                      const stageTiming = orderTiming.stages.find((s) => s.step === activity.step);
                      return (
                        <div
                          key={activity.step}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            activity.isCurrent ? 'bg-brand-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 shrink-0">
                              {activity.state === 'completed' ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              ) : activity.state === 'not_required' ? (
                                <MinusCircle className="w-5 h-5 text-slate-300" />
                              ) : activity.state === 'cancelled' ? (
                                <XCircle className="w-5 h-5 text-rose-500" />
                              ) : (
                                <Clock className={`w-5 h-5 ${activity.isCurrent ? 'text-amber-600' : 'text-slate-300'}`} />
                              )}
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-slate-900">
                                  {activity.stepNumber}. {activity.label}
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                                  {activity.department}
                                </span>
                                {activity.isCurrent && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brand-100 text-brand-700">
                                    Active Step
                                  </span>
                                )}
                                {stageTiming && stageTiming.durationMs !== null && (
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                      stageTiming.isDelayed
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : stageTiming.isOngoing
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : 'bg-slate-50 text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    {stageTiming.isOngoing ? 'Waiting' : 'Time Taken'}: {stageTiming.durationLabel}
                                    {stageTiming.isDelayed ? ` (+${formatDuration(stageTiming.delayOverMs)} delay)` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">{activity.description}</p>
                              {activity.remarks.length > 0 && (
                                <div className="mt-2 space-y-1">
                                  {activity.remarks.map((r, rIdx) => (
                                    <p key={rIdx} className="text-[11px] bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1 text-slate-700">
                                      <strong className="text-slate-900">{r.department || activity.department}:</strong>{' '}
                                      {r.remark || r.desc}
                                      {r.updatedBy ? <span className="text-slate-400"> — {r.updatedBy}</span> : ''}
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${
                                activity.state === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : activity.state === 'not_required'
                                  ? 'bg-slate-50 text-slate-500 border-slate-200'
                                  : activity.state === 'cancelled'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {activity.stateLabel}
                            </span>
                            {activity.time && (
                              <span className="text-[11px] text-slate-400">
                                {new Date(activity.time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Department & Order Remarks Section */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-brand-600" /> Order & Department Remarks
                </h4>

                {viewOrder.remarks && (
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-700">
                    <span className="font-bold text-slate-900 block mb-1">Latest Order Remark:</span>
                    {viewOrder.remarks}
                  </div>
                )}

                {(() => {
                  const notes = parseTrackingTimeline(viewOrder.trackingTimeline).filter(e => e.remark || e.desc);
                  if (notes.length === 0) return null;
                  return (
                    <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {notes.slice().reverse().map((note, idx) => (
                        <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200/80 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <div>
                            <span className="inline-block font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded mr-2">
                              {note.department || note.status || 'General'}
                            </span>
                            <span className="text-slate-700 font-medium">{note.remark || note.desc}</span>
                          </div>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            {note.updatedBy ? `${note.updatedBy} • ` : ''}
                            {note.time ? new Date(note.time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {canAddRemarks && (
                  <form onSubmit={handleSaveInlineRemark} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
                    <select
                      value={inlineDept}
                      onChange={(e) => setInlineDept(e.target.value)}
                      className="sm:col-span-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-brand-500"
                    >
                      {ORDER_DEPARTMENTS.map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={inlineRemark}
                      onChange={(e) => setInlineRemark(e.target.value)}
                      placeholder="Add order or department remark..."
                      className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm outline-none focus:border-brand-500"
                      required
                    />
                    <button
                      type="submit"
                      disabled={savingInlineRemark || !inlineRemark.trim()}
                      className="sm:col-span-1 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {savingInlineRemark ? 'Saving...' : 'Add Remark'}
                    </button>
                  </form>
                )}
              </div>

              {/* PAP Dispatch & Packaging Alert Banner */}
              {(() => {
                const papItems = (viewOrder.items || [])
                  .map((item: any) => {
                    const benefit = calculatePapBenefit(item.quantity, item.medicine?.papOffer);
                    return {
                      item,
                      medicineName: item.medicine?.name || 'Medicine',
                      billedQty: item.quantity,
                      freeUnits: benefit.freeUnits || 0,
                      totalDispatch: item.quantity + (benefit.freeUnits || 0),
                      offerText: benefit.pap?.rawOffer || item.medicine?.papOffer
                    };
                  })
                  .filter((p: any) => p.freeUnits > 0);

                const totalFree = papItems.reduce((acc: number, p: any) => acc + p.freeUnits, 0);
                if (totalFree <= 0) return null;

                return (
                  <div className="bg-gradient-to-r from-purple-50 via-indigo-50/60 to-purple-50 p-5 rounded-2xl border-2 border-purple-300 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-purple-600 text-white rounded-xl shadow-xs">
                          <Gift className="w-6 h-6" />
                        </div>
                        <div>
                          <h4 className="font-black text-purple-900 text-sm tracking-wide uppercase flex items-center gap-2">
                            <span>📦 PACKAGING & DISPATCH INSTRUCTION: PAP BONUS APPLIED</span>
                          </h4>
                          <p className="text-xs text-purple-700 font-semibold mt-0.5">
                            Customer qualified for free medicine unit(s) under the Patient Assistance Program. Ensure packaging team adds these extra units into the parcel:
                          </p>
                        </div>
                      </div>
                      <span className="self-start sm:self-auto px-3.5 py-1.5 bg-purple-600 text-white font-black text-xs rounded-full shadow-xs whitespace-nowrap">
                        +{totalFree} Extra Free Unit{totalFree > 1 ? 's' : ''} to Pack
                      </span>
                    </div>

                    <div className="bg-white/90 rounded-xl p-3.5 border border-purple-200/80 space-y-2">
                      {papItems.map((p: any, idx: number) => (
                        <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-purple-50/60 border border-purple-100 text-xs">
                          <div className="min-w-0">
                            <p className="font-extrabold text-purple-950 text-sm">{p.medicineName}</p>
                            <p className="text-purple-600 font-medium text-[11px] mt-0.5">Offer: {p.offerText}</p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap font-bold">
                            <span className="bg-white px-2.5 py-1 rounded-md text-slate-700 border border-slate-200 shadow-2xs">
                              Billed: <strong className="text-slate-900">{p.billedQty}</strong>
                            </span>
                            <span className="text-purple-600 font-black text-sm">+</span>
                            <span className="bg-purple-100 text-purple-900 px-2.5 py-1 rounded-md border border-purple-200 shadow-2xs">
                              PAP Free: <strong className="text-purple-900 font-black">+{p.freeUnits}</strong>
                            </span>
                            <span className="text-slate-400 font-black">=</span>
                            <span className="bg-emerald-100 text-emerald-900 px-3 py-1 rounded-md border border-emerald-300 font-black text-xs shadow-2xs">
                              Total to Pack: <strong className="text-emerald-950 text-sm">{p.totalDispatch} units</strong>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Uploaded Doctor's Prescription Section */}
              {viewOrder.prescription ? (
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <FileText className="w-4 h-4 text-brand-600" /> Uploaded Doctor's Prescription
                    </h4>
                    <span className={`text-xs font-bold px-3 py-1 rounded-full border ${
                      viewOrder.prescription.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                      viewOrder.prescription.status === 'Rejected' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                      'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      Rx #{viewOrder.prescription.id} • {viewOrder.prescription.status || 'Pending Review'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 bg-white p-4 rounded-xl border border-slate-200/80">
                    <div
                      onClick={() => {
                        const url = getSafeFileUrl(viewOrder.prescription.fileUrl);
                        if (url) setPreviewRxUrl(url);
                      }}
                      className="group relative w-32 h-40 bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex-shrink-0 flex items-center justify-center cursor-pointer shadow-xs hover:border-brand-500 transition-all"
                      title="Click to view full prescription"
                    >
                      {(() => {
                        const rxUrl = getSafeFileUrl(viewOrder.prescription.fileUrl);
                        if (!rxUrl) return <span className="text-xs text-slate-400 font-medium">No document</span>;
                        if (rxUrl.toLowerCase().endsWith('.pdf')) {
                          return (
                            <div className="text-center p-3">
                              <FileText className="w-10 h-10 text-rose-500 mx-auto mb-1 group-hover:scale-110 transition-transform" />
                              <span className="text-[11px] font-bold text-slate-600 uppercase">PDF Document</span>
                            </div>
                          );
                        }
                        return (
                          <>
                            <img
                              src={rxUrl}
                              alt="Doctor's Prescription"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                            <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <ZoomIn className="w-6 h-6" />
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="flex-1 space-y-3 text-center sm:text-left w-full">
                      <div>
                        <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Uploaded By Customer</span>
                        <p className="text-sm font-bold text-slate-900">{viewOrder.user?.name || 'Customer'}</p>
                        <p className="text-xs text-slate-500">{viewOrder.user?.phone || viewOrder.user?.email}</p>
                      </div>

                      {viewOrder.prescription.pharmacistNotes && (
                        <div className="bg-amber-50/80 p-3 rounded-xl border border-amber-200/80 text-xs text-amber-900">
                          <strong className="font-bold">Pharmacist / Medico Notes: </strong>
                          {viewOrder.prescription.pharmacistNotes}
                        </div>
                      )}

                      <div className="flex gap-2 flex-wrap pt-1 justify-center sm:justify-start">
                        <button
                          type="button"
                          onClick={() => {
                            const url = getSafeFileUrl(viewOrder.prescription.fileUrl);
                            if (url) setPreviewRxUrl(url);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" /> View / Zoom Prescription
                        </button>
                        <a
                          href={getSafeFileUrl(viewOrder.prescription.fileUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open in New Tab
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <div className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-slate-400" />
                    <span>Prescription Status: <strong className="text-slate-800">OTC Order</strong> (No Doctor's Prescription Required)</span>
                  </div>
                  <span className="px-2.5 py-1 bg-slate-200/70 text-slate-600 rounded-md text-[11px] font-bold">OTC</span>
                </div>
              )}

              <div>
                <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-4 flex items-center gap-2"><Package className="w-4 h-4 text-brand-500" /> Order Items & Dispatch Quantities</h4>
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="p-4 text-xs font-bold text-slate-500">Item</th>
                        <th className="p-4 text-xs font-bold text-slate-500 text-center">Billed Qty</th>
                        <th className="p-4 text-xs font-bold text-slate-500 text-center">PAP Free Bonus</th>
                        <th className="p-4 text-xs font-bold text-slate-500 text-center">Total To Pack</th>
                        <th className="p-4 text-xs font-bold text-slate-500 text-right">Price</th>
                        <th className="p-4 text-xs font-bold text-slate-500 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewOrder.items?.map((item: any) => {
                        const benefit = calculatePapBenefit(item.quantity, item.medicine?.papOffer);
                        const freeUnits = benefit.freeUnits || 0;
                        const totalDispatch = item.quantity + freeUnits;

                        return (
                          <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors">
                            <td className="p-4">
                              <p className="font-bold text-sm text-slate-900">{item.medicine?.name}</p>
                              {item.medicine?.stock !== undefined && Number(item.medicine.stock) <= 0 && (
                                <span className="inline-block mt-0.5 text-[10px] font-bold text-orange-700 bg-orange-50 px-2 py-0.5 rounded border border-orange-200">
                                  Out of Stock ({item.medicine.stock})
                                </span>
                              )}
                              {item.medicine?.papOffer && (
                                <p className="text-[11px] text-purple-700 font-semibold mt-0.5 flex items-center gap-1">
                                  <Gift className="w-3 h-3 text-purple-600" /> {item.medicine.papOffer}
                                </p>
                              )}
                            </td>
                            <td className="p-4 text-center text-sm font-semibold text-slate-700">{item.quantity}</td>
                            <td className="p-4 text-center">
                              {freeUnits > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-800 border border-purple-200">
                                  <Gift className="w-3 h-3 text-purple-600" /> +{freeUnits} Free
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs">—</span>
                              )}
                            </td>
                            <td className="p-4 text-center">
                              <span className={`inline-block px-3 py-1 rounded-lg text-xs font-black ${
                                freeUnits > 0
                                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  : 'bg-slate-100 text-slate-700'
                              }`}>
                                {totalDispatch} units
                              </span>
                            </td>
                            <td className="p-4 text-right text-sm font-medium text-slate-700">₹{formatCurrency(Number(item.price))}</td>
                            <td className="p-4 text-right text-sm font-bold text-slate-900">₹{formatCurrency(Number(item.price) * item.quantity)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="w-full md:w-1/2 bg-slate-50 p-5 rounded-2xl border border-slate-100">
                  <div className="space-y-3">
                    {(() => {
                      const totalMRP = Number(viewOrder.totalAmount) || 0;
                      const totalDiscountSaved = Number(viewOrder.discountAmount) || 0;
                      const finalAmount = Number(viewOrder.finalAmount) || 0;
                      const gstAmount = Number(viewOrder.gstAmount) || 0;
                      const tokensUsed = Number(viewOrder.tokensUsed) || 0;

                      const itemsTotalBilling = (viewOrder.items || []).reduce((sum: number, item: any) => sum + (Number(item.price) * item.quantity), 0);
                      const productDiscount = Math.max(0, totalMRP - itemsTotalBilling);
                      const couponDiscount = Math.max(0, totalDiscountSaved - productDiscount - tokensUsed);

                      const baseTotal = totalMRP - totalDiscountSaved;
                      let shippingFee = 0;
                      if (Math.abs(finalAmount - (baseTotal + gstAmount)) <= 51) {
                        shippingFee = Math.max(0, Math.round(finalAmount - (baseTotal + gstAmount)));
                      } else {
                        shippingFee = Math.max(0, Math.round(finalAmount - baseTotal));
                      }

                      return (
                        <>
                          <div className="flex justify-between items-center">
                            <span className="text-sm text-slate-500 font-medium">Total MRP</span>
                            <span className="text-sm font-bold text-slate-900">₹{formatCurrency(totalMRP)}</span>
                          </div>
                          {productDiscount > 0 && (
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-slate-500 font-medium">Dosebox Discount</span>
                              <span className="text-sm font-bold text-emerald-600">-₹{formatCurrency(productDiscount)}</span>
                            </div>
                          )}
                          {couponDiscount > 0 && (
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-slate-500 font-medium">Promo Discount</span>
                              <span className="text-sm font-bold text-indigo-600">-₹{formatCurrency(couponDiscount)}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center pt-2 mt-2 border-t border-slate-100">
                            <span className="text-sm font-bold text-slate-800">Cart Total</span>
                            <span className="text-sm font-bold text-slate-900">₹{formatCurrency(totalMRP - productDiscount)}</span>
                          </div>
                          <div className="flex justify-between items-center mt-2">
                            <span className="text-sm text-slate-500 font-medium">GST (5%)</span>
                            <span className="text-sm font-bold text-slate-900">₹{formatCurrency(gstAmount)}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-sm text-slate-500 font-medium">Delivery Charges</span>
                            <span className="text-sm font-bold text-slate-900">{shippingFee > 0 ? `₹${formatCurrency(shippingFee)}` : 'Free'}</span>
                          </div>
                          {tokensUsed > 0 && (
                            <div className="flex justify-between items-center">
                              <span className="text-sm text-slate-500 font-medium">Tokens Used</span>
                              <span className="text-sm font-bold text-amber-600">-₹{formatCurrency(tokensUsed)}</span>
                            </div>
                          )}
                          <div className="pt-3 mt-3 border-t border-slate-200 flex justify-between items-center">
                            <span className="text-base font-extrabold text-slate-900">Order Total</span>
                            <span className="text-lg font-extrabold text-brand-600">₹{formatCurrency(finalAmount)}</span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button
                onClick={() => {
                  const ord = viewOrder;
                  setViewOrder(null);
                  openUpdateModal(ord);
                }}
                className="px-5 py-2.5 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition-colors text-sm"
              >
                Update Step / Remarks
              </button>
              <button onClick={() => setViewOrder(null)} className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 transition-colors text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Strict Step-by-Step Workflow & Remarks Modal */}
      {selectedOrder && (() => {
        const currentNorm = normalizeOrderStatus(selectedOrder.status);
        const allowedNext = getNextAllowedStatuses(selectedOrder).filter(
          (nextOpt) => canPerformOrderTransition(user?.role, effectivePermissions, currentNorm, nextOpt).allowed
        );
        const needsStock = doesOrderNeedStockReplenishment(selectedOrder);

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-lg max-h-[92vh] rounded-2xl shadow-xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div>
                  <h3 className="text-xl font-extrabold text-slate-900">Update Order #OD-{selectedOrder.id}</h3>
                  <p className="text-xs font-semibold text-slate-500 mt-1">
                    Current Step: <strong className="text-brand-700">{currentNorm}</strong>
                  </p>
                </div>
                <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-600 transition-colors p-1">
                  <XCircle className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleUpdateOrder} className="p-6 space-y-5 overflow-y-auto flex-1">
                {updateError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {updateError}
                  </div>
                )}

                {currentNorm === 'Prescription Review' && (
                  <div className={`p-3.5 rounded-xl border text-xs ${needsStock ? 'bg-orange-50 border-orange-200 text-orange-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                    {needsStock ? (
                      <span>
                        <strong>Out of Stock Detected:</strong> Stock Replenishment is automatically triggered next before packaging.
                      </span>
                    ) : (
                      <span>
                        <strong>All Items In Stock:</strong> Stock Replenishment is not required. Next step proceeds directly to Packaging Pending.
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-2">Workflow Transition</label>
                    <select
                      value={updateStatus}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUpdateStatus(val);
                        if (val !== 'Cancelled' && STEP_METADATA[val as OrderWorkflowStep]) {
                          setUpdateDepartment(STEP_METADATA[val as OrderWorkflowStep].department);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-semibold"
                    >
                      <option value={currentNorm}>Keep Current ({currentNorm})</option>
                      {allowedNext.map((nextOpt) => (
                        <option key={nextOpt} value={nextOpt}>
                          {nextOpt === 'Cancelled' ? 'Cancel Order' : `Advance → ${nextOpt}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-2">Payment Status</label>
                    <select
                      value={updatePayment}
                      disabled={!(canEditPayment || (canCollectCodOnDelivery && String(selectedOrder.paymentMethod || '').toUpperCase() === 'COD' && (updateStatus === 'Delivered' || currentNorm === 'Dispatched')))}
                      onChange={(e) => setUpdatePayment(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="Unpaid">Unpaid</option>
                      <option value="Paid">Paid</option>
                      <option value="Failed">Failed</option>
                    </select>
                  </div>
                </div>

                {updateStatus === 'Delivered' && updatePayment !== 'Paid' && (
                  <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold">
                    <strong>Audit Control Block:</strong> An order cannot be marked <strong>Delivered</strong> while payment status is <strong>{updatePayment}</strong>.
                    {String(selectedOrder.paymentMethod || '').toUpperCase() === 'COD'
                      ? ' Change Payment Status to "Paid" above after confirming COD cash/UPI collection.'
                      : ' Verify prepaid/online payment is Paid before delivery.'}
                  </div>
                )}

                {updateStatus === 'Cancelled' && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                    <label className="block text-xs font-bold text-slate-700 mb-2">Cancellation Reason *</label>
                    <textarea
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Enter reason for cancellation..."
                      className="w-full px-4 py-3 rounded-xl border border-rose-200 bg-rose-50/30 focus:border-rose-500 focus:ring-2 focus:ring-rose-200 transition-all outline-none text-sm min-h-[70px] resize-none"
                      required
                    />
                  </div>
                )}

                {(updateStatus === 'Dispatch Pending' || updateStatus === 'Dispatched') && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Courier Name</label>
                      <input
                        type="text"
                        value={courierName}
                        onChange={(e) => setCourierName(e.target.value)}
                        placeholder="e.g. Shiprocket / Delhivery"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-brand-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Tracking / AWB No.</label>
                      <input
                        type="text"
                        value={trackingId}
                        onChange={(e) => setTrackingId(e.target.value)}
                        placeholder="AWB123456"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">Department for Remark</label>
                  <select
                    value={updateDepartment}
                    onChange={(e) => setUpdateDepartment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium mb-3"
                  >
                    {ORDER_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>

                  <label className="block text-xs font-bold text-slate-700 mb-2">Admin / Department Remarks</label>
                  <textarea
                    value={updateRemarks}
                    onChange={(e) => setUpdateRemarks(e.target.value)}
                    placeholder="Add internal notes related to this order or department (e.g. cold-chain ice pack added, awaiting supplier batch, etc.)..."
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm min-h-[80px] resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">Customer Tracking Note (Optional)</label>
                  <input
                    type="text"
                    value={trackingMessage}
                    onChange={(e) => setTrackingMessage(e.target.value)}
                    placeholder="e.g. Cold chain packed and ready for courier pickup"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm"
                  />
                </div>

                <div className="pt-2 flex gap-3">
                  <button type="button" onClick={() => setSelectedOrder(null)} className="flex-1 px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition-colors">
                    Cancel
                  </button>
                  <button disabled={isUpdating} type="submit" className="flex-1 px-6 py-3 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition-colors shadow-sm disabled:opacity-50">
                    {isUpdating ? 'Saving...' : 'Save Updates'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Full-Screen Doctor's Prescription Lightbox Modal */}
      {previewRxUrl && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-teal-400" />
                <h4 className="font-bold text-sm tracking-wide">Doctor's Prescription Preview</h4>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={previewRxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg flex items-center gap-1.5 transition-colors border border-slate-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Original
                </a>
                <button
                  onClick={() => setPreviewRxUrl(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <XCircle className="w-6 h-6" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center min-h-[400px]">
              {previewRxUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe src={previewRxUrl} className="w-full h-[75vh] rounded-xl border border-slate-200 shadow-sm" />
              ) : (
                <img
                  src={previewRxUrl}
                  alt="Prescription Full Preview"
                  className="max-w-full max-h-[75vh] object-contain rounded-xl shadow-md border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
