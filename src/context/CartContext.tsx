'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import toast from 'react-hot-toast';

export interface CartItem {
  id: number;
  name: string;
  price: number;
  discountPrice?: number;
  quantity: number;
  prescriptionRequired: boolean;
  image: string;
  manufacturer?: string;
  brandName?: string;
  genericName?: string;
  composition?: string;
  packSize?: string;
  dosageForm?: string;
  isColdChain?: boolean;
  papOffer?: string;
  prescriptionId?: number | null;
  prescriptionStatus?: string | null;
  prescriptionUrl?: string | null;
  prescriptionFileName?: string | null;
}

export function isItemRxApproved(
  item: Pick<CartItem, 'prescriptionRequired' | 'prescriptionId' | 'prescriptionStatus'>
): boolean {
  if (!item.prescriptionRequired) return true;
  if (!item.prescriptionId) return false;
  const norm = String(item.prescriptionStatus || '').trim().toLowerCase();
  return norm === 'approved' || norm === 'verified';
}

interface CartContextType {
  cartItems: CartItem[];
  rxItems: CartItem[];
  nonRxItems: CartItem[];
  approvedRxItems: CartItem[];
  pendingRxItems: CartItem[];
  readyItems: CartItem[];
  hasMixedCart: boolean;
  hasPartialReadyCart: boolean;
  addToCart: (item: Omit<CartItem, 'quantity'> & { quantity?: number }, bypassRxCheck?: boolean) => void;
  removeFromCart: (id: number) => void;
  updateQuantity: (id: number, quantity: number) => void;
  attachItemPrescription: (
    medicineId: number,
    rx: {
      prescriptionId: number;
      prescriptionStatus?: string | null;
      prescriptionUrl?: string | null;
      prescriptionFileName?: string | null;
    }
  ) => void;
  updatePrescriptionStatuses: (
    statusMap: Record<number, { status: string; fileUrl?: string }>
  ) => void;
  removeItemPrescription: (medicineId: number) => void;
  clearCart: () => void;
  clearNonRxItems: () => void;
  clearReadyItems: () => void;
  couponCode: string;
  couponObj: any;
  applyCoupon: (code: string, obj: any) => void;
  removeCoupon: () => void;
  
