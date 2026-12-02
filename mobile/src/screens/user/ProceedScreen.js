import React, { useEffect, useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Platform,
  Modal,
} from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../../config/env';
import { AlertService } from '../../services/AlertService';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useCart } from '../../context/CartContext';
import api from '../../services/api';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';
import { getFullImageUrl, getMedicineImageSource } from '../../utils/image';
import { calculatePapBenefit } from '../../utils/papHelper';

const C = {
  primary: '#1F5C52',
  primaryLight: '#EAF4F2',
  bg: '#F8FAFC',
  white: '#FFFFFF',
  textMain: '#0F172A',
  textSub: '#64748B',
  border: '#E2E8F0',
  success: '#10B981',
  successLight: '#ECFDF5',
  warning: '#F59E0B',
  warningLight: '#FFFBEB',
  danger: '#EF4444',
  dangerLight: '#FEF2F2',
  blue: '#3B82F6',
  blueLight: '#EFF6FF'
};

const mapCustomerOrderStatus = (rawStatus) => {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'cancelled') return 'Cancelled';
  if (s === 'delivered') return 'Delivered';
  if (s === 'dispatched' || s === 'shipped' || s === 'out for delivery') return 'Dispatched';
  if (
    s === 'order in progress' ||
    s === 'in progress' ||
    s === 'prescription review' ||
    s === 'stock replenishment' ||
    s === 'packaging pending' ||
    s === 'packaging' ||
    s === 'packed' ||
    s === 'dispatch pending' ||
    s === 'dispatch'
  ) {
    return 'Order In Progress';
  }
  return 'Order Confirmed';
};

const getStatusColor = (status) => {
  if (!status) return { bg: C.warningLight, text: C.warning };
  const s = status.toLowerCase();
  if (s === 'cancelled') return { bg: C.dangerLight, text: C.danger };
  if (s === 'delivered') return { bg: C.successLight, text: C.success };
  if (s === 'dispatched' || s === 'shipped' || s === 'out for delivery' || s === 'order confirmed' || s === 'confirmed') return { bg: C.blueLight, text: C.blue };
  return { bg: C.warningLight, text: C.warning };
};

