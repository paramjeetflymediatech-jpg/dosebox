import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, TouchableOpacity } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../../services/api';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';
import { normalizeRoleName, getDepartmentForRole, hasPermission } from '../../utils/rbac';
import { downloadAuthorizedFile } from '../../utils/orderWorkflow';

export default function AdminDashboardScreen({ navigation }) {
  const [kpis, setKpis] = useState(null);
  const [operationalMetrics, setOperationalMetrics] = useState(null);
  const [visitorSummary, setVisitorSummary] = useState(null);
  const [inventoryAlertItems, setInventoryAlertItems] = useState([]);
  const [inventoryAlertSummary, setInventoryAlertSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState(null);

  const loadData = async () => {
    try {
      const userStr = await AsyncStorage.getItem('user');
      if (userStr) setUser(JSON.parse(userStr));

      const res = await api.get('/admin/dashboard');
      if (res.data?.success) {
        setKpis(res.data.data.kpis);
        setOperationalMetrics(res.data.data.operationalMetrics || null);
        setVisitorSummary(res.data.data.visitorSummary || null);
        setInventoryAlertItems(res.data.data.inventoryAlertItems || []);
        setInventoryAlertSummary(res.data.data.inventoryAlertSummary || null);
      }
    } catch (err) {
      console.log('Failed to fetch admin stats:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const formatCurrency = (value) => {
    if (!value) return '0';
    return value.toLocaleString('en-IN');
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1F5C52" />
        <Text style={styles.loadingText}>Loading Admin Suite...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView 
        contentContainerStyle={styles.content} 
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1F5C52']} />}
      >
        <View style={styles.header}>
          <View style={styles.deptBadge}>
            <Text style={styles.deptBadgeText}>
              {normalizeRoleName(user?.canonicalRole || user?.role)} • {getDepartmentForRole(user)}
            </Text>
          </View>
          <Text style={styles.headerTitle}>Dashboard Overview</Text>
          <Text style={styles.headerSubtitle}>Welcome back, {user?.name || 'Admin'}</Text>
        </View>

        <View style={styles.statsContainer}>
          {/* Full Width Revenue Card */}
          <TouchableOpacity 
            style={[styles.statCard, { width: '100%', backgroundColor: '#0284C7', borderColor: '#0369A1' }]}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('AdminOrders')}
          >
            <View style={styles.statHeader}>
              <View>
                <Text style={[styles.statTitle, { color: '#E0F2FE' }]}>
                  {hasPermission(user, 'orders.view_all') ? 'Total Revenue' : 'Department Orders'}
                </Text>
                <Text style={[styles.statValue, { color: '#fff', fontSize: rm(36) }]}>
                  {hasPermission(user, 'orders.view_all') ? `₹${formatCurrency(kpis?.totalRevenue)}` : (kpis?.totalOrders?.toLocaleString() || 0)}
                </Text>
              </View>
              <View style={[styles.iconBox, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                <Ionicons name={hasPermission(user, 'orders.view_all') ? 'wallet-outline' : 'cube-outline'} size={rm(24)} color="#fff" />
              </View>
            </View>
          </TouchableOpacity>

          {/* 2-Column Grid for other stats */}
          <View style={styles.gridRow}>
            <TouchableOpacity 
              style={styles.gridCard} 
              activeOpacity={0.7}
              onPress={() => navigation.navigate('AdminOrders')}
            >
              <View style={styles.gridCardHeader}>
                <View style={[styles.iconBoxSmall, { backgroundColor: '#DBEAFE' }]}>
                  <Ionicons name="cart-outline" size={rm(18)} color="#2563EB" />
                </View>
                <Ionicons name="chevron-forward" size={rm(16)} color="#94A3B8" />
              </View>
              <Text style={styles.gridValue}>{kpis?.totalOrders?.toLocaleString() || 0}</Text>
              <Text style={styles.gridTitle}>Total Orders</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.gridCard} 
              activeOpacity={0.7}
              onPress={() => navigation.navigate(hasPermission(user, 'users.manage') ? 'AdminUsers' : 'AdminPrescriptions')}
            >
              <View style={styles.gridCardHeader}>
                <View style={[styles.iconBoxSmall, { backgroundColor: '#F3E8FF' }]}>
                  <Ionicons name="people-outline" size={rm(18)} color="#9333EA" />
                </View>
                <Ionicons name="chevron-forward" size={rm(16)} color="#94A3B8" />
              </View>
              <Text style={styles.gridValue}>{kpis?.totalCustomers?.toLocaleString() || 0}</Text>
              <Text style={styles.gridTitle}>Customers</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.gridRow}>
            <TouchableOpacity 
              style={styles.gridCard} 
              activeOpacity={0.7}
              onPress={() => navigation.navigate('AdminMedicines', { initialFilter: 'Low / Out of Stock' })}
            >
              <View style={styles.gridCardHeader}>
                <View style={[styles.iconBoxSmall, { backgroundColor: '#FFE4E6' }]}>
                  <Ionicons name="alert-circle-outline" size={rm(18)} color="#E11D48" />
                </View>
                <Ionicons name="chevron-forward" size={rm(16)} color="#94A3B8" />
              </View>
              <Text style={[styles.gridValue, { color: '#E11D48' }]}>{kpis?.inventoryAlerts || 0}</Text>
              <Text style={styles.gridTitle}>Inventory Alerts</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.gridCard} 
              activeOpacity={0.7}
              onPress={() => navigation.navigate('AdminRewards')}
            >
              <View style={styles.gridCardHeader}>
                <View style={[styles.iconBoxSmall, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="star-outline" size={rm(18)} color="#D97706" />
                </View>
                <Ionicons name="chevron-forward" size={rm(16)} color="#94A3B8" />
              </View>
              <Text style={styles.gridValue}>{kpis?.totalTokens?.toLocaleString() || 0}</Text>
              <Text style={styles.gridTitle}>Total Tokens</Text>
            </TouchableOpacity>
          </View>

          {/* Operational Timeline & Department Overview */}
          {operationalMetrics && (
            <View style={styles.opsCard}>
              <View style={styles.opsHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.opsTitle}>Department &amp; Timeline Overview</Text>
                  <Text style={styles.opsSub}>
                    Pending: {operationalMetrics.activePendingOrdersCount} • Avg Process: {operationalMetrics.avgProcessingLabel} • Dispatch→Delivery: {operationalMetrics.avgDispatchToDeliveryLabel}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => navigation.navigate('AdminOrders')} style={styles.opsLinkBtn}>
                  <Text style={styles.opsLinkText}>Orders →</Text>
                </TouchableOpacity>
              </View>

              {operationalMetrics.delayedSummary?.activeDelayedOrders > 0 && (
                <View style={styles.delayBanner}>
                  <Ionicons name="time-outline" size={rm(15)} color="#B91C1C" />
                  <Text style={styles.delayBannerText}>
                    {operationalMetrics.delayedSummary.activeDelayedOrders} active delayed orders (Rx: {operationalMetrics.delayedSummary.rxDelays}, Pack: {operationalMetrics.delayedSummary.packagingDelays}, Dispatch: {operationalMetrics.delayedSummary.dispatchDelays})
                  </Text>
                </View>
              )}

              {operationalMetrics.longestPendingOrder && (
                <Text style={styles.longestWaitText}>
                  Longest pending: #{operationalMetrics.longestPendingOrder.orderId} ({operationalMetrics.longestPendingOrder.status}) waiting {operationalMetrics.longestPendingOrder.currentWaitLabel} (open {operationalMetrics.longestPendingOrder.openAgeLabel})
                </Text>
              )}

              <View style={styles.deptChipGrid}>
                {(operationalMetrics.departmentActivities || []).map((dept) => (
                  <View key={dept.department} style={styles.deptStatChip}>
                    <Text style={styles.deptStatName} numberOfLines={1}>{dept.department}</Text>
                    <Text style={styles.deptStatVal}>
                      {dept.pendingCount} pending{dept.delayedCount > 0 ? ` • ${dept.delayedCount} delayed` : ''}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Website Visitor & Traffic Snapshot */}
          {visitorSummary && (
            <TouchableOpacity
              style={styles.visitorCard}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('AdminVisitorAnalytics')}
            >
              <View style={styles.opsHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.opsTitle}>Website Visitor &amp; Traffic</Text>
                  <Text style={styles.opsSub}>
                    Today: {visitorSummary.todayUniqueVisitors} unique • Last 7d: {visitorSummary.last7DaysUniqueVisitors} unique
                  </Text>
                </View>
                <View style={styles.opsLinkBtn}>
                  <Text style={styles.opsLinkText}>Analytics →</Text>
                </View>
              </View>
              <View style={styles.visitorMetricsRow}>
                <View style={styles.visitorMetricCol}>
                  <Text style={styles.visitorMetricVal}>{visitorSummary.uniqueVisitors?.toLocaleString() || 0}</Text>
                  <Text style={styles.visitorMetricLbl}>Unique Visitors</Text>
                </View>
                <View style={styles.visitorMetricCol}>
                  <Text style={styles.visitorMetricVal}>{visitorSummary.websiteVisits?.toLocaleString() || 0}</Text>
                  <Text style={styles.visitorMetricLbl}>Website Visits</Text>
                </View>
                <View style={styles.visitorMetricCol}>
                  <Text style={styles.visitorMetricVal}>{visitorSummary.totalPageViews?.toLocaleString() || 0}</Text>
                  <Text style={styles.visitorMetricLbl}>Page Views</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}

          {/* Inventory Alerts Breakdown Panel (#OD-210 / Stocking Out & Nearing Outage) */}
          {inventoryAlertItems.length > 0 && (
            <View style={styles.alertsPanel}>
              <View style={styles.alertsPanelHeader}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="warning" size={rm(18)} color="#E11D48" />
                    <Text style={styles.alertsPanelTitle}>
                      Inventory Alerts ({inventoryAlertItems.length})
                    </Text>
                  </View>
                  <Text style={styles.alertsPanelSub}>
                    Out of Stock: {inventoryAlertSummary?.outOfStockCount || 0} • Nearing Outage: {inventoryAlertSummary?.nearingOutageCount || 0} • Restock: +{inventoryAlertSummary?.totalRecommendedUnits || 0}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => navigation.navigate('AdminMedicines', { initialFilter: 'Low / Out of Stock' })}
                  style={styles.viewAllAlertsBtn}
                >
                  <Text style={styles.viewAllAlertsText}>View All →</Text>
                </TouchableOpacity>
              </View>

              {(hasPermission(user, 'catalog.manage') || hasPermission(user, 'orders.step.stock') || hasPermission(user, 'orders.view_all')) && (
                <View style={styles.exportRow}>
                  <TouchableOpacity
                    style={[styles.exportBtn, { backgroundColor: '#D97706' }]}
                    onPress={() => {
                      const d = new Date().toISOString().split('T')[0];
                      downloadAuthorizedFile('/admin/stocks/export?format=xlsx&scope=nearing_outage', `dosebox_nearing_outage_${d}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                    }}
                  >
                    <Ionicons name="download-outline" size={rm(14)} color="#fff" />
                    <Text style={styles.exportBtnText}>Nearing Outage (.xlsx)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.exportBtn, { backgroundColor: '#E11D48' }]}
                    onPress={() => {
                      const d = new Date().toISOString().split('T')[0];
                      downloadAuthorizedFile('/admin/stocks/export?format=xlsx&scope=restock', `dosebox_what_to_stock_up_${d}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                    }}
                  >
                    <Ionicons name="download-outline" size={rm(14)} color="#fff" />
                    <Text style={styles.exportBtnText}>Stock-Up Report (.xlsx)</Text>
                  </TouchableOpacity>
                </View>
              )}

              {inventoryAlertItems.slice(0, 8).map((item) => {
                const isNearing = item.stockStatus === 'NEARING OUTAGE';
                return (
                  <View key={item.medicineId} style={styles.alertItemRow}>
                    <View style={{ flex: 1, marginRight: rs(8) }}>
                      <Text style={styles.alertItemName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.alertItemMeta} numberOfLines={1}>
                        Stock: {item.currentStock} / Min: {item.minThreshold} • Suggested: +{item.recommendedOrderQty}
                      </Text>
                      <View style={[styles.alertStatusPill, { backgroundColor: isNearing ? '#FEF3C7' : '#FFE4E6' }]}>
                        <Text style={[styles.alertStatusText, { color: isNearing ? '#92400E' : '#BE123C' }]}>
                          {item.stockStatus}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.restockBtn}
                      onPress={() =>
                        navigation.navigate('AdminMedicines', {
                          initialFilter: 'Low / Out of Stock',
                          restockMedicineId: item.medicineId,
                        })
                      }
                    >
                      <Text style={styles.restockBtnText}>Restock →</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' },
  loadingText: { marginTop: rv(12), color: '#64748B', fontSize: rm(15), fontWeight: '500' },
  content: { padding: spacing.md, paddingBottom: rv(100) },
  header: { marginBottom: rv(24), marginTop: rv(8) },
  headerTitle: { fontSize: rm(28), fontWeight: '900', color: '#0F172A', letterSpacing: -1, marginBottom: rv(4) },
  headerSubtitle: { fontSize: rm(15), color: '#64748B', fontWeight: '500' },
  statsContainer: { gap: rv(16) },
  statCard: {
    backgroundColor: '#fff', borderRadius: radius.xl + 4, padding: spacing.xl,
    shadowColor: '#0369A1', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.15, shadowRadius: 24, elevation: 12,
    borderWidth: 1, borderColor: '#F1F5F9'
  },
  statHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statTitle: { fontSize: rm(13), fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, color: '#64748B', marginBottom: rv(6) },
  statValue: { fontSize: rm(34), fontWeight: '900', color: '#0F172A', letterSpacing: -1 },
  iconBox: { width: rv(48), height: rv(48), borderRadius: rv(16), alignItems: 'center', justifyContent: 'center' },
  iconBoxSmall: { width: rv(36), height: rv(36), borderRadius: rv(10), alignItems: 'center', justifyContent: 'center' },
  
  gridRow: { flexDirection: 'row', justifyContent: 'space-between', gap: rv(16) },
  gridCard: {
    flex: 1, backgroundColor: '#fff', borderRadius: radius.xl, padding: spacing.lg,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.04, shadowRadius: 12, elevation: 2,
    borderWidth: 1, borderColor: '#E2E8F0'
  },
  gridCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: rv(16) },
  gridValue: { fontSize: rm(24), fontWeight: '800', color: '#0F172A', letterSpacing: -0.5, marginBottom: rv(4) },
  gridTitle: { fontSize: rm(13), fontWeight: '600', color: '#64748B' },
  deptBadge: { alignSelf: 'flex-start', backgroundColor: '#EAF4F2', paddingHorizontal: rs(10), paddingVertical: rv(4), borderRadius: radius.full, marginBottom: rv(8), borderWidth: 1, borderColor: '#BBF7D0' },
  deptBadgeText: { fontSize: rm(11), fontWeight: '700', color: '#1F5C52' },
  alertsPanel: {
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: '#FECDD3',
    overflow: 'hidden',
    marginTop: rv(4),
  },
  alertsPanelHeader: {
    backgroundColor: '#FFF1F2',
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#FFE4E6',
  },
  alertsPanelTitle: { fontSize: rm(15), fontWeight: '800', color: '#881337' },
  alertsPanelSub: { fontSize: rm(11), color: '#9F1239', marginTop: rv(2), fontWeight: '600' },
  viewAllAlertsBtn: { backgroundColor: '#fff', paddingHorizontal: rs(10), paddingVertical: rv(6), borderRadius: radius.sm, borderWidth: 1, borderColor: '#FECDD3' },
  viewAllAlertsText: { fontSize: rm(11), fontWeight: '700', color: '#BE123C' },
  exportRow: { flexDirection: 'row', gap: rs(8), paddingHorizontal: spacing.md, paddingVertical: rv(10), backgroundColor: '#FFF8F8', borderBottomWidth: 1, borderBottomColor: '#FFE4E6' },
  exportBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: rv(8), borderRadius: radius.sm },
  exportBtnText: { color: '#fff', fontSize: rm(11), fontWeight: '700' },
  alertItemRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  alertItemName: { fontSize: rm(14), fontWeight: '700', color: '#0F172A' },
  alertItemMeta: { fontSize: rm(12), color: '#64748B', marginTop: rv(2) },
  alertStatusPill: { alignSelf: 'flex-start', paddingHorizontal: rs(8), paddingVertical: rv(2), borderRadius: radius.full, marginTop: rv(6) },
  alertStatusText: { fontSize: rm(10), fontWeight: '800' },
  restockBtn: { backgroundColor: '#0F172A', paddingHorizontal: rs(12), paddingVertical: rv(8), borderRadius: radius.sm },
  restockBtnText: { color: '#fff', fontSize: rm(12), fontWeight: '700' },
  opsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: spacing.md,
    gap: rv(8),
  },
  opsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: rs(8) },
  opsTitle: { fontSize: rm(15), fontWeight: '800', color: '#0F172A' },
  opsSub: { fontSize: rm(11.5), color: '#64748B', fontWeight: '600', marginTop: 2 },
  opsLinkBtn: { backgroundColor: '#F0FDFA', paddingHorizontal: rs(10), paddingVertical: rv(5), borderRadius: radius.sm, borderWidth: 1, borderColor: '#CCFBF1' },
  opsLinkText: { fontSize: rm(11), fontWeight: '800', color: '#0F766E' },
  delayBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: radius.sm, padding: rs(8) },
  delayBannerText: { flex: 1, fontSize: rm(11.5), fontWeight: '700', color: '#991B1B' },
  longestWaitText: { fontSize: rm(11.5), color: '#475569', fontWeight: '600' },
  deptChipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: rs(6), marginTop: rv(2) },
  deptStatChip: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.sm, paddingHorizontal: rs(8), paddingVertical: rv(5), minWidth: '47%', flex: 1 },
  deptStatName: { fontSize: rm(11), fontWeight: '700', color: '#334155' },
  deptStatVal: { fontSize: rm(10.5), color: '#0F766E', fontWeight: '700', marginTop: 1 },
  visitorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: spacing.md,
    gap: rv(10),
  },
  visitorMetricsRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: rv(10) },
  visitorMetricCol: { flex: 1, alignItems: 'center' },
  visitorMetricVal: { fontSize: rm(18), fontWeight: '800', color: '#0F766E' },
  visitorMetricLbl: { fontSize: rm(10.5), fontWeight: '600', color: '#64748B', marginTop: 2 },
});
