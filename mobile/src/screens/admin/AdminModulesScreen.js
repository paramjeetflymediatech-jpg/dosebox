import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';
import Ionicons from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../../services/api';
import { hasPermission } from '../../utils/rbac';
import { downloadAuthorizedFile } from '../../utils/orderWorkflow';

const MODULES = [
  { id: 'users', title: 'Users', icon: 'people-outline', screen: 'AdminUsers', color: '#E0F2FE', iconColor: '#0284C7', reqPerms: ['users.manage'] },
  { id: 'roles', title: 'Team Authorizations', icon: 'shield-checkmark-outline', screen: 'AdminRoles', color: '#F3E8FF', iconColor: '#7E22CE', reqPerms: ['roles.manage'] },
  { id: 'medicines', title: 'Medicines & Stock', icon: 'medkit-outline', screen: 'AdminMedicines', color: '#DCFCE7', iconColor: '#16A34A', reqPerms: ['catalog.manage', 'orders.step.stock'] },
  { id: 'orders', title: 'Orders Workflow', icon: 'cube-outline', screen: 'AdminOrders', color: '#FFEDD5', iconColor: '#EA580C', reqPerms: ['orders.view_all', 'orders.step.confirm', 'orders.step.rx_review', 'orders.step.stock', 'orders.step.pack', 'orders.step.dispatch'] },
  { id: 'reports', title: 'Reports & Exports', icon: 'stats-chart-outline', screen: 'AdminReports', color: '#E0F2FE', iconColor: '#0369A1', reqPerms: ['orders.view_all', 'orders.step.confirm', 'orders.step.rx_review', 'orders.step.stock', 'orders.step.pack', 'orders.step.dispatch', 'operations.manage'] },
  { id: 'prescriptions', title: 'Prescriptions', icon: 'document-text-outline', screen: 'AdminPrescriptions', color: '#FCE7F3', iconColor: '#DB2777', reqPerms: ['prescriptions.manage', 'orders.step.rx_review'] },
  { id: 'partners', title: 'Partner Apps', icon: 'briefcase-outline', screen: 'AdminPartnerApplications', color: '#CCFBF1', iconColor: '#0F766E', reqPerms: ['operations.manage', 'users.manage', 'settings.manage'] },
  { id: 'visitorAnalytics', title: 'Visitor Analytics', icon: 'bar-chart-outline', screen: 'AdminVisitorAnalytics', color: '#E0F2FE', iconColor: '#0284C7', reqPerms: ['dashboard.view', 'operations.manage', 'settings.manage'] },
  { id: 'ordersExport', title: 'Orders Report (.xlsx)', icon: 'file-tray-full-outline', action: 'export_orders', color: '#E0E7FF', iconColor: '#4338CA', reqPerms: ['orders.view_all', 'orders.step.confirm', 'orders.step.rx_review', 'orders.step.stock', 'orders.step.pack', 'orders.step.dispatch', 'operations.manage'] },
  { id: 'stockUpReport', title: 'Stock-Up (.xlsx)', icon: 'download-outline', action: 'export_restock', color: '#FFE4E6', iconColor: '#E11D48', reqPerms: ['catalog.manage', 'orders.step.stock', 'orders.view_all'] },
  { id: 'nearingOutageReport', title: 'Nearing Outage (.xlsx)', icon: 'alert-circle-outline', action: 'export_nearing_outage', color: '#FEF3C7', iconColor: '#D97706', reqPerms: ['catalog.manage', 'orders.step.stock', 'orders.view_all'] },
  { id: 'categories', title: 'Categories', icon: 'grid-outline', screen: 'AdminCategories', color: '#F3E8FF', iconColor: '#9333EA', reqPerms: ['catalog.manage'] },
  { id: 'brands', title: 'Brands', icon: 'pricetag-outline', screen: 'AdminBrands', color: '#FEF3C7', iconColor: '#D97706', reqPerms: ['catalog.manage'] },
  { id: 'banners', title: 'Banners', icon: 'image-outline', screen: 'AdminBanners', color: '#E0E7FF', iconColor: '#4F46E5', reqPerms: ['operations.manage'] },
  { id: 'coupons', title: 'Coupons', icon: 'ticket-outline', screen: 'AdminCoupons', color: '#FEE2E2', iconColor: '#DC2626', reqPerms: ['operations.manage'] },
  { id: 'blogs', title: 'Blogs', icon: 'newspaper-outline', screen: 'AdminBlogs', color: '#ECFCCB', iconColor: '#65A30D', reqPerms: ['operations.manage'] },
  { id: 'doctors', title: 'Doctors', icon: 'stethoscope-outline', screen: 'AdminDoctors', color: '#CCFBF1', iconColor: '#0D9488', reqPerms: ['operations.manage'] },
  { id: 'appointments', title: 'Appointments', icon: 'calendar-outline', screen: 'AdminAppointments', color: '#FFE4E6', iconColor: '#E11D48', reqPerms: ['operations.manage'] },
  { id: 'rewards', title: 'Rewards', icon: 'star-outline', screen: 'AdminRewards', color: '#FEF08A', iconColor: '#CA8A04', reqPerms: ['operations.manage'] },
  { id: 'transactions', title: 'Transactions', icon: 'card-outline', screen: 'AdminTransactions', color: '#D1FAE5', iconColor: '#059669', reqPerms: ['operations.manage', 'orders.view_all'] },
  { id: 'suppliers', title: 'Suppliers', icon: 'business-outline', screen: 'AdminSuppliers', color: '#E2E8F0', iconColor: '#475569', reqPerms: ['catalog.manage'] },
  { id: 'faqs', title: 'FAQs', icon: 'help-circle-outline', screen: 'AdminFAQs', color: '#DBEAFE', iconColor: '#2563EB', reqPerms: ['operations.manage'] },
  { id: 'support', title: 'Support Tickets', icon: 'chatbox-ellipses-outline', screen: 'AdminSupport', color: '#FCE7F3', iconColor: '#BE185D', reqPerms: ['operations.manage'] },
  { id: 'seo', title: 'SEO', icon: 'search-outline', screen: 'AdminSEO', color: '#FDE68A', iconColor: '#D97706', reqPerms: ['settings.manage'] },
  { id: 'dataDeletion', title: 'Data Deletion', icon: 'trash-outline', screen: 'AdminDataDeletion', color: '#FEE2E2', iconColor: '#E11D48', reqPerms: ['settings.manage', 'users.manage'] },
  { id: 'enterprise', title: 'Enterprise Profile', icon: 'business-outline', screen: 'AdminEnterprise', color: '#E0F2FE', iconColor: '#0369A1', reqPerms: ['settings.manage'] },
];

