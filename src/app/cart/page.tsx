'use client';

import React, { useState, useEffect } from 'react';
import { 
  Trash2, AlertCircle, FileText, CheckCircle, Upload, ArrowRight, ArrowLeft, Percent, ShieldCheck, Sparkles, ChevronDown, ChevronUp, ChevronRight, X,
  Tag, Ticket, Gift, Check, Copy, Loader2, CheckCircle2, ShoppingCart, CreditCard, Snowflake
} from 'lucide-react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart, CartItem, isItemRxApproved } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';
import { toast } from 'react-hot-toast';
import { formatCurrency } from '@/lib/utils';
import { showSignInRequired, showAddedToCart, showSuccess } from '@/lib/sweetalert';
import { calculatePapBenefit } from '@/lib/papHelper';
import {
  DEFAULT_MEDICINE_IMAGE,
  getPrimaryMedicineImage,
  handleMedicineImageError,
} from '@/lib/medicineImages';

export default function CartPage() {
  const { 
    cartItems, rxItems, nonRxItems, approvedRxItems, pendingRxItems, readyItems, hasMixedCart, hasPartialReadyCart,
    addToCart, removeFromCart, updateQuantity,
    attachItemPrescription, updatePrescriptionStatuses, removeItemPrescription,
    subtotal, savings, gstAmount, totalAmount, 
    requiresPrescription, couponCode, applyCoupon, removeCoupon, couponDiscount
  } = useCart();
  const { user } = useAuth();
  
  // States
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<any[]>([]);
  const [showOffersDrawer, setShowOffersDrawer] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isPromoOpen, setIsPromoOpen] = useState(false);
  const [isSavingsExpanded, setIsSavingsExpanded] = useState(false);

  const [prescriptionFile, setPrescriptionFile] = useState<File | null>(null);
  const [prescriptionId, setPrescriptionId] = useState<number | null>(null);
  const [prescriptionStatus, setPrescriptionStatus] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<number | null>(null);
  const [isCheckingAllRx, setIsCheckingAllRx] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<any[]>([]);
  const [showScanResults, setShowScanResults] = useState(false);
  const [showAdditionalCharges, setShowAdditionalCharges] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [isMounted, setIsMounted] = useState(false);

  // Force scroll to top on mount
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    // Immediate scroll to top
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    // Fallbacks to handle hydration and dynamic height layout renders
    const timer1 = setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, 50);

    const timer2 = setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, 150);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'auto';
      }
    };
  }, []);

  const syncAllItemPrescriptions = async (showToast = false) => {
    const uniqueRxIds = Array.from(
      new Set(
        cartItems
          .map((i) => Number(i.prescriptionId || 0))
          .filter((id) => id > 0)
      )
    );
    if (uniqueRxIds.length === 0) return;

    setIsCheckingAllRx(true);
    try {
      const results = await Promise.allSettled(
        uniqueRxIds.map((id) => api.get(`/prescriptions/${id}`))
      );
      const statusMap: Record<number, { status: string; fileUrl?: string }> = {};
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value.data?.success && res.value.data?.data) {
          const rx = res.value.data.data;
          if (rx.status) {
            statusMap[uniqueRxIds[idx]] = { status: rx.status, fileUrl: rx.fileUrl };
          }
        }
      });
      if (Object.keys(statusMap).length > 0) {
        updatePrescriptionStatuses(statusMap);
        if (showToast) {
          const approvedCount = Object.values(statusMap).filter((s) => {
            const norm = String(s.status || '').toLowerCase();
            return norm === 'approved' || norm === 'verified';
          }).length;
          toast.success(
            approvedCount > 0
              ? `Synced statuses: ${approvedCount} prescription(s) approved!`
              : 'Checked admin status — still awaiting approval.'
          );
        }
      }
    } catch {
      if (showToast) toast.error('Could not refresh prescription statuses.');
    } finally {
      setIsCheckingAllRx(false);
    }
  };

  useEffect(() => {
    setIsMounted(true);
    const handleUnlink = () => {
      setPrescriptionId(null);
      setPrescriptionStatus(null);
      setUploadSuccess(false);
      setPrescriptionFile(null);
      setPreviewUrl(null);
    };
    window.addEventListener('prescription_unlinked', handleUnlink);
    return () => {
      window.removeEventListener('prescription_unlinked', handleUnlink);
    };
  }, []);

  const attachedRxKey = cartItems
    .map((i) => `${i.id}:${i.prescriptionId || ''}`)
    .join(',');

  useEffect(() => {
    if (!isMounted || !user) return;
    syncAllItemPrescriptions(false);
    const handleWindowFocus = () => syncAllItemPrescriptions(false);
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted, user?.id, attachedRxKey]);

  // Fetch active promotional coupons
  useEffect(() => {
    const fetchCoupons = async () => {
      try {
        const res = await api.get('/coupons');
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          setAvailableCoupons(res.data.data);
        } else {
          throw new Error('No coupons');
        }
      } catch (e) {
        setAvailableCoupons([
          {
            id: 1,
            code: 'DOSEBOX10',
            discountType: 'Percentage',
            discountValue: 10,
            minOrderValue: 499,
            maxDiscount: 150,
            description: 'Flat 10% OFF up to ₹150 on essential & chronic medicines'
          },
          {
            id: 2,
            code: 'FLAT100',
            discountType: 'Fixed',
            discountValue: 100,
            minOrderValue: 999,
            maxDiscount: 100,
            description: 'Flat ₹100 instant cash discount on orders above ₹999'
          },
          {
            id: 3,
            code: 'HEALTHCARE15',
            discountType: 'Percentage',
            discountValue: 15,
            minOrderValue: 1499,
            maxDiscount: 300,
            description: '15% savings on all verified prescription medications'
          }
        ]);
      }
    };
    fetchCoupons();
  }, []);

  const addScannedToCart = (medObj: any) => {
    const med = medObj.product || medObj;
    if (!med) return;
    
    const primaryImage = getPrimaryMedicineImage(med.images);

    addToCart({
      id: med.id,
      name: med.name,
      price: Number(med.price),
      discountPrice: med.discountPrice ? Number(med.discountPrice) : undefined,
      prescriptionRequired: med.prescriptionRequired,
      image: primaryImage,
      quantity: medObj.extracted?.quantity || 1
    });
    showAddedToCart(med.name);
  };

  const addAllScannedToCart = () => {
    let count = 0;
    scanResults.forEach((medObj) => {
      const med = medObj.product || medObj;
      if (!med) return;
      
      const primaryImage = getPrimaryMedicineImage(med.images);

      addToCart({
        id: med.id,
        name: med.name,
        price: Number(med.price),
        discountPrice: med.discountPrice ? Number(med.discountPrice) : undefined,
        prescriptionRequired: med.prescriptionRequired,
        image: primaryImage,
        quantity: medObj.extracted?.quantity || 1
      });
      count++;
    });
    if (count > 0) showSuccess('Added to Cart!', `All ${count} scanned medicines added to cart!`);
  };

  const applyCouponByCode = async (codeToApply: string) => {
    setPromoError('');
    if (!codeToApply.trim()) return;
    const code = codeToApply.trim().toUpperCase();
    setIsApplyingPromo(true);

    try {
      const taxableAmount = cartItems.reduce((acc, item) => {
        const p = item.discountPrice || item.price;
        return acc + (p * item.quantity);
      }, 0);

      const res = await api.post('/coupons/verify', { code, cartTotal: taxableAmount });
      if (res.data?.success) {
        applyCoupon(code, res.data.data);
        setPromoInput('');
        setShowOffersDrawer(false);
        toast.success(`Coupon ${code} applied successfully! `);
      } else {
        setPromoError(res.data?.message || 'Invalid coupon code.');
      }
    } catch (err: any) {
      setPromoError(err.response?.data?.message || 'Failed to apply coupon.');
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim()) return;
    await applyCouponByCode(promoInput);
  };

  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
      setCopiedCode(code);
      toast.success(`Code ${code} copied!`);
      setTimeout(() => setCopiedCode(null), 2500);
    } catch (e) {
      toast.success(`Code: ${code}`);
    }
  };

  const handleFileSelection = (file: File) => {
    setPrescriptionFile(file);
    setUploadSuccess(false);
    setPrescriptionId(null);
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelection(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const clearFile = () => {
    setPrescriptionFile(null);
    setPreviewUrl(null);
    setUploadSuccess(false);
    setPrescriptionId(null);
  };

  const handleItemRxUpload = async (item: CartItem, file: File) => {
    if (!user) {
      toast.error('Please sign in to upload prescriptions.');
      return;
    }
    setUploadingItemId(item.id);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('medicineId', String(item.id));
      formData.append('medicineName', item.name);

      const res = await api.post('/prescriptions', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        const resultData = res.data.data || {};
        const prescId = resultData.prescription?.id || resultData.id;
        const prescStatus = resultData.status || resultData.prescription?.status || 'Pending';
        const fileUrl = resultData.prescription?.fileUrl || resultData.fileUrl || null;

        if (prescId) {
          attachItemPrescription(item.id, {
            prescriptionId: Number(prescId),
            prescriptionStatus: prescStatus,
            prescriptionUrl: fileUrl,
            prescriptionFileName: file.name,
          });
          toast.success(`Prescription #RX-${prescId} uploaded for ${item.name}`);
        } else {
          toast.error('Upload succeeded but no prescription ID was returned.');
        }
      } else {
        toast.error(res.data?.message || 'Upload failed.');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || 'Upload error');
    } finally {
      setUploadingItemId(null);
    }
  };

  const handlePrescriptionUpload = async () => {
    if (!prescriptionFile) {
      toast.error('Please choose a file to upload first.');
      return;
    }

    if (!user) {
      toast.error('Please sign in to upload prescriptions.');
      return;
    }

    setUploading(true);
    setIsScanning(true);
    setScanResults([]);
    setShowScanResults(false);
    try {
      const missingRxItems = rxItems.filter((i) => !i.prescriptionId);
      const singleTarget = missingRxItems.length === 1 ? missingRxItems[0] : null;

      const formData = new FormData();
      formData.append('file', prescriptionFile);
      if (singleTarget) {
        formData.append('medicineId', String(singleTarget.id));
        formData.append('medicineName', singleTarget.name);
      }

      const res = await api.post('/prescriptions', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        const resultData = res.data.data || {};
        const prescId = resultData.prescription?.id || resultData.id;
        const prescStatus = resultData.status || resultData.prescription?.status || 'Pending';
        const fileUrl = resultData.prescription?.fileUrl || resultData.fileUrl || null;

        if (prescId) {
          setPrescriptionId(prescId);
          setUploadSuccess(true);
          setPrescriptionStatus(prescStatus);
          if (singleTarget) {
            attachItemPrescription(singleTarget.id, {
              prescriptionId: Number(prescId),
              prescriptionStatus: prescStatus,
              prescriptionUrl: fileUrl,
              prescriptionFileName: prescriptionFile.name,
            });
            toast.success(`Prescription #RX-${prescId} attached to ${singleTarget.name}`);
          } else if (missingRxItems.length > 1) {
            toast.success(`Prescription #RX-${prescId} scanned! Upload each product's Rx on its card above.`);
          } else {
            toast.success(`Prescription #RX-${prescId} uploaded!`);
          }
        } else {
          toast.error('Upload succeeded but no prescription ID was returned.');
        }
        
        const extracted = resultData.medicines || res.data.extractedMedicines;
        if (extracted && extracted.length > 0) {
          setScanResults(extracted);
          setShowScanResults(true);
        }
      } else {
        alert('Upload failed: ' + res.data?.message);
      }
    } catch (err: any) {
      alert('Upload error: ' + (err.response?.data?.message || err.message));
    } finally {
      setUploading(false);
      setIsScanning(false);
    }
  };

  if (!isMounted) return null;

  if (cartItems.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-32 text-center flex flex-col items-center">
        <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mb-8 text-slate-300">
          <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
          </svg>
        </div>
        <h3 className="text-3xl font-extrabold text-slate-900 tracking-tight">Your bag is empty.</h3>
        <p className="text-slate-500 mt-4 font-medium max-w-sm">
          Let's find some genuine healthcare products to fill it up.
        </p>
        <Link href="/medicines" className="mt-10 bg-slate-900 hover:bg-slate-800 text-white font-bold py-4 px-10 rounded-full transition-all flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          Continue Shopping
        </Link>
      </div>
    );
  }

  const prescriptionItemCount = cartItems.filter(i => i.prescriptionRequired).length;

  return (
    <div className="bg-[#F7F8FA] min-h-screen pt-4 pb-28 sm:pt-6 md:py-8">
      <div className="mx-auto w-full min-w-0 max-w-7xl px-3.5 sm:px-6 lg:px-8">
        
        {/* Breadcrumb */}
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-3 sm:mb-5">
          <Link href="/" className="hover:text-slate-800 transition-colors">Home</Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-700 font-medium">Cart</span>
        </div>

        {/* Header Row — responsive wrap on small phones */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {cartItems.length} {cartItems.length === 1 ? 'item' : 'items'} in your cart
            </h1>
          </div>
          <Link
            href="/medicines"
            className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#1F5C52] bg-[#EAF4F2] hover:bg-[#D4ECE7] px-3 sm:px-4 py-1.5 sm:py-2 rounded-full transition-colors whitespace-nowrap shrink-0"
          >
            Add more items
            <span className="w-4 h-4 sm:w-5 sm:h-5 bg-[#1F5C52] text-white rounded-full flex items-center justify-center text-[10px] sm:text-xs font-black">+</span>
          </Link>
        </div>

        {/* Prescription items notice */}
        {prescriptionItemCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-blue-50 border border-blue-100 rounded-xl px-3.5 sm:px-4 py-2.5 mb-5 sm:mb-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-blue-600 flex-shrink-0" />
              <p className="text-xs sm:text-sm font-semibold text-blue-800">
                <span className="font-extrabold">{prescriptionItemCount} Prescription</span> {prescriptionItemCount === 1 ? 'Item' : 'Items'} in your cart
                {approvedRxItems.length > 0 && pendingRxItems.length > 0
                  ? ` • ${approvedRxItems.length} Approved (Ready to buy), ${pendingRxItems.length} Pending`
                  : ' • Upload a prescription for each Rx item'}
              </p>
            </div>
            {rxItems.some((i) => Boolean(i.prescriptionId)) && (
              <button
                type="button"
                onClick={() => syncAllItemPrescriptions(true)}
                disabled={isCheckingAllRx}
                className="text-xs font-bold text-[#1F5C52] bg-white hover:bg-emerald-50 border border-[#1F5C52]/30 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isCheckingAllRx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                <span>Refresh Status</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-8 items-start">
          
          {/* LEFT: CART ITEMS & PRESCRIPTION */}
          <div className="md:col-span-7 xl:col-span-8 space-y-4 md:sticky md:top-[132px] lg:top-[156px] self-start min-w-0">
            
            {/* Cart Items — one card per item like reference */}
            <AnimatePresence>
              {cartItems.map((item) => {
                const discPrice = item.discountPrice ? Number(item.discountPrice) : null;
                const price = Number(item.price);
                const effectivePrice = discPrice || price;
                const hasDiscount = discPrice && discPrice < price;
                const discountPct = hasDiscount ? Math.round(((price - discPrice) / price) * 100) : 0;

                const manufacturerName = item.manufacturer || item.brandName || "GENUINE PHARMA";
                const packDetails = item.packSize || "1 UNIT / PACK";
                const saltComposition = item.composition || item.genericName;

                return (
                  <motion.div
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    key={item.id}
                    className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 transition-all hover:shadow-md"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      
                      {/* LEFT: Image Column + Badges + Middle Info */}
                      <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                        {/* Image Column with Badges */}
                        <div className="flex flex-col items-center shrink-0 w-16 sm:w-20 md:w-22">
                          <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-22 md:h-22 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-center p-1.5 sm:p-2 overflow-hidden shadow-2xs">
                            <img
                              src={getPrimaryMedicineImage(item.image)}
                              alt={item.name}
                              onError={handleMedicineImageError}
                              className="object-contain mix-blend-multiply w-full h-full"
                            />
                          </div>

                          {/* Green Discount Pill */}
                          {hasDiscount && discountPct > 0 && (
                            <span className="w-full text-center mt-1.5 bg-[#E8F8F0] border border-emerald-200 text-[#16A34A] text-[10px] sm:text-[11px] font-black py-0.5 rounded-md leading-tight">
                              {discountPct}% Off
                            </span>
                          )}
                        </div>

                        {/* Middle: Title, By Manufacturer, Pack Size, Molecule */}
                        <div className="flex-1 min-w-0 pt-0.5">
                          <h4 className="font-extrabold text-slate-900 text-sm sm:text-base leading-snug hover:text-[#1F5C52] transition-colors">
                            <Link href={`/medicines/detail?id=${item.id}`}>{item.name}</Link>
                          </h4>

                          {/* By Manufacturer */}
                          <p className="text-[11px] sm:text-xs text-slate-400 font-semibold uppercase mt-1 tracking-wide truncate">
                            By {manufacturerName.toUpperCase()}
                          </p>

                          {/* Pack Size */}
                          <p className="text-[11px] sm:text-xs text-slate-500 font-medium uppercase mt-0.5 truncate">
                            {packDetails.toUpperCase()}
                          </p>

                          {/* Molecule / Salt Composition */}
                          {saltComposition && (
                            <p className="text-[10px] sm:text-[11px] text-slate-400 font-bold uppercase mt-1 tracking-wider truncate">
                              {saltComposition.toUpperCase()}
                            </p>
                          )}

                          {/* Clear, Self-Explanatory Badges */}
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            {item.prescriptionRequired ? (
                              <span
                                className="inline-flex items-center gap-1 h-5 px-2 rounded-full bg-rose-50 border border-rose-200/90 text-rose-700 text-[10px] font-extrabold tracking-wide shadow-2xs"
                                title="Doctor Prescription Required (Rx)"
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="w-3 h-3 shrink-0"
                                  aria-hidden="true"
                                >
                                  <path d="M5 4h5a3 3 0 0 1 0 6H5" />
                                  <path d="M5 4v15" />
                                  <path d="M9 10L19 20" />
                                  <path d="M19 12L12 19" />
                                </svg>
                                <span>Rx Required</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 h-5 px-2 rounded-full bg-emerald-50 border border-emerald-200/90 text-emerald-700 text-[10px] font-extrabold tracking-wide shadow-2xs"
                                title="Over-the-Counter (No Prescription Needed)"
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>OTC • No Rx</span>
                              </span>
                            )}
                            {item.isColdChain && (
                              <span
                                className="inline-flex items-center gap-1 h-5 px-2 rounded-full bg-sky-50 border border-sky-200/90 text-sky-700 text-[10px] font-extrabold tracking-wide shadow-2xs"
                                title="Cold Chain Storage (2°C – 8°C)"
                              >
                                <Snowflake className="w-3 h-3 shrink-0" />
                                <span>Cold Chain (2–8°C)</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* RIGHT (Desktop/Sm) / BOTTOM (Mobile): Quantity Stepper, Delete, and Price Block */}
                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3 lg:gap-4 pt-3 sm:pt-0 border-t sm:border-0 border-slate-100 shrink-0">
                        {/* Quantity Stepper */}
                        <div className="flex items-center bg-slate-50 rounded-xl p-1 border border-slate-200">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-slate-900 font-bold text-base hover:bg-white rounded-lg transition-colors cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>
                          <span className="w-7 text-center font-black text-slate-900 text-xs sm:text-sm">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="w-7 h-7 flex items-center justify-center bg-[#1F5C52] hover:bg-[#174a42] text-white rounded-lg font-bold text-sm shadow-2xs transition-colors cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </div>

                        {/* Delete Button (Soft reddish container like reference) */}
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          title="Remove item"
                          className="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-500 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>

                        {/* Price Column (Bold price on top, strikethrough MRP underneath) */}
                        <div className="text-right min-w-[76px] sm:min-w-[90px]">
                          <p className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                            ₹{formatCurrency(effectivePrice * item.quantity)}
                          </p>
                          {hasDiscount && (
                            <p className="text-xs text-slate-400 line-through font-medium">
                              MRP: ₹{formatCurrency(price * item.quantity)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* PAP Offer Notification & Helper Button (Full-width below the product row) */}
                    {(() => {
                      const papBenefit = calculatePapBenefit(item.quantity, item.papOffer);
                      if (!papBenefit.pap) return null;

                      // Clean up title text to avoid "PAP Offer: Pap Offer: ..." duplication
                      const cleanOfferText = papBenefit.pap.rawOffer.replace(/^pap\s*offer:\s*/i, '');

                      return (
                        <div className={`mt-3.5 p-3 sm:p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs w-full transition-all ${
                          papBenefit.isEligible
                            ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                            : 'bg-amber-50/90 border-amber-200 text-amber-950'
                        }`}>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              papBenefit.isEligible ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                            }`}>
                              <Sparkles className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="font-extrabold text-xs sm:text-sm block truncate">
                                {papBenefit.isEligible
                                  ? `PAP Qualified: ${cleanOfferText}`
                                  : `PAP Offer Available: ${cleanOfferText}`}
                              </span>
                              <p className={`text-[11px] sm:text-xs font-medium mt-0.5 ${
                                papBenefit.isEligible ? 'text-emerald-700 font-semibold' : 'text-amber-800'
                              }`}>
                                {papBenefit.isEligible
                                  ? `You will receive +${papBenefit.freeUnits} FREE bonus unit(s) under Patient Assistance!`
                                  : `Add ${papBenefit.neededForNext} more to get ${papBenefit.pap.freeQty} FREE unit(s)!`}
                              </p>
                            </div>
                          </div>

                          {papBenefit.isEligible ? (
                            <span className="bg-emerald-600 text-white font-black px-3.5 py-1.5 rounded-lg text-xs uppercase tracking-wider shrink-0 self-start sm:self-auto shadow-2xs">
                              +{papBenefit.freeUnits} Free Unit{papBenefit.freeUnits > 1 ? 's' : ''} (₹0)
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, papBenefit.pap!.buyQty)}
                              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-3.5 py-2 rounded-lg shadow-2xs transition-all shrink-0 self-start sm:self-auto cursor-pointer flex items-center gap-1.5"
                            >
                              <span>Set Qty to {papBenefit.pap!.buyQty}</span>
                              <span className="text-[10px] bg-amber-800/60 px-1.5 py-0.5 rounded font-black tracking-wide">
                                Get Free Unit
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* Per-Item Prescription Upload & Approval Bar */}
                    {item.prescriptionRequired && (() => {
                      const itemApproved = isItemRxApproved(item);
                      const itemNorm = String(item.prescriptionStatus || '').trim().toLowerCase();
                      const itemRejected = itemNorm === 'rejected';
                      const isUploadingThis = uploadingItemId === item.id;

                      return (
                        <div className={`mt-3.5 p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                          itemApproved
                            ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                            : itemRejected
                            ? 'bg-rose-50/80 border-rose-200 text-rose-950'
                            : item.prescriptionId
                            ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                        }`}>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              itemApproved
                                ? 'bg-emerald-100 text-emerald-700'
                                : itemRejected
                                ? 'bg-rose-100 text-rose-700'
                                : item.prescriptionId
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-rose-100 text-rose-600'
                            }`}>
                              {itemApproved ? <CheckCircle2 className="w-4 h-4" /> : itemRejected ? <AlertCircle className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                            </div>
                            <div className="min-w-0">
                              <p className="font-extrabold truncate">
                                {itemApproved
                                  ? `Approved ✓ (#RX-${item.prescriptionId}) — Ready to buy`
                                  : itemRejected
                                  ? `Rejected (#RX-${item.prescriptionId}) — Re-upload valid Rx`
                                  : item.prescriptionId
                                  ? `Awaiting Admin Approval (#RX-${item.prescriptionId})`
                                  : 'Prescription Upload Required for this item'}
                              </p>
                              <p className="text-[11px] opacity-80 truncate">
                                {itemApproved
                                  ? 'Verified by pharmacy team'
                                  : item.prescriptionId
                                  ? 'Other approved/Non-Rx items can still be ordered now'
                                  : 'Each Rx product requires an uploaded prescription'}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {item.prescriptionId && !itemApproved && (
                              <button
                                type="button"
                                onClick={() => syncAllItemPrescriptions(true)}
                                disabled={isCheckingAllRx}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100/60 transition-colors cursor-pointer"
                              >
                                Check Status
                              </button>
                            )}

                            <label className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isUploadingThis ? 'opacity-60 pointer-events-none' : ''
                            } ${
                              item.prescriptionId
                                ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                                : 'bg-[#1F5C52] hover:bg-[#174a42] text-white shadow-2xs'
                            }`}>
                              {isUploadingThis ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Uploading...</span>
                                </>
                              ) : (
                                <>
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>{item.prescriptionId ? 'Replace Rx' : 'Upload Rx'}</span>
                                </>
                              )}
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,.pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleItemRxUpload(item, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>

                            {item.prescriptionId && (
                              <button
                                type="button"
                                onClick={() => removeItemPrescription(item.id)}
                                title="Remove attached prescription"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* PRESCRIPTION CHECKLIST & SCANNER */}
            {requiresPrescription && (
              <div id="cart-rx-section" className="bg-brand-50/50 rounded-2xl sm:rounded-[2rem] border border-brand-100/50 p-4 sm:p-6 lg:p-8 space-y-4 sm:space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-brand-100 text-brand-600 flex items-center justify-center flex-shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                        Per-Product Prescription Status
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 font-medium">
                        {approvedRxItems.length} Approved • {pendingRxItems.length} Pending/Missing — Upload Rx on each item card above or scan below.
                      </p>
                    </div>
                  </div>
                  {rxItems.some((i) => Boolean(i.prescriptionId)) && (
                    <button
                      type="button"
                      onClick={() => syncAllItemPrescriptions(true)}
                      disabled={isCheckingAllRx}
                      className="text-xs font-bold text-[#1F5C52] hover:bg-[#EAF4F2] bg-white border border-[#1F5C52]/30 py-2 px-3.5 rounded-xl flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                      {isCheckingAllRx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                      <span>Check Admin Status</span>
                    </button>
                  )}
                </div>

                {uploadSuccess && prescriptionId ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-bold text-slate-900">Last Scanned Prescription: #RX-{prescriptionId} ({prescriptionStatus || 'Pending'})</p>
                      {prescriptionFile && <p className="text-slate-500 truncate mt-0.5">{prescriptionFile.name}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => clearFile()}
                      className="text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-50 border border-slate-200 py-1.5 px-3 rounded-lg"
                    >
                      Upload Another
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col space-y-4">
                    {!prescriptionFile ? (
                      <div
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        className={`relative border-2 border-dashed rounded-2xl p-5 sm:p-6 text-center transition-all ${isDragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white hover:bg-slate-50'}`}
                      >
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf"
                          onChange={handleFileChange}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        <div className="flex flex-col items-center gap-2">
                          <Upload className={`w-7 h-7 ${isDragging ? 'text-brand-500' : 'text-slate-400'}`} />
                          <p className="text-sm font-semibold text-slate-700">
                            Scan a prescription or <span className="text-brand-600">browse file</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            JPG, PNG, PDF (Max 5MB) • Or use &quot;Upload Rx&quot; directly on each Rx item card above
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
                        {previewUrl ? (
                          <img src={previewUrl} alt="Preview" className="w-16 h-16 object-cover rounded-lg border border-slate-200 shrink-0" />
                        ) : (
                          <div className="w-16 h-16 bg-slate-100 rounded-lg flex items-center justify-center shrink-0">
                            <FileText className="w-8 h-8 text-slate-400" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0 text-center sm:text-left">
                          <p className="text-sm font-bold text-slate-800 truncate">{prescriptionFile.name}</p>
                          <p className="text-xs font-medium text-slate-500">{(prescriptionFile.size / 1024 / 1024).toFixed(2)} MB</p>
                        </div>
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={clearFile}
                            className="flex-1 sm:flex-none px-4 py-2 text-xs font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            onClick={handlePrescriptionUpload}
                            disabled={uploading}
                            className="flex-1 sm:flex-none bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm py-2 px-6 rounded-lg flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-50"
                          >
                            {uploading ? 'Processing...' : 'Upload'}
                            <Upload className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* AI Scanner Loading State */}
                {isScanning && (
                  <div className="bg-white rounded-2xl p-6 flex flex-col items-center justify-center space-y-3 relative overflow-hidden border border-brand-100">
                    <div className="absolute inset-0 bg-gradient-to-r from-brand-100/0 via-brand-200/30 to-brand-100/0 w-[200%] animate-[shimmer_2s_infinite]" style={{ transform: 'translateX(-50%)' }} />
                    <Sparkles className="w-6 h-6 text-brand-500 animate-pulse relative z-10" />
                    <span className="text-sm font-bold text-slate-700 relative z-10 animate-pulse">DoseBox AI is extracting medicines...</span>
                  </div>
                )}

                {/* AI Scan Results */}
                {showScanResults && scanResults.length > 0 && (
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-2xl p-6 border border-brand-100 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-brand-500"></span>
                        </span>
                        AI Extracted Matches
                      </h4>
                      <button 
                        onClick={addAllScannedToCart}
                        className="text-brand-600 hover:text-brand-700 font-bold text-xs bg-brand-50 py-1.5 px-4 rounded-full"
                      >
                        Add All to Bag
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {scanResults.map((medObj, idx) => {
                        const med = medObj.product || medObj;
                        if (!med) return null;
                        
                        const img = getPrimaryMedicineImage(med.images);
                        
                        const isAlreadyInCart = cartItems.some(item => item.id === med.id);

                        return (
                          <div key={`scanned-${med.id || idx}`} className="bg-slate-50 border border-slate-100 p-3 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center border border-slate-100 flex-shrink-0 overflow-hidden">
                                <img src={img || DEFAULT_MEDICINE_IMAGE} alt={med.name} onError={handleMedicineImageError} className="object-contain max-h-8 p-1 mix-blend-multiply" />
                              </div>
                              <div className="min-w-0 flex flex-col justify-center">
                                {medObj.extracted?.medicineName && (
                                  <span className="text-[9px] uppercase font-bold text-brand-600 inline-block max-w-full mb-0.5 truncate bg-brand-50 px-1.5 py-0.5 rounded-sm border border-brand-100">
                                    Rx: {medObj.extracted.medicineName} {medObj.extracted.strength || ''}
                                  </span>
                                )}
                                <h5 className="font-bold text-slate-900 text-xs truncate leading-tight mt-0.5">{med.name}</h5>
                                <span className="text-slate-500 text-[11px] font-semibold block mt-0.5">₹{formatCurrency(Number(med.discountPrice || med.price))}</span>
                              </div>
                            </div>
                            
                            <button
                              onClick={() => addScannedToCart(medObj)}
                              disabled={isAlreadyInCart}
                              className={`font-bold text-xs py-1.5 px-4 rounded-full transition-all shrink-0 ${
                                isAlreadyInCart 
                                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                  : 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-500/20'
                              }`}
                            >
                              {isAlreadyInCart ? 'Added' : 'Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: PRICE SUMMARY — Tablet & Desktop Sticky */}
          <div className="md:col-span-5 xl:col-span-4 space-y-4 md:sticky md:top-[132px] lg:top-[156px] self-start min-w-0">

            {/* 3-Step Checkout Stepper */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-4 sm:px-5 lg:px-6 py-3 sm:py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="w-7 h-7 rounded-full bg-[#1F5C52] text-white flex items-center justify-center shadow-xs font-bold text-xs">
                  <ShoppingCart className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold text-[#1F5C52]">Cart</span>
              </div>
              <div className="flex-1 h-0.5 bg-slate-200 mx-2 sm:mx-3"></div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center font-bold text-xs" title="Prescription">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
                    <path d="M5 4h5a3 3 0 0 1 0 6H5" />
                    <path d="M5 4v15" />
                    <path d="M9 10L19 20" />
                    <path d="M19 12L12 19" />
                  </svg>
                </div>
                <span className="text-xs font-medium text-slate-400 hidden sm:inline md:hidden lg:inline">Prescription</span>
              </div>
              <div className="flex-1 h-0.5 bg-slate-200 mx-2 sm:mx-3"></div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center" title="Payment">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-medium text-slate-400 hidden sm:inline md:hidden lg:inline">Payment</span>
              </div>
            </div>

            {/* Need Support — matches reference top icons */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-4 flex items-center justify-between">
              <span className="font-bold text-slate-800 text-sm">Need Support?</span>
              <div className="flex items-center gap-3">
                <a href="tel:+919876543210" className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center text-[#1F5C52] hover:bg-[#EAF4F2] transition-colors">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg>
                </a>
                <a href="https://wa.me/919876543210" target="_blank" className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center text-green-500 hover:bg-green-50 transition-colors">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.859L.054 23.25a.75.75 0 00.917.917l5.532-1.476A11.944 11.944 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22a9.944 9.944 0 01-5.175-1.448l-.372-.22-3.852 1.028 1.037-3.75-.242-.386A9.944 9.944 0 012 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z"/></svg>
                </a>
                <a href="mailto:support@dosebox.in" className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center text-blue-500 hover:bg-blue-50 transition-colors">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
                </a>
              </div>
            </div>

            {/* Price Summary Card — dashed border like reference */}
            <div className="bg-white rounded-2xl border-2 border-dashed border-[#1F5C52]/30 shadow-sm p-5 space-y-3">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <svg className="w-4 h-4 text-[#1F5C52]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                <h3 className="font-extrabold text-slate-900 text-sm">Price Details</h3>
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between font-medium text-slate-500">
                  <span>Total MRP</span>
                  <span className="text-slate-800">₹{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-600">
                  <span>DoseBox Discount</span>
                  <span>-₹{formatCurrency(savings)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between font-bold text-indigo-600">
                    <span>Promo ({couponCode})</span>
                    <span>-₹{formatCurrency(couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-800">
                  <span>Cart Total</span>
                  <span>₹{formatCurrency(subtotal - savings)}</span>
                </div>
                {cartItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0) > 0 && (
                  <div className="flex justify-between font-bold text-emerald-600">
                    <span>PAP Free Units</span>
                    <span>+{cartItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0)} Units (₹0)</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span>GST (5% Included)</span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded">
                      Inclusive
                    </span>
                  </span>
                  <span className="text-slate-800 font-semibold">₹{formatCurrency(gstAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Delivery Charges</span>
                  <span className={(subtotal - savings) > 500 ? 'text-emerald-600 font-bold' : 'text-slate-800'}>
                    {(subtotal - savings) > 500 ? 'FREE' : '₹50.00'}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-between items-baseline">
                <span className="font-extrabold text-slate-900 text-base">Order Total</span>
                <span className="font-black text-[#1F5C52] text-xl tracking-tight">₹{formatCurrency(totalAmount)}</span>
              </div>
            </div>

            {/* Savings Celebration Banner — Modern Interactive Card */}
            {(savings > 0 || couponDiscount > 0) && (
              <div className="bg-gradient-to-br from-emerald-50/90 via-teal-50/60 to-emerald-100/40 border border-emerald-200/90 rounded-2xl p-3.5 sm:p-4 shadow-xs transition-all overflow-hidden">
                <div 
                  onClick={() => setIsSavingsExpanded(!isSavingsExpanded)}
                  className="flex items-center justify-between cursor-pointer select-none group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-[#1F5C52] text-white flex items-center justify-center shadow-sm shadow-emerald-700/20 shrink-0 group-hover:scale-105 transition-transform">
                      <Sparkles className="w-5 h-5 text-amber-200 animate-pulse" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-black text-emerald-950 tracking-tight">
                          ₹{formatCurrency(savings + couponDiscount + ((subtotal - savings) > 500 ? 50 : 0))} Total Savings
                        </p>
                        {subtotal > 0 && (
                          <span className="bg-emerald-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                            {Math.round(((savings + couponDiscount) / subtotal) * 100)}% OFF
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-emerald-700 font-semibold mt-0.5 flex items-center gap-1">
                        <span>Great! You unlocked huge pharmacy savings</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-white/70 hover:bg-white border border-emerald-200/70 px-2.5 py-1 rounded-xl shrink-0 transition-all ml-2">
                    <span className="hidden sm:inline">{isSavingsExpanded ? "Hide" : "Details"}</span>
                    <ChevronDown className={`w-3.5 h-3.5 text-emerald-700 transition-transform duration-200 ${isSavingsExpanded ? "rotate-180" : ""}`} />
                  </div>
                </div>

                {/* Expandable Breakdown Drawer */}
                <AnimatePresence>
                  {isSavingsExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-3 mt-3 border-t border-emerald-200/70 space-y-2 text-xs font-semibold text-emerald-900">
                        {savings > 0 && (
                          <div className="flex justify-between items-center">
                            <span className="text-emerald-800 flex items-center gap-1.5 font-medium">
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              DoseBox Direct Discount
                            </span>
                            <span className="font-extrabold text-emerald-700">
                              - ₹{formatCurrency(savings)}
                            </span>
                          </div>
                        )}

                        {couponDiscount > 0 && (
                          <div className="flex justify-between items-center">
                            <span className="text-emerald-800 flex items-center gap-1.5 font-medium">
                              <Tag className="w-3.5 h-3.5 text-emerald-600" />
                              Coupon Applied ({couponCode})
                            </span>
                            <span className="font-extrabold text-emerald-700">
                              - ₹{formatCurrency(couponDiscount)}
                            </span>
                          </div>
                        )}

                        {(subtotal - savings) > 500 && (
                          <div className="flex justify-between items-center">
                            <span className="text-emerald-800 flex items-center gap-1.5 font-medium">
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Free Standard Delivery
                            </span>
                            <span className="font-extrabold text-emerald-700">
                              - ₹50.00
                            </span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-emerald-200/60 flex justify-between items-center text-emerald-950 font-black">
                          <span>Net Savings Breakdown</span>
                          <span className="text-sm text-emerald-800">
                            ₹{formatCurrency(savings + couponDiscount + ((subtotal - savings) > 500 ? 50 : 0))}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Offers Available Banner — Interactive trigger */}
            <div 
              onClick={() => setShowOffersDrawer(true)}
              className="group bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50/60 border border-emerald-200/80 hover:border-emerald-300 rounded-2xl p-3.5 flex items-center justify-between cursor-pointer transition-all duration-200 shadow-sm hover:shadow"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-emerald-600 rounded-xl flex items-center justify-center text-white shadow-sm shadow-emerald-700/20 group-hover:scale-105 transition-transform">
                  <Percent className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-800 group-hover:text-emerald-800 transition-colors">
                      Offers & Coupons
                    </span>
                    <span className="bg-emerald-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                      {availableCoupons.length} Available
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">Tap to explore extra savings</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-bold text-emerald-700 group-hover:translate-x-0.5 transition-transform">
                <span>View All</span>
                <ChevronRight className="w-4 h-4 text-emerald-600" />
              </div>
            </div>

            {/* Promo Code Box — Dropdown Open/Close Tab */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden transition-all duration-200">
              {/* Dropdown Header Tab */}
              <button
                type="button"
                onClick={() => setIsPromoOpen(!isPromoOpen)}
                className="w-full p-4 flex items-center justify-between hover:bg-slate-50/80 transition-colors text-left cursor-pointer"
                aria-expanded={isPromoOpen}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                    couponCode ? 'bg-emerald-100 text-emerald-700' : 'bg-[#1F5C52]/10 text-[#1F5C52]'
                  }`}>
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-800 text-sm">Have a promo code?</h3>
                      {couponCode && (
                        <span className="font-mono text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 rounded uppercase">
                          {couponCode} Applied
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 font-medium">
                      {couponCode ? `Saving ₹${formatCurrency(couponDiscount)} with this code` : 'Apply coupon code for extra discount'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* {!couponCode && (
                    <span 
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowOffersDrawer(true);
                      }}
                      className="hidden sm:inline-block text-xs font-bold text-[#1F5C52] hover:underline mr-1"
                    >
                      Browse Offers
                    </span>
                  )} */}
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center bg-slate-100 text-slate-500 transition-transform duration-200 ${
                    isPromoOpen ? 'rotate-180 bg-slate-200 text-slate-800' : ''
                  }`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </button>

              {/* Dropdown Content */}
              <AnimatePresence initial={false}>
                {isPromoOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: 'easeInOut' }}
                    className="overflow-hidden border-t border-slate-100 bg-slate-50/50 p-4 space-y-3"
                  >
                    {couponCode ? (
                      /* Applied State - Ticket celebration badge */
                      <div className="bg-gradient-to-r from-emerald-50 via-teal-50/50 to-emerald-50 border-2 border-dashed border-emerald-300 text-emerald-900 p-3.5 rounded-xl flex items-center justify-between shadow-sm">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-sm tracking-wider uppercase text-emerald-900 bg-white px-2 py-0.5 rounded border border-emerald-200 shadow-2xs">
                                {couponCode}
                              </span>
                              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded">
                                Applied
                              </span>
                            </div>
                            <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 text-emerald-600" />
                              You saved ₹{formatCurrency(couponDiscount)} on this order
                            </p>
                          </div>
                        </div>
                        <button 
                          onClick={removeCoupon} 
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      /* Input Form */
                      <div className="space-y-3">
                        <form onSubmit={handleApplyPromo} className="relative flex items-center">
                          <div className="relative flex-1">
                            <Tag className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input
                              type="text"
                              placeholder="ENTER PROMO CODE"
                              value={promoInput}
                              onChange={(e) => {
                                setPromoInput(e.target.value);
                                if (promoError) setPromoError('');
                              }}
                              className="w-full bg-white border border-slate-200 hover:border-slate-300 text-slate-900 text-sm font-bold font-mono tracking-wider rounded-xl py-2.5 pl-10 pr-9 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] uppercase placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 transition-all"
                            />
                            {promoInput && (
                              <button
                                type="button"
                                onClick={() => setPromoInput('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <button 
                            type="submit" 
                            disabled={!promoInput.trim() || isApplyingPromo}
                            className="ml-2 bg-[#1F5C52] hover:bg-[#174a42] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-sm py-2.5 px-5 rounded-xl transition-all shadow-sm active:scale-95 flex items-center gap-1.5 cursor-pointer"
                          >
                            {isApplyingPromo ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Checking</span>
                              </>
                            ) : (
                              'Apply'
                            )}
                          </button>
                        </form>

                        {/* Promo Error Message */}
                        {promoError && (
                          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-xl">
                            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                            <span>{promoError}</span>
                          </div>
                        )}

                        {/* Quick-Apply Popular Coupons */}
                        {availableCoupons.length > 0 && (
                          <div className="pt-2 border-t border-slate-200">
                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                              Recommended for you:
                            </p>
                            <div className="space-y-2">
                              {availableCoupons.slice(0, 2).map((coupon) => {
                                const orderVal = subtotal - savings;
                                const isEligible = orderVal >= Number(coupon.minOrderValue);
                                return (
                                  <div 
                                    key={coupon.code}
                                    className="bg-white hover:bg-emerald-50/50 border border-dashed border-slate-200 hover:border-emerald-300 rounded-xl p-2.5 flex items-center justify-between transition-colors text-left shadow-2xs"
                                  >
                                    <div className="min-w-0 pr-2">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono font-extrabold text-xs text-[#1F5C52] bg-emerald-50/80 px-2 py-0.5 rounded border border-emerald-100 shadow-2xs">
                                          {coupon.code}
                                        </span>
                                        <span className="text-[11px] font-bold text-slate-700 truncate">
                                          {coupon.discountType === 'Percentage' ? `${coupon.discountValue}% OFF` : `₹${coupon.discountValue} OFF`}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                                        {coupon.description || `Min. order ₹${coupon.minOrderValue}`}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => applyCouponByCode(coupon.code)}
                                      disabled={isApplyingPromo}
                                      className="shrink-0 bg-white hover:bg-[#1F5C52] hover:text-white border border-[#1F5C52]/30 hover:border-[#1F5C52] text-[#1F5C52] font-bold text-xs px-3 py-1.5 rounded-lg transition-all shadow-2xs active:scale-95 cursor-pointer"
                                    >
                                      Apply
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Checkout & Partial Approved / Mixed Bag Smart Split */}
            {(() => {
              const missingRxItems = pendingRxItems.filter((i) => !i.prescriptionId);
              const awaitingRxItems = pendingRxItems.filter(
                (i) => i.prescriptionId && String(i.prescriptionStatus || '').trim().toLowerCase() !== 'rejected'
              );
              const rejectedRxItems = pendingRxItems.filter(
                (i) => String(i.prescriptionStatus || '').trim().toLowerCase() === 'rejected'
              );
              const requireLoginClick = (e: React.MouseEvent) => {
                if (!user) {
                  e.preventDefault();
                  showSignInRequired('Please sign in to proceed with checkout.', () => {
                    const signInBtn = document.querySelector('button[class*="bg-slate-900"]');
                    if (signInBtn) (signInBtn as HTMLButtonElement).click();
                  });
                }
              };

              if (hasPartialReadyCart) {
                const readyHeading =
                  approvedRxItems.length > 0 && nonRxItems.length > 0
                    ? `${approvedRxItems.length} Approved Rx + ${nonRxItems.length} Non-Rx Ready`
                    : approvedRxItems.length > 0
                    ? `${approvedRxItems.length} Approved Product${approvedRxItems.length > 1 ? 's' : ''} Ready to Buy`
                    : `${nonRxItems.length} Non-Rx Item${nonRxItems.length > 1 ? 's' : ''} Ready to Order Now`;

                const readyCtaText =
                  approvedRxItems.length > 0
                    ? `Buy ${readyItems.length} Approved${nonRxItems.length > 0 ? '/Ready' : ''} Product${readyItems.length > 1 ? 's' : ''} Now`
                    : `Order ${nonRxItems.length} Non-Rx Item${nonRxItems.length > 1 ? 's' : ''} Now`;

                const lockParts: string[] = [];
                if (awaitingRxItems.length > 0) lockParts.push(`${awaitingRxItems.length} awaiting admin approval`);
                if (missingRxItems.length > 0) lockParts.push(`${missingRxItems.length} need Rx upload`);
                if (rejectedRxItems.length > 0) lockParts.push(`${rejectedRxItems.length} rejected`);

                return (
                  <div className="space-y-3">
                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div className="text-xs text-emerald-950">
                          <p className="font-extrabold">{readyHeading}</p>
                          <p className="text-emerald-800 mt-0.5 leading-relaxed">
                            Your {pendingRxItems.length} pending Rx item{pendingRxItems.length > 1 ? 's' : ''} will stay safely in your cart until approved.
                          </p>
                        </div>
                      </div>
                      <Link
                        href={user ? "/checkout?mode=ready" : "#"}
                        onClick={requireLoginClick}
                        className="w-full bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm transition-all shadow-md shadow-[#1F5C52]/15"
                      >
                        <span>{readyCtaText}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                      {approvedRxItems.length > 0 && nonRxItems.length > 0 && (
                        <Link
                          href={user ? "/checkout?mode=otc" : "#"}
                          onClick={requireLoginClick}
                          className="w-full bg-white hover:bg-slate-50 text-slate-700 font-bold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs border border-slate-200 transition-all"
                        >
                          <span>Or order {nonRxItems.length} Non-Rx item{nonRxItems.length > 1 ? 's' : ''} only</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>

                    <div className="w-full bg-slate-100 text-slate-600 font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 text-xs border border-slate-200 text-center">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        {pendingRxItems.length} Rx item{pendingRxItems.length > 1 ? 's' : ''} kept in bag ({lockParts.join(', ')})
                      </span>
                    </div>
                  </div>
                );
              }

              if (pendingRxItems.length > 0) {
                if (missingRxItems.length > 0) {
                  return (
                    <button disabled className="w-full bg-slate-100 text-slate-500 font-bold py-4 rounded-2xl flex items-center justify-center gap-2 text-sm cursor-not-allowed border border-slate-200">
                      Upload Rx for {missingRxItems.length} Item{missingRxItems.length > 1 ? 's' : ''} to Checkout
                    </button>
                  );
                }
                if (rejectedRxItems.length > 0 && awaitingRxItems.length === 0) {
                  return (
                    <button disabled className="w-full bg-rose-100 text-rose-700 font-bold py-4 rounded-2xl flex items-center justify-center gap-2 text-sm cursor-not-allowed border border-rose-200">
                      Rx Rejected — Upload Valid Prescription
                    </button>
                  );
                }
                return (
                  <button disabled className="w-full bg-amber-100 text-amber-800 font-bold py-4 rounded-2xl flex items-center justify-center gap-2 text-sm cursor-not-allowed border border-amber-200">
                    Awaiting Admin Rx Approval ({awaitingRxItems.length} Pending)
                  </button>
                );
              }

              return (
                <div className="space-y-2.5">
                  <Link
                    href={user ? "/checkout" : "#"}
                    onClick={requireLoginClick}
                    className="w-full bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2 text-sm transition-all shadow-lg shadow-[#1F5C52]/20"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                    {hasMixedCart ? `Checkout All Items (${cartItems.length})` : 'Add Address & Checkout'}
                  </Link>
                  {hasMixedCart && (
                    <Link
                      href={user ? "/checkout?mode=otc" : "#"}
                      onClick={requireLoginClick}
                      className="w-full bg-white hover:bg-slate-50 text-slate-700 font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 text-xs border border-slate-200 transition-all"
                    >
                      <span>Or order {nonRxItems.length} Non-Rx item{nonRxItems.length > 1 ? 's' : ''} only</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Mobile Bottom Sticky Action Bar (< md only) */}
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
          {(() => {
            const missingRxItems = pendingRxItems.filter((i) => !i.prescriptionId);
            const rejectedRxItems = pendingRxItems.filter(
              (i) => String(i.prescriptionStatus || '').trim().toLowerCase() === 'rejected'
            );
            const readySubtotal = readyItems.reduce((acc, i) => acc + (i.discountPrice || i.price) * i.quantity, 0);
            const requireLoginClick = (e: React.MouseEvent) => {
              if (!user) {
                e.preventDefault();
                showSignInRequired('Please sign in to proceed with checkout.', () => {
                  const signInBtn = document.querySelector('button[class*="bg-slate-900"]');
                  if (signInBtn) (signInBtn as HTMLButtonElement).click();
                });
              }
            };

            if (hasPartialReadyCart) {
              return (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-emerald-700 truncate">
                      {readyItems.length} Ready • {pendingRxItems.length} Rx Pending
                    </p>
                    <p className="text-base font-black text-slate-900 leading-tight">
                      ₹{formatCurrency(readySubtotal)}
                    </p>
                  </div>
                  <Link
                    href={user ? "/checkout?mode=ready" : "#"}
                    onClick={requireLoginClick}
                    className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-xs sm:text-sm py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
                  >
                    <span>Buy Approved ({readyItems.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            }

            if (pendingRxItems.length > 0) {
              if (missingRxItems.length > 0) {
                return (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-500">Order Total</p>
                      <p className="text-base font-black text-slate-900 leading-tight">₹{formatCurrency(totalAmount)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => document.getElementById('cart-rx-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                      className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Rx ({missingRxItems.length})</span>
                    </button>
                  </div>
                );
              }

              const onlyRejected = rejectedRxItems.length === pendingRxItems.length;
              return (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">Order Total</p>
                    <p className="text-base font-black text-slate-900 leading-tight">₹{formatCurrency(totalAmount)}</p>
                  </div>
                  <button
                    type="button"
                    disabled
                    className={`shrink-0 font-bold text-xs py-3 px-4 rounded-xl border ${
                      onlyRejected
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-amber-100 text-amber-800 border-amber-200'
                    }`}
                  >
                    {onlyRejected ? 'Rx Rejected' : 'Awaiting Admin Rx'}
                  </button>
                </div>
              );
            }

            return (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Total ({cartItems.length} items)</p>
                  <p className="text-base font-black text-slate-900 leading-tight">₹{formatCurrency(totalAmount)}</p>
                </div>
                <Link
                  href={user ? "/checkout" : "#"}
                  onClick={requireLoginClick}
                  className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-xs sm:text-sm py-3 px-5 rounded-xl flex items-center gap-1.5 shadow-sm"
                >
                  <span>Checkout</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            );
          })()}
        </div>

        {/* Slide-over Offers & Coupons Drawer */}
        <AnimatePresence>
          {showOffersDrawer && (
            <div className="fixed inset-0 z-50 overflow-hidden">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowOffersDrawer(false)}
                className="absolute inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
              />

              <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
                <motion.div 
                  initial={{ x: '100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '100%' }}
                  transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                  className="w-screen max-w-md bg-white shadow-2xl flex flex-col"
                >
                  {/* Drawer Header */}
                  <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        <Percent className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-extrabold text-slate-900 text-base">Coupons & Offers</h3>
                        <p className="text-xs text-slate-500 font-medium">Available discounts for your order</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => setShowOffersDrawer(false)}
                      className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Drawer Body */}
                  <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {/* Enter Code Manual Input */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                      <p className="text-xs font-bold text-slate-700 mb-2">Have another coupon code?</p>
                      <form 
                        onSubmit={(e) => {
                          handleApplyPromo(e);
                          setShowOffersDrawer(false);
                        }} 
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          placeholder="ENTER COUPON CODE"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#1F5C52]"
                        />
                        <button 
                          type="submit"
                          disabled={!promoInput.trim() || isApplyingPromo}
                          className="bg-[#1F5C52] text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-[#174a42] disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </form>
                    </div>

                    {/* List of active coupons */}
                    <div className="space-y-3">
                      <p className="text-xs font-black uppercase text-slate-400 tracking-wider">
                        Available Offers ({availableCoupons.length})
                      </p>
                      {availableCoupons.length === 0 ? (
                        <p className="text-sm text-slate-400 text-center py-6">No coupons available at the moment.</p>
                      ) : (
                        availableCoupons.map((coupon) => {
                          const isApplied = couponCode === coupon.code;
                          return (
                            <div 
                              key={coupon.code}
                              className={`p-4 rounded-2xl border transition-all ${
                                isApplied 
                                  ? 'bg-emerald-50/60 border-emerald-300' 
                                  : 'bg-white border-slate-200 hover:border-emerald-300 shadow-xs'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <span className="font-mono font-black text-sm text-[#1F5C52] bg-[#EAF4F2] px-2.5 py-1 rounded-md border border-emerald-200">
                                    {coupon.code}
                                  </span>
                                  <p className="text-xs font-bold text-emerald-700 mt-2">
                                    {coupon.discountType === 'Percentage' ? `${coupon.discountValue}% DISCOUNT` : `FLAT ₹${coupon.discountValue} OFF`}
                                  </p>
                                  <p className="text-xs text-slate-500 mt-1">
                                    {coupon.description || `Applicable on orders above ₹${coupon.minOrderValue}`}
                                  </p>
                                </div>
                                <button
                                  onClick={() => {
                                    if (isApplied) {
                                      removeCoupon();
                                    } else {
                                      applyCouponByCode(coupon.code);
                                      setShowOffersDrawer(false);
                                    }
                                  }}
                                  className={`text-xs font-bold px-3.5 py-1.5 rounded-xl transition-colors ${
                                    isApplied 
                                      ? 'bg-rose-100 text-rose-700 hover:bg-rose-200' 
                                      : 'bg-[#1F5C52] text-white hover:bg-[#174a42]'
                                  }`}
                                >
                                  {isApplied ? 'Remove' : 'Apply'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

