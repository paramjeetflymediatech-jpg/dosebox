'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Globe,
  Users,
  MousePointerClick,
  Eye,
  Monitor,
  Smartphone,
  Tablet,
  Calendar,
  RefreshCw,
  Loader2,
  ExternalLink,
  UserCheck,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  BarChart,
  Bar,
} from 'recharts';
import api from '@/lib/api';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows } from '@/lib/exportUtils';
import toast from 'react-hot-toast';
import type { VisitorAnalyticsResult } from '@/lib/visitorAnalytics';

const DEVICE_COLORS = ['#0d9488', '#6366f1', '#f59e0b', '#64748b'];

export default function AdminVisitorAnalyticsPage() {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all' | 'custom'>('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deviceType, setDeviceType] = useState('all');
  const [pathFilter, setPathFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<VisitorAnalyticsResult | null>(null);
  const [appliedDates, setAppliedDates] = useState({ startDate: '', endDate: '' });

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (range !== 'custom') {
        params.set('range', range);
      } else {
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
      }
      if (deviceType !== 'all') params.set('deviceType', deviceType);
      if (pathFilter.trim()) params.set('path', pathFilter.trim());

      const res = await api.get(`/admin/analytics/visitors?${params.toString()}`);
      if (res.data?.success) {
        setAnalytics(res.data.data);
        setAppliedDates({
          startDate: res.data.data?.filters?.startDate || '',
          endDate: res.data.data?.filters?.endDate || '',
        });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load website visitor analytics');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, deviceType, pathFilter]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExport = (fmt: ExportFormat) => {
    if (!analytics) return;
    const rows = analytics.timeline.map((t) => ({
      'Date / Period': t.bucketKey,
      'Label': t.label,
      'Unique Visitors': t.uniqueVisitors,
      'Website Visits': t.websiteVisits,
      'Total Page Views': t.pageViews,
    }));
    if (rows.length === 0) {
      toast.error('No visitor data in the selected date range.');
      return;
    }
    exportRows(rows, `dosebox_visitor_analytics_${range}`, fmt, 'Visitor Traffic');
  };

  const getDeviceIcon = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('mobile')) return <Smartphone className="w-4 h-4 text-indigo-600" />;
    if (n.includes('tablet')) return <Tablet className="w-4 h-4 text-amber-600" />;
    return <Monitor className="w-4 h-4 text-brand-600" />;
  };

  const summary = analytics?.summary;

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
            <Globe className="w-8 h-8 text-brand-600" /> Website Visitor Tracking &amp; Analytics
          </h1>
          <p className="text-slate-500 mt-1 text-sm sm:text-base">
            Monitor total visitors, unique visitors, website visits, top pages, and engagement over selected date ranges.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-bold text-slate-700 shadow-sm"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          <ExportButtons
            disabled={!analytics || analytics.timeline.length === 0}
            onExport={handleExport}
          />
        </div>
      </div>

      {/* Date Range & Filter Controls */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mr-1">
              <Calendar className="w-3.5 h-3.5 text-brand-600" /> Time Period:
            </span>
            {([
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom Range' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  range === opt.id
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {appliedDates.startDate && (
            <span className="text-xs font-semibold text-slate-500">
              Showing: <strong>{appliedDates.startDate}</strong> to{' '}
              <strong>{appliedDates.endDate || 'Present'}</strong>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {range === 'custom' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-slate-50"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Device Type</label>
            <select
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-slate-50"
            >
              <option value="all">All Devices</option>
              <option value="Desktop">Desktop</option>
              <option value="Mobile">Mobile</option>
              <option value="Tablet">Tablet</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Filter by Page Path</label>
            <input
              type="text"
              placeholder="e.g. /medicines, /cart"
              value={pathFilter}
              onChange={(e) => setPathFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-slate-50"
            />
          </div>
        </div>
      </div>

      {loading && !analytics ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
        </div>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
                <span>Unique Visitors</span>
                <Users className="w-4 h-4 text-brand-600" />
              </div>
              <p className="text-3xl font-black text-slate-900 mt-1.5">
                {(summary?.uniqueVisitors || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Distinct visitor browsers</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
                <span>Website Visits</span>
                <MousePointerClick className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-3xl font-black text-indigo-600 mt-1.5">
                {(summary?.websiteVisits || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Active browsing sessions</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
                <span>Total Traffic / Views</span>
                <Eye className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-3xl font-black text-emerald-600 mt-1.5">
                {(summary?.totalVisitors || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Avg <strong>{summary?.avgPagesPerVisit || 0}</strong> pages / visit
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
                <span>Registered Users</span>
                <UserCheck className="w-4 h-4 text-teal-600" />
              </div>
              <p className="text-3xl font-black text-teal-700 mt-1.5">
                {(summary?.loggedInVisitors || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Signed-in customer accounts</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
                <span>Guest Visitors</span>
                <Globe className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-3xl font-black text-amber-600 mt-1.5">
                {(summary?.guestVisitors || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Anonymous storefront visitors</p>
            </div>
          </div>

          {/* Visitor Activity Over Time Chart + Devices */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="mb-4">
                <h2 className="font-extrabold text-slate-900 text-lg">
                  Visitor Activity Over Time
                </h2>
                <p className="text-xs text-slate-500">
                  Unique visitors, website visits, and total page views for the selected period.
                </p>
              </div>
              <div className="h-[320px] w-full">
                {(analytics?.timeline || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-400">
                    No visitor traffic recorded in this date range yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={analytics?.timeline || []}
                      margin={{ top: 10, right: 15, left: -15, bottom: 10 }}
                    >
                      <defs>
                        <linearGradient id="visViews" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0d9488" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#0d9488" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="visUnique" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="pageViews"
                        name="Total Views"
                        stroke="#0d9488"
                        strokeWidth={2.5}
                        fill="url(#visViews)"
                      />
                      <Area
                        type="monotone"
                        dataKey="websiteVisits"
                        name="Website Visits"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        fillOpacity={0}
                      />
                      <Area
                        type="monotone"
                        dataKey="uniqueVisitors"
                        name="Unique Visitors"
                        stroke="#6366f1"
                        strokeWidth={2.5}
                        fill="url(#visUnique)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Device Breakdown */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col">
              <div className="mb-3">
                <h2 className="font-extrabold text-slate-900 text-lg">Device Breakdown</h2>
                <p className="text-xs text-slate-500">Traffic distribution by visitor device.</p>
              </div>
              <div className="h-[230px] w-full">
                {(analytics?.devices || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-400">
                    No device data available.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics?.devices || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {(analytics?.devices || []).map((_entry, idx) => (
                          <Cell key={idx} fill={DEVICE_COLORS[idx % DEVICE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="mt-2 space-y-2 border-t border-slate-100 pt-3">
                {(analytics?.devices || []).map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-bold text-slate-700">
                      {getDeviceIcon(d.name)} {d.name}
                    </span>
                    <span className="text-slate-500 font-semibold">
                      {d.uniqueVisitors} unique • {d.value} views
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top Pages & Referrers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 bg-slate-50/60">
                <h2 className="font-extrabold text-slate-900">Most Visited Pages</h2>
                <p className="text-xs text-slate-500 mt-0.5">Pages driving the highest storefront traffic.</p>
              </div>
              <div className="divide-y divide-slate-100">
                {(analytics?.topPages || []).map((p) => (
                  <div key={p.path} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-slate-800 truncate font-mono text-xs">{p.path}</span>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      <span className="text-slate-500">{p.uniqueVisitors} visitors</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 font-bold border border-brand-200">
                        {p.views} views
                      </span>
                    </div>
                  </div>
                ))}
                {(analytics?.topPages || []).length === 0 && (
                  <div className="p-6 text-center text-sm text-slate-400">No page views recorded yet.</div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 bg-slate-50/60">
                <h2 className="font-extrabold text-slate-900">Traffic Sources / Referrers</h2>
                <p className="text-xs text-slate-500 mt-0.5">Where website visits originated from.</p>
              </div>
              <div className="p-5 h-[260px]">
                {(analytics?.topReferrers || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-400">
                    No referrer data recorded yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics?.topReferrers || []}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                    >
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis
                        type="category"
                        dataKey="source"
                        width={130}
                        tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                      />
                      <Tooltip />
                      <Bar dataKey="visits" name="Visits" fill="#0d9488" radius={[0, 6, 6, 0]} maxBarSize={24} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Recent Visitor Activity Feed */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
              <div>
                <h2 className="font-extrabold text-slate-900">Recent Visitor Activity</h2>
                <p className="text-xs text-slate-500 mt-0.5">Latest 50 tracked storefront page hits.</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500 font-bold">
                    <th className="p-4">Visitor</th>
                    <th className="p-4">Visited Path</th>
                    <th className="p-4">Device</th>
                    <th className="p-4">Source</th>
                    <th className="p-4">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {(analytics?.recentVisits || []).map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/60">
                      <td className="p-4">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            v.isRegisteredUser
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {v.visitorLabel}
                        </span>
                      </td>
                      <td className="p-4 font-mono text-xs text-slate-800 flex items-center gap-1.5">
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[260px]">{v.path}</span>
                      </td>
                      <td className="p-4 text-xs font-semibold text-slate-600">{v.deviceType}</td>
                      <td className="p-4 text-xs text-slate-500">{v.referrer}</td>
                      <td className="p-4 text-xs text-slate-500">
                        {new Date(v.createdAt).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                  {(analytics?.recentVisits || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        No recent storefront visits in this date range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