const SECTIONS = [
  {
    title: 'Core Business',
    subtitle: 'Everyday operations & user roles',
    moduleIds: ['orders', 'reports', 'ordersExport', 'prescriptions', 'users', 'roles', 'partners', 'visitorAnalytics', 'transactions', 'appointments']
  },
  {
    title: 'Catalog & Stockist Reports',
    subtitle: 'Inventory, restock sheets, brands, and suppliers',
    moduleIds: ['medicines', 'stockUpReport', 'nearingOutageReport', 'categories', 'brands', 'suppliers']
  },
  {
    title: 'Marketing & Support',
    subtitle: 'Blogs, banners, coupons, support, and FAQs',
    moduleIds: ['blogs', 'banners', 'coupons', 'doctors', 'support', 'faqs', 'rewards']
  },
  {
    title: 'Settings & Compliance',
    subtitle: 'System optimization & configuration',
    moduleIds: ['enterprise', 'seo', 'dataDeletion']
  }
];

export default function AdminModulesScreen({ navigation }) {
  const [counts, setCounts] = useState({});
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchCounts = async () => {
    try {
      const userStr = await AsyncStorage.getItem('user');
      if (userStr) setUser(JSON.parse(userStr));

      const res = await api.get('/admin/stats');
      if (res.data?.success) {
        setCounts(res.data.data);
      }
    } catch (err) {
      console.log('Error fetching stats:', err);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchCounts();
    setRefreshing(false);
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      fetchCounts();
    });

    fetchCounts();
    return unsubscribe;
  }, [navigation]);

  const canSeeModule = (mod) => {
    if (!mod.reqPerms || mod.reqPerms.length === 0) return true;
    if (!user) return true;
    return mod.reqPerms.some((perm) => hasPermission(user, perm));
  };

  const handleModulePress = (mod) => {
    if (mod.action === 'export_restock') {
      const dateStr = new Date().toISOString().split('T')[0];
      downloadAuthorizedFile(
        '/admin/stocks/export?format=xlsx&scope=restock',
        `dosebox_what_to_stock_up_${dateStr}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      return;
    }
    if (mod.action === 'export_nearing_outage') {
      const dateStr = new Date().toISOString().split('T')[0];
      downloadAuthorizedFile(
        '/admin/stocks/export?format=xlsx&scope=nearing_outage',
        `dosebox_nearing_outage_${dateStr}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      return;
    }
    if (mod.action === 'export_orders') {
      const dateStr = new Date().toISOString().split('T')[0];
      downloadAuthorizedFile(
        '/admin/orders/export?format=xlsx',
        `dosebox_orders_report_${dateStr}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      return;
    }
    navigation.navigate(mod.screen);
  };

  const renderModuleCard = (modId) => {
    const mod = MODULES.find(m => m.id === modId);
    if (!mod || !canSeeModule(mod)) return null;
    const count = counts[mod.id] !== undefined ? counts[mod.id] : 0;
    
    return (
      <TouchableOpacity
        key={mod.id}
        style={styles.gridCard}
        activeOpacity={0.8}
        onPress={() => handleModulePress(mod)}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconBox, { backgroundColor: mod.color }]}>
            <Ionicons name={mod.icon} size={rs(20)} color={mod.iconColor} />
          </View>
          <Ionicons name="arrow-forward-circle-outline" size={rs(20)} color="#CBD5E1" />
        </View>

        <Text style={styles.itemTitle} numberOfLines={1}>{mod.title}</Text>
        
        {loading ? (
          <ActivityIndicator size="small" color="#94A3B8" style={{ alignSelf: 'flex-start', marginTop: rv(4) }} />
        ) : (
          <Text style={styles.itemCount}>
            {mod.action
              ? 'Download Excel'
              : mod.id === 'roles'
                ? 'Authorize'
                : mod.id === 'reports'
                  ? 'View & Export'
                  : mod.id === 'visitorAnalytics'
                    ? 'View Traffic'
                    : mod.id === 'enterprise' || mod.id === 'seo' || mod.id === 'dataDeletion'
                      ? 'Configure'
                      : `${count} item${count !== 1 ? 's' : ''}`}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" style={styles.backIcon} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Admin Modules</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1F5C52']} />}
      >
        {SECTIONS.map((sec, idx) => {
          const visibleIds = sec.moduleIds.filter((modId) => {
            const mod = MODULES.find(m => m.id === modId);
            return mod && canSeeModule(mod);
          });
          if (visibleIds.length === 0) return null;
          return (
            <View key={idx} style={styles.sectionContainer}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionIndicator} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>{sec.title}</Text>
                  <Text style={styles.sectionSubtitle}>{sec.subtitle}</Text>
                </View>
              </View>
              
              <View style={styles.gridRow}>
                {visibleIds.map(modId => renderModuleCard(modId))}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.md, paddingTop: rv(16), paddingBottom: rv(12),
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  backButton: { padding: rv(4) },
  backIcon: { fontSize: rm(24), color: '#0F172A', fontWeight: '300' },
  headerTitle: { fontSize: rm(20), fontWeight: '700', color: '#0F172A', letterSpacing: -0.3 },
  content: { padding: spacing.md, paddingBottom: rv(100) },
  
  sectionContainer: { marginBottom: rv(24) },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: rv(12), gap: rs(8) },
  sectionIndicator: { width: rs(4), height: rv(24), backgroundColor: '#1F5C52', borderRadius: radius.full },
  sectionTitle: { fontSize: rm(16), fontWeight: '800', color: '#0F172A' },
  sectionSubtitle: { fontSize: rm(12), color: '#64748B', marginTop: rv(1) },
  
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', gap: rv(10) },
  gridCard: {
    width: '48.5%',
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 6,
    elevation: 1,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: rv(12) },
  iconBox: { width: rv(40), height: rv(40), borderRadius: rv(12), alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: rm(14), fontWeight: '700', color: '#0F172A', marginBottom: rv(2) },
  itemCount: { fontSize: rm(12), fontWeight: '600', color: '#64748B' },
});
