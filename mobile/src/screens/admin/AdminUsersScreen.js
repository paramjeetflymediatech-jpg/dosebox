import Ionicons from 'react-native-vector-icons/Ionicons';
import React, { useState, useEffect } from 'react';
import { 
  View, Text, StyleSheet, TouchableOpacity, FlatList, 
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl, Image, ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import api from '../../services/api';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';
import Pagination from '../../components/admin/Pagination';
import AdminListControls from '../../components/admin/AdminListControls';
import { getFullImageUrl } from '../../utils/image';
import { isStaffRole, getDepartmentForRole, PERMISSION_DEFINITIONS } from '../../utils/rbac';
import { exportRowsToCsvMobile } from '../../utils/exportCsv';
import { AlertService } from '../../services/AlertService';

export default function AdminUsersScreen({ navigation }) {
  const [data, setData] = useState([]);
  const [roles, setRoles] = useState([]);
  const [userTypeTab, setUserTypeTab] = useState('all'); // 'all' | 'customer' | 'employee'
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('date_desc');

  const getUserType = (item) => {
    if (item.userType) return item.userType;
    const roleName = (typeof item.role === 'string' ? item.role : item.role?.name) || (item.roleDetail && item.roleDetail.name) || 'Customer';
    return isStaffRole(roleName) ? 'employee' : 'customer';
  };

  const getUserDepartment = (item) => {
    if (item.department) return item.department;
    return getDepartmentForRole(item);
  };

  const customerCount = data.filter((u) => getUserType(u) === 'customer').length;
  const employeeCount = data.filter((u) => getUserType(u) === 'employee').length;
  const departmentOptions = Array.from(new Set(data.map((u) => getUserDepartment(u)).filter(Boolean)));

  let filteredData = data.filter(item => {
    if (!item || typeof item !== 'object') return false;
    const matchesSearch = Object.values(item).some(val => val !== null && val !== undefined && String(val).toLowerCase().includes(searchQuery.toLowerCase()));

    const uType = getUserType(item);
    if (userTypeTab !== 'all' && uType !== userTypeTab) return false;

    const uDept = getUserDepartment(item);
    if (departmentFilter !== 'all' && uDept.toLowerCase() !== departmentFilter.toLowerCase()) return false;

    if (registeredFrom.trim()) {
      const fromDt = new Date(registeredFrom.trim());
      if (!Number.isNaN(fromDt.getTime())) {
        fromDt.setHours(0, 0, 0, 0);
        if (new Date(item.createdAt) < fromDt) return false;
      }
    }
    if (registeredTo.trim()) {
      const toDt = new Date(registeredTo.trim());
      if (!Number.isNaN(toDt.getTime())) {
        toDt.setHours(23, 59, 59, 999);
        if (new Date(item.createdAt) > toDt) return false;
      }
    }
    
    let matchesStatus = true;
    const itemStatus = (item.status || 'active').toLowerCase();
    const itemRole = (typeof item.role === 'string' ? item.role : item.role?.name) || (item.roleDetail && item.roleDetail.name) || (item.roleId === 1 ? 'Admin' : 'Customer');

    if (statusFilter === 'Active') {
      matchesStatus = itemStatus === 'active';
    } else if (statusFilter === 'Inactive') {
      matchesStatus = itemStatus === 'inactive' || itemStatus === 'blocked';
    } else if (statusFilter !== 'All') {
      // Must be a role filter
      matchesStatus = itemRole.toLowerCase() === statusFilter.toLowerCase();
    }
    
    return matchesSearch && matchesStatus;
  });

  if (sortOrder === 'date_desc') {
    filteredData.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } else if (sortOrder === 'date_asc') {
    filteredData.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  } else if (sortOrder === 'name_asc') {
    filteredData.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (sortOrder === 'name_desc') {
    filteredData.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
  }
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
      const [res, rolesRes] = await Promise.all([
        api.get('/admin/users?limit=1000'),
        api.get('/admin/roles').catch(() => ({ data: { data: [] } })),
      ]);
      if (rolesRes.data?.data && Array.isArray(rolesRes.data.data)) {
        setRoles(rolesRes.data.data);
      }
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
      console.log('Error loading Users:', err);
      AlertService.show({ type: 'error', title: 'Error', message: 'Failed to load Users' });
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
    const defaultRoleId = item?.roleId || item?.roleDetail?.id || item?.role?.id || roles.find(r => r.name === 'Customer')?.id || 2;
    setFormData({
      name: item ? (item.name !== undefined ? String(item.name) : '') : '',
      email: item ? (item.email !== undefined ? String(item.email) : '') : '',
      phone: item ? (item.phone !== undefined ? String(item.phone) : '') : '',
      password: '',
      status: item?.status ? String(item.status) : 'active',
      roleId: defaultRoleId,
      role: item ? (item.role?.name || (typeof item.role === 'string' ? item.role : '')) : 'Customer',
    });
    setModalVisible(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        email: formData.email,
        phone: formData.phone || undefined,
        status: formData.status || 'active',
        roleId: formData.roleId || undefined,
        role: formData.role || undefined,
        ...(formData.password ? { password: formData.password } : {}),
      };
      if (isEditing && currentId) {
        await api.put('/admin/users/' + currentId, payload);
      } else {
        await api.post('/admin/users', payload);
      }
      setModalVisible(false);
      loadData();
    } catch (err) {
      console.log('Failed to save Users:', err);
      AlertService.show({ type: 'error', title: 'Error', message: err?.response?.data?.message || 'Failed to save Users' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id) => {
    AlertService.show({ type: 'warning', title: 'Delete', message: 'Are you sure you want to delete this item?', buttons: [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await api.delete('/admin/users/' + id);
            setData(data.filter(item => item.id !== id));
          } catch (err) {
            AlertService.show({ type: 'error', title: 'Error', message: 'Failed to delete item' });
          }
        } 
      }
    ]});
  };

  const renderItem = ({ item }) => {
    const formattedDate = new Date(item.createdAt).toLocaleDateString();
    const roleName = (typeof item.role === 'string' ? item.role : item.role?.name) || (item.roleDetail && item.roleDetail.name) || (item.roleId === 1 || item.roleId === '1' ? 'Admin' : 'Customer');
    const displayStatus = item.status || 'Active';
    const uType = getUserType(item);
    const uDept = getUserDepartment(item);
    
    return (
      <View style={[styles.card, { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          {item.avatar ? (
            <Image 
              source={{ uri: getFullImageUrl(item.avatar) }} 
              style={styles.cardAvatar} 
            />
          ) : (
            <View style={styles.placeholderAvatar}>
              <Text style={styles.placeholderAvatarText}>{item.name ? item.name.charAt(0).toUpperCase() : 'U'}</Text>
            </View>
          )}
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={[styles.cardTitle, {marginBottom: 0}]}>{item.name || 'Untitled'} <Text style={{fontSize: 12, color: '#94A3B8'}}>#{item.id}</Text></Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
              <View style={{ backgroundColor: uType === 'employee' ? '#EDE9FE' : '#E0F2FE', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 }}>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: uType === 'employee' ? '#6D28D9' : '#0369A1' }}>
                  {uType === 'employee' ? 'Employee' : 'Customer'}
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, color: '#475569', fontWeight: '600' }}>{roleName}</Text>
            </View>
            {uType === 'employee' && uDept ? (
              <Text style={{ fontSize: 11, color: '#0F766E', fontWeight: '600', marginTop: 2 }}>Dept: {uDept}</Text>
            ) : null}
          </View>
          <View style={{backgroundColor: displayStatus.toLowerCase() === 'active' ? '#DCFCE7' : '#FEE2E2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12}}>
            <Text style={{fontSize: 12, color: displayStatus.toLowerCase() === 'active' ? '#166534' : '#991B1B', fontWeight: '700', textTransform: 'capitalize'}}>
              {displayStatus}
            </Text>
          </View>
        </View>

        <View style={{ backgroundColor: '#F8FAFC', padding: 12, borderRadius: 8, marginBottom: 12 }}>
          <Text style={[styles.cardSubtitle, { color: '#334155' }]}>
            <Text style={{fontWeight: '700', color: '#0F172A'}}>Email:</Text> {item.email || 'N/A'}
          </Text>
          {item.phone ? (
            <Text style={[styles.cardSubtitle, { marginTop: 4, color: '#334155' }]}>
              <Text style={{fontWeight: '700', color: '#0F172A'}}>Phone:</Text> {item.phone}
            </Text>
          ) : null}
          <Text style={[styles.cardSubtitle, { marginTop: 4, color: '#334155' }]}>
            <Text style={{fontWeight: '700', color: '#0F172A'}}>Joined:</Text> {formattedDate}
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
          <Ionicons name="arrow-back" size={rs(24)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Users &amp; Employees</Text>
        <TouchableOpacity
          style={{ backgroundColor: '#CCFBF1', paddingHorizontal: rs(10), paddingVertical: rv(5), borderRadius: radius.sm }}
          onPress={() => {
            const rows = filteredData.map((u) => ({
              ID: u.id,
              Name: u.name || '',
              Type: getUserType(u) === 'employee' ? 'Company Employee' : 'Customer',
              Role: (typeof u.role === 'string' ? u.role : u.role?.name) || 'Customer',
              Department: getUserDepartment(u) || '',
              Email: u.email || '',
              Phone: u.phone || '',
              Status: u.status || 'Active',
              'Registered Date': u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '',
            }));
            exportRowsToCsvMobile(rows, `dosebox_${userTypeTab}_accounts`);
          }}
        >
          <Text style={{ fontSize: rm(11), fontWeight: '800', color: '#0F766E' }}>CSV</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1F5C52" />
        </View>
      ) : (
        <>
      {/* User Type Tabs (Customers vs Employees) */}
      <View style={{ backgroundColor: '#fff', paddingHorizontal: spacing.md, paddingTop: rv(10), borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
        <View style={{ flexDirection: 'row', gap: rs(8), marginBottom: rv(8) }}>
          {[
            { id: 'all', label: `All (${data.length})` },
            { id: 'customer', label: `Customers (${customerCount})` },
            { id: 'employee', label: `Employees (${employeeCount})` },
          ].map((tab) => {
            const active = userTypeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={{ flex: 1, paddingVertical: rv(7), borderRadius: radius.md, alignItems: 'center', backgroundColor: active ? '#1F5C52' : '#F1F5F9' }}
                onPress={() => { setUserTypeTab(tab.id); setCurrentPage(1); }}
              >
                <Text style={{ fontSize: rm(11.5), fontWeight: '800', color: active ? '#fff' : '#475569' }}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {userTypeTab !== 'customer' && departmentOptions.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: rs(6), paddingBottom: rv(8) }}>
            {['all', ...departmentOptions].map((dept) => {
              const active = departmentFilter === dept;
              return (
                <TouchableOpacity
                  key={dept}
                  style={{ paddingHorizontal: rs(10), paddingVertical: rv(4), borderRadius: radius.full, backgroundColor: active ? '#EDE9FE' : '#F8FAFC', borderWidth: 1, borderColor: active ? '#7C3AED' : '#E2E8F0' }}
                  onPress={() => { setDepartmentFilter(dept); setCurrentPage(1); }}
                >
                  <Text style={{ fontSize: rm(11), fontWeight: '700', color: active ? '#5B21B6' : '#64748B' }}>
                    {dept === 'all' ? 'All Depts' : dept}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        <View style={{ flexDirection: 'row', gap: rs(6), paddingBottom: rv(8) }}>
          <TextInput
            style={{ flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.sm, paddingHorizontal: rs(8), paddingVertical: rv(5), fontSize: rm(11.5), color: '#0F172A' }}
            value={registeredFrom}
            onChangeText={(v) => { setRegisteredFrom(v); setCurrentPage(1); }}
            placeholder="Reg From (YYYY-MM-DD)"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={{ flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.sm, paddingHorizontal: rs(8), paddingVertical: rv(5), fontSize: rm(11.5), color: '#0F172A' }}
            value={registeredTo}
            onChangeText={(v) => { setRegisteredTo(v); setCurrentPage(1); }}
            placeholder="Reg To (YYYY-MM-DD)"
            placeholderTextColor="#94A3B8"
          />
        </View>
      </View>

      {/* AdminListControls for Search, Filter, Sort */}
      <AdminListControls
        searchQuery={searchQuery}
        onSearchChange={(text) => { setSearchQuery(text); setCurrentPage(1); }}
        filterOptions={[
          { id: 'All', label: 'All Users' },
          { id: 'Active', label: 'Active Users' },
          { id: 'Inactive', label: 'Inactive Users' },
          ...Array.from(new Set(data.map(item => (typeof item.role === 'string' ? item.role : item.role?.name) || (item.roleDetail && item.roleDetail.name) || (item.roleId === 1 ? 'Admin' : 'Customer'))))
            .filter(Boolean)
            .map(role => ({ id: role, label: `Role: ${role}` }))
        ]}
        filterValue={statusFilter}
        onFilterChange={(val) => { setStatusFilter(val); setCurrentPage(1); }}
        sortOptions={[
          { id: 'date_desc', label: 'Newest First' },
          { id: 'date_asc', label: 'Oldest First' },
          { id: 'name_asc', label: 'Name (A-Z)' },
          { id: 'name_desc', label: 'Name (Z-A)' },
        ]}
        sortValue={sortOrder}
        onSortChange={(val) => { setSortOrder(val); setCurrentPage(1); }}
      />

      <FlatList
          data={paginatedData}
          keyExtractor={item => item.id ? item.id.toString() : Math.random().toString()}
          contentContainerStyle={styles.listContent}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>📭</Text>
              <Text style={styles.emptyText}>No users found.</Text>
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
              <Text style={styles.modalTitle}>{isEditing ? 'Edit' : 'Add'} Users</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} hitSlop={{top:10, bottom:10, left:10, right:10}}>
                <Text style={styles.closeIcon}>✕</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={[{}]} 
              keyExtractor={() => 'form'}
              contentContainerStyle={styles.formScroll}
              renderItem={() => (
                <View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Name *</Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.name || '')}
                  onChangeText={txt => setFormData({...formData, name: txt})}
                  placeholder="Enter name"
                  placeholderTextColor="#94A3B8"
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Email *</Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.email || '')}
                  onChangeText={txt => setFormData({...formData, email: txt})}
                  placeholder="Enter email"
                  placeholderTextColor="#94A3B8"
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Phone</Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.phone || '')}
                  onChangeText={txt => setFormData({...formData, phone: txt})}
                  placeholder="Enter phone number"
                  placeholderTextColor="#94A3B8"
                  keyboardType="phone-pad"
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>
                  {isEditing ? 'New Password (leave blank to keep current)' : 'Password *'}
                </Text>
                <TextInput
                  style={[styles.input, null]}
                  value={String(formData.password || '')}
                  onChangeText={txt => setFormData({...formData, password: txt})}
                  placeholder={isEditing ? 'Optional new password' : 'Enter password'}
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  multiline={false}
                  numberOfLines={1}
                />
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Account Status</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {['active', 'suspended'].map((st) => {
                    const isActive = (formData.status || 'active') === st;
                    const activeColor = st === 'suspended' ? '#B91C1C' : '#1F5C52';
                    const activeBg = st === 'suspended' ? '#FEE2E2' : '#EAF4F2';
                    return (
                      <TouchableOpacity
                        key={st}
                        onPress={() => setFormData({ ...formData, status: st })}
                        style={{
                          flex: 1,
                          paddingVertical: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: isActive ? activeColor : '#E2E8F0',
                          backgroundColor: isActive ? activeBg : '#F8FAFC',
                          alignItems: 'center',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: isActive ? '700' : '600',
                            color: isActive ? activeColor : '#475569',
                            textTransform: 'capitalize',
                          }}
                        >
                          {st}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <View style={styles.fieldBox}>
                <Text style={styles.fieldLabel}>Role / Department</Text>
                {roles.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {roles.map((r) => {
                      const active = Number(formData.roleId) === Number(r.id);
                      return (
                        <TouchableOpacity
                          key={r.id}
                          onPress={() => setFormData({ ...formData, roleId: r.id, role: r.name })}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: active ? '#1F5C52' : '#E2E8F0',
                            backgroundColor: active ? '#EAF4F2' : '#F8FAFC',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: active ? '700' : '600', color: active ? '#1F5C52' : '#475569' }}>
                            {r.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : (
                  <TextInput
                    style={[styles.input, null]}
                    value={String(formData.role || '')}
                    onChangeText={txt => setFormData({...formData, role: txt})}
                    placeholder="Super Administrator / Stockist / Packaging Team / Dispatch Team"
                    placeholderTextColor="#94A3B8"
                    multiline={false}
                    numberOfLines={1}
                  />
                )}
              </View>
              {(() => {
                const selectedRole = roles.find((r) => Number(r.id) === Number(formData.roleId));
                const activePerms = Array.isArray(selectedRole?.permissions) ? selectedRole.permissions : [];
                const permLabels = activePerms.map((key) => {
                  const found = PERMISSION_DEFINITIONS.find((p) => p.key === key);
                  return found ? found.label : key;
                });
                return (
                  <View
                    style={{
                      backgroundColor: '#F8FAFC',
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                      borderRadius: 12,
                      padding: 12,
                      marginBottom: rv(12),
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="shield-checkmark-outline" size={16} color="#1F5C52" />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A', textTransform: 'uppercase' }}>
                          Team Authorizations ({permLabels.length})
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => {
                          setModalVisible(false);
                          navigation.navigate('AdminRoles');
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#1F5C52' }}>
                          Manage Team Authorizations →
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {permLabels.length > 0 ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {permLabels.map((label) => (
                          <View
                            key={label}
                            style={{
                              backgroundColor: '#EAF4F2',
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 8,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '600', color: '#1F5C52' }}>
                              {label}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={{ fontSize: 12, color: '#64748B' }}>
                        No team portal authorizations assigned to this role.
                      </Text>
                    )}
                  </View>
                );
              })()}
                </View>
              )}
            />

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
  cardAvatar: { width: rv(48), height: rv(48), borderRadius: rv(24), marginRight: rv(12) },
  placeholderAvatar: { width: rv(48), height: rv(48), borderRadius: rv(24), marginRight: rv(12), backgroundColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  placeholderAvatarText: { fontSize: rm(20), color: '#64748B', fontWeight: '700' },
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
});