export default function ProceedScreen({ navigation }) {
  const { addToCart } = useCart();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [previewRx, setPreviewRx] = useState(null);

  useFocusEffect(
    useCallback(() => {
      fetchOrders();
    }, [])
  );

  const fetchOrders = async () => {
    try {
      const res = await api.get('/orders');
      if (res.data.success) {
        // Sort orders by id descending (newest first)
        const sorted = (res.data.data || []).sort((a, b) => b.id - a.id);
        setOrders(sorted);
      }
    } catch {
      // show empty state
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadInvoice = async (orderId) => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const token = await AsyncStorage.getItem('accessToken');
      const url = `${API_URL}/orders/${orderId}/invoice`;

      const { dirs } = ReactNativeBlobUtil.fs;
      const fileName = `Invoice_OD-${orderId}.pdf`;
      const path = `${dirs.DocumentDir}/${fileName}`;

      AlertService.show({ type: 'info', title: 'Downloading', message: 'Invoice is downloading...' });

      const res = await ReactNativeBlobUtil.fetch('GET', url, {
        Authorization: `Bearer ${token}`,
        'Accept-Encoding': 'identity'
      });

      const base64Str = res.base64();
      await ReactNativeBlobUtil.fs.writeFile(path, base64Str, 'base64');

      if (Platform.OS === 'ios') {
        ReactNativeBlobUtil.ios.previewDocument(path);
      } else {
        try {
          await ReactNativeBlobUtil.android.actionViewIntent(path, 'application/pdf');
        } catch (intentErr) {
          AlertService.show({ type: 'error', title: 'No App Found', message: 'Please install a PDF viewer to open this invoice.' });
        }
      }
    } catch (err) {
      console.log('Download error:', err);
      AlertService.show({ type: 'error', title: 'Error', message: 'Failed to download invoice' });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleOrderAgain = (order) => {
    if (!order.items || order.items.length === 0) {
      AlertService.show({ type: 'error', title: 'Error', message: 'No items found in this order.' });
      return;
    }

    order.items.forEach((prod) => {
      const med = prod.medicine;
      if (!med) return;

      const imageUri = getImg(prod);
      const itemToAdd = {
        id: med.id,
        name: med.name,
        price: Number(prod.price),
        discountPrice: med.discountPrice ? Number(med.discountPrice) : undefined,
        prescriptionRequired: med.prescriptionRequired || false,
        image: imageUri,
        qty: 1
      };

      // Add to cart 'quantity' times to get correct quantity in cart
      for (let i = 0; i < prod.quantity; i++) {
        addToCart(itemToAdd, true);
      }
    });

    AlertService.show({
      type: 'success',
      title: 'Cart Updated',
      message: 'All items added to cart! Redirecting to checkout...'
    });

    navigation.navigate('CartCheckout');
  };

  const getImg = (item) => {
    const imgUrl = item.medicine?.images || item.medicine?.image;
    return getFullImageUrl(imgUrl);
  };

  const getImgSource = (item) => {
    const imgUrl = item.medicine?.images || item.medicine?.image;
    return getMedicineImageSource(imgUrl);
  };

  const renderItem = ({ item }) => {
    const displayStatus = mapCustomerOrderStatus(item.status);
    
    const cfg = getStatusColor(displayStatus);

    const totalFreeUnits = (item.items || []).reduce((acc, prod) => {
      const b = calculatePapBenefit(prod.quantity, prod.medicine?.papOffer);
      return acc + (b.freeUnits || 0);
    }, 0);
    
    return (
      <TouchableOpacity 
        style={[styles.card, styles.shadow]} 
        activeOpacity={0.8}
        onPress={() => navigation.navigate('OrderTracking', { order: item })}
      >
        <View style={styles.cardHeader}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={styles.orderId}>Order #{item.id}</Text>
              {totalFreeUnits > 0 && (
                <View style={styles.papBadge}>
                  <Ionicons name="gift" size={rs(10)} color="#7E22CE" />
                  <Text style={styles.papBadgeText}>+{totalFreeUnits} Free PAP</Text>
                </View>
              )}
            </View>
            {item.createdAt && (
              <Text style={styles.orderDate}>
                {new Date(item.createdAt).toLocaleString('en-IN', {
                  month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
                })}
              </Text>
            )}
          </View>
          <View style={[styles.statusBadge, { backgroundColor: cfg.bg }]}>
             <View style={[styles.statusDot, { backgroundColor: cfg.text }]} />
             <Text style={[styles.statusText, { color: cfg.text }]}>{displayStatus}</Text>
          </View>
        </View>

        <View style={styles.divider} />

        {/* Ordered Product Listing */}
        <View style={styles.productList}>
          {item.items?.map((prod, index) => {
            const b = calculatePapBenefit(prod.quantity, prod.medicine?.papOffer);
            const freeUnits = b.freeUnits || 0;
            return (
             <View key={prod.id} style={[styles.productRow, index === item.items.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 }]}>
               <View style={styles.productImgWrapper}>
                 <Image source={getImgSource(prod)} style={styles.productImg} resizeMode="contain" />
               </View>
               <View style={{ flex: 1 }}>
                 <Text style={styles.productName} numberOfLines={1}>{prod.medicine?.name || 'Item'}</Text>
                 <Text style={styles.productQty}>Qty: {prod.quantity}</Text>
                 {freeUnits > 0 && (
                   <View style={styles.papItemTag}>
                     <Ionicons name="gift-outline" size={rs(10)} color="#7E22CE" />
                     <Text style={styles.papItemTagText}>+{freeUnits} Free Bonus (Total {prod.quantity + freeUnits})</Text>
                   </View>
                 )}
               </View>
               <Text style={styles.productTotal}>₹{Number(prod.price) * prod.quantity}</Text>
             </View>
            );
          })}
        </View>

        {totalFreeUnits > 0 && (
          <View style={styles.papSummaryRow}>
            <Ionicons name="gift" size={rs(12)} color="#7E22CE" />
            <Text style={styles.papSummaryText}>PAP Bonus Units: +{totalFreeUnits} Free Included (₹0.00)</Text>
          </View>
        )}

        {/* Attached Prescription Preview Card */}
        {item.prescription && (
          <View style={styles.rxCard}>
            <View style={styles.rxHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="document-text" size={rs(15)} color="#1F5C52" />
                <Text style={styles.rxTitle}>Attached Rx #{item.prescription.id}</Text>
              </View>
              <View style={[
                styles.rxBadge, 
                { backgroundColor: item.prescription.status === 'Approved' ? '#DCFCE7' : item.prescription.status === 'Rejected' ? '#FEE2E2' : '#FEF3C7' }
              ]}>
                <Text style={[
                  styles.rxBadgeText, 
                  { color: item.prescription.status === 'Approved' ? '#166534' : item.prescription.status === 'Rejected' ? '#DC2626' : '#B45309' }
                ]}>
                  {item.prescription.status || 'Under Review'}
                </Text>
              </View>
            </View>

            <View style={styles.rxBody}>
              {(() => {
                const rxUrl = getFullImageUrl(item.prescription.fileUrl);
                return (
                  <>
                    {rxUrl ? (
                      <TouchableOpacity 
                        style={styles.rxThumbWrap}
                        activeOpacity={0.8}
                        onPress={() => setPreviewRx({ id: item.prescription.id, url: rxUrl, status: item.prescription.status })}
                      >
                        <Image source={{ uri: rxUrl }} style={styles.rxThumb} resizeMode="cover" />
                        <View style={styles.rxThumbOverlay}>
                          <Ionicons name="expand" size={rs(11)} color="#FFF" />
                        </View>
                      </TouchableOpacity>
                    ) : null}
                    <View style={{ flex: 1, justifyContent: 'center' }}>
                      <Text style={styles.rxSubtitle}>Doctor's Rx uploaded with order</Text>
                      <TouchableOpacity 
                        style={styles.rxViewBtn}
                        onPress={() => setPreviewRx({ id: item.prescription.id, url: rxUrl, status: item.prescription.status })}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="eye-outline" size={rs(13)} color="#1F5C52" />
                        <Text style={styles.rxViewBtnText}>View Uploaded Rx</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                );
              })()}
            </View>
          </View>
        )}

        <View style={[styles.cardFooter, { justifyContent: 'space-between' }]}>
          <View style={{ flexDirection: 'row', gap: rs(8) }}>
            {['Order Confirmed', 'Order In Progress'].includes(displayStatus) && (
              <TouchableOpacity 
                style={{ backgroundColor: C.dangerLight, paddingHorizontal: rs(12), paddingVertical: rv(6), borderRadius: 20, borderWidth: 1, borderColor: C.danger }}
                onPress={() => navigation.navigate('OrderTracking', { order: item, autoOpenCancel: true })}
              >
                <Text style={{ color: C.danger, fontWeight: 'bold', fontSize: rm(12) }}>Cancel Order</Text>
              </TouchableOpacity>
            )}
            {item.status === 'Cancelled' && item.refundStatus === 'Pending User Choice' && (
              <TouchableOpacity 
                style={{ backgroundColor: C.warning, paddingHorizontal: rs(12), paddingVertical: rv(6), borderRadius: 20, borderWidth: 1, borderColor: '#D97706' }}
                onPress={() => navigation.navigate('OrderTracking', { order: item, autoOpenClaim: true })}
              >
                <Text style={{ color: C.white, fontWeight: 'bold', fontSize: rm(12) }}>Claim Refund</Text>
              </TouchableOpacity>
            )}
            {displayStatus === 'Delivered' && (
              <TouchableOpacity 
                style={styles.invoiceBtn}
                onPress={() => handleDownloadInvoice(item.id)}
                disabled={isDownloading}
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color={C.success} style={{ marginRight: 6 }} />
                ) : (
                  <Ionicons name="download-outline" size={18} color={C.success} style={{ marginRight: 6 }} />
                )}
                <Text style={styles.invoiceText}>{isDownloading ? 'Downloading...' : ' Invoice'}</Text>
              </TouchableOpacity>
            )}
            {(displayStatus === 'Delivered' || displayStatus.toLowerCase() === 'cancelled') && (
              <TouchableOpacity 
                style={styles.orderAgainBtn}
                onPress={() => handleOrderAgain(item)}
              >
                <Ionicons name="refresh-outline" size={16} color={C.primary} style={{ marginRight: 6 }} />
                <Text style={styles.orderAgainText}>Order Again</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={styles.viewDetailText}>View Details</Text>
            <Ionicons name="chevron-forward" size={16} color={C.primary} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}>
          <Ionicons name="arrow-back" size={rs(24)} color={C.textMain} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Orders</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={C.primary} />
        </View>
      ) : orders.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyIcon}>📦</Text>
          <Text style={styles.emptyTitle}>No orders yet</Text>
          <Text style={styles.emptySub}>
            Your orders will appear here once you place one.
          </Text>
          <TouchableOpacity
            style={styles.shopBtn}
            onPress={() => navigation.navigate('MainTabs', { screen: 'ExploreTab' })}
          >
            <Text style={styles.shopBtnText}>Browse Medicines</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={{ height: rv(16) }} />}
        />
      )}

      {/* Full-Screen Doctor's Prescription Lightbox Modal */}
      <Modal visible={!!previewRx} transparent animationType="fade" onRequestClose={() => setPreviewRx(null)}>
        <View style={styles.imageModalOverlay}>
          <SafeAreaView style={styles.imageModalContainer}>
            <View style={styles.imageModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.imageModalTitle}>Doctor's Prescription</Text>
                <Text style={styles.imageModalSub}>
                  Rx #{previewRx?.id} • {previewRx?.status || 'Under Review'}
                </Text>
              </View>
              <TouchableOpacity 
                style={styles.imageModalClose}
                onPress={() => setPreviewRx(null)}
                hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
              >
                <Ionicons name="close" size={rs(24)} color="#FFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.imageModalBody}>
              {previewRx?.url ? (
                <Image 
                  source={{ uri: previewRx.url }} 
                  style={styles.fullPrescriptionImage} 
                  resizeMode="contain" 
                />
              ) : (
                <Text style={{ color: '#94A3B8', fontSize: rm(15) }}>No image preview available</Text>
              )}
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: spacing.md, 
    paddingVertical: rv(12), 
    backgroundColor: C.bg 
  },
  backBtn: { 
    width: rs(40), 
    height: rs(40), 
    borderRadius: 999, 
    backgroundColor: C.white, 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginRight: rs(12), 
    shadowColor: '#000', 
    shadowOffset: { width: 0, height: 2 }, 
    shadowOpacity: 0.05, 
    shadowRadius: 8, 
    elevation: 2 
  },
  headerTitle: { 
    flex: 1, 
    fontSize: rm(22), 
    fontWeight: '800', 
    color: C.textMain, 
    letterSpacing: -0.5 
  },
  list: { padding: spacing.md, paddingBottom: rv(120) },
  
  card: { backgroundColor: C.white, borderRadius: 20, padding: spacing.lg },
  shadow: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.04, shadowRadius: 16, elevation: 2 },
  
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  orderId: { fontSize: rm(16), fontWeight: '800', color: C.textMain, marginBottom: 4 },
  orderDate: { fontSize: rm(13), color: C.textSub, fontWeight: '500' },
  
  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: rs(10), paddingVertical: rv(6), borderRadius: 999 },
  statusDot: { width: rs(6), height: rs(6), borderRadius: rs(3), marginRight: rs(6) },
  statusText: { fontSize: rm(11), fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  
  divider: { height: 1, backgroundColor: C.border, marginVertical: rv(16) },
  
  productList: { marginBottom: rv(8) },
  productRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: rv(10), borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  productImgWrapper: { width: rs(48), height: rs(48), borderRadius: 10, backgroundColor: C.bg, marginRight: rs(12), padding: 4, borderWidth: 1, borderColor: C.border },
  productImg: { width: '100%', height: '100%', borderRadius: 6 },
  productName: { fontSize: rm(14), fontWeight: '700', color: C.textMain, marginBottom: 4, lineHeight: 18 },
  productQty: { fontSize: rm(12), color: C.textSub, fontWeight: '500' },
  productTotal: { fontSize: rm(15), fontWeight: '800', color: C.textMain },

  cardFooter: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: rv(8), paddingTop: rv(16), borderTopWidth: 1, borderTopColor: C.border },
  viewDetailText: { fontSize: rm(14), color: C.primary, fontWeight: '700', marginRight: 4 },
  invoiceBtn: {
    backgroundColor: C.successLight,
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.success,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  invoiceText: {
    color: C.success,
    fontWeight: 'bold',
    fontSize: rm(12)
  },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyIcon: { fontSize: rs(56), marginBottom: rv(16) },
  emptyTitle: { fontSize: rm(20), fontWeight: '800', color: C.textMain, marginBottom: rv(8) },
  emptySub: { fontSize: rm(14), color: C.textSub, textAlign: 'center', lineHeight: 22, marginBottom: rv(24) },
  shopBtn: { backgroundColor: C.primary, paddingHorizontal: rs(28), paddingVertical: rv(16), borderRadius: 999, shadowColor: C.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
  shopBtnText: { color: C.white, fontWeight: '700', fontSize: rm(15) },
  orderAgainBtn: {
    backgroundColor: C.primaryLight,
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderAgainText: {
    color: C.primary,
    fontWeight: 'bold',
    fontSize: rm(12)
  },

  // Attached Rx Styles
  rxCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: rv(12),
  },
  rxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  rxTitle: {
    fontSize: rm(13),
    fontWeight: '700',
    color: '#166534',
  },
  rxBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  rxBadgeText: {
    fontSize: rm(11),
    fontWeight: '700',
  },
  rxBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(10),
  },
  rxThumbWrap: {
    width: rs(44),
    height: rs(56),
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  rxThumb: {
    width: '100%',
    height: '100%',
  },
  rxThumbOverlay: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 3,
    padding: 2,
  },
  rxSubtitle: {
    fontSize: rm(12),
    color: '#475569',
    marginBottom: 4,
  },
  rxViewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  rxViewBtnText: {
    fontSize: rm(11),
    fontWeight: '700',
    color: '#166534',
  },

  // Full-Screen Image Lightbox Modal
  imageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
  },
  imageModalContainer: {
    flex: 1,
  },
  imageModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: rv(12),
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  imageModalTitle: {
    fontSize: rm(17),
    fontWeight: '700',
    color: '#FFF',
  },
  imageModalSub: {
    fontSize: rm(13),
    color: '#94A3B8',
    marginTop: 2,
  },
  imageModalClose: {
    padding: 6,
    backgroundColor: '#1E293B',
    borderRadius: 20,
  },
  imageModalBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  fullPrescriptionImage: {
    width: '100%',
    height: '100%',
  },
  papBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: rs(6),
    paddingVertical: rv(2),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  papBadgeText: {
    fontSize: rm(10),
    fontWeight: '800',
    color: '#7E22CE',
  },
  papItemTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F3E8FF',
    alignSelf: 'flex-start',
    paddingHorizontal: rs(6),
    paddingVertical: rv(2),
    borderRadius: radius.xs,
    marginTop: rv(3),
    borderWidth: 0.5,
    borderColor: '#D8B4FE',
  },
  papItemTagText: {
    fontSize: rm(10),
    fontWeight: '700',
    color: '#6B21A8',
  },
  papSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FAF5FF',
    paddingHorizontal: spacing.sm,
    paddingVertical: rv(6),
    borderRadius: radius.sm,
    marginTop: rv(6),
    borderWidth: 1,
    borderColor: '#F3E8FF',
  },
  papSummaryText: {
    fontSize: rm(11),
    fontWeight: '700',
    color: '#7E22CE',
  },
});
