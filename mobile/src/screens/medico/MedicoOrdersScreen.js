import Ionicons from 'react-native-vector-icons/Ionicons';
import React, { useState, useEffect } from 'react';
import { 
  View, Text, StyleSheet, TouchableOpacity, FlatList, 
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl, ScrollView 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import api from '../../services/api';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';
import Pagination from '../../components/admin/Pagination';
import { AlertService } from '../../services/AlertService';
import {
  ORDER_WORKFLOW_STEPS,
  STEP_METADATA,
  normalizeOrderStatus,
  getNextAllowedStatuses,
  getOrderActivityChecklist,
  validateDeliveryPaymentAuditControl,
} from '../../utils/orderWorkflow';

export default function MedicoOrdersScreen({ navigation }) {
  const [data, setData] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const filteredData = data.filter(item => Object.values(item).some(val => String(val).toLowerCase().includes(searchQuery.toLowerCase())));
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const paginatedData = filteredData.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  const [modalVisible, setModalVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentId, setCurrentId] = useState(null);
  const [formData, setFormData] = useState({});
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    try {
      const res = await api.get('/orders?limit=500');
      if (res.data?.success) {
        let items = res.data.data;
        if (!items) {
          const keys = Object.keys(res.data);
          const arrayKey = keys.find(k => Array.isArray(res.data[k]));
          if (arrayKey) items = res.data[arrayKey];
        }
        setData(Array.isArray(items) ? items : []);
      }
    } catch (err) {
      console.log('Error loading Orders:', err);
      AlertService.show({ type: 'error', title: 'Error', message: 'Failed to load Orders' });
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

  const handleOpenModal = (item = null) => {
    setIsEditing(!!item);
    setCurrentId(item ? item.id : null);
    const curStatus = item ? normalizeOrderStatus(item.status) : 'Order Pending';
    setFormData({
      status: curStatus,
      currentOrder: item || null,
      paymentStatus: item ? (item.paymentStatus !== undefined ? String(item.paymentStatus) : '') : '',
      courierName: item ? (item.courierName !== undefined ? String(item.courierName) : '') : '',
      trackingId: item ? (item.trackingId !== undefined ? String(item.trackingId) : '') : '',
      remarks: item ? (item.remarks !== undefined ? String(item.remarks) : '') : '',
    });
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (isEditing && formData.currentOrder) {
      const audit = validateDeliveryPaymentAuditControl(formData.currentOrder, formData.status, formData.paymentStatus);
      if (!audit.allowed) {
        AlertService.show({ type: 'error', title: 'Audit Control Block', message: audit.message });
        return;
      }
    }
    setSaving(true);
    try {
      const targetNorm = normalizeOrderStatus(formData.status);
      if (isEditing && currentId) {
        await api.put('/orders/' + currentId, {
          status: formData.status,
          paymentStatus: formData.paymentStatus,
          courierName: formData.courierName,
          trackingId: formData.trackingId,
          remarks: formData.remarks,
          department: STEP_METADATA[targetNorm]?.department || 'Pharmacy / Rx Review',
        });
      } else {
        await api.post('/orders', formData);
      }
      setModalVisible(false);
      loadData();
    } catch (err) {
      console.log('Failed to save Orders:', err);
      AlertService.show({ type: 'error', title: 'Error', message: err?.response?.data?.message || 'Failed to save Orders' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id) => {
    AlertService.show({ type: 'warning', title: 'Delete', message: 'Are you sure you want to delete this item?', buttons: [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await api.delete('/orders/' + id);
            setData(data.filter(item => item.id !== id));
          } catch (err) {
            AlertService.show({ type: 'error', title: 'Error', message: 'Failed to delete item' });
          }
        } 
      }
    ]});
  };

  const renderItem = ({ item }) => {
    const formattedDate = new Date(item.createdAt).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return (
      <View style={[styles.card, { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text style={[styles.cardTitle, {marginBottom: 0}]}>{"Order #" + item.id}</Text>
          <View style={{backgroundColor: item.status === 'Delivered' ? '#DCFCE7' : '#FEF9C3', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12}}>
            <Text style={{fontSize: 12, color: item.status === 'Delivered' ? '#166534' : '#854D0E', fontWeight: '700'}}>
              {item.status}
            </Text>
          </View>
        </View>

        <View style={{ backgroundColor: '#F8FAFC', padding: 12, borderRadius: 8, marginBottom: 12 }}>
          <Text style={[styles.cardSubtitle, { color: '#334155' }]}>
            <Text style={{fontWeight: '700', color: '#0F172A'}}>Customer:</Text> {item.user?.name || 'Guest'}
          </Text>
          <Text style={[styles.cardSubtitle, { marginTop: 4, color: '#334155' }]}>
            <Text style={{fontWeight: '700', color: '#0F172A'}}>Date:</Text> {formattedDate}
          </Text>
          <Text style={[styles.cardSubtitle, { marginTop: 4, color: '#334155' }]}>
            <Text style={{fontWeight: '700', color: '#0F172A'}}>Payment:</Text> {item.paymentMethod || 'N/A'} ({item.paymentStatus || 'Unpaid'})
          </Text>
          <Text style={[styles.cardSubtitle, { marginTop: 6, color: '#0284C7', fontWeight: '700', fontSize: 16 }]}>
            {"Total: ₹" + (item.finalAmount || item.totalAmount || 0)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <TouchableOpacity style={[styles.actionBtn, {backgroundColor: '#E0F2FE'}]} onPress={() => handleOpenModal(item)}>
            <Ionicons name="pencil-outline" size={rm(18)} color="#0284C7" />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionBtn, {backgroundColor: '#FEE2E2'}]} onPress={() => handleDelete(item.id)}>
            <Ionicons name="trash-outline" size={rm(18)} color="#DC2626" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Orders</Text>
        <View style={{ width: rm(24) }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1F5C52" />
        </View>
      ) : (
        <>
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={rs(20)} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={(text) => {
            setSearchQuery(text);
            setCurrentPage(1);
          }}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={rs(20)} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
          data={paginatedData}
            keyExtractor={item => item.id ? item.id.toString() : Math.random().toString()}
            contentContainerStyle={styles.listContent}
            renderItem={renderItem}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyIcon}>📭</Text>
                <Text style={styles.emptyText}>No orders found.</Text>
              </View>
            }
          ListFooterComponent={
            <Pagination 
              currentPage={currentPage}
              totalItems={typeof filteredData !== 'undefined' ? filteredData.length : data.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
            />
          }
          />
        </>
      )}

      <TouchableOpacity style={styles.fab} onPress={() => handleOpenModal()} activeOpacity={0.8}>
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{isEditing ? 'Edit' : 'Add'} Orders</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                <Text style={styles.closeIcon}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.formScroll}>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Workflow Step (Strict Order)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {(formData.currentOrder
                    ? [normalizeOrderStatus(formData.currentOrder.status), ...getNextAllowedStatuses(formData.currentOrder)]
                    : ORDER_WORKFLOW_STEPS
                  ).map(s => (
                    <TouchableOpacity 
                      key={s}
                      style={[styles.statusPill, formData.status === s ? styles.statusPillActive : null]}
                      onPress={() => setFormData({...formData, status: s})}
                    >
                      <Text style={[styles.statusPillText, formData.status === s ? styles.statusPillTextActive : null]}>
                        {formData.currentOrder && s !== normalizeOrderStatus(formData.currentOrder.status) ? `→ ${s}` : s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              {formData.currentOrder && (
                <View style={styles.fieldBox}>
                  <Text style={styles.fieldLabel}>Activity Checklist</Text>
                  <View style={{ marginTop: 6, gap: 6 }}>
                    {getOrderActivityChecklist(formData.currentOrder).map((item) => (
                      <View key={item.step} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                        <Text style={{ fontSize: 12, color: '#1E293B', fontWeight: '600' }}>{item.stepNumber}. {item.step}</Text>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: item.color }}>{item.stateLabel}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Remarks</Text>
                <TextInput
                  style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  value={String(formData.remarks || '')}
                  onChangeText={txt => setFormData({...formData, remarks: txt})}
                  placeholder="Add notes..."
                  placeholderTextColor="#94A3B8"
                  multiline
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Payment Status *</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {['Unpaid', 'Paid', 'Failed'].map(s => (
                    <TouchableOpacity 
                      key={s}
                      style={[styles.statusPill, formData.paymentStatus === s ? styles.statusPillActive : null]}
                      onPress={() => setFormData({...formData, paymentStatus: s})}
                    >
                      <Text style={[styles.statusPillText, formData.paymentStatus === s ? styles.statusPillTextActive : null]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Courier Name</Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.courierName || '')}
                  onChangeText={txt => setFormData({...formData, courierName: txt})}
                  placeholder="e.g. Shiprocket / Delhivery"
                  placeholderTextColor="#94A3B8"
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Tracking / AWB ID</Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.trackingId || '')}
                  onChangeText={txt => setFormData({...formData, trackingId: txt})}
                  placeholder="Enter Shiprocket AWB / tracking ID"
                  placeholderTextColor="#94A3B8"
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  searchContainer: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC',
    marginHorizontal: spacing.md, marginTop: rv(16), marginBottom: rv(12), paddingHorizontal: spacing.md,
    height: rv(48), borderRadius: radius.full, borderWidth: 1, borderColor: '#E2E8F0',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2
  },
  searchInput: { flex: 1, marginLeft: rs(8), fontSize: rm(15), color: '#0F172A', fontWeight: '500' },
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', paddingHorizontal: spacing.md, paddingTop: rv(12), paddingBottom: rv(14),
    borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  backButton: { padding: rv(4) },
  backIcon: { fontSize: rm(24), color: '#0F172A', fontWeight: '300' },
  headerTitle: { fontSize: rm(20), fontWeight: '700', color: '#0F172A', letterSpacing: -0.3 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: spacing.md, paddingBottom: rv(100) },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', 
    borderRadius: radius.md, padding: spacing.md, marginBottom: rv(12),
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1
  },
  cardBody: { flex: 1, paddingRight: rv(12) },
  cardTitle: { fontSize: rm(16), fontWeight: '700', color: '#0F172A', marginBottom: rv(4) },
  cardSubtitle: { fontSize: rm(14), color: '#64748B', lineHeight: rv(20) },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: rv(8) },
  actionBtn: { padding: rv(8), backgroundColor: '#F1F5F9', borderRadius: radius.sm },
  actionTextEdit: { fontSize: rm(16) },
  actionTextDelete: { fontSize: rm(16) },
  emptyBox: { alignItems: 'center', justifyContent: 'center', marginTop: rv(60) },
  emptyIcon: { fontSize: rm(48), marginBottom: rv(12) },
  emptyText: { fontSize: rm(16), color: '#64748B', fontWeight: '500' },
  fab: {
    position: 'absolute', bottom: rv(24), right: rv(24),
    width: rv(56), height: rv(56), borderRadius: rv(28), backgroundColor: '#1F5C52',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#1F5C52', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6
  },
  fabIcon: { color: '#fff', fontSize: rm(32), fontWeight: '300', marginTop: -rv(4) },
  
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  modalTitle: { fontSize: rm(18), fontWeight: '700', color: '#0F172A' },
  closeIcon: { fontSize: rm(20), color: '#64748B' },
  formScroll: { padding: spacing.lg },
  fieldBox: { marginBottom: rv(16) },
  fieldLabel: { fontSize: rm(13), fontWeight: '600', color: '#475569', textTransform: 'uppercase', marginBottom: rv(8) },
  input: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.md, paddingHorizontal: rv(16), paddingVertical: rv(14), fontSize: rm(15), color: '#0F172A' },
  textArea: { height: rv(100), textAlignVertical: 'top' },
  modalFooter: { flexDirection: 'row', padding: spacing.lg, borderTopWidth: 1, borderTopColor: '#F1F5F9', gap: rv(12) },
  cancelBtn: { flex: 1, paddingVertical: rv(16), backgroundColor: '#F1F5F9', borderRadius: radius.md, alignItems: 'center' },
  cancelBtnText: { color: '#475569', fontWeight: '600', fontSize: rm(15) },
  saveBtn: { flex: 1, paddingVertical: rv(16), backgroundColor: '#1F5C52', borderRadius: radius.md, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '600', fontSize: rm(15) },
  statusPill: { paddingHorizontal: rs(16), paddingVertical: rv(8), borderRadius: radius.full, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  statusPillActive: { backgroundColor: '#EAF4F2', borderColor: '#1F5C52' },
  statusPillText: { fontSize: rm(13), color: '#64748B', fontWeight: '600' },
  statusPillTextActive: { color: '#1F5C52', fontWeight: '700' },
});
