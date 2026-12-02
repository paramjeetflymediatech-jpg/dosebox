'use client';

import { formatCurrency } from '@/lib/utils';
import React, { useState, useEffect } from 'react';
import { 
  DollarSign, ShoppingBag, Users, AlertTriangle, Download, Activity, FileText, Pill, Wand2, Printer
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api from '../../../lib/api';
import Link from 'next/link';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, downloadServerReport } from '@/lib/exportUtils';
import {
  isInvoiceReadyForPrint,
  downloadOrderInvoicePdf,
  printOrderInvoicePdf,
} from '@/lib/invoiceActions';
import { normalizeOrderStatus } from '@/lib/orderWorkflow';
import OperationalOverviewSection, { OperationalMetricsData, VisitorSummaryData } from '@/components/admin/OperationalOverviewSection';
import toast from 'react-hot-toast';

// Dynamically render charts to prevent SSR hydration errors
import { 
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell, Legend
} from 'recharts';

interface KPI {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  activeUsers: number;
  totalTokens: number;
  prescriptionRequests: number;
  inventoryAlerts: number;
}

export default function DashboardController() {
  const {
    user,
    isAdmin,
    isSuperAdmin,
    isMainAdmin,
    isLeadership,
    isMedico,
    isStockist,
    isPackagingTeam,
    isDispatchTeam,
    isStaff,
    canonicalRole,
  } = useAuth();

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  if (isSuperAdmin || isMainAdmin || isAdmin) {
    return <AdminDashboard user={user} />;
  }

  if (isLeadership) {
    return <LeadershipDashboard user={user} />;
  }

  if (isMedico) {
    return <DepartmentTeamDashboard user={user} teamTitle="Prescription Review Team" showPrescriptions />;
  }

  if (isStockist) {
    return <DepartmentTeamDashboard user={user} teamTitle="Stockist & Inventory Team" />;
  }

  if (isPackagingTeam) {
    return <DepartmentTeamDashboard user={user} teamTitle="Packaging Team" />;
  }

  if (isDispatchTeam) {
    return <DepartmentTeamDashboard user={user} teamTitle="Dispatch Team" />;
  }

  if (isStaff) {
    return <DepartmentTeamDashboard user={user} teamTitle={canonicalRole} />;
  }

  return <div>Unauthorized Role</div>;
}

