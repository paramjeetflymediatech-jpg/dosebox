import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { downloadAuthorizedFile } from '../../utils/orderWorkflow';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

export default function AdminReportsScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState(null);

  const [department, setDepartment] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const fetchReports = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (department !== 'all') params.set('department', department);
      if (status !== 'all') params.set('status', status);
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());

      const res = await api.get(`/admin/reports?${params.toString()}`);
      if (res.data?.success) {
        setReport(res.data.data);
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Report Load Failed',
        message: err?.response?.data?.message || 'Unable to load operational reports.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [department, status, appliedSearch]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleDownload = (format, reportType = 'orders') => {
    const params = new URLSearchParams({ format, reportType });
    if (department !== 'all') params.set('department', department);
    if (status !== 'all') params.set('status', status);
    if (appliedSearch.trim()) params.set('search', appliedSearch.trim());

    const dateStamp = new Date().toISOString().split('T')[0];
    const ext = format === 'csv' ? 'csv' : 'xlsx';
    const mime =
      format === 'csv'
        ? 'text/csv'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    downloadAuthorizedFile(
      `/admin/orders/export?${params.toString()}`,
      `dosebox_${reportType}_report_${dateStamp}.${ext}`,
      mime
    );
  };

  const summary = report?.summary || { totalOrders: 0, totalValue: 0, byDepartment: [], byStatus: [] };
  const availableDepts = report?.availableDepartments || [];
  const availableStatuses = report?.availableStatuses || [];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={rs(22)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Reports &amp; Exports</Text>
        <View style={{ flexDirection: 'row', gap: rs(6) }}>
          <TouchableOpacity style={styles.xlsxBtn} onPress={() => handleDownload('xlsx', 'orders')}>
            <Text style={styles.xlsxBtnText}>XLSX</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.csvBtn} onPress={() => handleDownload('csv', 'orders')}>
            <Text style={styles.csvBtnText}>CSV</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.filterPanel}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={rs(15)} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => setAppliedSearch(search)}
            placeholder="Search customer or #Order ID..."
            placeholderTextColor="#94A3B8"
            returnKeyType="search"
          />
          <TouchableOpacity onPress={() => setAppliedSearch(search)} style={styles.applyBtn}>
            <Text style={styles.applyText}>Apply</Text>
          </TouchableOpacity>
        </View>

        {availableDepts.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), marginTop: rv(8) }}>
            <TouchableOpacity
              style={[styles.pill, department === 'all' && styles.pillActive]}
              onPress={() => setDepartment('all')}
            >
              <Text style={[styles.pillText, department === 'all' && styles.pillTextActive]}>All Departments</Text>
            </TouchableOpacity>
            {availableDepts.map((d) => {
              const key = d.key || d.label || d;
              const label = d.label || d;
              const active = department === key;
              return (
                <TouchableOpacity key={key} style={[styles.pill, active && styles.pillActive]} onPress={() => setDepartment(key)}>
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {availableStatuses.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), marginTop: rv(6) }}>
            <TouchableOpacity
              style={[styles.pill, status === 'all' && styles.pillActive]}
              onPress={() => setStatus('all')}
            >
              <Text style={[styles.pillText, status === 'all' && styles.pillTextActive]}>All Statuses</Text>
            </TouchableOpacity>
            {availableStatuses.map((s) => {
              const active = status === s;
              return (
                <TouchableOpacity key={s} style={[styles.pill, active && styles.pillActive]} onPress={() => setStatus(s)}>
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>{s}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchReports(); }} colors={['#0F766E']} />}
        >
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLbl}>Scoped Orders</Text>
              <Text style={styles.summaryVal}>{summary.totalOrders || 0}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLbl}>Total Value</Text>
              <Text style={[styles.summaryVal, { color: '#0F766E' }]}>
                ₹{Number(summary.totalValue || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Department Breakdown</Text>
            {(summary.byDepartment || []).length === 0 ? (
              <Text style={styles.emptyText}>No department data for current filters.</Text>
            ) : (
              summary.byDepartment.map((d) => (
                <View key={d.label} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{d.label}</Text>
                    <Text style={styles.rowSub}>{d.count} orders</Text>
                  </View>
                  <Text style={styles.rowAmount}>₹{Number(d.totalAmount || 0).toLocaleString('en-IN')}</Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Order Status Breakdown</Text>
            {(summary.byStatus || []).length === 0 ? (
              <Text style={styles.emptyText}>No status breakdown available.</Text>
            ) : (
              summary.byStatus.map((s) => (
                <View key={s.status} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{s.status}</Text>
                    <Text style={styles.rowSub}>{s.department} • {s.count} orders ({s.paidCount} paid)</Text>
                  </View>
                  <Text style={styles.rowAmount}>₹{Number(s.totalAmount || 0).toLocaleString('en-IN')}</Text>
                </View>
              ))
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
  xlsxBtn: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0', paddingHorizontal: rs(9), paddingVertical: rv(5), borderRadius: radius.sm },
  xlsxBtnText: { fontSize: rm(11), fontWeight: '800', color: '#047857' },
  csvBtn: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: rs(9), paddingVertical: rv(5), borderRadius: radius.sm },
  csvBtnText: { fontSize: rm(11), fontWeight: '800', color: '#1D4ED8' },
  filterPanel: { backgroundColor: '#FFFFFF', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(6),
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.full,
    paddingHorizontal: rs(10),
    height: rv(40),
  },
  searchInput: { flex: 1, fontSize: rm(13), color: '#0F172A' },
  applyBtn: { backgroundColor: '#0F766E', paddingHorizontal: rs(10), paddingVertical: rv(5), borderRadius: radius.sm },
  applyText: { color: '#FFFFFF', fontSize: rm(11.5), fontWeight: '700' },
  pill: { paddingHorizontal: rs(10), paddingVertical: rv(5), borderRadius: radius.full, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  pillActive: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  pillText: { fontSize: rm(11.5), fontWeight: '700', color: '#475569' },
  pillTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.md, paddingBottom: rv(60), gap: rv(12) },
  summaryRow: { flexDirection: 'row', gap: rs(10) },
  summaryCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: '#E2E8F0' },
  summaryLbl: { fontSize: rm(11.5), fontWeight: '700', color: '#64748B' },
  summaryVal: { fontSize: rm(20), fontWeight: '800', color: '#0F172A', marginTop: rv(4) },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: '#E2E8F0' },
  sectionTitle: { fontSize: rm(15), fontWeight: '800', color: '#0F172A', marginBottom: rv(8) },
  emptyText: { fontSize: rm(12.5), color: '#94A3B8', fontStyle: 'italic' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: rv(8), borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  rowTitle: { fontSize: rm(13.5), fontWeight: '700', color: '#1E293B' },
  rowSub: { fontSize: rm(11.5), color: '#64748B', marginTop: 2 },
  rowAmount: { fontSize: rm(13.5), fontWeight: '800', color: '#0F766E' },
});
