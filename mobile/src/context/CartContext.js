/**
 * CartContext.js
 * Global cart state — persisted to AsyncStorage.
 * Supports per-Rx-item prescription tracking & partial checkout of approved/ready products.
 */
import React, { createContext, useContext, useEffect, useReducer } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlertService } from '../services/AlertService';
import { navigate } from '../services/NavigationService';

const CART_KEY = '@dosebox_cart';
const RX_ID_KEY = '@dosebox_rx_id';
const RX_URL_KEY = '@dosebox_rx_url';
const RX_STATUS_KEY = '@dosebox_rx_status';

export const isItemRxRequired = (item) =>
  Boolean(
    item &&
      (item.prescriptionRequired === true ||
        item.isPrescriptionRequired === true ||
        item.requiresPrescription === true)
  );

export const isItemRxApproved = (item) => {
  if (!isItemRxRequired(item)) return true;
  if (!item.prescriptionId) return false;
  const norm = String(item.prescriptionStatus || '').trim().toLowerCase();
  return norm === 'approved' || norm === 'verified';
};

const CartContext = createContext(null);

const initialState = { items: [] };

function cartReducer(state, action) {
  switch (action.type) {
    case 'LOAD':
      if (state.items.length > 0) return state;
      return { ...state, items: action.payload };

    case 'ADD': {
      const existing = state.items.find((i) => i.id === action.item.id);
      if (existing) {
        return {
          ...state,
          items: state.items.map((i) =>
            i.id === action.item.id ? { ...i, qty: i.qty + 1 } : i
          ),
        };
      }
      const needsRx = isItemRxRequired(action.item);
      const rxFields =
        needsRx && !action.preserveRx
          ? { prescriptionId: null, prescriptionStatus: null, prescriptionUrl: null }
          : {};
      return {
        ...state,
        items: [...state.items, { ...action.item, ...rxFields, qty: 1 }],
      };
    }

    case 'REMOVE': {
      const existing = state.items.find((i) => i.id === action.id);
      if (!existing) return state;
      if (existing.qty <= 1) {
        return { ...state, items: state.items.filter((i) => i.id !== action.id) };
      }
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.id ? { ...i, qty: i.qty - 1 } : i
        ),
      };
    }

    case 'DELETE':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };

    case 'SET_QTY': {
      if (action.qty <= 0) {
        return { ...state, items: state.items.filter((i) => i.id !== action.id) };
      }
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.id ? { ...i, qty: action.qty } : i
        ),
      };
    }

    case 'ATTACH_ITEM_RX':
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.medicineId
            ? {
                ...i,
                prescriptionId: action.rx.prescriptionId ? String(action.rx.prescriptionId) : null,
                prescriptionStatus: action.rx.prescriptionStatus || 'Pending',
                prescriptionUrl: action.rx.prescriptionUrl ?? i.prescriptionUrl ?? null,
              }
            : i
        ),
      };

    case 'REMOVE_ITEM_RX':
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.medicineId
            ? { ...i, prescriptionId: null, prescriptionStatus: null, prescriptionUrl: null }
            : i
        ),
      };

    case 'SYNC_RX_STATUSES': {
      const map = action.statusMap || {};
      let changed = false;
      const nextItems = state.items.map((i) => {
        if (!i.prescriptionId) return i;
        const info = map[String(i.prescriptionId)];
        if (!info) return i;
        const nextStatus = info.status || i.prescriptionStatus;
        const nextUrl = info.fileUrl || i.prescriptionUrl || null;
        if (i.prescriptionStatus === nextStatus && i.prescriptionUrl === nextUrl) return i;
        changed = true;
        return { ...i, prescriptionStatus: nextStatus, prescriptionUrl: nextUrl };
      });
      return changed ? { ...state, items: nextItems } : state;
    }

    case 'CLEAR':
      return { ...state, items: [] };

    case 'CLEAR_NON_RX':
      return {
        ...state,
        items: state.items.filter((i) => isItemRxRequired(i)),
      };

    case 'CLEAR_READY':
      return {
        ...state,
        items: state.items.filter((i) => isItemRxRequired(i) && !isItemRxApproved(i)),
      };

    case 'SET_VERIFIED_CART': {
      const existingNonRx = state.items.filter((i) => !isItemRxRequired(i));
      const incomingIds = new Set((action.payload || []).map((i) => i.id));
      const keptNonRx = existingNonRx.filter((i) => !incomingIds.has(i.id));
      const verifiedItems = (action.payload || []).map((i) => ({
        ...i,
        prescriptionId: action.rxId ? String(action.rxId) : i.prescriptionId || null,
        prescriptionStatus: isItemRxRequired(i) ? 'Approved' : i.prescriptionStatus || null,
        prescriptionUrl: action.rxUrl ?? i.prescriptionUrl ?? null,
      }));
      return { ...state, items: [...keptNonRx, ...verifiedItems] };
    }

    default:
      return state;
  }
}

