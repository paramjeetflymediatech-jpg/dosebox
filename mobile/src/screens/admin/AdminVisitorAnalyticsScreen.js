import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { exportRowsToCsvMobile } from '../../utils/exportCsv';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

const DEVICE_OPTIONS = ['all', 'Desktop', 'Mobile', 'Tablet'];

export default function AdminVisitorAnalyticsScreen({ navigation }) {
  const [range, setRange] = useState('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deviceType, setDeviceType] = useState('all');
  const [pathFilter, setPathFilter] = useState('');
  const [appliedPath, setAppliedPath] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [analytics, setAnalytics] = useState(null);

  const loadAnalytics = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (range !== 'custom') {
        params.set('range', range);
      } else {
        if (startDate.trim()) params.set('startDate', startDate.trim());
        if (endDate.trim()) params.set('endDate', endDate.trim());
      }
      if (deviceType !== 'all') params.set('deviceType', deviceType);
      if (appliedPath.trim()) params.set('path', appliedPath.trim());

      const res = await api.get(`/admin/analytics/visitors?${params.toString()}`);
      if (res.data?.success) {
        setAnalytics(res.data.data);
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Load Error',
        message: err?.response?.data?.message || 'Failed to load visitor analytics.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [range, startDate, endDate, deviceType, appliedPath]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const onRefresh = () => {
    setRefreshing(true);
    loadAnalytics();
  };

  const handleExport = () => {
    const timeline = analytics?.timeline || [];
    const rows = timeline.map((t) => ({
      Period: t.bucketKey,
      Label: t.label,
      'Unique Visitors': t.uniqueVisitors,
      'Website Visits': t.websiteVisits,
      'Total Page Views': t.pageViews,
    }));
    exportRowsToCsvMobile(rows, `dosebox_visitor_analytics_${range}`);
  };

  const summary = analytics?.summary || {
    totalVisitors: 0,
    uniqueVisitors: 0,
    websiteVisits: 0,
    totalPageViews: 0,
    loggedInVisitors: 0,
    guestVisitors: 0,
    avgPagesPerVisit: 0,
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={rs(22)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Visitor Analytics</Text>
        <TouchableOpacity onPress={handleExport} style={styles.exportBtn}>
          <Ionicons name="download-outline" size={rs(15)} color="#0F766E" />
          <Text style={styles.exportBtnText}>CSV</Text>
        </TouchableOpacity>
      </View>

      {/* Date Range & Filters */}
      <View style={styles.filterPanel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6) }}>
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setRange(opt.key)}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {range === 'custom' && (
          <View style={styles.customDateRow}>
            <TextInput
              style={styles.dateInput}
              value={startDate}
              onChangeText={setStartDate}
              placeholder="From YYYY-MM-DD"
              placeholderTextColor="#94A3B8"
            />
            <TextInput
              style={styles.dateInput}
              value={endDate}
              onChangeText={setEndDate}
              placeholder="To YYYY-MM-DD"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity style={styles.applyBtn} onPress={loadAnalytics}>
              <Text style={styles.applyBtnText}>Go</Text>
            </TouchableOpacity>
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), marginTop: rv(8) }}>
          {DEVICE_OPTIONS.map((dev) => {
            const active = deviceType === dev;
            return (
              <TouchableOpacity
                key={dev}
                style={[styles.devicePill, active && styles.devicePillActive]}
                onPress={() => setDeviceType(dev)}
              >
                <Text style={[styles.devicePillText, active && styles.devicePillTextActive]}>
                  {dev === 'all' ? 'All Devices' : dev}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.pathRow}>
          <Ionicons name="search" size={rs(15)} color="#64748B" />
          <TextInput
            style={styles.pathInput}
            value={pathFilter}
            onChangeText={setPathFilter}
            onSubmitEditing={() => setAppliedPath(pathFilter)}
            placeholder="Filter page path (e.g. /medicines)"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            returnKeyType="search"
          />
          {pathFilter ? (
            <TouchableOpacity onPress={() => { setPathFilter(''); setAppliedPath(''); }}>
              <Ionicons name="close-circle" size={rs(16)} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.pathGoBtn} onPress={() => setAppliedPath(pathFilter)}>
            <Text style={styles.pathGoText}>Filter</Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0F766E']} />}
        >
          {/* KPI Summary Grid */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Unique Visitors</Text>
              <Text style={[styles.kpiValue, { color: '#0F766E' }]}>{summary.uniqueVisitors.toLocaleString()}</Text>
              <Text style={styles.kpiSub}>Distinct storefront sessions</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Website Visits</Text>
              <Text style={[styles.kpiValue, { color: '#2563EB' }]}>{summary.websiteVisits.toLocaleString()}</Text>
              <Text style={styles.kpiSub}>{summary.avgPagesPerVisit} pages / visit</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Total Traffic / Views</Text>
              <Text style={styles.kpiValue}>{summary.totalPageViews.toLocaleString()}</Text>
              <Text style={styles.kpiSub}>Excludes /dashboard routes</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Registered vs Guest</Text>
              <Text style={styles.kpiValue}>{summary.loggedInVisitors} / {summary.guestVisitors}</Text>
              <Text style={styles.kpiSub}>Signed-in / Anonymous</Text>
            </View>
          </View>

          {/* Activity Over Time */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Visitor Activity Over Period</Text>
            {(analytics?.timeline || []).length === 0 ? (
              <Text style={styles.emptyText}>No visitor activity in the selected period.</Text>
            ) : (
              analytics.timeline.slice(-14).reverse().map((row) => (
                <View key={row.bucketKey} style={styles.listRow}>
                  <Text style={styles.rowPrimary}>{row.label}</Text>
                  <Text style={styles.rowMeta}>
                    {row.uniqueVisitors} unique • {row.websiteVisits} visits • {row.pageViews} views
                  </Text>
                </View>
              ))
            )}
          </View>

          {/* Top Pages */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Top Visited Pages</Text>
            {(analytics?.topPages || []).length === 0 ? (
              <Text style={styles.emptyText}>No pages recorded.</Text>
            ) : (
              analytics.topPages.slice(0, 8).map((p) => (
                <View key={p.path} style={styles.listRow}>
                  <Text style={[styles.rowPrimary, { flex: 1 }]} numberOfLines={1}>{p.path}</Text>
                  <Text style={styles.rowBadge}>{p.views} views ({p.uniqueVisitors} uniq)</Text>
                </View>
              ))
            )}
          </View>

          {/* Devices & Referrers */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Devices &amp; Traffic Sources</Text>
            {(analytics?.devices || []).map((d) => (
              <View key={d.name} style={styles.listRow}>
                <Text style={styles.rowPrimary}>{d.name}</Text>
                <Text style={styles.rowMeta}>{d.value} views • {d.uniqueVisitors} visitors</Text>
              </View>
            ))}
            {(analytics?.topReferrers || []).length > 0 && (
              <View style={{ marginTop: rv(10), paddingTop: rv(10), borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                <Text style={styles.subHeading}>Top Referrers</Text>
                {analytics.topReferrers.slice(0, 5).map((r) => (
                  <View key={r.source} style={styles.listRow}>
                    <Text style={styles.rowPrimary}>{r.source}</Text>
                    <Text style={styles.rowBadge}>{r.visits} hits</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: spacing.md,
    paddingVertical: rv(12),
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: rs(6) },
  headerTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#CCFBF1',
    paddingHorizontal: rs(10),
    paddingVertical: rv(6),
    borderRadius: radius.md,
  },
  exportBtnText: { fontSize: rm(12), fontWeight: '800', color: '#0F766E' },
  filterPanel: {
    backgroundColor: '#FFFFFF',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  pill: {
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    borderRadius: radius.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  pillText: { fontSize: rm(12), fontWeight: '700', color: '#475569' },
  pillTextActive: { color: '#FFFFFF' },
  devicePill: {
    paddingHorizontal: rs(10),
    paddingVertical: rv(5),
    borderRadius: radius.md,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  devicePillActive: { backgroundColor: '#EFF6FF', borderColor: '#3B82F6' },
  devicePillText: { fontSize: rm(11.5), fontWeight: '600', color: '#64748B' },
  devicePillTextActive: { color: '#1D4ED8', fontWeight: '700' },
  customDateRow: { flexDirection: 'row', alignItems: 'center', gap: rs(6), marginTop: rv(8) },
  dateInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radius.sm,
    paddingHorizontal: rs(8),
    paddingVertical: rv(6),
    fontSize: rm(12),
    color: '#0F172A',
  },
  applyBtn: { backgroundColor: '#0F766E', paddingHorizontal: rs(12), paddingVertical: rv(7), borderRadius: radius.sm },
  applyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: rm(12) },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(6),
    marginTop: rv(8),
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.md,
    paddingHorizontal: rs(10),
    height: rv(40),
  },
  pathInput: { flex: 1, fontSize: rm(12.5), color: '#0F172A' },
  pathGoBtn: { backgroundColor: '#0F172A', paddingHorizontal: rs(10), paddingVertical: rv(4), borderRadius: radius.sm },
  pathGoText: { color: '#FFFFFF', fontSize: rm(11.5), fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.md, paddingBottom: rv(60), gap: rv(12) },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: rv(10) },
  kpiCard: {
    width: '48.2%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiLabel: { fontSize: rm(11.5), fontWeight: '700', color: '#64748B' },
  kpiValue: { fontSize: rm(22), fontWeight: '800', color: '#0F172A', marginVertical: rv(4) },
  kpiSub: { fontSize: rm(10.5), color: '#94A3B8' },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: { fontSize: rm(15), fontWeight: '800', color: '#0F172A', marginBottom: rv(10) },
  subHeading: { fontSize: rm(12.5), fontWeight: '800', color: '#475569', marginBottom: rv(6) },
  emptyText: { fontSize: rm(12.5), color: '#94A3B8', fontStyle: 'italic' },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: rv(7),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: rs(8),
  },
  rowPrimary: { fontSize: rm(12.5), fontWeight: '700', color: '#1E293B' },
  rowMeta: { fontSize: rm(11.5), color: '#64748B', fontWeight: '600' },
  rowBadge: {
    fontSize: rm(11),
    fontWeight: '700',
    color: '#0F766E',
    backgroundColor: '#F0FDFA',
    paddingHorizontal: rs(8),
    paddingVertical: rv(3),
    borderRadius: radius.sm,
  },
});
