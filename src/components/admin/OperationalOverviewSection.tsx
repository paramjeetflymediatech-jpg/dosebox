'use client';

import React from 'react';
import Link from 'next/link';
import {
  Clock,
  Timer,
  AlertTriangle,
  Truck,
  CheckCircle2,
  Activity,
  ArrowRight,
  Layers,
  Globe,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

export interface OperationalMetricsData {
  activePendingOrdersCount: number;
  deliveredOrdersCount: number;
  cancelledOrdersCount: number;
  avgProcessingMs: number | null;
  avgProcessingLabel: string;
  avgDispatchToDeliveryMs: number | null;
  avgDispatchToDeliveryLabel: string;
  avgTotalLifecycleMs: number | null;
  avgTotalLifecycleLabel: string;
  longestPendingOrder: {
    orderId: number;
    customerName: string;
    status: string;
    department: string;
    currentWaitLabel: string;
    openAgeLabel: string;
  } | null;
  delayedSummary: {
    totalDelayedOrders: number;
    activeDelayedOrders: number;
    rxDelays: number;
    packagingDelays: number;
    dispatchDelays: number;
  };
  departmentActivities: Array<{
    key: string;
    department: string;
    stagesCovered: string;
    pendingTasks: number;
    completedTasks: number;
    avgTimeMs: number | null;
    avgTimeLabel: string;
    oldestPendingMs: number | null;
    oldestPendingLabel: string;
    delayedTasks: number;
    totalHistoricalDelays?: number;
    extraPendingNote?: string;
  }>;
  stageAveragesChart: Array<{
    step: string;
    department: string;
    avgMinutes: number;
    avgLabel: string;
    pendingCount: number;
    delayedCount: number;
  }>;
  attentionOrders: Array<{
    orderId: number;
    customerName: string;
    status: string;
    department: string;
    currentWaitMs: number;
    currentWaitLabel: string;
    openAgeMs: number;
    openAgeLabel: string;
    totalProcessingLabel: string;
    dispatchToDeliveryLabel: string;
    hasAnyDelay: boolean;
    delayReasons: string[];
  }>;
}

export interface VisitorSummaryData {
  uniqueVisitors: number;
  websiteVisits: number;
  totalPageViews: number;
  todayUniqueVisitors: number;
  last7DaysUniqueVisitors: number;
}

export default function OperationalOverviewSection({
  metrics,
  visitorSummary,
}: {
  metrics: OperationalMetricsData | null;
  visitorSummary?: VisitorSummaryData | null;
}) {
  if (!metrics) return null;

  return (
    <div className="space-y-6 pt-2">
      {visitorSummary && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                <Globe className="w-5 h-5 text-brand-600" /> Website Visitor &amp; Traffic Snapshot
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live storefront visitors, unique sessions, and page traffic summary.
              </p>
            </div>
            <Link
              href="/dashboard/admin/analytics"
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white self-start sm:self-auto"
            >
              Open Visitor Analytics <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[11px] font-bold uppercase text-slate-400">Unique Visitors</p>
              <p className="text-xl font-black text-slate-900 mt-0.5">{visitorSummary.uniqueVisitors.toLocaleString()}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[11px] font-bold uppercase text-slate-400">Website Visits</p>
              <p className="text-xl font-black text-brand-600 mt-0.5">{visitorSummary.websiteVisits.toLocaleString()}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[11px] font-bold uppercase text-slate-400">Total Page Views</p>
              <p className="text-xl font-black text-indigo-600 mt-0.5">{visitorSummary.totalPageViews.toLocaleString()}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[11px] font-bold uppercase text-slate-400">Today Visitors</p>
              <p className="text-xl font-black text-emerald-600 mt-0.5">{visitorSummary.todayUniqueVisitors.toLocaleString()}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 col-span-2 sm:col-span-1">
              <p className="text-[11px] font-bold uppercase text-slate-400">Last 7 Days</p>
              <p className="text-xl font-black text-slate-800 mt-0.5">{visitorSummary.last7DaysUniqueVisitors.toLocaleString()}</p>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-brand-600" /> Department Activity &amp; Processing Timelines
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Live department queues, average stage processing times, delivery transit durations, and SLA delay tracking.
          </p>
        </div>
        <Link
          href="/dashboard/admin/orders"
          className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100 self-start sm:self-auto"
        >
          Inspect Order Timelines <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* 4 Processing & SLA Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Avg Processing Time
            </span>
            <Timer className="w-4 h-4 text-brand-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{metrics.avgProcessingLabel}</p>
          <p className="text-xs text-slate-500 mt-1">
            Order Placed → Dispatched (End-to-End Avg: <strong>{metrics.avgTotalLifecycleLabel}</strong>)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Avg Dispatch → Delivery
            </span>
            <Truck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-indigo-700">{metrics.avgDispatchToDeliveryLabel}</p>
          <p className="text-xs text-slate-500 mt-1">
            Across <strong>{metrics.deliveredOrdersCount}</strong> delivered order(s)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Longest Pending Order
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          {metrics.longestPendingOrder ? (
            <>
              <p className="text-2xl font-black text-amber-700">
                {metrics.longestPendingOrder.openAgeLabel}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                #OD-{metrics.longestPendingOrder.orderId} in{' '}
                <strong>{metrics.longestPendingOrder.status}</strong> (wait{' '}
                {metrics.longestPendingOrder.currentWaitLabel})
              </p>
            </>
          ) : (
            <>
              <p className="text-2xl font-black text-emerald-600">None</p>
              <p className="text-xs text-slate-500 mt-1">No active pending orders right now</p>
            </>
          )}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              SLA Delays Detected
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-600">
            {metrics.delayedSummary.activeDelayedOrders} Active
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
              Rx: {metrics.delayedSummary.rxDelays}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
              Pkg: {metrics.delayedSummary.packagingDelays}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
              Dispatch: {metrics.delayedSummary.dispatchDelays}
            </span>
          </div>
        </div>
      </div>

      {/* Department Activity Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
          <div>
            <h3 className="font-extrabold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-brand-600" /> All Department Activities &amp; Pending Tasks
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Breakdown of pending work, completed orders, average processing time, and SLA delays by team.
            </p>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
            {metrics.activePendingOrdersCount} Active In-Flight Orders
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500 font-bold">
                <th className="p-4">Department</th>
                <th className="p-4 text-center">Pending Tasks</th>
                <th className="p-4 text-center">Completed</th>
                <th className="p-4 text-center">Avg Stage Time</th>
                <th className="p-4 text-center">Oldest Pending</th>
                <th className="p-4 text-center">Delayed Tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {metrics.departmentActivities.map((dept) => (
                <tr key={dept.key} className="hover:bg-slate-50/60">
                  <td className="p-4">
                    <p className="font-bold text-slate-900">{dept.department}</p>
                    <p className="text-xs text-slate-500">{dept.stagesCovered}</p>
                    {dept.extraPendingNote && (
                      <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                        {dept.extraPendingNote}
                      </span>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold ${
                        dept.pendingTasks > 0
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-slate-50 text-slate-500 border border-slate-200'
                      }`}
                    >
                      {dept.pendingTasks} Pending
                    </span>
                  </td>
                  <td className="p-4 text-center font-bold text-emerald-700">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {dept.completedTasks}
                    </span>
                  </td>
                  <td className="p-4 text-center font-bold text-slate-800">{dept.avgTimeLabel}</td>
                  <td className="p-4 text-center font-semibold text-slate-700">
                    {dept.oldestPendingLabel}
                  </td>
                  <td className="p-4 text-center">
                    {dept.delayedTasks > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3 h-3" /> {dept.delayedTasks} Delayed
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600">On SLA</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stage Averages Chart + Active Bottlenecks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="mb-4">
            <h3 className="font-extrabold text-slate-900">Average Processing Time by Stage (Minutes)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare how long orders spend in each workflow stage to spot bottlenecks.
            </p>
          </div>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.stageAveragesChart}
                margin={{ top: 10, right: 10, left: -15, bottom: 45 }}
              >
                <XAxis
                  dataKey="step"
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  tick={{ fill: '#475569', fontSize: 10, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val: any, _name: any, props: any) => [
                    `${val} min (${props?.payload?.avgLabel || ''})`,
                    'Avg Time',
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                />
                <Bar dataKey="avgMinutes" fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-extrabold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> Orders Requiring Attention &amp; Delays
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Orders flagged for Prescription Review, Packaging, or Dispatch delays, or longest open wait time.
            </p>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[300px]">
            {metrics.attentionOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No pending or delayed orders detected.
              </div>
            ) : (
              metrics.attentionOrders.map((item) => (
                <div key={item.orderId} className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/60">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-900 text-sm">#OD-{item.orderId}</span>
                      <span className="text-xs font-semibold text-slate-600">{item.customerName}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Stage wait: <strong>{item.currentWaitLabel}</strong> • Open age:{' '}
                      <strong>{item.openAgeLabel}</strong>
                    </p>
                    {item.delayReasons.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {item.delayReasons.map((reason, rIdx) => (
                          <span
                            key={rIdx}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200"
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <Link
                    href="/dashboard/admin/orders"
                    className="text-xs font-bold text-brand-600 hover:text-brand-700 shrink-0"
                  >
                    Open →
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
