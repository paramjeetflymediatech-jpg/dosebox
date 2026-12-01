'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  FileSpreadsheet,
  Filter,
  Search,
  Layers,
  Activity,
  ShoppingBag,
  Building2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/utils';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, downloadServerReport } from '@/lib/exportUtils';
import toast from 'react-hot-toast';

export default function AdminReportsPage() {
  const { canonicalRole } = useAuth();

  const [department, setDepartment] = useState('all');
  const [status, setStatus] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<{
    totalOrders: number;
    totalAmount: number;
    byStatus: Array<{ status: string; department: string; count: number; totalAmount: number; paidCount: number }>;
    byDepartment: Array<{ key: string; label: string; count: number; totalAmount: number; statuses: string[] }>;
  }>({
    totalOrders: 0,
    totalAmount: 0,
    byStatus: [],
    byDepartment: [],
  });
  const [orders, setOrders] = useState<any[]>([]);
  const [availableDepartments, setAvailableDepartments] = useState<Array<{ key: string; label: string; statuses: string[] }>>([]);
  const [availableStatuses, setAvailableStatuses] = useState<string[]>([]);

  const buildQueryString = useCallback(
    (overrides?: { department?: string; status?: string; format?: ExportFormat }) => {
      const params = new URLSearchParams();
      const deptVal = overrides?.department ?? department;
      const statusVal = overrides?.status ?? status;
      if (deptVal && deptVal !== 'all') params.set('department', deptVal);
      if (statusVal && statusVal !== 'all') params.set('status', statusVal);
      if (paymentStatus && paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (search.trim()) params.set('search', search.trim());
      if (overrides?.format) params.set('format', overrides.format);
      return params.toString();
    },
    [department, status, paymentStatus, startDate, endDate, search]
  );

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQueryString();
      const res = await api.get(`/admin/reports${qs ? `?${qs}` : ''}`);
      if (res.data?.success) {
        const d = res.data.data;
        setSummary(d.summary);
        setOrders(d.orders || []);
        setAvailableDepartments(d.availableDepartments || []);
        setAvailableStatuses(d.availableStatuses || []);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load operational reports');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async (
    format: ExportFormat,
    overrides?: { department?: string; status?: string; fallbackName?: string }
  ) => {
    try {
      const qs = buildQueryString({
        department: overrides?.department,
        status: overrides?.status,
        format,
      });
      const fallback =
        overrides?.fallbackName ||
        `dosebox_orders_report_${new Date().toISOString().split('T')[0]}.${format}`;
      await downloadServerReport(`/admin/orders/export?${qs}`, fallback);
      toast.success(`Downloaded ${format.toUpperCase()} report`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Export failed');
    }
  };

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
            <FileSpreadsheet className="w-8 h-8 text-brand-600" /> Operations Reports &amp; Exports
          </h1>
          <p className="text-slate-500 mt-1 font-medium text-sm sm:text-base">
            Download Excel (.xlsx) and CSV reports filtered by order status, department, and date range.
          </p>
        </div>

        <ExportButtons onExport={(fmt) => handleExport(fmt)} />
      </div>

      <div className="bg-brand-50/70 border border-brand-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
        <div>
          <span className="font-extrabold text-brand-900">Active Role Scope ({canonicalRole}): </span>
          <span className="text-brand-800">
            Reports and downloads are automatically scoped to the order stages assigned to your team.
          </span>
        </div>
        <button
          type="button"
          onClick={loadReports}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-brand-200 rounded-lg text-xs font-bold text-brand-700 hover:bg-brand-50 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          <Filter className="w-3.5 h-3.5 text-brand-600" /> Report Filters
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Order ID, customer, AWB..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:border-brand-500 outline-none"
            />
          </div>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:border-brand-500 outline-none bg-white"
          >
            <option value="all">All Permitted Departments</option>
            {availableDepartments.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:border-brand-500 outline-none bg-white"
          >
            <option value="all">All Permitted Statuses</option>
            {availableStatuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:border-brand-500 outline-none bg-white"
          >
            <option value="all">All Payment Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Failed">Failed</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setDepartment('all');
              setStatus('all');
              setPaymentStatus('all');
              setStartDate('');
              setEndDate('');
              setSearch('');
            }}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-xs font-bold text-slate-500">Date Range:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
          />
          <span className="text-slate-400 text-xs">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
          />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Matching Orders</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{summary.totalOrders}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Filtered Order Value</p>
          <p className="text-3xl font-black text-emerald-600 mt-1">₹{formatCurrency(summary.totalAmount || 0)}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Active Statuses</p>
          <p className="text-3xl font-black text-brand-600 mt-1">{summary.byStatus.length}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Accessible Departments</p>
          <p className="text-3xl font-black text-indigo-600 mt-1">{summary.byDepartment.length}</p>
        </div>
      </div>

      {/* Department & Status Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* By Department */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-brand-600" />
              <h2 className="font-extrabold text-slate-900">Department-Wise Report</h2>
            </div>
            <span className="text-xs font-bold text-slate-400">1-Click Export</span>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.byDepartment.map((dept) => (
              <div key={dept.key} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60">
                <div>
                  <p className="font-bold text-slate-800 text-sm">{dept.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {dept.count} orders • ₹{formatCurrency(dept.totalAmount || 0)}
                  </p>
                </div>
                <ExportButtons
                  compact
                  disabled={dept.count === 0}
                  onExport={(fmt) =>
                    handleExport(fmt, {
                      department: dept.key,
                      status: 'all',
                      fallbackName: `dosebox_${dept.key}_report.${fmt}`,
                    })
                  }
                />
              </div>
            ))}
            {summary.byDepartment.length === 0 && (
              <div className="p-6 text-center text-sm text-slate-400">No departments available.</div>
            )}
          </div>
        </div>

        {/* By Order Status */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-indigo-600" />
              <h2 className="font-extrabold text-slate-900">Status-Wise Report</h2>
            </div>
            <span className="text-xs font-bold text-slate-400">1-Click Export</span>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.byStatus.map((st) => (
              <div key={st.status} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60">
                <div>
                  <p className="font-bold text-slate-800 text-sm">{st.status}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {st.department} • {st.count} orders ({st.paidCount} paid) • ₹{formatCurrency(st.totalAmount || 0)}
                  </p>
                </div>
                <ExportButtons
                  compact
                  disabled={st.count === 0}
                  onExport={(fmt) =>
                    handleExport(fmt, {
                      status: st.status,
                      fallbackName: `dosebox_${st.status.toLowerCase().replace(/\s+/g, '_')}_report.${fmt}`,
                    })
                  }
                />
              </div>
            ))}
            {summary.byStatus.length === 0 && (
              <div className="p-6 text-center text-sm text-slate-400">No orders match the current filters.</div>
            )}
          </div>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand-600" />
            <h2 className="font-extrabold text-slate-900">
              Filtered Orders Preview ({orders.length} total)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Showing up to 50 recent rows. Excel &amp; CSV exports include all {orders.length} matching records.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[850px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500 font-bold">
                <th className="p-4">Order ID</th>
                <th className="p-4">Date</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Status</th>
                <th className="p-4">Payment</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-brand-600" />
                    Loading report data...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    <ShoppingBag className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No orders matched your report criteria.
                  </td>
                </tr>
              ) : (
                orders.slice(0, 50).map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/60">
                    <td className="p-4 font-bold text-slate-900">#OD-{ord.id}</td>
                    <td className="p-4 text-slate-600 text-xs">
                      {new Date(ord.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="p-4">
                      <p className="font-semibold text-slate-800">{ord.user?.name || 'Guest'}</p>
                      <p className="text-xs text-slate-500">{ord.user?.phone || ''}</p>
                    </td>
                    <td className="p-4">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200">
                        {ord.normalizedStatus || ord.status}
                      </span>
                    </td>
                    <td className="p-4 text-xs font-semibold text-slate-700">
                      {ord.paymentMethod} ({ord.paymentStatus})
                    </td>
                    <td className="p-4 font-bold text-slate-900">
                      ₹{formatCurrency(Number(ord.finalAmount || 0))}
                    </td>
                    <td className="p-4 text-xs text-slate-600 max-w-[220px] truncate" title={ord.remarks || ''}>
                      {ord.remarks || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