  // Computed values
  subtotal: number;
  savings: number;
  couponDiscount: number;
  gstAmount: number;
  totalAmount: number;
  requiresPrescription: boolean;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponObj, setCouponObj] = useState<any>(null);

  // Load cart from LocalStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedCart = localStorage.getItem('cart');
      if (storedCart) {
        try {
          setCartItems(JSON.parse(storedCart));
        } catch (e) {
          localStorage.removeItem('cart');
        }
      }
    }
  }, []);

  // Sync to LocalStorage on change
  const saveCart = (newItems: CartItem[]) => {
    setCartItems(newItems);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cart', JSON.stringify(newItems));
    }
  };

  const addToCart = (item: Omit<CartItem, 'quantity'> & { quantity?: number }, bypassRxCheck: boolean = false) => {
    setCartItems(prev => {
      const qtyToAdd = item.quantity || 1;
      const existingIndex = prev.findIndex(i => i.id === item.id);
      let updated;
      if (existingIndex > -1) {
        updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + qtyToAdd,
          ...(bypassRxCheck && item.prescriptionId
            ? {
                prescriptionId: item.prescriptionId,
                prescriptionStatus: item.prescriptionStatus || 'Approved',
                prescriptionUrl: item.prescriptionUrl || updated[existingIndex].prescriptionUrl || null,
              }
            : {}),
        };
      } else {
        const { quantity, ...itemWithoutQty } = item;
        // Every newly added Rx product starts without a prescription unless imported from a verified DraftCart
        const sanitizedRxFields =
          item.prescriptionRequired && !bypassRxCheck
            ? {
                prescriptionId: null,
                prescriptionStatus: null,
                prescriptionUrl: null,
                prescriptionFileName: null,
              }
            : {};
        updated = [...prev, { ...itemWithoutQty, ...sanitizedRxFields, quantity: qtyToAdd }];
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(updated));
      }
      return updated;
    });
  };

  const attachItemPrescription = (
    medicineId: number,
    rx: {
      prescriptionId: number;
      prescriptionStatus?: string | null;
      prescriptionUrl?: string | null;
      prescriptionFileName?: string | null;
    }
  ) => {
    setCartItems((prev) => {
      const updated = prev.map((item) =>
        item.id === medicineId
          ? {
              ...item,
              prescriptionId: rx.prescriptionId,
              prescriptionStatus: rx.prescriptionStatus ?? 'Pending',
              prescriptionUrl: rx.prescriptionUrl ?? item.prescriptionUrl ?? null,
              prescriptionFileName: rx.prescriptionFileName ?? item.prescriptionFileName ?? null,
            }
          : item
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(updated));
      }
      return updated;
    });
  };

  const updatePrescriptionStatuses = (
    statusMap: Record<number, { status: string; fileUrl?: string }>
  ) => {
    setCartItems((prev) => {
      let changed = false;
      const updated = prev.map((item) => {
        if (!item.prescriptionId) return item;
        const info = statusMap[Number(item.prescriptionId)];
        if (!info) return item;
        const nextUrl = info.fileUrl || item.prescriptionUrl || null;
        if (item.prescriptionStatus === info.status && item.prescriptionUrl === nextUrl) {
          return item;
        }
        changed = true;
        return {
          ...item,
          prescriptionStatus: info.status,
          prescriptionUrl: nextUrl,
        };
      });
      if (changed && typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(updated));
      }
      return changed ? updated : prev;
    });
  };

  const removeItemPrescription = (medicineId: number) => {
    setCartItems((prev) => {
      const updated = prev.map((item) =>
        item.id === medicineId
          ? {
              ...item,
              prescriptionId: null,
              prescriptionStatus: null,
              prescriptionUrl: null,
              prescriptionFileName: null,
            }
          : item
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(updated));
      }
      return updated;
    });
  };

  const removeFromCart = (id: number) => {
    setCartItems(prev => {
      const updated = prev.filter(i => i.id !== id);
      if (typeof window !== 'undefined') localStorage.setItem('cart', JSON.stringify(updated));
      return updated;
    });
  };

  const updateQuantity = (id: number, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }
    setCartItems(prev => {
      const updated = prev.map(item => item.id === id ? { ...item, quantity } : item);
      if (typeof window !== 'undefined') localStorage.setItem('cart', JSON.stringify(updated));
      return updated;
    });
  };

  const clearCart = () => {
    saveCart([]);
    setCouponCode('');
    setCouponObj(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('attachedPrescriptionId');
      localStorage.removeItem('attachedPrescriptionStatus');
      localStorage.removeItem('attachedPrescriptionUrl');
      sessionStorage.removeItem('attachedPrescriptionId');
      sessionStorage.removeItem('attachedPrescriptionStatus');
      sessionStorage.removeItem('attachedPrescriptionUrl');
    }
  };

  const clearNonRxItems = () => {
    setCartItems((prev) => {
      const remaining = prev.filter((i) => Boolean(i.prescriptionRequired));
      if (typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(remaining));
      }
      return remaining;
    });
    setCouponCode('');
    setCouponObj(null);
  };

  const clearReadyItems = () => {
    setCartItems((prev) => {
      const remaining = prev.filter((i) => i.prescriptionRequired && !isItemRxApproved(i));
      if (typeof window !== 'undefined') {
        localStorage.setItem('cart', JSON.stringify(remaining));
        localStorage.removeItem('attachedPrescriptionId');
        localStorage.removeItem('attachedPrescriptionStatus');
        localStorage.removeItem('attachedPrescriptionUrl');
        sessionStorage.removeItem('attachedPrescriptionId');
        sessionStorage.removeItem('attachedPrescriptionStatus');
        sessionStorage.removeItem('attachedPrescriptionUrl');
      }
      return remaining;
    });
    setCouponCode('');
    setCouponObj(null);
  };

  const applyCoupon = (code: string, obj: any) => {
    setCouponCode(code.toUpperCase());
    setCouponObj(obj);
  };

  const removeCoupon = () => {
    setCouponCode('');
    setCouponObj(null);
  };

  // Computed values
  const subtotal = cartItems.reduce((acc, item) => acc + (item.price * item.quantity), 0);
  
  const savings = cartItems.reduce((acc, item) => {
    const disc = item.discountPrice ? (item.price - item.discountPrice) : 0;
    return acc + (disc * item.quantity);
  }, 0);

  const taxableAmount = subtotal - savings;
  

  // Shipping details
  const shippingFee = (taxableAmount > 500 || cartItems.length === 0) ? 0 : 50;

  // Dynamic coupon calculation based on verified couponObj
  let couponDiscount = 0;
  if (couponObj && taxableAmount >= Number(couponObj.minOrderValue)) {
    if (couponObj.discountType === 'Percentage') {
      couponDiscount = taxableAmount * (Number(couponObj.discountValue) / 100);
      if (couponObj.maxDiscount && couponDiscount > Number(couponObj.maxDiscount)) {
        couponDiscount = Number(couponObj.maxDiscount);
      }
    } else {
      couponDiscount = Number(couponObj.discountValue);
    }
  }

  // GST calculation (5% inclusive in catalogue prices)
  const taxableAfterCoupon = Math.max(0, taxableAmount - couponDiscount);
  const gstAmount = taxableAfterCoupon - (taxableAfterCoupon / 1.05);

  const totalAmount = Math.max(0, taxableAfterCoupon + shippingFee);

  const rxItems = cartItems.filter((item) => Boolean(item.prescriptionRequired));
  const nonRxItems = cartItems.filter((item) => !item.prescriptionRequired);
  const approvedRxItems = rxItems.filter(isItemRxApproved);
  const pendingRxItems = rxItems.filter((item) => !isItemRxApproved(item));
  const readyItems = cartItems.filter((item) => isItemRxApproved(item));
  const hasMixedCart = rxItems.length > 0 && nonRxItems.length > 0;
  const hasPartialReadyCart = readyItems.length > 0 && pendingRxItems.length > 0;
  const requiresPrescription = rxItems.length > 0;

  return (
    <CartContext.Provider value={{
      cartItems,
      rxItems,
      nonRxItems,
      approvedRxItems,
      pendingRxItems,
      readyItems,
      hasMixedCart,
      hasPartialReadyCart,
      addToCart,
      removeFromCart,
      updateQuantity,
      attachItemPrescription,
      updatePrescriptionStatuses,
      removeItemPrescription,
      clearCart,
      clearNonRxItems,
      clearReadyItems,
      couponCode,
      couponObj,
      applyCoupon,
      removeCoupon,
      subtotal,
      savings,
      couponDiscount,
      gstAmount,
      totalAmount,
      requiresPrescription
    }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