export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, initialState);

  const [isLoaded, setIsLoaded] = React.useState(false);
  const [attachedPrescriptionId, setAttachedPrescriptionId] = React.useState(null);
  const [attachedPrescriptionUrl, setAttachedPrescriptionUrl] = React.useState(null);
  const [attachedPrescriptionStatus, setAttachedPrescriptionStatus] = React.useState(null);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(CART_KEY),
      AsyncStorage.getItem(RX_ID_KEY),
      AsyncStorage.getItem(RX_URL_KEY),
      AsyncStorage.getItem(RX_STATUS_KEY),
    ]).then(([raw, rxId, rxUrl, rxStatus]) => {
      if (raw) {
        try {
          dispatch({ type: 'LOAD', payload: JSON.parse(raw) });
        } catch {}
      }
      if (rxId) setAttachedPrescriptionId(rxId);
      if (rxUrl) setAttachedPrescriptionUrl(rxUrl);
      if (rxStatus) setAttachedPrescriptionStatus(rxStatus);
      setIsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem(CART_KEY, JSON.stringify(state.items));
      if (attachedPrescriptionId) AsyncStorage.setItem(RX_ID_KEY, String(attachedPrescriptionId));
      else AsyncStorage.removeItem(RX_ID_KEY);

      if (attachedPrescriptionUrl) AsyncStorage.setItem(RX_URL_KEY, attachedPrescriptionUrl);
      else AsyncStorage.removeItem(RX_URL_KEY);

      if (attachedPrescriptionStatus) AsyncStorage.setItem(RX_STATUS_KEY, attachedPrescriptionStatus);
      else AsyncStorage.removeItem(RX_STATUS_KEY);
    }
  }, [state.items, attachedPrescriptionId, attachedPrescriptionUrl, attachedPrescriptionStatus, isLoaded]);

  const totalQty = state.items.reduce((sum, i) => sum + i.qty, 0);
  const totalPrice = state.items.reduce((sum, i) => sum + i.price * i.qty, 0);

  const addToCart = (item, suppressPopup = false) => {
    dispatch({ type: 'ADD', item, preserveRx: Boolean(item?.prescriptionId && suppressPopup) });
    if (!suppressPopup) {
      AlertService.show({
        type: 'success',
        title: 'Added to Cart',
        message: `${item.name || 'Product'} has been added to your cart.`,
        buttons: [
          {
            text: 'Continue',
            style: 'cancel',
            onPress: () => {},
          },
          {
            text: 'View Cart',
            onPress: () => {
              navigate('CartCheckout');
            },
          },
        ],
      });
    }
  };
  const removeFromCart = (id) => dispatch({ type: 'REMOVE', id });
  const updateQuantity = (id, qty) => dispatch({ type: 'SET_QTY', id, qty });
  const deleteFromCart = (id) => dispatch({ type: 'DELETE', id });

  const attachItemPrescription = (medicineId, rx) => {
    dispatch({ type: 'ATTACH_ITEM_RX', medicineId, rx });
  };
  const removeItemPrescription = (medicineId) => {
    dispatch({ type: 'REMOVE_ITEM_RX', medicineId });
  };
  const syncRxStatuses = (statusMap) => {
    dispatch({ type: 'SYNC_RX_STATUSES', statusMap });
  };

  const clearCart = () => {
    dispatch({ type: 'CLEAR' });
    setAttachedPrescriptionId(null);
    setAttachedPrescriptionUrl(null);
    setAttachedPrescriptionStatus(null);
  };
  const clearNonRxItems = () => {
    dispatch({ type: 'CLEAR_NON_RX' });
  };
  const clearReadyItems = () => {
    dispatch({ type: 'CLEAR_READY' });
    setAttachedPrescriptionId(null);
    setAttachedPrescriptionUrl(null);
    setAttachedPrescriptionStatus(null);
  };
  const setVerifiedCart = (items, rxId, rxUrl = null) => {
    dispatch({ type: 'SET_VERIFIED_CART', payload: items, rxId, rxUrl });
    setAttachedPrescriptionId(String(rxId));
    if (rxUrl) setAttachedPrescriptionUrl(rxUrl);
    setAttachedPrescriptionStatus('Approved');
  };

  const rxItems = state.items.filter((i) => isItemRxRequired(i));
  const nonRxItems = state.items.filter((i) => !isItemRxRequired(i));
  const approvedRxItems = rxItems.filter(isItemRxApproved);
  const pendingRxItems = rxItems.filter((i) => !isItemRxApproved(i));
  const readyItems = state.items.filter((i) => isItemRxApproved(i));
  const hasMixedCart = rxItems.length > 0 && nonRxItems.length > 0;
  const hasPartialReadyCart = readyItems.length > 0 && pendingRxItems.length > 0;
  const requiresPrescription = rxItems.length > 0;

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        rxItems,
        nonRxItems,
        approvedRxItems,
        pendingRxItems,
        readyItems,
        hasMixedCart,
        hasPartialReadyCart,
        totalQty,
        totalPrice,
        requiresPrescription,
        attachedPrescriptionId,
        setAttachedPrescriptionId,
        attachedPrescriptionUrl,
        setAttachedPrescriptionUrl,
        attachedPrescriptionStatus,
        setAttachedPrescriptionStatus,
        addToCart,
        updateQuantity,
        removeFromCart,
        deleteFromCart,
        attachItemPrescription,
        removeItemPrescription,
        syncRxStatuses,
        clearCart,
        clearNonRxItems,
        clearReadyItems,
        setVerifiedCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within <CartProvider>');
  return ctx;
}
