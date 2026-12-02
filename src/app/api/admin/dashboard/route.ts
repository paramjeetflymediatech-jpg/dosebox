export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { Op, col } from 'sequelize';
import { Order, User, Medicine, Category, Inventory, Prescription, Doctor, UserActivity } from '../../../../models';
import { isStaffRole } from '../../../../lib/rbac';
import { ORDER_WORKFLOW_STEPS, OrderWorkflowStep, STEP_METADATA, normalizeOrderStatus } from '../../../../lib/orderWorkflow';
import { ensureOrderWorkflowColumns } from '../../../../lib/orderWorkflowSchema';
import { computeOrderTimingMetrics, formatDuration } from '../../../../lib/orderTimelineMetrics';
import { computeVisitorAnalytics } from '../../../../lib/visitorAnalytics';
import { fetchStockReplenishmentReport } from '../../../../lib/server/stockReportQueries';

export async function GET(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;
    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 403 });
    }
    const permErr = authorizePermission(userAuth, 'dashboard.view');
    if (permErr) return permErr;

    await ensureOrderWorkflowColumns();

    const totalOrders = await Order.count();
    
    const allOrders = await Order.findAll({
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'phone'] }],
      order: [['createdAt', 'DESC']],
    });
    const paidOrders = allOrders.filter((o: any) => o.paymentStatus === 'Paid');
    const totalRevenue = paidOrders.reduce((acc: number, order: any) => acc + Number(order.finalAmount), 0);

    const totalCustomers = await User.count({ where: { roleId: 2 } });
    const totalDoctors = await Doctor.count();
    const activeUsers = await User.count({ where: { status: 'active' } });
    const totalTokensResult = await User.sum('doseboxTokens');
    const totalTokens = totalTokensResult || 0;
    
    const prescriptionRequests = 0;

    const inventoryAlerts = await Medicine.count({
      include: [{
        model: Inventory,
        as: 'inventory',
        where: { medicineId: { [Op.col]: 'Medicine.id' } }
      }],
      where: {
        stock: {
          [Op.lte]: col('inventory.minStockAlertThreshold')
        }
      }
    });

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    const last6Months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1);
      last6Months.push({ monthName: monthNames[d.getMonth()], year: d.getFullYear(), monthNum: d.getMonth() });
    }

    const revenueChart = last6Months.map(m => {
      const monthOrders = paidOrders.filter((o: any) => {
        const od = new Date(o.createdAt);
        return od.getMonth() === m.monthNum && od.getFullYear() === m.year;
      });
      const revenue = monthOrders.reduce((acc: number, o: any) => acc + Number(o.finalAmount), 0);
      return { month: m.monthName, revenue, orders: monthOrders.length };
    });

    const allCustomers = await User.findAll({ where: { roleId: 2 } });
    const customerGrowthChart = last6Months.map(m => {
      const cumulativeCustomers = allCustomers.filter((u: any) => {
        const ud = new Date(u.createdAt);
        return (ud.getFullYear() < m.year) || (ud.getFullYear() === m.year && ud.getMonth() <= m.monthNum);
      });
      return { month: m.monthName, customers: cumulativeCustomers.length };
    });

    const orderStatusCounts: Record<string, number> = {};
    allOrders.forEach((o: any) => {
      const status = o.status || 'Unknown';
      orderStatusCounts[status] = (orderStatusCounts[status] || 0) + 1;
    });

    const orderHealthChart = Object.entries(orderStatusCounts).map(([name, value]) => ({
      name,
      value
    }));

    if (inventoryAlerts > 0) {
      orderHealthChart.push({ name: 'Stock Issues', value: inventoryAlerts });
    }

    const topSellingMedicines = await Medicine.findAll({
      limit: 5,
      order: [['price', 'DESC']],
      attributes: ['id', 'name', 'manufacturer', 'price', 'stock']
    });

    const topCategories = await Category.findAll({
      limit: 3,
      attributes: ['id', 'name', 'slug']
    });

    // --- MEDICO STATS ---
    const allPrescriptions = await Prescription.findAll({ attributes: ['status'] });
    const prescriptionStatusCounts: Record<string, number> = {};
    allPrescriptions.forEach((p: any) => {
      const s = p.status || 'Unknown';
      prescriptionStatusCounts[s] = (prescriptionStatusCounts[s] || 0) + 1;
    });

    const allMedicines = await Medicine.findAll({ attributes: ['contentStatus'] });
    const contentStatusCounts: Record<string, number> = {};
    allMedicines.forEach((m: any) => {
      const s = m.contentStatus || 'Draft';
      contentStatusCounts[s] = (contentStatusCounts[s] || 0) + 1;
    });

    const medicoStats = {
      prescriptionChart: Object.entries(prescriptionStatusCounts).map(([name, value]) => ({ name, value })),
      catalogChart: Object.entries(contentStatusCounts).map(([name, value]) => ({ name, value })),
      totalPrescriptions: allPrescriptions.length,
      pendingPrescriptions: prescriptionStatusCounts['Pending'] || 0,
      draftMedicines: contentStatusCounts['Draft'] || 0,
      reviewMedicines: contentStatusCounts['Review'] || 0,
      lowStockMedicines: inventoryAlerts
    };

    // --- ORDER TIMELINE, PROCESSING TIMES & DEPARTMENT ACTIVITY ANALYTICS ---
    const nowMs = Date.now();
    const timings = allOrders.map((o: any) => ({
      order: o,
      metrics: computeOrderTimingMetrics(o.toJSON ? o.toJSON() : o, nowMs),
    }));

    const processedTimings = timings.filter(
      (t) => !t.metrics.isCancelled && (t.metrics.dispatchedAt || t.metrics.currentStatus === 'Delivered')
    );
    const avgProcessingMs =
      processedTimings.length > 0
        ? Math.round(
            processedTimings.reduce((acc, t) => acc + (t.metrics.totalProcessingMs || 0), 0) /
              processedTimings.length
          )
        : null;

    const deliveredWithTransit = timings.filter(
      (t) => t.metrics.currentStatus === 'Delivered' && t.metrics.dispatchToDeliveryMs !== null
    );
    const avgDispatchToDeliveryMs =
      deliveredWithTransit.length > 0
        ? Math.round(
            deliveredWithTransit.reduce((acc, t) => acc + (t.metrics.dispatchToDeliveryMs || 0), 0) /
              deliveredWithTransit.length
          )
        : null;

    const deliveredAll = timings.filter((t) => t.metrics.currentStatus === 'Delivered');
    const avgTotalLifecycleMs =
      deliveredAll.length > 0
        ? Math.round(
            deliveredAll.reduce((acc, t) => acc + (t.metrics.totalLifecycleMs || 0), 0) /
              deliveredAll.length
          )
        : null;

    const activeTimings = timings.filter((t) => !t.metrics.isTerminal);
    const longestPendingEntry =
      activeTimings.length > 0
        ? [...activeTimings].sort((a, b) => b.metrics.openPendingAgeMs - a.metrics.openPendingAgeMs)[0]
        : null;

    const rxDelayTimings = timings.filter((t) => t.metrics.delays.prescriptionReview.delayed);
    const packagingDelayTimings = timings.filter((t) => t.metrics.delays.packaging.delayed);
    const dispatchDelayTimings = timings.filter((t) => t.metrics.delays.dispatch.delayed);
    const delayedTimings = timings.filter((t) => t.metrics.hasAnyDelay);

    const avgMs = (values: Array<number | null | undefined>): number | null => {
      const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
      if (valid.length === 0) return null;
      return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
    };

    const maxWait = (items: typeof timings): number | null => {
      if (items.length === 0) return null;
      return Math.max(...items.map((i) => i.metrics.currentStageWaitMs));
    };

    const stageDurationFor = (step: OrderWorkflowStep) =>
      timings.map((t) => t.metrics.stages.find((s) => s.step === step));

    const verPending = activeTimings.filter((t) =>
      ['Order Pending', 'Order Confirmed'].includes(t.metrics.currentStatus)
    );
    const verCompleted = timings.filter((t) => {
      const idx = ORDER_WORKFLOW_STEPS.indexOf(t.metrics.currentStatus as OrderWorkflowStep);
      return idx >= 2;
    });
    const verAvgMs = avgMs([
      ...stageDurationFor('Order Pending').map((s) => s?.durationMs),
      ...stageDurationFor('Order Confirmed').map((s) => s?.durationMs),
    ]);

    const rxPending = activeTimings.filter((t) => t.metrics.currentStatus === 'Prescription Review');
    const rxCompleted = timings.filter((t) => {
      const idx = ORDER_WORKFLOW_STEPS.indexOf(t.metrics.currentStatus as OrderWorkflowStep);
      return idx >= 3;
    });
    const rxAvgMs = avgMs(timings.map((t) => t.metrics.delays.prescriptionReview.durationMs));

    const stockPending = activeTimings.filter((t) => t.metrics.currentStatus === 'Stock Replenishment');
    const stockCompleted = timings.filter((t) => {
      const idx = ORDER_WORKFLOW_STEPS.indexOf(t.metrics.currentStatus as OrderWorkflowStep);
      return idx >= 4 && Boolean(t.order.stockReplenishmentRequired || t.metrics.stages.find((s) => s.step === 'Stock Replenishment')?.startedAt);
    });
    const stockAvgMs = avgMs(stageDurationFor('Stock Replenishment').map((s) => s?.durationMs));

    const pkgPending = activeTimings.filter((t) => t.metrics.currentStatus === 'Packaging Pending');
    const pkgCompleted = timings.filter((t) => {
      const idx = ORDER_WORKFLOW_STEPS.indexOf(t.metrics.currentStatus as OrderWorkflowStep);
      return idx >= 5;
    });
    const pkgAvgMs = avgMs(timings.map((t) => t.metrics.delays.packaging.durationMs));

    const dispPending = activeTimings.filter((t) =>
      ['Packed', 'Dispatch Pending'].includes(t.metrics.currentStatus)
    );
    const dispCompleted = timings.filter((t) => {
      const idx = ORDER_WORKFLOW_STEPS.indexOf(t.metrics.currentStatus as OrderWorkflowStep);
      return idx >= 7;
    });
    const dispAvgMs = avgMs(timings.map((t) => t.metrics.delays.dispatch.durationMs));

    const transitActive = activeTimings.filter((t) => t.metrics.currentStatus === 'Dispatched');

    const departmentActivities = [
      {
        key: 'order_verification',
        department: 'Order Verification',
        stagesCovered: 'Order Pending → Confirmed',
        pendingTasks: verPending.length,
        completedTasks: verCompleted.length,
        avgTimeMs: verAvgMs,
        avgTimeLabel: formatDuration(verAvgMs),
        oldestPendingMs: maxWait(verPending),
        oldestPendingLabel: formatDuration(maxWait(verPending)),
        delayedTasks: verPending.filter((t) =>
          t.metrics.stages.some((s) => ['Order Pending', 'Order Confirmed'].includes(s.step) && s.isDelayed)
        ).length,
      },
      {
        key: 'prescription_review',
        department: 'Prescription Review Team',
        stagesCovered: 'Prescription Review (SLA 2h)',
        pendingTasks: rxPending.length,
        completedTasks: rxCompleted.length,
        avgTimeMs: rxAvgMs,
        avgTimeLabel: formatDuration(rxAvgMs),
        oldestPendingMs: maxWait(rxPending),
        oldestPendingLabel: formatDuration(maxWait(rxPending)),
        delayedTasks: rxDelayTimings.filter((t) => t.metrics.currentStatus === 'Prescription Review').length,
        totalHistoricalDelays: rxDelayTimings.length,
        extraPendingNote:
          medicoStats.pendingPrescriptions > 0
            ? `${medicoStats.pendingPrescriptions} uploaded Rx pending`
            : undefined,
      },
      {
        key: 'stock_replenishment',
        department: 'Stock Replenishment',
        stagesCovered: 'Out-of-Stock Procurement',
        pendingTasks: stockPending.length,
        completedTasks: stockCompleted.length,
        avgTimeMs: stockAvgMs,
        avgTimeLabel: formatDuration(stockAvgMs),
        oldestPendingMs: maxWait(stockPending),
        oldestPendingLabel: formatDuration(maxWait(stockPending)),
        delayedTasks: stockPending.filter((t) =>
          t.metrics.stages.some((s) => s.step === 'Stock Replenishment' && s.isDelayed)
        ).length,
      },
      {
        key: 'packaging',
        department: 'Packaging Team',
        stagesCovered: 'Packaging Pending → Packed (SLA 2h)',
        pendingTasks: pkgPending.length,
        completedTasks: pkgCompleted.length,
        avgTimeMs: pkgAvgMs,
        avgTimeLabel: formatDuration(pkgAvgMs),
        oldestPendingMs: maxWait(pkgPending),
        oldestPendingLabel: formatDuration(maxWait(pkgPending)),
        delayedTasks: packagingDelayTimings.filter((t) => t.metrics.currentStatus === 'Packaging Pending').length,
        totalHistoricalDelays: packagingDelayTimings.length,
      },
      {
        key: 'dispatch',
        department: 'Dispatch & Logistics Team',
        stagesCovered: 'Packed → Dispatch Pending → Dispatched (SLA 3h)',
        pendingTasks: dispPending.length,
        completedTasks: dispCompleted.length,
        avgTimeMs: dispAvgMs,
        avgTimeLabel: formatDuration(dispAvgMs),
        oldestPendingMs: maxWait(dispPending),
        oldestPendingLabel: formatDuration(maxWait(dispPending)),
        delayedTasks: dispatchDelayTimings.filter((t) =>
          ['Packed', 'Dispatch Pending'].includes(t.metrics.currentStatus)
        ).length,
        totalHistoricalDelays: dispatchDelayTimings.length,
      },
      {
        key: 'delivery',
        department: 'Transit & Final Delivery',
        stagesCovered: 'Dispatched → Delivered',
        pendingTasks: transitActive.length,
        completedTasks: deliveredAll.length,
        avgTimeMs: avgDispatchToDeliveryMs,
        avgTimeLabel: formatDuration(avgDispatchToDeliveryMs),
        oldestPendingMs: maxWait(transitActive),
        oldestPendingLabel: formatDuration(maxWait(transitActive)),
        delayedTasks: transitActive.filter((t) =>
          t.metrics.stages.some((s) => s.step === 'Dispatched' && s.isDelayed)
        ).length,
      },
    ];

    const stageAveragesChart = ORDER_WORKFLOW_STEPS.filter((s) => s !== 'Delivered').map((step) => {
      const stageItems = timings
        .map((t) => ({ t, s: t.metrics.stages.find((st) => st.step === step) }))
        .filter((x) => x.s);
      const avgStageMs = avgMs(stageItems.map((x) => x.s?.durationMs));
      const pendingCount = activeTimings.filter((t) => t.metrics.currentStatus === step).length;
      const delayedCount = stageItems.filter((x) => x.s?.isDelayed).length;
      return {
        step,
        department: STEP_METADATA[step].department,
        avgMinutes: avgStageMs !== null ? Number((avgStageMs / 60_000).toFixed(1)) : 0,
        avgLabel: formatDuration(avgStageMs),
        pendingCount,
        delayedCount,
      };
    });

    const attentionOrders = [...activeTimings, ...delayedTimings.filter((t) => t.metrics.isTerminal)]
      .filter((t) => t.metrics.hasAnyDelay || !t.metrics.isTerminal)
      .sort((a, b) => {
        if (a.metrics.hasAnyDelay !== b.metrics.hasAnyDelay) {
          return a.metrics.hasAnyDelay ? -1 : 1;
        }
        return b.metrics.openPendingAgeMs - a.metrics.openPendingAgeMs;
      })
      .slice(0, 10)
      .map((t) => ({
        orderId: t.order.id,
        customerName: t.order.user?.name || 'Guest',
        status: normalizeOrderStatus(t.order.status),
        department: t.metrics.currentDepartment,
        currentWaitMs: t.metrics.currentStageWaitMs,
        currentWaitLabel: t.metrics.currentStageWaitLabel,
        openAgeMs: t.metrics.openPendingAgeMs,
        openAgeLabel: t.metrics.openPendingAgeLabel,
        totalProcessingLabel: t.metrics.totalProcessingLabel,
        dispatchToDeliveryLabel: t.metrics.dispatchToDeliveryLabel,
        hasAnyDelay: t.metrics.hasAnyDelay,
        delayReasons: t.metrics.delayReasons,
      }));

    const operationalMetrics = {
      activePendingOrdersCount: activeTimings.length,
      deliveredOrdersCount: deliveredAll.length,
      cancelledOrdersCount: timings.filter((t) => t.metrics.isCancelled).length,
      avgProcessingMs,
      avgProcessingLabel: formatDuration(avgProcessingMs),
      avgDispatchToDeliveryMs,
      avgDispatchToDeliveryLabel: formatDuration(avgDispatchToDeliveryMs),
      avgTotalLifecycleMs,
      avgTotalLifecycleLabel: formatDuration(avgTotalLifecycleMs),
      longestPendingOrder: longestPendingEntry
        ? {
            orderId: longestPendingEntry.order.id,
            customerName: longestPendingEntry.order.user?.name || 'Guest',
            status: longestPendingEntry.metrics.currentStatus,
            department: longestPendingEntry.metrics.currentDepartment,
            currentWaitLabel: longestPendingEntry.metrics.currentStageWaitLabel,
            openAgeLabel: longestPendingEntry.metrics.openPendingAgeLabel,
          }
        : null,
      delayedSummary: {
        totalDelayedOrders: delayedTimings.length,
        activeDelayedOrders: activeTimings.filter((t) => t.metrics.hasAnyDelay).length,
        rxDelays: rxDelayTimings.length,
        packagingDelays: packagingDelayTimings.length,
        dispatchDelays: dispatchDelayTimings.length,
      },
      departmentActivities,
      stageAveragesChart,
      attentionOrders,
    };

    // --- WEBSITE VISITOR SUMMARY ---
    let visitorSummary = {
      uniqueVisitors: 0,
      websiteVisits: 0,
      totalPageViews: 0,
      todayUniqueVisitors: 0,
      last7DaysUniqueVisitors: 0,
    };
    try {
      await UserActivity.sync();
      const allViews = await UserActivity.findAll({
        where: {
          action: 'page_view',
          path: { [Op.notLike]: '/dashboard%' },
        },
        order: [['createdAt', 'ASC']],
      });
      const plainViews = allViews.map((v: any) => v.toJSON());
      const overall = computeVisitorAnalytics(plainViews);

      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const todayViews = plainViews.filter((v: any) => new Date(v.createdAt) >= startOfToday);
      const todayStats = computeVisitorAnalytics(todayViews);

      const start7d = new Date();
      start7d.setDate(start7d.getDate() - 6);
      start7d.setHours(0, 0, 0, 0);
      const views7d = plainViews.filter((v: any) => new Date(v.createdAt) >= start7d);
      const stats7d = computeVisitorAnalytics(views7d);

      visitorSummary = {
        uniqueVisitors: overall.summary.uniqueVisitors,
        websiteVisits: overall.summary.websiteVisits,
        totalPageViews: overall.summary.totalPageViews,
        todayUniqueVisitors: todayStats.summary.uniqueVisitors,
        last7DaysUniqueVisitors: stats7d.summary.uniqueVisitors,
      };
    } catch (visErr) {
      console.warn('[Dashboard Visitor Summary Warning]:', visErr);
    }

    let inventoryAlertItems: any[] = [];
    let inventoryAlertSummary: any = null;
    try {
      const stockRep = await fetchStockReplenishmentReport();
      inventoryAlertItems = stockRep.actionableItems;
      inventoryAlertSummary = stockRep.summary;
    } catch (stockErr) {
      console.warn('[Dashboard Stock Alert Warning]:', stockErr);
    }

    const effectiveInventoryAlerts = Math.max(inventoryAlerts, inventoryAlertItems.length);

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalRevenue,
          totalOrders,
          totalCustomers,
          totalDoctors,
          activeUsers,
          totalTokens,
          prescriptionRequests,
          inventoryAlerts: effectiveInventoryAlerts
        },
        inventoryAlertItems: inventoryAlertItems.slice(0, 30),
        inventoryAlertSummary,
        charts: { revenueChart, customerGrowthChart, orderHealthChart },
        topSellingMedicines, topCategories, medicoStats,
        operationalMetrics,
        visitorSummary,
      }
    }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
