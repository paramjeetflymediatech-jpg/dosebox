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
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import {
  PERMISSION_DEFINITIONS,
  normalizeRoleName,
  isSuperAdminRole,
} from '../../utils/rbac';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

const PERM_CATEGORIES = [
  'Order Workflow',
  'Department Modules',
  'System Administration',
];

export default function AdminRolesScreen({ navigation }) {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState(PERMISSION_DEFINITIONS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  // Create Role Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState(['dashboard.view']);
  const [creating, setCreating] = useState(false);

  // Edit Permissions Modal
  const [editingRole, setEditingRole] = useState(null);
  const [editDesc, setEditDesc] = useState('');
  const [editPerms, setEditPerms] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadRoles = useCallback(async () => {
    try {
      const res = await api.get('/admin/roles');
      if (res.data?.success) {
        setRoles(res.data.data || []);
        if (Array.isArray(res.data.permissionCatalog) && res.data.permissionCatalog.length > 0) {
          setCatalog(res.data.permissionCatalog);
        }
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Access Error',
        message: err?.response?.data?.message || 'Failed to load roles & permissions.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRoles();
  };

  const togglePerm = (list, setter, key) => {
    if (list.includes(key)) {
      setter(list.filter((k) => k !== key));
    } else {
      setter([...list, key]);
    }
  };

  const openEditModal = (role) => {
    setEditingRole(role);
    setEditDesc(role.description || '');
    setEditPerms(Array.isArray(role.permissions) ? role.permissions : []);
  };

  const handleSavePermissions = async () => {
    if (!editingRole) return;
    setSaving(true);
    try {
      const res = await api.put('/admin/roles', {
        id: editingRole.id,
        description: editDesc.trim(),
        permissions: editPerms,
      });
      if (res.data?.success) {
        // Refresh cached permissions if current user belongs to edited role
        try {
          const userStr = await AsyncStorage.getItem('user');
          if (userStr) {
            const parsedUser = JSON.parse(userStr);
            if (Number(parsedUser.roleId) === Number(editingRole.id) || parsedUser.role === editingRole.name) {
              await AsyncStorage.setItem(
                'user',
                JSON.stringify({ ...parsedUser, permissions: res.data.data?.permissions || editPerms })
              );
            }
          }
        } catch {}

        setEditingRole(null);
        await loadRoles();
        AlertService.show({
          type: 'success',
          title: 'Authorizations Updated',
          message: `Updated permissions for ${editingRole.name}.`,
        });
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Save Failed',
        message: err?.response?.data?.message || 'Could not update role permissions.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async () => {
    if (!newRoleName.trim()) {
      AlertService.show({ type: 'warning', title: 'Required', message: 'Please enter a role / team name.' });
      return;
    }
    setCreating(true);
    try {
      const res = await api.post('/admin/roles', {
        name: newRoleName.trim(),
        description: newRoleDesc.trim(),
        permissions: newRolePerms,
      });
      if (res.data?.success) {
        setCreateOpen(false);
        setNewRoleName('');
        setNewRoleDesc('');
        setNewRolePerms(['dashboard.view']);
        await loadRoles();
        AlertService.show({
          type: 'success',
          title: 'Role Created',
          message: `Created role "${res.data.data?.name}".`,
        });
      }
    } catch (err) {
      AlertService.show({
        type: 'error',
        title: 'Creation Failed',
        message: err?.response?.data?.message || 'Could not create role.',
      });
    } finally {
      setCreating(false);
    }
  };

  const getRoleBadgeColors = (name) => {
    const norm = normalizeRoleName(name);
    if (norm === 'Super Administrator') return { bg: '#F3E8FF', text: '#7E22CE' };
    if (norm === 'Main Administrator') return { bg: '#FFE4E6', text: '#BE123C' };
    if (norm === 'Prescription Review Team') return { bg: '#CCFBF1', text: '#0F766E' };
    if (norm === 'Stockist') return { bg: '#FFEDD5', text: '#C2410C' };
    if (norm === 'Packaging Team') return { bg: '#FEF3C7', text: '#B45309' };
    if (norm === 'Dispatch Team') return { bg: '#DBEAFE', text: '#1D4ED8' };
    return { bg: '#F1F5F9', text: '#475569' };
  };

  const filteredRoles = roles.filter((r) =>
    `${r.name} ${r.description || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  const renderPermissionPicker = (selectedList, setter) => (
    <View style={{ gap: rv(14), marginTop: rv(8) }}>
      {PERM_CATEGORIES.map((category) => {
        const items = catalog.filter((p) => p.category === category);
        if (items.length === 0) return null;
        return (
          <View key={category} style={styles.permCatBox}>
            <Text style={styles.permCatTitle}>{category}</Text>
            {items.map((perm) => {
              const enabled = selectedList.includes(perm.key);
              return (
                <View key={perm.key} style={styles.permSwitchRow}>
                  <View style={{ flex: 1, paddingRight: rs(10) }}>
                    <Text style={styles.permLabel}>{perm.label}</Text>
                    <Text style={styles.permDesc}>{perm.description}</Text>
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={() => togglePerm(selectedList, setter, perm.key)}
                    trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );

  const renderItem = ({ item }) => {
    const colors = getRoleBadgeColors(item.name);
    const superAdmin = Boolean(item.isSuperAdmin || isSuperAdminRole(item.name));
    const perms = Array.isArray(item.permissions) ? item.permissions : [];

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.roleIconBox, { backgroundColor: colors.bg }]}>
            <Ionicons name={superAdmin ? 'shield-checkmark' : 'people'} size={rs(20)} color={colors.text} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.roleName}>{item.name}</Text>
            <Text style={styles.roleDesc} numberOfLines={2}>
              {item.description || 'Custom department or staff authorization role.'}
            </Text>
          </View>
          <View style={[styles.countPill, { backgroundColor: colors.bg }]}>
            <Text style={[styles.countPillText, { color: colors.text }]}>{perms.length} perms</Text>
          </View>
        </View>

        <View style={styles.permChipsWrap}>
          {perms.slice(0, 6).map((key) => {
            const def = catalog.find((d) => d.key === key);
            return (
              <View key={key} style={styles.permChip}>
                <Text style={styles.permChipText}>{def?.label || key}</Text>
              </View>
            );
          })}
          {perms.length > 6 && (
            <View style={[styles.permChip, { backgroundColor: '#E2E8F0' }]}>
              <Text style={styles.permChipText}>+{perms.length - 6} more</Text>
            </View>
          )}
        </View>

        <View style={styles.cardFooter}>
          {superAdmin ? (
            <View style={styles.lockedNote}>
              <Ionicons name="lock-closed" size={rs(13)} color="#7E22CE" />
              <Text style={styles.lockedNoteText}>Full System Authorization (Protected)</Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.editPermsBtn} onPress={() => openEditModal(item)}>
              <Ionicons name="options-outline" size={rs(15)} color="#FFFFFF" />
              <Text style={styles.editPermsBtnText}>Manage Team Authorizations</Text>
            </TouchableOpacity>
          )}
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
        <Text style={styles.headerTitle}>Team Authorizations</Text>
        <TouchableOpacity
          onPress={() => {
            setNewRoleName('');
            setNewRoleDesc('');
            setNewRolePerms(['dashboard.view']);
            setCreateOpen(true);
          }}
          style={styles.addBtn}
        >
          <Ionicons name="add" size={rs(16)} color="#FFFFFF" />
          <Text style={styles.addBtnText}>New Role</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={rs(16)} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search team role or permission..."
            placeholderTextColor="#94A3B8"
          />
        </View>
        <TouchableOpacity style={styles.assignTeamBtn} onPress={() => navigation.navigate('AdminUsers')}>
          <Ionicons name="person-add-outline" size={rs(14)} color="#0F766E" />
          <Text style={styles.assignTeamText}>Assign Users &amp; Credentials →</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F766E" />
        </View>
      ) : (
        <FlatList
          data={filteredRoles}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: rv(60) }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0F766E']} />}
        />
      )}

      {/* Edit Team Authorizations Modal */}
      <Modal visible={!!editingRole} transparent animationType="slide" onRequestClose={() => setEditingRole(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalOverline}>AUTHORIZE TEAM</Text>
                <Text style={styles.modalTitle}>{editingRole?.name}</Text>
              </View>
              <TouchableOpacity onPress={() => setEditingRole(null)} style={{ padding: rs(6) }}>
                <Ionicons name="close" size={rs(22)} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ padding: spacing.md }} showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLbl}>Team / Role Description</Text>
              <TextInput
                style={styles.input}
                value={editDesc}
                onChangeText={setEditDesc}
                placeholder="Describe responsibilities of this team..."
                placeholderTextColor="#94A3B8"
                multiline
              />

              <Text style={[styles.inputLbl, { marginTop: rv(12) }]}>
                Active Authorizations ({editPerms.length})
              </Text>
              {renderPermissionPicker(editPerms, setEditPerms)}

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.7 }]}
                onPress={handleSavePermissions}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Save Team Authorizations</Text>}
              </TouchableOpacity>
              <View style={{ height: rv(24) }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Create New Team Role Modal */}
      <Modal visible={createOpen} transparent animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Team Role</Text>
              <TouchableOpacity onPress={() => setCreateOpen(false)} style={{ padding: rs(6) }}>
                <Ionicons name="close" size={rs(22)} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ padding: spacing.md }} showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLbl}>Role / Team Name *</Text>
              <TextInput
                style={styles.input}
                value={newRoleName}
                onChangeText={setNewRoleName}
                placeholder="e.g., Cold-Chain Auditors"
                placeholderTextColor="#94A3B8"
              />

              <Text style={[styles.inputLbl, { marginTop: rv(10) }]}>Description</Text>
              <TextInput
                style={styles.input}
                value={newRoleDesc}
                onChangeText={setNewRoleDesc}
                placeholder="Responsibilities covered by this role..."
                placeholderTextColor="#94A3B8"
              />

              <Text style={[styles.inputLbl, { marginTop: rv(12) }]}>
                Grant Authorizations ({newRolePerms.length})
              </Text>
              {renderPermissionPicker(newRolePerms, setNewRolePerms)}

              <TouchableOpacity
                style={[styles.saveBtn, creating && { opacity: 0.7 }]}
                onPress={handleCreateRole}
                disabled={creating}
              >
                {creating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Create Team Role</Text>}
              </TouchableOpacity>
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
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F766E',
    paddingHorizontal: rs(10),
    paddingVertical: rv(6),
    borderRadius: radius.md,
  },
  addBtnText: { fontSize: rm(12), fontWeight: '800', color: '#FFFFFF' },
  searchWrap: { backgroundColor: '#FFFFFF', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: rv(8) },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(8),
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.full,
    paddingHorizontal: rs(12),
    height: rv(40),
  },
  searchInput: { flex: 1, fontSize: rm(13.5), color: '#0F172A' },
  assignTeamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: radius.md,
    paddingVertical: rv(8),
  },
  assignTeamText: { fontSize: rm(12.5), fontWeight: '800', color: '#0F766E' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: rv(12),
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: rs(10) },
  roleIconBox: { width: rs(40), height: rs(40), borderRadius: rs(12), alignItems: 'center', justifyContent: 'center' },
  roleName: { fontSize: rm(16), fontWeight: '800', color: '#0F172A' },
  roleDesc: { fontSize: rm(12), color: '#64748B', marginTop: 2, lineHeight: rm(17) },
  countPill: { paddingHorizontal: rs(8), paddingVertical: rv(4), borderRadius: radius.full },
  countPillText: { fontSize: rm(11), fontWeight: '800' },
  permChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: rs(5), marginTop: rv(10) },
  permChip: { backgroundColor: '#F1F5F9', paddingHorizontal: rs(8), paddingVertical: rv(3), borderRadius: radius.sm },
  permChipText: { fontSize: rm(10.5), fontWeight: '600', color: '#334155' },
  cardFooter: { marginTop: rv(12), paddingTop: rv(10), borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  lockedNote: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FAF5FF', padding: rs(8), borderRadius: radius.sm },
  lockedNoteText: { fontSize: rm(12), fontWeight: '700', color: '#7E22CE' },
  editPermsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F766E',
    paddingVertical: rv(10),
    borderRadius: radius.md,
  },
  editPermsBtnText: { fontSize: rm(13), fontWeight: '800', color: '#FFFFFF' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '90%' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalOverline: { fontSize: rm(10), fontWeight: '800', color: '#0F766E', letterSpacing: 0.7 },
  modalTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  inputLbl: { fontSize: rm(12.5), fontWeight: '800', color: '#1E293B', marginBottom: rv(6) },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: rv(10),
    fontSize: rm(13.5),
    color: '#0F172A',
  },
  permCatBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  permCatTitle: { fontSize: rm(12), fontWeight: '800', color: '#0F766E', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: rv(6) },
  permSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: rv(8),
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  permLabel: { fontSize: rm(13), fontWeight: '700', color: '#0F172A' },
  permDesc: { fontSize: rm(11), color: '#64748B', marginTop: 2, lineHeight: rm(15) },
  saveBtn: {
    marginTop: rv(18),
    backgroundColor: '#0F766E',
    borderRadius: radius.md,
    paddingVertical: rv(14),
    alignItems: 'center',
  },
  saveBtnText: { fontSize: rm(15), fontWeight: '800', color: '#FFFFFF' },
});