function DepartmentTeamDashboard({
  user,
  teamTitle,
  showPrescriptions = false,
}: {
  user: any;
  teamTitle: string;
  showPrescriptions?: boolean;
}) {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/orders?limit=200')
      .then((res) => {
        if (res.data?.success) setOrders(res.data.data || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-120px)] items-center justify-center">
        <div className="w-10 h-10 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  const statusCounts: Record<string, number> = {};
  orders.forEach((o) => {
    const s = o.status || 'Unknown';
    statusCounts[s] = (statusCounts[s] || 0) + 1;
  });

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200 mb-2">
            Department Workspace
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{teamTitle}</h1>
          <p className="text-slate-500 text-sm mt-1">
            Welcome, <strong>{user?.name}</strong>. You are viewing tasks assigned specifically to your department.
          </p>
        </div>
        <div className="flex gap-3 flex-wrap items-center">
          <Link
            href="/dashboard/admin/orders"
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm shadow-sm transition-colors flex items-center gap-2"
          >
            <ShoppingBag className="w-4 h-4" /> Open Department Order Queue
          </Link>
          <Link
            href="/dashboard/admin/reports"
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm shadow-sm transition-colors flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-brand-600" /> Reports Center
          </Link>
          {showPrescriptions && (
            <Link
              href="/dashboard/admin/prescriptions"
              className="px-5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm shadow-sm transition-colors flex items-center gap-2"
            >
              <FileText className="w-4 h-4" /> Review Prescriptions
            </Link>
          )}
          <ExportButtons
            onExport={async (fmt: ExportFormat) => {
              try {
                await downloadServerReport(
                  `/admin/orders/export?format=${fmt}`,
                  `dosebox_department_orders.${fmt}`
                );
                toast.success(`Downloaded ${fmt.toUpperCase()} report`);
              } catch {
                toast.error('Failed to download report');
              }
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Assigned Orders</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{orders.length}</p>
        </div>
        {Object.entries(statusCounts).map(([status, count]) => (
          <div key={status} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <p className="text-xs font-bold uppercase text-slate-400">{status}</p>
            <p className="text-3xl font-black text-brand-600 mt-1">{count}</p>
          </div>
        ))}
      </div>

      {(() => {
        const printableOrders = orders.filter((o) => isInvoiceReadyForPrint(o.status));
        if (printableOrders.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
              <div>
                <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
                  <Printer className="w-5 h-5 text-emerald-600" />
                  Packed &amp; Ready-for-Dispatch Invoices ({printableOrders.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Print or download the order-linked invoice directly to attach to each packed parcel.
                </p>
              </div>
              <Link
                href="/dashboard/admin/orders"
                className="text-xs font-bold text-brand-600 hover:text-brand-700"
              >
                Manage All in Orders Queue →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[750px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500 font-bold">
                    <th className="p-4">Order ID</th>
                    <th className="p-4">Customer &amp; Destination</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Amount</th>
                    <th className="p-4 text-right">Invoice Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {printableOrders.slice(0, 25).map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/60">
                      <td className="p-4 font-extrabold text-slate-900">#OD-{ord.id}</td>
                      <td className="p-4">
                        <p className="font-bold text-slate-800">{ord.user?.name || 'Guest'}</p>
                        <p className="text-xs text-slate-500">
                          {ord.shippingAddress
                            ? `${ord.shippingAddress.city || ''}${ord.shippingAddress.zipCode ? ` - ${ord.shippingAddress.zipCode}` : ''}`
                            : ord.user?.phone || ''}
                        </p>
                      </td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {normalizeOrderStatus(ord.status)}
                        </span>
                      </td>
                      <td className="p-4 font-bold text-slate-900">
                        ₹{formatCurrency(Number(ord.finalAmount || 0))}
                      </td>
                      <td className="p-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => printOrderInvoicePdf(ord.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
                          >
                            <Printer className="w-3.5 h-3.5" /> Print Invoice
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadOrderInvoicePdf(ord.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-xs"
                          >
                            <Download className="w-3.5 h-3.5 text-brand-600" /> Download PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function MedicoDashboard({ user }: any) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const res = await api.get('/admin/dashboard');
        setStats(res.data.data.medicoStats);
      } catch (err) {
        console.error('Failed to load medico stats', err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-64px)] items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin"></div>
          <p className="text-slate-400 text-sm font-semibold">Loading Medical Portal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-slate-900 to-slate-600 tracking-tight">Medical Portal</h1>
          <p className="text-slate-500 mt-2 font-medium text-lg">Welcome back, Dr. {user?.name}</p>
        </div>
        <div className="flex gap-3 mt-4 md:mt-0">
          <Link 
            href="/dashboard/admin/generate-ai-bulk"
            className="px-6 py-2.5 bg-gradient-to-r from-brand-600 to-brand-500 text-white rounded-xl shadow-lg shadow-brand-200 hover:shadow-brand-300 hover:-translate-y-0.5 transition-all font-semibold flex items-center gap-2"
          >
            <Wand2 className="w-4 h-4" /> AI Bulk Generation
          </Link>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Link href="/dashboard/admin/prescriptions" className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-brand-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-brand-100 to-brand-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <FileText className="w-7 h-7 text-brand-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Pending Prescriptions</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{stats?.pendingPrescriptions || 0}</h3>
          </div>
        </Link>
        
        <Link href="/dashboard/admin/medicines" className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-amber-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-amber-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-amber-100 to-amber-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <Pill className="w-7 h-7 text-amber-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Draft Content</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{stats?.draftMedicines || 0}</h3>
          </div>
        </Link>
        
        <Link href="/dashboard/admin/medicines" className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-indigo-100 to-indigo-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <Activity className="w-7 h-7 text-indigo-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">In Review</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{stats?.reviewMedicines || 0}</h3>
          </div>
        </Link>
        
        <Link href="/dashboard/admin/medicines" className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-rose-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-rose-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-rose-100 to-rose-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <AlertTriangle className="w-7 h-7 text-rose-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Low Stock</p>
            <h3 className="text-3xl font-black text-rose-600 tracking-tight">{stats?.lowStockMedicines || 0}</h3>
          </div>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 relative z-10">
        
        {/* Prescription Status Chart */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-brand-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-brand-100 text-brand-600 rounded-xl shadow-inner">
                  <FileText className="w-5 h-5"/>
                </div>
                Prescription Reviews
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Current state of prescription approvals</p>
            </div>
          </div>
          <div className="h-[350px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats?.prescriptionChart || []}
                  cx="50%"
                  cy="50%"
                  innerRadius={90}
                  outerRadius={130}
                  paddingAngle={6}
                  dataKey="value"
                  stroke="none"
                  cornerRadius={8}
                >
                  {(stats?.prescriptionChart || []).map((entry: any, index: number) => {
                    const colors = ['#f59e0b', '#10b981', '#f43f5e', '#6366f1'];
                    return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} className="hover:opacity-80 transition-opacity cursor-pointer" />;
                  })}
                </Pie>
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                />
                <Legend 
                  verticalAlign="bottom" 
                  height={50} 
                  iconType="circle" 
                  wrapperStyle={{ paddingTop: '20px', fontWeight: 600, color: '#475569' }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Catalog Content Status Chart */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-xl shadow-inner">
                  <Pill className="w-5 h-5"/>
                </div>
               Medicines Catalog Content Status
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Distribution of medical content states</p>
            </div>
          </div>
          <div className="h-[350px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats?.catalogChart || []}
                  cx="50%"
                  cy="50%"
                  innerRadius={90}
                  outerRadius={130}
                  paddingAngle={6}
                  dataKey="value"
                  stroke="none"
                  cornerRadius={8}
                >
                  {(stats?.catalogChart || []).map((entry: any, index: number) => {
                    const colors = ['#10b981', '#6366f1', '#475569', '#f43f5e'];
                    return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} className="hover:opacity-80 transition-opacity cursor-pointer" />;
                  })}
                </Pie>
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                />
                <Legend 
                  verticalAlign="bottom" 
                  height={50} 
                  iconType="circle" 
                  wrapperStyle={{ paddingTop: '20px', fontWeight: 600, color: '#475569' }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>
    </div>
  );
}

function LeadershipDashboard({ user }: any) {
  const [kpis, setKpis] = useState<KPI | null>(null);
  const [revenueChart, setRevenueChart] = useState<any[]>([]);
  const [growthChart, setGrowthChart] = useState<any[]>([]);
  const [orderHealthChart, setOrderHealthChart] = useState<any[]>([]);
  const [operationalMetrics, setOperationalMetrics] = useState<OperationalMetricsData | null>(null);
  const [visitorSummary, setVisitorSummary] = useState<VisitorSummaryData | null>(null);
  const [inventoryAlertItems, setInventoryAlertItems] = useState<any[]>([]);
  const [inventoryAlertSummary, setInventoryAlertSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAdminData = async () => {
      setLoading(true);
      try {
        const statsRes = await api.get('/admin/dashboard');
        const statsData = statsRes.data.data;
        setKpis(statsData.kpis);
        setRevenueChart(statsData.charts.revenueChart);
        setGrowthChart(statsData.charts.customerGrowthChart);
        setOrderHealthChart(statsData.charts.orderHealthChart || []);
        setOperationalMetrics(statsData.operationalMetrics || null);
        setVisitorSummary(statsData.visitorSummary || null);
        setInventoryAlertItems(statsData.inventoryAlertItems || []);
        setInventoryAlertSummary(statsData.inventoryAlertSummary || null);
      } catch (err) {
        console.error('Failed to load leadership stats', err);
      } finally {
        setLoading(false);
      }
    };
    loadAdminData();
  }, []);

  const handleExport = async (format: ExportFormat = 'xlsx') => {
    try {
      await downloadServerReport(
        `/admin/orders/export?format=${format}`,
        `dosebox_business_report.${format}`
      );
      toast.success(`Downloaded ${format.toUpperCase()} report`);
    } catch (err) {
      console.error('Export failed', err);
      toast.error('Export failed');
    }
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-64px)] items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
          <p className="text-slate-400 text-sm font-semibold">Loading Business Insights...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-900 to-indigo-600 tracking-tight">
            Business Intelligence
          </h1>
          <p className="text-slate-500 mt-2 font-medium text-lg">Executive Summary for {user?.name}</p>
        </div>
        <div className="flex gap-3 mt-4 md:mt-0 flex-wrap items-center">
          <Link
            href="/dashboard/admin/reports"
            className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl shadow-sm hover:bg-slate-50 font-bold text-sm flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-indigo-600" /> Department Reports
          </Link>
          <ExportButtons onExport={handleExport} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white/80 backdrop-blur-xl p-8 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-16 h-16 bg-gradient-to-br from-emerald-100 to-emerald-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <DollarSign className="w-8 h-8 text-emerald-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Gross Revenue</p>
            <h3 className="text-4xl font-black text-slate-800 tracking-tight">₹{formatCurrency(kpis?.totalRevenue || 0)}</h3>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-xl p-8 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-blue-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-16 h-16 bg-gradient-to-br from-blue-100 to-blue-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <ShoppingBag className="w-8 h-8 text-blue-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Total Orders Processed</p>
            <h3 className="text-4xl font-black text-slate-800 tracking-tight">{kpis?.totalOrders.toLocaleString()}</h3>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-xl p-8 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-purple-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-purple-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-16 h-16 bg-gradient-to-br from-purple-100 to-purple-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <Users className="w-8 h-8 text-purple-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Active Customers</p>
            <h3 className="text-4xl font-black text-slate-800 tracking-tight">{kpis?.totalCustomers.toLocaleString()}</h3>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 relative z-10">
        
        {/* Revenue Trend - Redesigned */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 text-emerald-600 rounded-xl shadow-inner">
                  <DollarSign className="w-5 h-5"/>
                </div>
                Revenue Growth
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Year-to-date performance</p>
            </div>
          </div>
          <div className="h-[400px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueChart} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <defs>
                  <linearGradient id="colorRevLead" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} dy={15} interval={0} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} tickFormatter={(value) => `₹${value/1000}k`} />
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                  cursor={{stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4'}}
                />
                <Area type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={4} fillOpacity={1} fill="url(#colorRevLead)" activeDot={{ r: 6, strokeWidth: 0, fill: '#10b981' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Order Health Status - Redesigned */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-xl shadow-inner">
                  <Activity className="w-5 h-5"/>
                </div>
                Order Fulfillment Health
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Breakdown of operational efficiency</p>
            </div>
          </div>
          <div className="h-[400px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={orderHealthChart}
                  cx="50%"
                  cy="50%"
                  innerRadius={110}
                  outerRadius={150}
                  paddingAngle={6}
                  dataKey="value"
                  stroke="none"
                  cornerRadius={8}
                >
                  {orderHealthChart.map((entry, index) => {
                    const colors = ['#10b981', '#f59e0b', '#f43f5e', '#6366f1', '#0ea5e9'];
                    return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} className="hover:opacity-80 transition-opacity cursor-pointer" />;
                  })}
                </Pie>
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                />
                <Legend 
                  verticalAlign="bottom" 
                  height={50} 
                  iconType="circle" 
                  wrapperStyle={{ paddingTop: '20px', fontWeight: 600, color: '#475569' }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      <InventoryAlertsPanel items={inventoryAlertItems} summary={inventoryAlertSummary} />

      <OperationalOverviewSection metrics={operationalMetrics} visitorSummary={visitorSummary} />
    </div>
  );
}

function InventoryAlertsPanel({ items, summary }: { items: any[]; summary: any }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="bg-white rounded-3xl border border-rose-200 shadow-sm overflow-hidden relative z-10">
      <div className="p-5 sm:p-6 border-b border-rose-100 bg-rose-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-rose-950 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
            Inventory Alerts — Stocking Out &amp; Nearing Outage ({items.length})
          </h3>
          <p className="text-xs text-rose-800 mt-0.5">
            Out of Stock: <b>{summary?.outOfStockCount || 0}</b> • Nearing Outage: <b>{summary?.nearingOutageCount || 0}</b> • Suggested Restock: <b>{summary?.totalRecommendedUnits || 0} units</b>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadServerReport('/admin/stocks/export?format=xlsx&scope=nearing_outage', `dosebox_nearing_outage_${new Date().toISOString().split('T')[0]}.xlsx`).catch(() => toast.error('Download failed'))}
            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Nearing Outage (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => downloadServerReport('/admin/stocks/export?format=xlsx&scope=restock', `dosebox_what_to_stock_up_${new Date().toISOString().split('T')[0]}.xlsx`).catch(() => toast.error('Download failed'))}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Stock-Up Report (.xlsx)
          </button>
          <Link
            href="/dashboard/admin/medicines?stockFilter=low_or_out"
            className="px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-800 hover:bg-rose-50 text-xs font-bold"
          >
            View All Alerts
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase text-slate-500 font-bold">
              <th className="p-3.5">Medicine</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Current Stock</th>
              <th className="p-3.5">Min Threshold</th>
              <th className="p-3.5">Suggested Order</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
            {items.slice(0, 10).map((item) => (
              <tr key={item.medicineId} className="hover:bg-rose-50/30">
                <td className="p-3.5">
                  <p className="font-bold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">{item.genericName}</p>
                </td>
                <td className="p-3.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      item.stockStatus === 'NEARING OUTAGE'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {item.stockStatus}
                  </span>
                </td>
                <td className="p-3.5 font-black text-rose-700">{item.currentStock}</td>
                <td className="p-3.5 text-slate-600">{item.minThreshold}</td>
                <td className="p-3.5 font-bold text-emerald-700">+{item.recommendedOrderQty}</td>
                <td className="p-3.5 text-right">
                  <Link
                    href={`/dashboard/admin/medicines/${item.medicineId}`}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    Restock →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminDashboard({ user }: any) {
  const [kpis, setKpis] = useState<KPI | null>(null);
  const [revenueChart, setRevenueChart] = useState<any[]>([]);
  const [growthChart, setGrowthChart] = useState<any[]>([]);
  const [orderHealthChart, setOrderHealthChart] = useState<any[]>([]);
  const [operationalMetrics, setOperationalMetrics] = useState<OperationalMetricsData | null>(null);
  const [visitorSummary, setVisitorSummary] = useState<VisitorSummaryData | null>(null);
  const [inventoryAlertItems, setInventoryAlertItems] = useState<any[]>([]);
  const [inventoryAlertSummary, setInventoryAlertSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAdminData = async () => {
      setLoading(true);
      try {
        const statsRes = await api.get('/admin/dashboard');
        const statsData = statsRes.data.data;
        setKpis(statsData.kpis);
        setRevenueChart(statsData.charts.revenueChart);
        setGrowthChart(statsData.charts.customerGrowthChart);
        setOrderHealthChart(statsData.charts.orderHealthChart || []);
        setOperationalMetrics(statsData.operationalMetrics || null);
        setVisitorSummary(statsData.visitorSummary || null);
        setInventoryAlertItems(statsData.inventoryAlertItems || []);
        setInventoryAlertSummary(statsData.inventoryAlertSummary || null);
      } catch (err) {
        console.error('Failed to load admin stats', err);
      } finally {
        setLoading(false);
      }
    };
    loadAdminData();
  }, []);

  const handleExport = async (format: ExportFormat = 'xlsx') => {
    try {
      await downloadServerReport(
        `/admin/orders/export?format=${format}`,
        `dosebox_orders_report.${format}`
      );
      toast.success(`Downloaded ${format.toUpperCase()} report`);
    } catch (err) {
      console.error('Export failed', err);
      toast.error('Export failed');
    }
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-64px)] items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin"></div>
          <p className="text-slate-400 text-sm font-semibold">Loading Admin Suite...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-slate-900 to-slate-600 tracking-tight">
            System Administration
          </h1>
          <p className="text-slate-500 mt-2 font-medium text-lg">Welcome back, {user?.name}</p>
        </div>
        <div className="flex gap-3 mt-4 md:mt-0 flex-wrap items-center">
          <Link
            href="/dashboard/admin/reports"
            className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl shadow-sm hover:bg-slate-50 font-bold text-sm flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-brand-600" /> Status &amp; Department Reports
          </Link>
          <ExportButtons onExport={handleExport} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <div className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-emerald-100 to-emerald-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <DollarSign className="w-7 h-7 text-emerald-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Total Revenue</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">₹{formatCurrency(kpis?.totalRevenue || 0)}</h3>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-blue-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-blue-100 to-blue-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <ShoppingBag className="w-7 h-7 text-blue-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Total Orders</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{kpis?.totalOrders.toLocaleString()}</h3>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-purple-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-purple-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-purple-100 to-purple-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <Users className="w-7 h-7 text-purple-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Customers</p>
            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{kpis?.totalCustomers.toLocaleString()}</h3>
          </div>
        </div>

        <Link
          href="/dashboard/admin/medicines?stockFilter=low_or_out"
          className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-rose-100 transition-all duration-300 relative overflow-hidden"
          title="View exact medicines that are out of stock or nearing stock outage"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-rose-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-rose-100 to-rose-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <AlertTriangle className="w-7 h-7 text-rose-600 drop-shadow-sm" />
            </div>
            <span className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-200">
              View Details →
            </span>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Inventory Alerts</p>
            <h3 className="text-3xl font-black text-rose-600 tracking-tight">{kpis?.inventoryAlerts} Items</h3>
          </div>
        </Link>

        <div className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl shadow-lg shadow-slate-200/50 border border-white flex flex-col justify-between group hover:-translate-y-1 hover:shadow-xl hover:shadow-amber-100 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-amber-100/50 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex items-center justify-between mb-4 relative z-10">
            <div className="w-14 h-14 bg-gradient-to-br from-amber-100 to-amber-50 rounded-2xl flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform duration-300">
              <DollarSign className="w-7 h-7 text-amber-600 drop-shadow-sm" />
            </div>
          </div>
          <div className="relative z-10">
            <p className="text-sm font-semibold text-slate-500 mb-1 tracking-wide uppercase">Total Tokens</p>
            <h3 className="text-3xl font-black text-amber-600 tracking-tight">{kpis?.totalTokens?.toLocaleString() || '0'}</h3>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 relative z-10">
        
        {/* Revenue Trend - Redesigned */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 text-emerald-600 rounded-xl shadow-inner">
                  <DollarSign className="w-5 h-5"/>
                </div>
                Revenue Trend
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Monthly revenue tracking and forecasting</p>
            </div>
          </div>
          <div className="h-[400px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueChart} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} dy={15} interval={0} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} tickFormatter={(value) => `₹${value/1000}k`} />
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                  cursor={{stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4'}}
                />
                <Area type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={4} fillOpacity={1} fill="url(#colorRev)" activeDot={{ r: 6, strokeWidth: 0, fill: '#10b981' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Customer Growth - Redesigned */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-purple-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-purple-100 text-purple-600 rounded-xl shadow-inner">
                  <Users className="w-5 h-5"/>
                </div>
                Customer Growth
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">New customer acquisitions over time</p>
            </div>
          </div>
          <div className="h-[400px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={growthChart} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <defs>
                  <linearGradient id="colorCust" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={1}/>
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.8}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} dy={15} interval={0} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 13, fontWeight: 500}} />
                <Tooltip 
                  cursor={{fill: '#f8fafc'}}
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                />
                <Bar dataKey="customers" fill="url(#colorCust)" radius={[6, 6, 0, 0]} maxBarSize={60} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Order Health Status - Redesigned */}
        <div className="bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-rose-100/30 rounded-full blur-[80px] -mr-20 -mt-20 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
          <div className="flex justify-between items-end mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                <div className="p-2.5 bg-rose-100 text-rose-600 rounded-xl shadow-inner">
                  <Activity className="w-5 h-5"/>
                </div>
                Order Health Status
              </h3>
              <p className="text-slate-500 font-medium mt-1 ml-12">Distribution of current order statuses</p>
            </div>
          </div>
          <div className="h-[400px] w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={orderHealthChart}
                  cx="50%"
                  cy="50%"
                  innerRadius={110}
                  outerRadius={150}
                  paddingAngle={6}
                  dataKey="value"
                  stroke="none"
                  cornerRadius={8}
                >
                  {orderHealthChart.map((entry, index) => {
                    const colors = ['#10b981', '#f59e0b', '#f43f5e', '#6366f1', '#0ea5e9'];
                    return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} className="hover:opacity-80 transition-opacity cursor-pointer" />;
                  })}
                </Pie>
                <Tooltip 
                  contentStyle={{borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px', fontWeight: 'bold'}}
                />
                <Legend 
                  verticalAlign="bottom" 
                  height={50} 
                  iconType="circle" 
                  wrapperStyle={{ paddingTop: '20px', fontWeight: 600, color: '#475569' }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      <InventoryAlertsPanel items={inventoryAlertItems} summary={inventoryAlertSummary} />

      <OperationalOverviewSection metrics={operationalMetrics} visitorSummary={visitorSummary} />
    </div>
  );
}
