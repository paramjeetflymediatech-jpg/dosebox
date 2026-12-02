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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { exportRowsToCsvMobile } from '../../utils/exportCsv';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

const TICKET_STATUSES = ['Open', 'In Progress', 'Resolved'];

export default function AdminSupportScreen({ navigation }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selected, setSelected] = useState(null);
  const [updating, setUpdating] = useState(false);

  const fetchTickets = useCallback(async () => {
    try {
      const res = await api.get('/admin/support');
      if (res.data?.success) {
        setTickets(res.data.data || []);
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Load Failed',
        message: err?.response?.data?.message || 'Could not load support tickets.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleUpdateStatus = async (ticketId, nextStatus) => {
    setUpdating(true);
    try {
      const res = await api.patch(`/admin/support/${ticketId}`, { status: nextStatus });
      if (res.data?.success) {
        setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status: nextStatus } : t)));
        if (selected?.id === ticketId) setSelected((prev) => ({ ...prev, status: nextStatus }));
      }
    } catch {
      AlertService.show({ type: 'error', title: 'Update Failed', message: 'Could not update ticket status.' });
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = (ticketId) => {
    AlertService.show({
      type: 'warning',
      title: 'Delete Ticket?',
      message: 'Remove this support ticket permanently?',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete(`/admin/support/${ticketId}`);
              if (res.data?.success) {
                setTickets((prev) => prev.filter((t) => t.id !== ticketId));
                if (selected?.id === ticketId) setSelected(null);
              }
            } catch {
              AlertService.show({ type: 'error', title: 'Error', message: 'Failed to delete ticket.' });
            }
          },
        },
      ],
    });
  };

  const filtered = tickets.filter((t) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      `${t.name} ${t.email} ${t.phone} ${t.issueType} ${t.orderId || ''} ${t.message || ''}`
        .toLowerCase()
        .includes(q);
    const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleExportCsv = () => {
    const rows = filtered.map((t) => ({
      ID: t.id,
      Name: t.name,
      Email: t.email,
      Phone: t.phone,
      'Issue Type': t.issueType,
      'Order ID': t.orderId || '',
      Message: t.message,
      Status: t.status,
      Date: t.createdAt ? new Date(t.createdAt).toLocaleString() : '',
    }));
    exportRowsToCsvMobile(rows, 'dosebox_support_tickets');
  };

  const statusColor = (st) => {
    if (st === 'Resolved') return { bg: '#DCFCE7', text: '#166534' };
    if (st === 'In Progress') return { bg: '#FEF3C7', text: '#B45309' };
    return { bg: '#FEE2E2', text: '#B91C1C' };
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={rs(22)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Support Tickets</Text>
        <TouchableOpacity onPress={handleExportCsv} style={styles.csvBtn}>
          <Text style={styles.csvBtnText}>CSV</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.filterWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={rs(16)} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search customer, email, order ID..."
            placeholderTextColor="#94A3B8"
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), marginTop: rv(8) }}>
          {['All', ...TICKET_STATUSES].map((st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity key={st} style={[styles.pill, active && styles.pillActive]} onPress={() => setStatusFilter(st)}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{st}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: rv(60) }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchTickets(); }} colors={['#0F766E']} />}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: rv(60) }}>
              <Text style={{ fontSize: rm(15), color: '#64748B' }}>No support tickets found.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const c = statusColor(item.status);
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nameText}>{item.name}</Text>
                    <Text style={styles.metaText}>{item.issueType}{item.orderId ? ` • #${item.orderId}` : ''}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: c.bg }]}>
                    <Text style={[styles.badgeText, { color: c.text }]}>{item.status}</Text>
                  </View>
                </View>
                <Text style={styles.msgText} numberOfLines={2}>{item.message}</Text>
                <View style={styles.cardFooter}>
                  <Text style={styles.dateText}>{item.email}</Text>
                  <View style={{ flexDirection: 'row', gap: rs(8) }}>
                    <TouchableOpacity style={styles.viewBtn} onPress={() => setSelected(item)}>
                      <Text style={styles.viewBtnText}>Manage</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.delBtn} onPress={() => handleDelete(item.id)}>
                      <Ionicons name="trash-outline" size={rs(15)} color="#DC2626" />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selected?.name}</Text>
              <TouchableOpacity onPress={() => setSelected(null)} style={{ padding: rs(6) }}>
                <Ionicons name="close" size={rs(22)} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ padding: spacing.md }}>
              <Text style={styles.detailLine}>Issue: {selected?.issueType}</Text>
              <Text style={styles.detailLine}>Contact: {selected?.phone} • {selected?.email}</Text>
              {selected?.orderId ? <Text style={styles.detailLine}>Order ID: {selected.orderId}</Text> : null}
              <View style={styles.msgBox}>
                <Text style={{ fontSize: rm(13), color: '#1E293B', lineHeight: rm(19) }}>{selected?.message}</Text>
              </View>
              <Text style={{ fontSize: rm(13), fontWeight: '800', color: '#0F172A', marginBottom: rv(8) }}>Update Ticket Status</Text>
              <View style={{ flexDirection: 'row', gap: rs(8) }}>
                {TICKET_STATUSES.map((st) => {
                  const active = selected?.status === st;
                  return (
                    <TouchableOpacity
                      key={st}
                      disabled={updating}
                      style={[styles.pill, { flex: 1, alignItems: 'center', paddingVertical: rv(10) }, active && styles.pillActive]}
                      onPress={() => handleUpdateStatus(selected.id, st)}
                    >
                      <Text style={[styles.pillText, active && styles.pillTextActive]}>{st}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ height: rv(24) }} />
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
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#FFFFFF', paddingHorizontal: spacing.md, paddingVertical: rv(12),
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: rs(6) },
  headerTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  csvBtn: { backgroundColor: '#CCFBF1', paddingHorizontal: rs(10), paddingVertical: rv(6), borderRadius: radius.md },
  csvBtnText: { fontSize: rm(12), fontWeight: '800', color: '#0F766E' },
  filterWrap: { backgroundColor: '#FFFFFF', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: rs(8), backgroundColor: '#F8FAFC',
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.full, paddingHorizontal: rs(12), height: rv(40),
  },
  searchInput: { flex: 1, fontSize: rm(13.5), color: '#0F172A' },
  pill: { paddingHorizontal: rs(12), paddingVertical: rv(6), borderRadius: radius.full, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  pillActive: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  pillText: { fontSize: rm(12), fontWeight: '700', color: '#475569' },
  pillTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: radius.lg, padding: spacing.md, marginBottom: rv(10), borderWidth: 1, borderColor: '#E2E8F0' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: rs(8) },
  nameText: { fontSize: rm(15), fontWeight: '800', color: '#0F172A' },
  metaText: { fontSize: rm(12), color: '#64748B', marginTop: 2 },
  badge: { paddingHorizontal: rs(9), paddingVertical: rv(4), borderRadius: radius.full },
  badgeText: { fontSize: rm(11), fontWeight: '800' },
  msgText: { fontSize: rm(12.5), color: '#334155', marginTop: rv(8) },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: rv(10), paddingTop: rv(8), borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  dateText: { fontSize: rm(11.5), color: '#64748B', flex: 1 },
  viewBtn: { backgroundColor: '#CCFBF1', paddingHorizontal: rs(10), paddingVertical: rv(6), borderRadius: radius.sm },
  viewBtnText: { fontSize: rm(12), fontWeight: '800', color: '#0F766E' },
  delBtn: { backgroundColor: '#FEE2E2', padding: rv(6), borderRadius: radius.sm },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  modalTitle: { fontSize: rm(17), fontWeight: '800', color: '#0F172A' },
  detailLine: { fontSize: rm(13), color: '#334155', fontWeight: '600', marginBottom: rv(4) },
  msgBox: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.md, padding: spacing.md, marginVertical: rv(12) },
});
