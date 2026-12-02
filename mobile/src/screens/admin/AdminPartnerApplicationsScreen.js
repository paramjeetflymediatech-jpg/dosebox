import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Modal,
  TextInput,
  RefreshControl,
  ScrollView,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { exportRowsToCsvMobile } from '../../utils/exportCsv';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

const PARTNER_STATUSES = ['Pending', 'Under Review', 'Approved', 'Rejected'];

export default function AdminPartnerApplicationsScreen({ navigation }) {
  const [applications, setApplications] = useState([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, underReview: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [selectedApp, setSelectedApp] = useState(null);
  const [modalStatus, setModalStatus] = useState('Pending');
  const [modalNotes, setModalNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchApplications = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get(`/admin/partners?${params.toString()}`);
      if (res.data?.success) {
        setApplications(res.data.data?.applications || []);
        if (res.data.data?.stats) {
          setStats(res.data.data.stats);
        }
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Load Failed',
        message: err?.response?.data?.message || 'Could not load partner applications.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchApplications();
  };

  const openReviewModal = (app) => {
    setSelectedApp(app);
    setModalStatus(app.status || 'Pending');
    setModalNotes(app.adminNotes || '');
  };

  const handleSaveReview = async () => {
    if (!selectedApp) return;
    setSaving(true);
    try {
      const res = await api.patch(`/admin/partners/${selectedApp.id}`, {
        status: modalStatus,
        adminNotes: modalNotes,
      });
      if (res.data?.success) {
        setSelectedApp(null);
        await fetchApplications();
        AlertService.show({ type: 'success', title: 'Saved', message: 'Partner application updated.' });
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Save Failed',
        message: err?.response?.data?.message || 'Could not update application.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (app) => {
    AlertService.show({
      type: 'warning',
      title: 'Delete Application?',
      message: `Remove ${app.applicationCode || `#${app.id}`} from ${app.name}?`,
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete(`/admin/partners/${app.id}`);
              if (res.data?.success) {
                if (selectedApp?.id === app.id) setSelectedApp(null);
                await fetchApplications();
              }
            } catch (err) {
              AlertService.show({ type: 'error', title: 'Delete Failed', message: 'Could not delete entry.' });
            }
          },
        },
      ],
    });
  };

  const handleExportCsv = () => {
    const rows = applications.map((a) => ({
      'Reference ID': a.applicationCode || `PTR-${1000 + a.id}`,
      'Applicant Name': a.name,
      'Company Name': a.companyName || 'Individual',
      'Contact Number': a.phone,
      Email: a.email,
      Location: a.location,
      'Partnership Interest': a.partnershipInterest,
      'Business Details': a.businessDetails,
      Status: a.status,
      'Admin Notes': a.adminNotes || '',
      'Reviewed By': a.reviewer?.name || '',
      'Submitted Date': a.createdAt ? new Date(a.createdAt).toLocaleString() : '',
    }));
    exportRowsToCsvMobile(rows, 'dosebox_partner_applications');
  };

  const statusColors = (status) => {
    switch (status) {
      case 'Approved':
        return { bg: '#DCFCE7', text: '#166534' };
      case 'Rejected':
        return { bg: '#FEE2E2', text: '#B91C1C' };
      case 'Under Review':
        return { bg: '#DBEAFE', text: '#1D4ED8' };
      default:
        return { bg: '#FEF3C7', text: '#B45309' };
    }
  };

  const renderItem = ({ item }) => {
    const colors = statusColors(item.status);
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.refCode}>{item.applicationCode || `PTR-${1000 + item.id}`}</Text>
            <Text style={styles.applicantName}>{item.name}</Text>
            <Text style={styles.companySub}>
              {item.companyName || 'Individual Applicant'} • {item.location}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: colors.bg }]}>
            <Text style={[styles.statusText, { color: colors.text }]}>{item.status}</Text>
          </View>
        </View>

        <View style={styles.interestPill}>
          <Ionicons name="briefcase-outline" size={rs(12)} color="#0F766E" />
          <Text style={styles.interestText}>{item.partnershipInterest}</Text>
        </View>

        <Text style={styles.detailsText} numberOfLines={2}>
          {item.businessDetails}
        </Text>

        <Text style={styles.contactMeta}>
          {item.phone} • {item.email}
        </Text>

        <View style={styles.cardFooter}>
          <Text style={styles.dateText}>
            {new Date(item.createdAt).toLocaleDateString()}
            {item.reviewer?.name ? ` • By ${item.reviewer.name}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: rs(8) }}>
            <TouchableOpacity style={styles.reviewBtn} onPress={() => openReviewModal(item)}>
              <Ionicons name="eye-outline" size={rs(14)} color="#0F766E" />
              <Text style={styles.reviewBtnText}>Review</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item)}>
              <Ionicons name="trash-outline" size={rs(15)} color="#DC2626" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={rs(22)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Partner Applications</Text>
        <TouchableOpacity onPress={handleExportCsv} style={styles.exportHeaderBtn}>
          <Ionicons name="download-outline" size={rs(16)} color="#0F766E" />
          <Text style={styles.exportHeaderText}>CSV</Text>
        </TouchableOpacity>
      </View>

      {/* KPI Strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.kpiBar} contentContainerStyle={{ paddingHorizontal: spacing.md, gap: rs(8) }}>
        <View style={styles.kpiChip}><Text style={styles.kpiVal}>{stats.total}</Text><Text style={styles.kpiLbl}>Total</Text></View>
        <View style={[styles.kpiChip, { borderColor: '#FDE68A' }]}><Text style={[styles.kpiVal, { color: '#B45309' }]}>{stats.pending}</Text><Text style={styles.kpiLbl}>Pending</Text></View>
        <View style={[styles.kpiChip, { borderColor: '#BFDBFE' }]}><Text style={[styles.kpiVal, { color: '#1D4ED8' }]}>{stats.underReview}</Text><Text style={styles.kpiLbl}>Under Review</Text></View>
        <View style={[styles.kpiChip, { borderColor: '#A7F3D0' }]}><Text style={[styles.kpiVal, { color: '#047857' }]}>{stats.approved}</Text><Text style={styles.kpiLbl}>Approved</Text></View>
        <View style={[styles.kpiChip, { borderColor: '#FECACA' }]}><Text style={[styles.kpiVal, { color: '#B91C1C' }]}>{stats.rejected}</Text><Text style={styles.kpiLbl}>Rejected</Text></View>
      </ScrollView>

      {/* Search & Status Filter */}
      <View style={styles.filterWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={rs(16)} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, company, location, PTR ID..."
            placeholderTextColor="#94A3B8"
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={rs(16)} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), marginTop: rv(8) }}>
          {['All', ...PARTNER_STATUSES].map((st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setStatusFilter(st)}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{st}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1F5C52" />
        </View>
      ) : (
        <FlatList
          data={applications}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: rv(60) }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1F5C52']} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="business-outline" size={rs(42)} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Partner Applications Found</Text>
              <Text style={styles.emptySub}>Applications submitted via the website or mobile Partner tab will appear here.</Text>
            </View>
          }
        />
      )}

      {/* Review Decision Modal */}
      <Modal visible={!!selectedApp} transparent animationType="slide" onRequestClose={() => setSelectedApp(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.refCode}>{selectedApp?.applicationCode || `PTR-${1000 + (selectedApp?.id || 0)}`}</Text>
                <Text style={styles.modalTitle}>{selectedApp?.name}</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedApp(null)} style={{ padding: rs(6) }}>
                <Ionicons name="close" size={rs(22)} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ padding: spacing.md }} showsVerticalScrollIndicator={false}>
              <View style={styles.infoPanel}>
                <Text style={styles.infoRow}><Text style={styles.infoLbl}>Company: </Text>{selectedApp?.companyName || 'Individual'}</Text>
                <TouchableOpacity onPress={() => selectedApp?.phone && Linking.openURL(`tel:${selectedApp.phone}`)}>
                  <Text style={[styles.infoRow, { color: '#0F766E' }]}><Text style={styles.infoLbl}>Phone: </Text>{selectedApp?.phone}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => selectedApp?.email && Linking.openURL(`mailto:${selectedApp.email}`)}>
                  <Text style={[styles.infoRow, { color: '#0F766E' }]}><Text style={styles.infoLbl}>Email: </Text>{selectedApp?.email}</Text>
                </TouchableOpacity>
                <Text style={styles.infoRow}><Text style={styles.infoLbl}>Location: </Text>{selectedApp?.location}</Text>
                <Text style={styles.infoRow}><Text style={styles.infoLbl}>Interest: </Text>{selectedApp?.partnershipInterest}</Text>
              </View>

              <Text style={styles.modalLbl}>Business &amp; Partnership Details</Text>
              <View style={styles.detailsBox}>
                <Text style={{ fontSize: rm(13), color: '#334155', lineHeight: rm(19) }}>{selectedApp?.businessDetails}</Text>
              </View>

              <Text style={styles.modalLbl}>Application Status</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: rs(8), marginBottom: rv(12) }}>
                {PARTNER_STATUSES.map((st) => {
                  const active = modalStatus === st;
                  return (
                    <TouchableOpacity
                      key={st}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => setModalStatus(st)}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{st}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.modalLbl}>Internal Team Notes</Text>
              <TextInput
                style={styles.notesInput}
                value={modalNotes}
                onChangeText={setModalNotes}
                placeholder="Record verification call notes or onboarding remarks..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
              />

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.7 }]}
                onPress={handleSaveReview}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Save Review Decision</Text>}
              </TouchableOpacity>
              <View style={{ height: rv(20) }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  exportHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#CCFBF1',
    paddingHorizontal: rs(10),
    paddingVertical: rv(6),
    borderRadius: radius.md,
  },
  exportHeaderText: { fontSize: rm(12), fontWeight: '800', color: '#0F766E' },
  kpiBar: { maxHeight: rv(68), backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9', paddingVertical: rv(8) },
  kpiChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.md,
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiVal: { fontSize: rm(15), fontWeight: '800', color: '#0F172A' },
  kpiLbl: { fontSize: rm(10), fontWeight: '600', color: '#64748B' },
  filterWrap: { backgroundColor: '#FFFFFF', paddingHorizontal: spacing.md, paddingBottom: rv(10), borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(8),
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.full,
    paddingHorizontal: rs(12),
    height: rv(42),
  },
  searchInput: { flex: 1, fontSize: rm(13.5), color: '#0F172A' },
  filterPill: {
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    borderRadius: radius.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  filterPillText: { fontSize: rm(12), fontWeight: '700', color: '#475569' },
  filterPillTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: rv(12),
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: rs(8) },
  refCode: { fontSize: rm(11), fontWeight: '800', color: '#0F766E' },
  applicantName: { fontSize: rm(16), fontWeight: '800', color: '#0F172A', marginTop: 2 },
  companySub: { fontSize: rm(12), color: '#64748B', marginTop: 2 },
  statusBadge: { paddingHorizontal: rs(10), paddingVertical: rv(4), borderRadius: radius.full },
  statusText: { fontSize: rm(11), fontWeight: '800' },
  interestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: '#F0FDFA',
    paddingHorizontal: rs(8),
    paddingVertical: rv(4),
    borderRadius: radius.sm,
    marginTop: rv(8),
  },
  interestText: { fontSize: rm(11.5), fontWeight: '700', color: '#0F766E' },
  detailsText: { fontSize: rm(12.5), color: '#475569', marginTop: rv(8), lineHeight: rm(18) },
  contactMeta: { fontSize: rm(11.5), color: '#64748B', marginTop: rv(6), fontWeight: '600' },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: rv(10),
    paddingTop: rv(10),
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  dateText: { fontSize: rm(11), color: '#94A3B8', flex: 1 },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#CCFBF1',
    paddingHorizontal: rs(10),
    paddingVertical: rv(6),
    borderRadius: radius.sm,
  },
  reviewBtnText: { fontSize: rm(12), fontWeight: '800', color: '#0F766E' },
  deleteBtn: { backgroundColor: '#FEE2E2', padding: rv(6), borderRadius: radius.sm },
  emptyBox: { alignItems: 'center', paddingVertical: rv(60), paddingHorizontal: spacing.lg },
  emptyTitle: { fontSize: rm(16), fontWeight: '700', color: '#334155', marginTop: rv(10) },
  emptySub: { fontSize: rm(12.5), color: '#64748B', textAlign: 'center', marginTop: rv(4) },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '88%' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  infoPanel: { backgroundColor: '#F8FAFC', borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: '#E2E8F0', gap: rv(6), marginBottom: rv(14) },
  infoRow: { fontSize: rm(13), color: '#1E293B', fontWeight: '600' },
  infoLbl: { color: '#64748B', fontWeight: '700' },
  modalLbl: { fontSize: rm(13), fontWeight: '800', color: '#1E293B', marginBottom: rv(6) },
  detailsBox: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.md, padding: spacing.md, marginBottom: rv(14) },
  notesInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radius.md,
    padding: spacing.sm,
    fontSize: rm(13.5),
    color: '#0F172A',
    minHeight: rv(80),
    textAlignVertical: 'top',
  },
  saveBtn: {
    marginTop: rv(16),
    backgroundColor: '#0F766E',
    borderRadius: radius.md,
    paddingVertical: rv(14),
    alignItems: 'center',
  },
  saveBtnText: { fontSize: rm(15), fontWeight: '800', color: '#FFFFFF' },
});
