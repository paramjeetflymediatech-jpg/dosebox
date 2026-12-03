"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  CreditCard,
  ChevronRight,
  CheckCircle2,
  Plus,
  Loader2,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Wallet,
  Sparkles,
  ChevronDown,
  ChevronUp,
  FileText,
  Upload,
  Trash2,
  Eye,
  AlertCircle,
  Check,
  RefreshCw,
  X,
  ShieldAlert,
  Lock,
  Package,
  Truck,
  ShoppingBag,
  Phone,
} from "lucide-react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useCart, isItemRxApproved, CartItem } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import api from "../../lib/api";
import { formatCurrency } from "@/lib/utils";
import toast from 'react-hot-toast';
import { showWarning, showError } from "@/lib/sweetalert";
import { calculatePapBenefit } from "@/lib/papHelper";
import { handleMedicineImageError, getPrimaryMedicineImage } from "@/lib/medicineImages";

const getRxPreviewUrl = (url?: string | null) => {
  if (!url) return '';
  let clean = url.trim();
  if (clean.startsWith('/uploads/')) {
    clean = clean.replace(/^\/uploads\//, '/api/file/');
  }
  return clean;
};

interface Address {
  id: number;
  title: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  isDefault: boolean;
}

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cartItems,
    rxItems,
    nonRxItems,
    approvedRxItems,
    pendingRxItems,
    readyItems,
    hasMixedCart,
    hasPartialReadyCart,
    attachItemPrescription,
    updatePrescriptionStatuses,
    removeItemPrescription,
    clearCart,
    clearNonRxItems,
    clearReadyItems,
    couponCode,
    couponObj,
  } = useCart();
  const { user } = useAuth();

  const [checkoutMode, setCheckoutMode] = useState<'all' | 'ready' | 'otc'>('all');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const modeParam = new URLSearchParams(window.location.search).get('mode');
      if (modeParam === 'otc' && nonRxItems.length > 0) {
        setCheckoutMode('otc');
      } else if (modeParam === 'ready' && readyItems.length > 0) {
        setCheckoutMode('ready');
      }
    }
  }, [nonRxItems.length, readyItems.length]);

  useEffect(() => {
    if (checkoutMode === 'otc' && nonRxItems.length === 0 && cartItems.length > 0) {
      setCheckoutMode(readyItems.length > 0 && pendingRxItems.length > 0 ? 'ready' : 'all');
    } else if (checkoutMode === 'ready' && readyItems.length === 0 && cartItems.length > 0) {
      setCheckoutMode('all');
    }
  }, [checkoutMode, nonRxItems.length, readyItems.length, pendingRxItems.length, cartItems.length]);

  const checkoutItems =
    checkoutMode === 'otc'
      ? nonRxItems
      : checkoutMode === 'ready'
      ? readyItems
      : cartItems;
  const checkoutRxItems = checkoutItems.filter((item) => Boolean(item.prescriptionRequired));
  const effectiveRequiresPrescription = checkoutRxItems.length > 0;

  const subtotal = checkoutItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const savings = checkoutItems.reduce((acc, item) => {
    const disc = item.discountPrice ? item.price - item.discountPrice : 0;
    return acc + disc * item.quantity;
  }, 0);
  const taxableAmount = subtotal - savings;
  const shippingFee = taxableAmount > 500 || checkoutItems.length === 0 ? 0 : 50;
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
  const taxableAfterCoupon = Math.max(0, taxableAmount - couponDiscount);
  const gstAmount = taxableAfterCoupon - taxableAfterCoupon / 1.05;
  const totalAmount = Math.max(0, taxableAfterCoupon + shippingFee);
  const requiresPrescription = effectiveRequiresPrescription;

  // Multi-step Checkout State: 1 = Address, 2 = Prescription, 3 = Payment
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // States
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(
    null,
  );
  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "PhonePe" | "">(
    "",
  );
  const [contactPhone, setContactPhone] = useState(user?.phone || "");
  const [useDoseboxTokens, setUseDoseboxTokens] = useState(false);
  const [pointsInput, setPointsInput] = useState("");
  const [currentTokens, setCurrentTokens] = useState(0);

  // Prescription Step States
  const [attachedPrescriptionId, setAttachedPrescriptionId] = useState<number | null>(null);
  const [attachedPrescriptionFile, setAttachedPrescriptionFile] = useState<File | null>(null);
  const [attachedPrescriptionPreview, setAttachedPrescriptionPreview] = useState<string | null>(null);
  const [isUploadingRx, setIsUploadingRx] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<number | null>(null);
  const [activeRxTargetItemId, setActiveRxTargetItemId] = useState<number | null>(null);
  const [isSyncingAllRx, setIsSyncingAllRx] = useState(false);
  const [userSavedPrescriptions, setUserSavedPrescriptions] = useState<any[]>([]);
  const [isLoadingSavedRx, setIsLoadingSavedRx] = useState(false);
  const [rxTab, setRxTab] = useState<'upload' | 'saved'>('upload');
  const [rxStatus, setRxStatus] = useState<string | null>(null);
  const [rxUploadSuccess, setRxUploadSuccess] = useState(false);
  const [selectedImageModal, setSelectedImageModal] = useState<string | null>(null);

  const syncAllCartRxStatuses = async (showToast = false) => {
    const uniqueIds = Array.from(
      new Set(
        rxItems
          .map((i) => Number(i.prescriptionId || 0))
          .filter((id) => id > 0)
      )
    );
    if (uniqueIds.length === 0) return;

    setIsSyncingAllRx(true);
    try {
      const results = await Promise.allSettled(uniqueIds.map((id) => api.get(`/prescriptions/${id}`)));
      const statusMap: Record<number, { status: string; fileUrl?: string }> = {};
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value.data?.success && res.value.data?.data) {
          const dbRx = res.value.data.data;
          if (dbRx.status) {
            statusMap[uniqueIds[idx]] = { status: dbRx.status, fileUrl: dbRx.fileUrl };
          }
        }
      });
      if (Object.keys(statusMap).length > 0) {
        updatePrescriptionStatuses(statusMap);
        if (showToast) {
          toast.success('Refreshed admin prescription status.');
        }
      }
    } catch {
      if (showToast) toast.error('Could not check status.');
    } finally {
      setIsSyncingAllRx(false);
    }
  };

  const rxSyncKey = rxItems.map((i) => `${i.id}:${i.prescriptionId || ''}`).join(',');
  useEffect(() => {
    if (!user) return;
    syncAllCartRxStatuses(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, rxSyncKey]);

  // Keep activeRxTargetItemId pointing at an unapproved/missing Rx item
  useEffect(() => {
    const firstMissing = checkoutRxItems.find((i) => !isItemRxApproved(i));
    if (firstMissing) {
      setActiveRxTargetItemId((prev) =>
        prev && checkoutRxItems.some((i) => i.id === prev) ? prev : firstMissing.id
      );
    } else if (checkoutRxItems.length > 0) {
      setActiveRxTargetItemId(checkoutRxItems[0].id);
    } else {
      setActiveRxTargetItemId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutMode, cartItems]);

  // Fetch user's saved prescriptions
  useEffect(() => {
    if (!user) return;
    async function loadSavedPrescriptions() {
      setIsLoadingSavedRx(true);
      try {
        const res = await api.get('/prescriptions/customer?page=1&limit=10');
        if (res.data?.success && Array.isArray(res.data.data)) {
          setUserSavedPrescriptions(res.data.data);
        }
      } catch (err) {
        console.error('Failed to load saved prescriptions', err);
      } finally {
        setIsLoadingSavedRx(false);
      }
    }
    loadSavedPrescriptions();
  }, [user]);

  const handleRxFileChange = (file: File) => {
    setAttachedPrescriptionFile(file);
    if (file.type.startsWith('image/')) {
      setAttachedPrescriptionPreview(URL.createObjectURL(file));
    } else {
      setAttachedPrescriptionPreview(null);
    }
  };

  const handleUploadPrescription = async (fileToUpload?: File, targetMedicine?: CartItem | null) => {
    const file = fileToUpload || attachedPrescriptionFile;
    if (!file) {
      toast.error('Please choose a prescription file to upload.');
      return;
    }

    const targetItem =
      targetMedicine ||
      checkoutRxItems.find((i) => i.id === activeRxTargetItemId) ||
      checkoutRxItems.find((i) => !i.prescriptionId) ||
      checkoutRxItems[0] ||
      null;

    setIsUploadingRx(true);
    if (targetItem) setUploadingItemId(targetItem.id);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (targetItem) {
        formData.append('medicineId', String(targetItem.id));
        formData.append('medicineName', targetItem.name);
      }

      const res = await api.post('/prescriptions', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        const resultData = res.data.data || {};
        const prescId = resultData.prescription?.id || resultData.id;
        const status = resultData.status || resultData.prescription?.status || 'Pending';
        const fileUrl = resultData.prescription?.fileUrl || resultData.fileUrl || null;

        if (prescId) {
          setAttachedPrescriptionId(prescId);
          setRxStatus(status);
          setRxUploadSuccess(true);
          if (fileUrl) {
            setAttachedPrescriptionPreview(getRxPreviewUrl(fileUrl));
          } else if (file) {
            setAttachedPrescriptionPreview(URL.createObjectURL(file));
          }
          if (targetItem) {
            attachItemPrescription(targetItem.id, {
              prescriptionId: Number(prescId),
              prescriptionStatus: status,
              prescriptionUrl: fileUrl,
              prescriptionFileName: file.name,
            });
            toast.success(`Prescription #RX-${prescId} uploaded for ${targetItem.name}`);
          } else {
            toast.success('Prescription uploaded!');
          }
          setAttachedPrescriptionFile(null);
        } else {
          toast.error('Upload succeeded but no ID returned.');
        }
      } else {
        toast.error(res.data?.message || 'Failed to upload prescription.');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || 'Upload error');
    } finally {
      setIsUploadingRx(false);
      setUploadingItemId(null);
    }
  };

  const handleSelectSavedPrescription = (presc: any, targetMedicine?: CartItem | null) => {
    if (presc.isUsedInOrder) {
      toast.error('This prescription was already used in a previous order. Please upload a fresh prescription.');
      return;
    }

    const targetItem =
      targetMedicine ||
      checkoutRxItems.find((i) => i.id === activeRxTargetItemId) ||
      checkoutRxItems.find((i) => !i.prescriptionId) ||
      checkoutRxItems[0] ||
      null;

    if (!targetItem) {
      toast.error('No Rx medicine selected to attach.');
      return;
    }

    const cleanUrl = getRxPreviewUrl(presc.fileUrl);
    attachItemPrescription(targetItem.id, {
      prescriptionId: Number(presc.id),
      prescriptionStatus: presc.status || 'Pending',
      prescriptionUrl: cleanUrl || presc.fileUrl || null,
    });
    setAttachedPrescriptionId(presc.id);
    setRxStatus(presc.status || 'Pending');
    if (cleanUrl) setAttachedPrescriptionPreview(cleanUrl);
    toast.success(`Prescription #RX-${presc.id} attached to ${targetItem.name}!`);
  };

  const missingCheckoutRxItems = checkoutRxItems.filter((i) => !i.prescriptionId);
  const rejectedCheckoutRxItems = checkoutRxItems.filter(
    (i) => String(i.prescriptionStatus || '').trim().toLowerCase() === 'rejected'
  );
  const firstCheckoutRxId = checkoutRxItems.find((i) => i.prescriptionId)?.prescriptionId || attachedPrescriptionId || null;

  const isRxApproved = !requiresPrescription || checkoutRxItems.every(isItemRxApproved);
  const isRxRejected = requiresPrescription && rejectedCheckoutRxItems.length > 0;
  const isRxVerifiedForCheckout = isRxApproved;

  useEffect(() => {
    if (currentStep === 3 && requiresPrescription && !isRxApproved) {
      setCurrentStep(2);
    }
  }, [currentStep, requiresPrescription, isRxApproved]);

  const handleRemovePrescription = (medicineId?: number) => {
    if (medicineId) {
      removeItemPrescription(medicineId);
    } else {
      setAttachedPrescriptionId(null);
      setAttachedPrescriptionFile(null);
      setAttachedPrescriptionPreview(null);
      setRxStatus(null);
      setRxUploadSuccess(false);
    }
    toast.success('Prescription removed.');
  };

  useEffect(() => {
    async function fetchTokens() {
      try {
        const res = await api.get("/account/profile");
        if (res.data?.success) {
          setCurrentTokens(res.data.data.doseboxTokens || 0);
          if (res.data.data.phone && !contactPhone) {
            setContactPhone(res.data.data.phone);
          }
        }
      } catch (err) {
        console.error("Failed to fetch profile", err);
      }
    }
    if (user) {
      fetchTokens();
    }
  }, [user]);

  const parsedPoints = parseInt(pointsInput) || 0;
  const pointsError =
    useDoseboxTokens && parsedPoints > currentTokens
      ? `You only have ${currentTokens} tokens available.`
      : useDoseboxTokens && parsedPoints > Math.floor(totalAmount)
        ? `You can only apply up to ${Math.floor(totalAmount)} tokens.`
        : null;

  const pointsUsed =
    useDoseboxTokens && paymentMethod === "PhonePe" && !pointsError
      ? parsedPoints
      : 0;
  const finalPayable = Math.max(0, totalAmount - pointsUsed);

  const handleToggleDoseboxTokens = (checked: boolean) => {
    setUseDoseboxTokens(checked);
    if (checked) {
      const max = currentTokens
        ? Math.min(currentTokens, Math.floor(totalAmount))
        : 0;
      setPointsInput(max.toString());
    } else {
      setPointsInput("");
    }
  };

  // Inline address creation fields
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addressTitle, setAddressTitle] = useState("Home");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [country, setCountry] = useState("India");

  const [processing, setProcessing] = useState(false);
  const [orderComplete, setOrderComplete] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<number | null>(null);
  const [showAdditionalCharges, setShowAdditionalCharges] = useState(false);

  // Address Search & Location States
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Address Search & Location Logic
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    const delayDebounceFn = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&addressdetails=1&limit=5`,
        );
        const data = await res.json();
        setSearchResults(data || []);
        setShowSearchResults(true);
      } catch (err) {
        console.error("Search error", err);
      } finally {
        setIsSearching(false);
      }
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const handleSelectSearchResult = (result: any) => {
    const address = result.address || {};
    const st =
      address.road ||
      address.suburb ||
      address.neighbourhood ||
      result.name ||
      "";
    const c = address.city || address.town || address.county || "";
    const stt = address.state || "";
    const zc = address.postcode || "";

    if (st) setStreet(st);
    if (c) setCity(c);
    if (stt) setState(stt);
    if (zc) setZipCode(zc);

    setSearchQuery("");
    setShowSearchResults(false);
  };

  const handleFetchLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }

    setIsFetchingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

          let st = "",
            c = "",
            stt = "",
            zc = "";

          let usingGoogle = false;
          if (apiKey) {
            try {
              const res = await fetch(
                `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${apiKey}`,
              );
              const data = await res.json();
              if (data.status === "OK" && data.results[0]) {
                const result = data.results[0];
                result.address_components.forEach((component: any) => {
                  if (component.types.includes("route"))
                    st = component.long_name;
                  if (!st && component.types.includes("neighborhood"))
                    st = component.long_name;
                  if (component.types.includes("locality"))
                    c = component.long_name;
                  if (component.types.includes("administrative_area_level_1"))
                    stt = component.long_name;
                  if (component.types.includes("postal_code"))
                    zc = component.long_name;
                });
                if (!st) st = result.formatted_address.split(",")[0];
                usingGoogle = true;
              }
            } catch (e) {
              console.error("Google Maps API failed", e);
            }
          }

          if (!usingGoogle) {
            try {
              const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
              );
              const data = await res.json();

              if (data && data.address) {
                st =
                  data.address.road ||
                  data.address.suburb ||
                  data.address.neighbourhood ||
                  "";
                c =
                  data.address.city ||
                  data.address.town ||
                  data.address.county ||
                  "";
                stt = data.address.state || "";
                zc = data.address.postcode || "";
              } else {
                alert("Could not determine address from location");
                setIsFetchingLocation(false);
                return;
              }
            } catch (e) {
              alert("Could not determine address from location");
              setIsFetchingLocation(false);
              return;
            }
          }

          if (st) setStreet(st);
          if (c) setCity(c);
          if (stt) setState(stt);
          if (zc) setZipCode(zc);
        } catch (error) {
          alert("Failed to fetch address details");
        } finally {
          setIsFetchingLocation(false);
        }
      },
      (error) => {
        alert("Location access denied or unavailable");
        setIsFetchingLocation(false);
      },
    );
  };

  // Load addresses on mount
  useEffect(() => {
    if (!user) return;
    async function loadAddresses() {
      try {
        const res = await api.get("/account/addresses");
        if (res.data?.success && res.data.data.length > 0) {
          setAddresses(res.data.data);
          const defaultAddr = res.data.data.find((a: any) => a.isDefault);
          setSelectedAddressId(
            defaultAddr ? defaultAddr.id : res.data.data[0].id,
          );
        } else {
          setAddresses([]);
        }
      } catch (err) {
        console.error("Failed to load addresses", err);
      }
    }
    loadAddresses();
  }, [user]);

  const [hasProcessedUrl, setHasProcessedUrl] = useState(false);

  // Handle Return from PhonePe payment
  useEffect(() => {
    if (typeof window !== "undefined" && !hasProcessedUrl) {
      const urlParams = new URLSearchParams(window.location.search);
      const status = urlParams.get("status");
      if (status === "success") {
        setOrderComplete(true);
        const pendingMode = localStorage.getItem("dosebox_pending_checkout_mode");
        localStorage.removeItem("dosebox_pending_checkout_mode");
        if (pendingMode === "ready") {
          clearReadyItems();
        } else if (pendingMode === "otc") {
          clearNonRxItems();
        } else {
          clearCart();
        }
        // Clean up the URL to prevent re-triggering on refresh
        router.replace("/checkout");
      } else if (status === "failed") {
        localStorage.removeItem("dosebox_pending_checkout_mode");
        setPaymentFailed(true);
        router.replace("/checkout");
      }
      setHasProcessedUrl(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, hasProcessedUrl]);

  const handleAddAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!street || !city || !state || !zipCode) {
      alert("Please fill out all address details.");
      return;
    }

    const newAddr: Address = {
      id: Date.now(),
      title: addressTitle,
      street,
      city,
      state,
      zipCode,
      country,
      isDefault: false,
    };

    setAddresses([...addresses, newAddr]);
    setSelectedAddressId(newAddr.id);
    setShowAddAddress(false);

    // Clear inputs
    setStreet("");
    setCity("");
    setState("");
    setZipCode("");
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddressId) {
      setCurrentStep(1);
      showWarning("Shipping Address Required", "Please select or add a shipping address in Step 1.");
      return;
    }

    const cleanPhone = contactPhone.replace(/[\s\-+]/g, '').replace(/^91/, '');
    if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setCurrentStep(1);
      showWarning(
        "Phone Number Required",
        "A valid 10-digit mobile number is required before confirming your order so we can send delivery and tracking status updates."
      );
      return;
    }

    if (requiresPrescription && missingCheckoutRxItems.length > 0) {
      setCurrentStep(2);
      showWarning(
        "Prescription Required",
        `Please upload a prescription for ${missingCheckoutRxItems.map((i) => i.name).join(', ')} in Step 2 (or buy only approved/ready products).`
      );
      return;
    }

    if (requiresPrescription && !isRxApproved) {
      setCurrentStep(2);
      showWarning(
        isRxRejected ? "Prescription Rejected" : "Awaiting Admin Approval",
        isRxRejected
          ? "One or more selected prescriptions were rejected. Please upload a valid prescription or buy only approved items."
          : "Some Rx items are still awaiting admin approval. You can switch to Buy Approved/Ready Products Only now."
      );
      return;
    }

    if (!paymentMethod) {
      setCurrentStep(3);
      showWarning("Payment Method Required", "Please select a payment method.");
      return;
    }

    if (pointsError) {
      showWarning("Tokens Notice", pointsError);
      return;
    }

    setProcessing(true);
    try {
      // Auto-save phone to user profile if missing or updated
      if (!user?.phone || user.phone !== cleanPhone) {
        try {
          await api.put('/account/profile', { phone: cleanPhone });
        } catch (e) {
          console.error("Auto-sync phone to profile failed:", e);
        }
      }

      const itemsPayload = checkoutItems.map((item) => ({
        medicineId: item.id,
        quantity: item.quantity,
        prescriptionId: item.prescriptionRequired ? (item.prescriptionId || undefined) : undefined,
      }));

      const prescriptionId = requiresPrescription ? (firstCheckoutRxId || undefined) : undefined;
      const selectedAddrObj = addresses.find((a) => a.id === selectedAddressId);

      const orderData = {
        items: itemsPayload,
        couponCode: couponCode || undefined,
        shippingAddress: selectedAddrObj,
        paymentMethod,
        prescriptionId,
        useDoseboxTokens: useDoseboxTokens && !pointsError,
        doseboxTokensToUse: pointsUsed,
        phone: cleanPhone,
      };

      const finishLocalCartAfterOrder = () => {
        if (checkoutMode === "ready") {
          clearReadyItems();
        } else if (checkoutMode === "otc") {
          clearNonRxItems();
        } else {
          clearCart();
        }
      };

      const res = await api.post("/orders", orderData);

      if (res.data?.success) {
        const orderId = res.data.data.id;
        setCreatedOrderId(orderId);

        if (paymentMethod === "PhonePe") {
          try {
            const phonepeRes = await api.post("/payments/phonepe/initiate", {
              orderId,
            });
            if (
              phonepeRes.data?.success &&
              phonepeRes.data?.fullyPaidByTokens
            ) {
              // Order fully covered by DoseBox tokens — no PhonePe redirect needed
              finishLocalCartAfterOrder();
              setOrderComplete(true);
              return;
            }
            if (phonepeRes.data?.success && phonepeRes.data?.redirectUrl) {
              if (typeof window !== "undefined") {
                localStorage.setItem("dosebox_pending_checkout_mode", checkoutMode);
              }
              window.location.href = phonepeRes.data.redirectUrl;
              return; // Halt and redirect
            } else {
              showError("Payment Error", "Failed to initiate PhonePe payment.");
              setProcessing(false);
              return;
            }
          } catch (phonePeErr: any) {
            showError(
              "PhonePe Payment Error",
              phonePeErr.response?.data?.message || phonePeErr.message
            );
            setProcessing(false);
            return;
          }
        }

        // COD Flow
        finishLocalCartAfterOrder();
        setOrderComplete(true);
      } else {
        showError("Checkout Failed", res.data?.message || "Order placement failed.");
      }
    } catch (err: any) {
      showError(
        "Checkout Order Error",
        err.response?.data?.message || err.message
      );
    } finally {
      setProcessing(false);
    }
  };

  // Removed early return for orderComplete to allow modal overlay

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-32 text-center flex flex-col items-center">
        <ShieldCheck className="w-16 h-16 text-slate-300 mb-6" />
        <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight mb-4">
          Please Log In
        </h2>
        <p className="text-slate-500 mb-8 font-medium">
          You must be logged in to securely complete your checkout and place an
          order.
        </p>
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("auth_login_required"));
            }
          }}
          className="bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold py-3.5 px-8 rounded-xl shadow-sm transition-all cursor-pointer"
        >
          Sign In to Continue
        </button>
      </div>
    );
  }

  if (cartItems.length === 0 && !orderComplete && !paymentFailed) {
    return (
      <div className="max-w-xl mx-auto px-4 py-32 text-center flex flex-col items-center">
        <div className="w-20 h-20 bg-emerald-50 text-[#1F5C52] rounded-3xl flex items-center justify-center mb-6 shadow-inner border border-emerald-100">
          <ShoppingBag className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
          Your Cart is Empty
        </h2>
        <p className="text-slate-500 mb-8 text-sm font-medium">
          You don&apos;t have any medicines in your cart yet. Add items to proceed with checkout.
        </p>
        <Link
          href="/medicines"
          className="bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold py-3.5 px-8 rounded-xl shadow-sm transition-all"
        >
          Browse Medicines
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-slate-50/50 min-h-screen pt-4 pb-28 sm:pt-6 md:py-8">
      <div className="mx-auto w-full min-w-0 max-w-7xl px-3.5 sm:px-6 lg:px-8">
        {/* Breadcrumbs */}
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-4 sm:mb-6">
          <Link href="/" className="hover:text-slate-800 transition-colors">Home</Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <Link
            href="/cart"
            className="hover:text-slate-800 transition-colors"
          >
            Cart
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-700 font-medium">Checkout</span>
        </div>

        {/* Split Mode Selector: Partial Ready (Approved Rx / OTC) vs Order All */}
        {(hasPartialReadyCart || hasMixedCart) && (
          <div className={`border rounded-2xl p-4 sm:p-5 mb-5 sm:mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4 transition-colors ${
            checkoutMode !== "all"
              ? "bg-emerald-50/80 border-emerald-200"
              : "bg-amber-50/90 border-amber-200"
          }`}>
            <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
              {checkoutMode !== "all" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <h4 className={`text-xs sm:text-sm font-extrabold ${checkoutMode !== "all" ? "text-emerald-950" : "text-amber-950"}`}>
                  {approvedRxItems.length > 0 && pendingRxItems.length > 0
                    ? `${approvedRxItems.length} Approved Rx Ready • ${pendingRxItems.length} Rx Still Pending${nonRxItems.length > 0 ? ` • ${nonRxItems.length} Non-Rx` : ''}`
                    : `Mixed Bag (${nonRxItems.length} Non-Rx OTC • ${rxItems.length} Rx)`}
                </h4>
                <p className={`text-xs mt-0.5 leading-relaxed ${checkoutMode !== "all" ? "text-emerald-800" : "text-amber-800"}`}>
                  {checkoutMode === "ready"
                    ? `Buying ${readyItems.length} approved/ready item${readyItems.length > 1 ? 's' : ''} now. Your ${pendingRxItems.length} pending Rx medicine${pendingRxItems.length > 1 ? 's' : ''} will stay safely in your cart.`
                    : checkoutMode === "otc"
                    ? `Ordering ${nonRxItems.length} Non-Rx item${nonRxItems.length > 1 ? 's' : ''} right now without a prescription. Your Rx medicines remain safely in your bag.`
                    : pendingRxItems.length > 0
                    ? `Some Rx items still need upload or admin approval. Switch to Approved/Ready Only (${readyItems.length}) to buy ready products right now.`
                    : "All items are verified and ready to order together."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
              {readyItems.length > 0 && pendingRxItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutMode("ready");
                    if (currentStep === 2) setCurrentStep(3);
                  }}
                  className={`px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center whitespace-nowrap ${
                    checkoutMode === "ready"
                      ? "bg-[#1F5C52] text-white border-[#1F5C52] shadow-xs"
                      : "bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100"
                  }`}
                >
                  Buy Approved/Ready ({readyItems.length})
                </button>
              )}
              {nonRxItems.length > 0 && (approvedRxItems.length > 0 || pendingRxItems.length === 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutMode("otc");
                    if (currentStep === 2) setCurrentStep(3);
                  }}
                  className={`px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center whitespace-nowrap ${
                    checkoutMode === "otc"
                      ? "bg-[#1F5C52] text-white border-[#1F5C52] shadow-xs"
                      : "bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100"
                  }`}
                >
                  Non-Rx Only ({nonRxItems.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setCheckoutMode("all")}
                className={`px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center whitespace-nowrap ${
                  checkoutMode === "all"
                    ? "bg-[#1F5C52] text-white border-[#1F5C52] shadow-xs"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                Order All ({cartItems.length})
              </button>
            </div>
          </div>
        )}

        {/* CHECKOUT STEPPER — Connected Modern Timeline (Responsive for all devices) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 mb-6 sm:mb-8 shadow-sm">
          {/* Header strip with progress badge & security guarantee */}
          <div className="flex items-center justify-between gap-2 pb-3.5 sm:pb-5 mb-4 sm:mb-5 border-b border-slate-100">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <span className="text-[10px] sm:text-[11px] font-black tracking-wider uppercase text-[#1F5C52] bg-[#EAF4F2] px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full border border-[#1F5C52]/20 shrink-0">
                Step {currentStep} of 3
              </span>
              <span className="text-xs text-slate-500 font-semibold truncate hidden sm:inline">
                {currentStep === 1 && "Select or add delivery address"}
                {currentStep === 2 && "Upload or choose doctor's prescription"}
                {currentStep === 3 && "Select payment method & complete order"}
              </span>
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full border border-emerald-200/60 shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="hidden sm:inline">100% Secure Checkout</span>
              <span className="sm:hidden">Secure</span>
            </div>
          </div>

          {/* Connected Step Progress Track */}
          <div className="relative px-1 sm:px-6">
            {/* Background Track Line (visible on both mobile and desktop) */}
            <div className="absolute top-4 sm:top-5 left-8 sm:left-14 right-8 sm:right-14 h-0.5 bg-slate-200/90 -z-0" />

            {/* Filled Active Progress Line */}
            <div
              className="absolute top-4 sm:top-5 left-8 sm:left-14 h-0.5 bg-[#1F5C52] transition-all duration-300 -z-0"
              style={{
                width:
                  currentStep === 1
                    ? "0%"
                    : currentStep === 2
                      ? "50%"
                      : "calc(100% - 4rem)",
              }}
            />

            {/* 3 Step Interactive Nodes */}
            <div className="grid grid-cols-3 relative z-10 gap-1 sm:gap-6">
              {/* Step 1 Node: Delivery Address */}
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="flex flex-col items-center text-center group cursor-pointer transition-all focus:outline-none"
              >
                <div
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-black text-xs sm:text-sm transition-all mb-1.5 sm:mb-2.5 shrink-0 ${selectedAddressId && currentStep !== 1
                      ? "bg-emerald-600 text-white shadow-sm ring-2 sm:ring-4 ring-emerald-50"
                      : currentStep === 1
                        ? "bg-[#1F5C52] text-white shadow-md ring-2 sm:ring-4 ring-[#1F5C52]/20"
                        : "bg-white border-2 border-slate-300 text-slate-500"
                    }`}
                >
                  {selectedAddressId && currentStep !== 1 ? (
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                  ) : (
                    "1"
                  )}
                </div>
                <span
                  className={`text-[11px] sm:text-sm font-extrabold truncate w-full transition-colors ${currentStep === 1
                      ? "text-[#1F5C52]"
                      : "text-slate-900 group-hover:text-[#1F5C52]"
                    }`}
                >
                  <span className="hidden sm:inline">1. </span>Address
                </span>
                <span className="text-[9px] sm:text-xs text-slate-500 font-medium truncate w-full mt-0.5">
                  {selectedAddressId
                    ? selectedAddress
                      ? selectedAddress.title
                      : "Selected"
                    : "Add address"}
                </span>
              </button>

              {/* Step 2 Node: Doctor's Prescription */}
              <button
                type="button"
                onClick={() => {
                  if (!selectedAddressId) {
                    toast.error("Please choose a delivery address first.");
                    return;
                  }
                  setCurrentStep(2);
                }}
                className="flex flex-col items-center text-center group cursor-pointer transition-all focus:outline-none"
              >
                <div
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-black text-xs sm:text-sm transition-all mb-1.5 sm:mb-2.5 shrink-0 ${isRxVerifiedForCheckout && currentStep !== 2
                      ? "bg-emerald-600 text-white shadow-sm ring-2 sm:ring-4 ring-emerald-50"
                      : currentStep === 2
                        ? "bg-[#1F5C52] text-white shadow-md ring-2 sm:ring-4 ring-[#1F5C52]/20"
                        : "bg-white border-2 border-slate-300 text-slate-500"
                    }`}
                >
                  {isRxVerifiedForCheckout && currentStep !== 2 ? (
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                  ) : (
                    "2"
                  )}
                </div>
                <div className="flex items-center justify-center gap-1 w-full">
                  <span
                    className={`text-[11px] sm:text-sm font-extrabold truncate transition-colors ${currentStep === 2
                        ? "text-[#1F5C52]"
                        : "text-slate-900 group-hover:text-[#1F5C52]"
                      }`}
                  >
                    <span className="hidden sm:inline">2. </span>Prescription
                  </span>
                  {requiresPrescription && !isRxVerifiedForCheckout && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 hidden sm:inline-block" />
                  )}
                </div>
                <span className="text-[9px] sm:text-xs font-medium truncate w-full mt-0.5">
                  {!requiresPrescription ? (
                    <span className="text-emerald-700 font-bold">
                      {checkoutMode === "otc" ? "Not needed" : "Optional"}
                    </span>
                  ) : isRxVerifiedForCheckout ? (
                    <span className="text-emerald-700 font-bold">Approved ✓</span>
                  ) : missingCheckoutRxItems.length > 0 ? (
                    <span className="text-amber-700 font-bold">Upload Rx ({missingCheckoutRxItems.length})</span>
                  ) : isRxRejected ? (
                    <span className="text-rose-600 font-bold">Rejected</span>
                  ) : (
                    <span className="text-amber-700 font-bold">Pending Admin</span>
                  )}
                </span>
              </button>

              {/* Step 3 Node: Payment Method */}
              <button
                type="button"
                onClick={() => {
                  if (!selectedAddressId) {
                    toast.error("Please choose a delivery address first.");
                    return;
                  }
                  if (requiresPrescription && missingCheckoutRxItems.length > 0) {
                    toast.error("Please upload a prescription for each Rx product.");
                    setCurrentStep(2);
                    return;
                  }
                  if (requiresPrescription && !isRxApproved) {
                    toast.error(isRxRejected ? "Prescription rejected. Please upload a valid prescription." : "Admin must approve Rx items before payment (or buy Approved/Ready items only).");
                    setCurrentStep(2);
                    return;
                  }
                  setCurrentStep(3);
                }}
                className="flex flex-col items-center text-center group cursor-pointer transition-all focus:outline-none"
              >
                <div
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-black text-xs sm:text-sm transition-all mb-1.5 sm:mb-2.5 shrink-0 ${paymentMethod && currentStep > 3
                      ? "bg-emerald-600 text-white shadow-sm ring-2 sm:ring-4 ring-emerald-50"
                      : currentStep === 3
                        ? "bg-[#1F5C52] text-white shadow-md ring-2 sm:ring-4 ring-[#1F5C52]/20"
                        : "bg-white border-2 border-slate-300 text-slate-500"
                    }`}
                >
                  {paymentMethod && currentStep > 3 ? (
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                  ) : (
                    "3"
                  )}
                </div>
                <span
                  className={`text-[11px] sm:text-sm font-extrabold truncate w-full transition-colors ${currentStep === 3
                      ? "text-[#1F5C52]"
                      : "text-slate-900 group-hover:text-[#1F5C52]"
                    }`}
                >
                  <span className="hidden sm:inline">3. </span>Payment
                </span>
                <span className="text-[9px] sm:text-xs text-slate-500 font-medium truncate w-full mt-0.5">
                  {paymentMethod
                    ? paymentMethod === "COD"
                      ? "COD"
                      : "Online"
                    : "Select method"}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-8 items-start">
          {/* LEFT: ADDRESS & PAYMENT */}
          <div className="md:col-span-7 xl:col-span-8 space-y-5 sm:space-y-6 min-w-0">
            {/* STEP 1: DELIVERY ADDRESS */}
            <div className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden shadow-sm ${currentStep === 1 ? 'border-[#1F5C52] ring-2 ring-[#1F5C52]/10' : 'border-slate-200/80'
              }`}>
              {/* Header Bar */}
              <div className="p-4 sm:p-5 flex items-center justify-between border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${selectedAddressId && currentStep > 1
                      ? 'bg-emerald-600 text-white'
                      : currentStep === 1
                        ? 'bg-[#1F5C52] text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}>
                    {selectedAddressId && currentStep > 1 ? <Check className="w-4 h-4 stroke-[3]" /> : '1'}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">Delivery Address</h3>
                    <p className="text-xs text-slate-500 font-medium truncate">
                      {currentStep === 1
                        ? 'Select or add delivery address'
                        : selectedAddress
                          ? `${selectedAddress.title} • ${selectedAddress.street}, ${selectedAddress.city} - ${selectedAddress.zipCode}`
                          : 'Please select delivery address'}
                    </p>
                  </div>
                </div>

                {currentStep === 1 ? (
                  <button
                    type="button"
                    onClick={() => setShowAddAddress(!showAddAddress)}
                    className="text-xs font-bold text-[#1F5C52] hover:text-white hover:bg-[#1F5C52] bg-[#EAF4F2] py-2 px-3.5 rounded-xl flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showAddAddress ? "Cancel" : "New Address"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="text-xs font-bold text-[#1F5C52] hover:bg-[#EAF4F2] px-3.5 py-1.5 rounded-xl border border-[#1F5C52]/30 transition-colors shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                )}
              </div>

              {/* Step 1 Body: Only visible when currentStep === 1 */}
              {currentStep === 1 && (
                <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
                  <AnimatePresence>
                    {/* Add Address Form Minimal */}
                    {showAddAddress && (
                      <motion.form
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        onSubmit={handleAddAddress}
                        className="overflow-hidden"
                      >
                        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-6 space-y-4 mb-2">
                          <div className="relative z-10 mb-1">
                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                              Quick Search or Auto-Detect
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="relative flex-1">
                                <input
                                  type="text"
                                  placeholder="Search building, street or locality..."
                                  value={searchQuery}
                                  onChange={(e) => setSearchQuery(e.target.value)}
                                  className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                />
                                {isSearching && (
                                  <span className="absolute right-3 top-3.5 text-xs text-slate-400">
                                    Searching...
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={handleFetchLocation}
                                disabled={isFetchingLocation}
                                className="flex-shrink-0 flex items-center justify-center gap-1.5 text-xs font-bold text-[#1F5C52] bg-[#EAF4F2] hover:bg-[#D4ECE7] py-3 px-4 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <MapPin className="w-4 h-4" />
                                {isFetchingLocation
                                  ? "Locating..."
                                  : "Use GPS"}
                              </button>
                            </div>

                            {showSearchResults && searchResults.length > 0 && (
                              <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-56 overflow-y-auto z-20">
                                {searchResults.map((result: any, idx: number) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => handleSelectSearchResult(result)}
                                    className="w-full text-left px-4 py-3 hover:bg-slate-50 border-b border-slate-100 last:border-0 text-sm text-slate-700 transition-colors"
                                  >
                                    <span className="font-bold text-slate-900 block">
                                      {result.name ||
                                        (result.address &&
                                          (result.address.road ||
                                            result.address.suburb)) ||
                                        "Address"}
                                    </span>
                                    <span className="text-xs text-slate-500 block truncate mt-0.5">
                                      {result.display_name}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                Label
                              </label>
                              <input
                                type="text"
                                placeholder="Home / Office / Parents"
                                value={addressTitle}
                                onChange={(e) => setAddressTitle(e.target.value)}
                                className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                required
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                Country
                              </label>
                              <input
                                type="text"
                                value={country}
                                onChange={(e) => setCountry(e.target.value)}
                                className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                required
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                              Street Address
                            </label>
                            <input
                              type="text"
                              placeholder="Flat/House No, Building name, Street details"
                              value={street}
                              onChange={(e) => setStreet(e.target.value)}
                              className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                              required
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                City
                              </label>
                              <input
                                type="text"
                                value={city}
                                onChange={(e) => setCity(e.target.value)}
                                className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                required
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                State
                              </label>
                              <input
                                type="text"
                                value={state}
                                onChange={(e) => setState(e.target.value)}
                                className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                required
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                PIN Code
                              </label>
                              <input
                                type="text"
                                value={zipCode}
                                onChange={(e) => setZipCode(e.target.value)}
                                className="w-full bg-white border border-slate-200 text-slate-900 text-sm font-semibold rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#1F5C52]/20 focus:border-[#1F5C52] transition-all"
                                required
                              />
                            </div>
                          </div>

                          <div className="pt-2">
                            <button
                              type="submit"
                              className="bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-sm py-3 px-6 rounded-xl transition-all shadow-sm cursor-pointer"
                            >
                              Save and Select Address
                            </button>
                          </div>
                        </div>
                      </motion.form>
                    )}
                  </AnimatePresence>

                  {/* Addresses List */}
                  {addresses.length === 0 ? (
                    <div className="text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <MapPin className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm font-bold text-slate-700">No saved address found</p>
                      <p className="text-xs text-slate-400 mt-1">Click &quot;New Address&quot; above to add your delivery destination.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {addresses.map((addr) => {
                        const isSelected = selectedAddressId === addr.id;
                        return (
                          <div
                            key={addr.id}
                            onClick={() => setSelectedAddressId(addr.id)}
                            className={`p-4 sm:p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${isSelected
                                ? "border-[#1F5C52] bg-[#EAF4F2]/30 shadow-sm"
                                : "border-slate-200/80 hover:border-slate-300 bg-white"
                              }`}
                          >
                            <div>
                              <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                  <div
                                    className={`w-4 h-4 rounded-full flex items-center justify-center border transition-colors ${isSelected
                                        ? "border-[#1F5C52] bg-[#1F5C52]"
                                        : "border-slate-300 bg-white"
                                      }`}
                                  >
                                    {isSelected && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                                  </div>
                                  <span className="font-extrabold text-slate-900 text-sm tracking-tight">
                                    {addr.title}
                                  </span>
                                </div>
                                {addr.isDefault && (
                                  <span className="text-[10px] font-bold text-[#1F5C52] bg-[#1F5C52]/10 px-2 py-0.5 rounded-md">
                                    Default
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 font-medium leading-relaxed pl-6">
                                {addr.street}, {addr.city}, {addr.state} - {addr.zipCode}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Delivery Contact Phone Number */}
                  <div className="pt-4 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#1F5C52]" />
                      <span>Contact Phone Number <span className="text-red-500">*</span></span>
                    </label>
                    <p className="text-xs text-slate-500 mb-2.5">
                      Crucial for order confirmation, delivery status updates, and tracking notifications via SMS & WhatsApp.
                    </p>
                    <div className="relative max-w-xs">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        +91
                      </span>
                      <input
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="9876543210"
                        maxLength={10}
                        className="w-full pl-12 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:border-[#1F5C52] focus:ring-2 focus:ring-[#1F5C52]/20 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Continue to Step 2 Button */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 font-medium">
                      {selectedAddress ? (
                        <span className="text-emerald-700 font-bold flex items-center gap-1.5">
                          <Check className="w-4 h-4 text-emerald-600" />
                          Delivering to: {selectedAddress.title} ({selectedAddress.city})
                        </span>
                      ) : (
                        "Please select an address to continue"
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={!selectedAddressId}
                      onClick={() => {
                        if (!selectedAddressId) {
                          toast.error("Please select a delivery address.");
                          return;
                        }
                        const cleanPhone = contactPhone.replace(/[\s\-+]/g, '').replace(/^91/, '');
                        if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) {
                          toast.error("Please enter a valid 10-digit mobile number before proceeding.");
                          return;
                        }
                        setCurrentStep(requiresPrescription ? 2 : 3);
                      }}
                      className="bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-6 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      <span>{requiresPrescription ? "Continue to Prescription" : "Continue to Payment"}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* STEP 2: DOCTOR'S PRESCRIPTION SECTION */}
            <div className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden shadow-sm ${currentStep === 2 ? 'border-[#1F5C52] ring-2 ring-[#1F5C52]/10' : 'border-slate-200/80'
              }`}>
              <div className="p-4 sm:p-5 flex items-center justify-between border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${isRxVerifiedForCheckout && currentStep > 2
                      ? 'bg-emerald-600 text-white'
                      : currentStep === 2
                        ? 'bg-[#1F5C52] text-white'
                        : 'bg-slate-200 text-slate-500'
                    }`}>
                    {isRxVerifiedForCheckout && currentStep > 2 ? <Check className="w-4 h-4 stroke-[3]" /> : '2'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">Doctor&apos;s Prescription</h3>
                      {requiresPrescription ? (
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          {checkoutRxItems.length} Rx Required
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                          Optional (OTC)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 font-medium truncate">
                      {currentStep === 2
                        ? requiresPrescription
                          ? 'Every Rx medicine requires its own approved prescription'
                          : 'No prescription needed for OTC items'
                        : currentStep > 2
                          ? requiresPrescription
                            ? `${checkoutRxItems.length} Rx item${checkoutRxItems.length > 1 ? 's' : ''} approved ✓`
                            : 'Skipped for OTC / Non-Rx medicines'
                          : 'Complete address step to unlock'}
                    </p>
                  </div>
                </div>

                {currentStep > 2 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="text-xs font-bold text-[#1F5C52] hover:bg-[#EAF4F2] px-3.5 py-1.5 rounded-xl border border-[#1F5C52]/30 transition-colors shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                ) : currentStep < 2 ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 bg-slate-100 px-3 py-1 rounded-full shrink-0">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Locked</span>
                  </div>
                ) : null}
              </div>

              {/* Step 2 Body: Only shown when currentStep === 2 */}
              {currentStep === 2 && (
                <div className="p-5 sm:p-6 space-y-5">
                  {/* Per-Item Prescription Checklist */}
                  {checkoutRxItems.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          Per-Product Prescription Verification ({checkoutRxItems.filter(isItemRxApproved).length}/{checkoutRxItems.length} Approved)
                        </span>
                        <button
                          type="button"
                          onClick={() => syncAllCartRxStatuses(true)}
                          disabled={isSyncingAllRx}
                          className="text-xs font-bold text-[#1F5C52] bg-[#EAF4F2] hover:bg-[#D4ECE7] px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAllRx ? 'animate-spin' : ''}`} />
                          <span>Refresh Status</span>
                        </button>
                      </div>

                      {checkoutRxItems.map((item) => {
                        const approved = isItemRxApproved(item);
                        const norm = String(item.prescriptionStatus || '').trim().toLowerCase();
                        const rejected = norm === 'rejected';
                        const isTarget = activeRxTargetItemId === item.id;
                        const isUploadingThis = uploadingItemId === item.id;
                        const itemRxPreview = getRxPreviewUrl(item.prescriptionUrl);

                        return (
                          <div
                            key={item.id}
                            onClick={() => setActiveRxTargetItemId(item.id)}
                            className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer ${
                              approved
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : rejected
                                ? 'bg-rose-50/70 border-rose-200'
                                : isTarget
                                ? 'bg-amber-50/60 border-[#1F5C52]'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                approved
                                  ? 'bg-emerald-600 text-white'
                                  : rejected
                                  ? 'bg-rose-600 text-white'
                                  : item.prescriptionId
                                  ? 'bg-amber-500 text-white'
                                  : 'bg-slate-200 text-slate-600'
                              }`}>
                                {approved ? <Check className="w-4 h-4 stroke-[3]" /> : <FileText className="w-4 h-4" />}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">{item.name}</p>
                                <p className={`text-[11px] font-bold mt-0.5 ${
                                  approved
                                    ? 'text-emerald-700'
                                    : rejected
                                    ? 'text-rose-700'
                                    : item.prescriptionId
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                                }`}>
                                  {approved
                                    ? `Approved ✓ (#RX-${item.prescriptionId})`
                                    : rejected
                                    ? `Rejected (#RX-${item.prescriptionId}) — Upload valid Rx`
                                    : item.prescriptionId
                                    ? `Awaiting Admin Approval (#RX-${item.prescriptionId})`
                                    : 'Prescription upload required'}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {itemRxPreview && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedImageModal(itemRxPreview);
                                  }}
                                  className="text-xs font-bold text-[#1F5C52] bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 hover:bg-slate-50"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Preview</span>
                                </button>
                              )}
                              <label
                                onClick={(e) => e.stopPropagation()}
                                className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  isUploadingThis ? 'opacity-60 pointer-events-none' : ''
                                } ${
                                  item.prescriptionId
                                    ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                                    : 'bg-[#1F5C52] text-white hover:bg-[#174a42]'
                                }`}
                              >
                                {isUploadingThis ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                <span>{isUploadingThis ? 'Uploading...' : item.prescriptionId ? 'Replace' : 'Upload Rx'}</span>
                                <input
                                  type="file"
                                  accept="image/*,.pdf"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadPrescription(f, item);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {item.prescriptionId && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemovePrescription(item.id);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white"
                                  title="Remove Rx"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Switch Banner if at least 1 Rx/OTC product is approved while others are pending */}
                  {hasPartialReadyCart && checkoutMode === 'all' && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-emerald-950">
                        <p className="font-extrabold">
                          {approvedRxItems.length > 0
                            ? `${readyItems.length} Approved/Ready Item${readyItems.length > 1 ? 's' : ''} Can Be Bought Now!`
                            : `${nonRxItems.length} Non-Rx Item${nonRxItems.length > 1 ? 's' : ''} Ready Now!`}
                        </p>
                        <p className="text-emerald-800 mt-0.5">
                          Skip waiting for the remaining {pendingRxItems.length} pending Rx product{pendingRxItems.length > 1 ? 's' : ''} — they stay in your cart.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutMode('ready');
                          setCurrentStep(3);
                        }}
                        className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <span>Buy Approved/Ready ({readyItems.length})</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Upload / Unused Saved Prescriptions Helper for the Selected Target Medicine */}
                  {(!isRxVerifiedForCheckout || !requiresPrescription) && (
                    <div className="space-y-4 pt-2 border-t border-slate-100">
                      <div className="flex border-b border-slate-100">
                        <button
                          type="button"
                          onClick={() => setRxTab('upload')}
                          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${rxTab === 'upload'
                              ? 'border-[#1F5C52] text-[#1F5C52]'
                              : 'border-transparent text-slate-400 hover:text-slate-600'
                            }`}
                        >
                          Upload New Prescription
                        </button>
                        {userSavedPrescriptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setRxTab('saved')}
                            className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${rxTab === 'saved'
                                ? 'border-[#1F5C52] text-[#1F5C52]'
                                : 'border-transparent text-slate-400 hover:text-slate-600'
                              }`}
                          >
                            Choose Unused Rx ({userSavedPrescriptions.filter((p) => !p.isUsedInOrder).length})
                          </button>
                        )}
                      </div>

                      {rxTab === 'upload' ? (
                        <div className="space-y-4">
                          <label className="border-2 border-dashed border-slate-200 hover:border-[#1F5C52] bg-slate-50/50 hover:bg-slate-50/80 rounded-2xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all">
                            <Upload className="w-7 h-7 text-[#1F5C52] mb-2" />
                            <span className="text-sm font-bold text-slate-800">
                              {attachedPrescriptionFile
                                ? attachedPrescriptionFile.name
                                : `Upload Rx${activeRxTargetItemId ? ` for ${checkoutRxItems.find((i) => i.id === activeRxTargetItemId)?.name || 'selected medicine'}` : ''}`}
                            </span>
                            <span className="text-xs text-slate-400 mt-1">
                              Supports PNG, JPG, PDF up to 5MB
                            </span>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files?.[0]) handleRxFileChange(e.target.files[0]);
                              }}
                            />
                          </label>

                          {attachedPrescriptionFile && (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 p-3.5 rounded-xl border border-slate-200">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  onClick={() => attachedPrescriptionPreview && setSelectedImageModal(attachedPrescriptionPreview)}
                                  className="w-12 h-14 rounded-xl border border-slate-300 bg-white overflow-hidden shrink-0 flex items-center justify-center cursor-pointer"
                                >
                                  {attachedPrescriptionPreview ? (
                                    <img src={attachedPrescriptionPreview} alt="Preview" className="w-full h-full object-cover" />
                                  ) : (
                                    <FileText className="w-5 h-5 text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <span className="text-xs font-bold text-slate-900 block truncate max-w-[220px]">
                                    {attachedPrescriptionFile.name}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-medium">
                                    {(attachedPrescriptionFile.size / 1024).toFixed(0)} KB • Ready to upload
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUploadPrescription()}
                                disabled={isUploadingRx}
                                className="w-full sm:w-auto bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-xs py-2.5 px-5 rounded-xl flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                              >
                                {isUploadingRx ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Uploading...</span>
                                  </>
                                ) : (
                                  <>
                                    <Upload className="w-3.5 h-3.5" />
                                    <span>Upload &amp; Attach</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                          {userSavedPrescriptions.map((p) => {
                            const rxUrl = getRxPreviewUrl(p.fileUrl);
                            const isPdf = (p.fileUrl || '').toLowerCase().endsWith('.pdf');
                            const alreadyUsed = Boolean(p.isUsedInOrder);
                            return (
                              <div
                                key={p.id}
                                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                  alreadyUsed ? 'border-slate-200 bg-slate-100/70 opacity-70' : 'border-slate-200 hover:border-emerald-300 bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    onClick={() => rxUrl && setSelectedImageModal(rxUrl)}
                                    className="w-12 h-14 rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0 flex items-center justify-center cursor-pointer"
                                  >
                                    {rxUrl && !isPdf ? (
                                      <img src={rxUrl} alt={`Rx #${p.id}`} className="w-full h-full object-cover" />
                                    ) : (
                                      <FileText className="w-5 h-5 text-emerald-700" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      Prescription #{p.id} {alreadyUsed ? '• Used in Order' : ''}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      Status: {p.status || 'Pending'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={alreadyUsed}
                                    onClick={() => handleSelectSavedPrescription(p)}
                                    className="bg-white hover:bg-[#1F5C52] hover:text-white disabled:opacity-50 disabled:hover:bg-white disabled:hover:text-slate-400 disabled:cursor-not-allowed border border-[#1F5C52]/40 text-[#1F5C52] font-bold text-xs py-2 px-3.5 rounded-lg transition-all cursor-pointer"
                                  >
                                    {alreadyUsed ? 'Already Used' : 'Select'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 2 Bottom Navigation */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="w-full sm:w-auto text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl hover:bg-slate-100 transition-all cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Address</span>
                    </button>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                      {!requiresPrescription && (
                        <button
                          type="button"
                          onClick={() => setCurrentStep(3)}
                          className="w-full sm:w-auto text-xs font-bold text-slate-500 hover:text-slate-800 py-2.5 px-4 rounded-xl transition-all cursor-pointer text-center hover:bg-slate-50"
                        >
                          Skip (No Rx required)
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={requiresPrescription && !isRxVerifiedForCheckout}
                        onClick={() => {
                          if (requiresPrescription && missingCheckoutRxItems.length > 0) {
                            toast.error("Please upload a prescription for each Rx item.");
                            return;
                          }
                          if (requiresPrescription && !isRxApproved) {
                            toast.error("Some Rx items are still awaiting admin approval.");
                            return;
                          }
                          setCurrentStep(3);
                        }}
                        className="w-full sm:w-auto bg-[#1F5C52] hover:bg-[#174a42] disabled:bg-amber-100 disabled:text-amber-800 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-6 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                      >
                        <span>
                          {!isRxVerifiedForCheckout
                            ? missingCheckoutRxItems.length > 0
                              ? `Upload Rx (${missingCheckoutRxItems.length})`
                              : isRxRejected
                              ? 'Rx Rejected'
                              : 'Awaiting Admin Approval'
                            : 'Continue to Payment'}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* STEP 3: PAYMENT METHOD */}
            <div className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden shadow-sm ${currentStep === 3 ? 'border-[#1F5C52] ring-2 ring-[#1F5C52]/10' : 'border-slate-200/80'
              }`}>
              {/* Header Bar */}
              <div className="p-4 sm:p-5 flex items-center justify-between border-b border-slate-100 bg-slate-50/50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${paymentMethod && currentStep === 3
                      ? 'bg-[#1F5C52] text-white'
                      : currentStep === 3
                        ? 'bg-[#1F5C52] text-white'
                        : 'bg-slate-200 text-slate-500'
                    }`}>
                    {paymentMethod && currentStep > 3 ? <Check className="w-4 h-4 stroke-[3]" /> : '3'}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">Payment Method</h3>
                    <p className="text-xs text-slate-500 font-medium truncate">
                      {currentStep === 3
                        ? `Selected: ${paymentMethod === 'COD' ? 'Cash on Delivery (COD)' : 'PhonePe Online (UPI / Cards)'}`
                        : currentStep < 3
                          ? 'Unlocked after address & prescription verification'
                          : paymentMethod === 'COD'
                            ? 'Cash on Delivery (COD)'
                            : 'PhonePe (UPI / Cards / NetBanking)'}
                    </p>
                  </div>
                </div>

                {currentStep < 3 ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200 shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Locked</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#EAF4F2] text-[#1F5C52] border border-[#1F5C52]/20 shrink-0">
                    <span>Step 3 of 3</span>
                  </span>
                )}
              </div>

              {/* Step 3 Body */}
              {currentStep === 3 && (
                <div className="p-5 sm:p-6 space-y-6">
                  {/* Payment Options Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* PhonePe (Online) */}
                    <div
                      onClick={() => setPaymentMethod("PhonePe")}
                      className={`relative flex flex-col justify-between p-5 rounded-2xl border-2 transition-all cursor-pointer ${paymentMethod === "PhonePe"
                          ? "border-[#1F5C52] bg-[#EAF4F2]/40 shadow-xs"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${paymentMethod === "PhonePe" ? "border-[#1F5C52] bg-[#1F5C52]" : "border-slate-300 bg-white"
                              }`}>
                              {paymentMethod === "PhonePe" && <div className="w-2 h-2 rounded-full bg-white" />}
                            </div>
                            <span className="font-extrabold text-slate-900 text-sm">
                              Online Payment
                            </span>
                          </div>
                          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                            Instant & 100% Safe
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-medium leading-relaxed pl-7 mb-3">
                          Pay securely via UPI (Google Pay, PhonePe, Paytm), Debit/Credit Cards, or NetBanking.
                        </p>
                      </div>

                      {/* Supported Method Badges */}
                      <div className="pl-7 flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">UPI</span>
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">GPay</span>
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">PhonePe</span>
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">Cards</span>
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">NetBanking</span>
                      </div>
                    </div>

                    {/* Cash on Delivery */}
                    <div
                      onClick={() => setPaymentMethod("COD")}
                      className={`relative flex flex-col justify-between p-5 rounded-2xl border-2 transition-all cursor-pointer ${paymentMethod === "COD"
                          ? "border-[#1F5C52] bg-[#EAF4F2]/40 shadow-xs"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all ${paymentMethod === "COD" ? "border-[#1F5C52] bg-[#1F5C52]" : "border-slate-300 bg-white"
                              }`}>
                              {paymentMethod === "COD" && <div className="w-2 h-2 rounded-full bg-white" />}
                            </div>
                            <span className="font-extrabold text-slate-900 text-sm">
                              Cash on Delivery (COD)
                            </span>
                          </div>
                          <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-full">
                            Pay at doorstep
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-medium leading-relaxed pl-7 mb-3">
                          Pay cash or scan courier UPI QR when your medicines arrive at your doorstep.
                        </p>
                      </div>

                      <div className="pl-7 flex items-center gap-1.5 pt-2 border-t border-slate-100 text-[11px] font-medium text-slate-500">
                        <Wallet className="w-3.5 h-3.5 text-slate-400" />
                        <span>Exact cash or courier QR accepted</span>
                      </div>
                    </div>
                  </div>

                  {/* DoseBox Tokens Section inside Step 3 */}
                  {user && currentTokens > 0 && paymentMethod === "PhonePe" && (
                    <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-600" />
                          <h4 className="font-extrabold text-amber-900 text-sm">
                            Redeem DoseBox Tokens
                          </h4>
                        </div>
                        <span className="text-xs font-bold text-amber-800 bg-amber-100/80 px-2.5 py-1 rounded-full self-start sm:self-auto">
                          Balance: {currentTokens} Tokens (₹{currentTokens})
                        </span>
                      </div>

                      <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={useDoseboxTokens}
                          onChange={(e) => handleToggleDoseboxTokens(e.target.checked)}
                          className="w-4 h-4 text-[#1F5C52] border-amber-300 rounded focus:ring-[#1F5C52]"
                        />
                        <span className="text-xs sm:text-sm font-bold text-amber-900">
                          Apply DoseBox Tokens to this order
                        </span>
                      </label>

                      {useDoseboxTokens && (
                        <div className="pt-3 border-t border-amber-200/60 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                            <div className="relative flex-1 max-w-xs">
                              <input
                                type="number"
                                min="0"
                                max={Math.min(currentTokens, totalAmount)}
                                value={pointsInput}
                                onChange={(e) => setPointsInput(e.target.value)}
                                placeholder="Enter tokens to redeem"
                                className={`w-full bg-white border ${pointsError ? "border-red-400 bg-red-50" : "border-amber-300"
                                  } rounded-xl py-2 px-3 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20`}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const maxApplicable = Math.min(currentTokens, totalAmount);
                                setPointsInput(String(maxApplicable));
                              }}
                              className="text-xs font-bold text-amber-800 hover:text-amber-900 bg-amber-100 hover:bg-amber-200 px-3 py-2 rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
                            >
                              Redeem Max
                            </button>
                          </div>
                          {pointsError ? (
                            <p className="text-xs text-red-600 font-bold">{pointsError}</p>
                          ) : pointsUsed > 0 ? (
                            <p className="text-xs text-emerald-700 font-bold flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5" />
                              ₹{formatCurrency(pointsUsed)} discount applied from your token balance!
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 3 Contact Mobile Confirmation */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-between gap-2.5 flex-wrap sm:flex-nowrap">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-[#EAF4F2] flex items-center justify-center text-[#1F5C52] shrink-0">
                        <Phone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-xs font-bold text-slate-900 truncate">
                          Delivery Updates Contact: {contactPhone ? `+91 ${contactPhone}` : 'Not provided'}
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          Tracking links & courier SMS/WhatsApp alerts will be dispatched here.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-xs font-bold text-[#1F5C52] hover:underline px-2 py-1 shrink-0"
                    >
                      Edit
                    </button>
                  </div>

                  {/* Step 3 Bottom Navigation */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(requiresPrescription ? 2 : 1)}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 py-2 px-3 rounded-lg hover:bg-slate-100 transition-all cursor-pointer self-start sm:self-auto"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {requiresPrescription ? "Back to Prescription" : "Back to Address"}
                    </button>

                    <button
                      type="button"
                      onClick={handlePlaceOrder}
                      disabled={processing || !!pointsError}
                      className="w-full sm:w-auto bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm py-3 px-5 sm:px-8 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      {processing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Processing Order...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Place Order Securely • ₹{formatCurrency(finalPayable)}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: INVOICE BREAKDOWN SUMMARY */}
          <div className="md:col-span-5 xl:col-span-4 space-y-4 md:sticky md:top-[132px] lg:top-[156px] self-start min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 lg:p-6 shadow-sm space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h3 className="font-extrabold text-slate-900 text-base">
                  Order Summary
                </h3>
                <span className="text-xs font-bold text-[#1F5C52] bg-[#EAF4F2] px-2.5 py-0.5 rounded-full">
                  {checkoutItems.length} {checkoutItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              {/* Items List Preview */}
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1.5 custom-scrollbar">
                {checkoutItems.map((item) => {
                  const papBenefit = calculatePapBenefit(item.quantity, item.papOffer);
                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                          <img
                            src={getPrimaryMedicineImage(item.image)}
                            alt={item.name}
                            onError={handleMedicineImageError}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 line-clamp-1 leading-snug">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-slate-500 font-medium">
                            Qty: {item.quantity} × ₹{formatCurrency(item.discountPrice || item.price)}
                          </p>
                        </div>
                        <span className="font-black text-xs text-slate-900 shrink-0">
                          ₹{formatCurrency((item.discountPrice || item.price) * item.quantity)}
                        </span>
                      </div>

                      {/* PAP Offer Notification Badge */}
                      {papBenefit.pap && (
                        <div className={`p-2 rounded-lg text-xs flex items-center justify-between border ${papBenefit.isEligible
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950 font-semibold'
                            : 'bg-amber-50/80 border-amber-200 text-amber-900 font-medium'
                          }`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${papBenefit.isEligible ? 'text-emerald-600' : 'text-amber-600'}`} />
                            <span className="truncate text-[11px] font-bold">
                              {papBenefit.isEligible
                                ? `PAP Applied: Buy ${papBenefit.pap.buyQty} Get ${papBenefit.pap.freeQty} Free`
                                : `PAP Offer: Buy ${papBenefit.pap.buyQty} Get ${papBenefit.pap.freeQty} Free`}
                            </span>
                          </div>
                          {papBenefit.isEligible ? (
                            <span className="bg-emerald-600 text-white font-black px-2 py-0.5 rounded text-[10px] uppercase tracking-wider shrink-0 ml-2">
                              +{papBenefit.freeUnits} Free Unit{papBenefit.freeUnits > 1 ? 's' : ''}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-amber-700 shrink-0 ml-2">
                              Add {papBenefit.neededForNext} for Free unit
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bill Breakdown */}
              <div className="border-t border-slate-100 pt-4 space-y-2.5 text-xs font-semibold text-slate-600">
                {/* Highlighted PAP Bonus Banner if any items qualified */}
                {checkoutItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0) > 0 && (
                  <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200 p-3 rounded-xl flex items-center justify-between text-xs text-emerald-950 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <p className="font-extrabold text-xs">Patient Assistance (PAP)</p>
                        <p className="text-[10px] text-emerald-700 font-medium">Free bonus units unlocked</p>
                      </div>
                    </div>
                    <span className="bg-emerald-700 text-white px-2.5 py-0.5 rounded-lg text-[11px] font-black shadow-2xs shrink-0">
                      +{checkoutItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0)} Free Units (₹0)
                    </span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>Total MRP</span>
                  <span className="text-slate-900 font-bold">₹{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-600">
                  <span>DoseBox Discount</span>
                  <span className="font-bold">- ₹{formatCurrency(savings)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-[#1F5C52] font-bold">
                    <span>Coupon ({couponCode})</span>
                    <span>- ₹{formatCurrency(couponDiscount)}</span>
                  </div>
                )}
                {checkoutItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>PAP Free Units</span>
                    <span>+{checkoutItems.reduce((acc, item) => acc + calculatePapBenefit(item.quantity, item.papOffer).freeUnits, 0)} Units Included (₹0.00)</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span>GST (5% Included in Price)</span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded">
                      Inclusive
                    </span>
                  </span>
                  <span className="text-slate-900 font-bold">₹{formatCurrency(gstAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span className="text-slate-900 font-bold">
                    {subtotal - savings > 500 ? (
                      <span className="text-emerald-600 font-extrabold uppercase">Free</span>
                    ) : (
                      "₹50.00"
                    )}
                  </span>
                </div>

                {pointsUsed > 0 && (
                  <div className="flex justify-between text-amber-700 font-bold pt-1">
                    <span>DoseBox Tokens Applied</span>
                    <span>- ₹{formatCurrency(pointsUsed)}</span>
                  </div>
                )}
              </div>

              {/* Payable Total */}
              <div className="border-t-2 border-dashed border-slate-200 pt-4 flex justify-between items-baseline">
                <div>
                  <span className="font-extrabold text-slate-900 text-sm block">
                    Total Payable
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium">
                    Inclusive of all taxes
                  </span>
                </div>
                <span className="font-black text-2xl text-[#1F5C52] tracking-tight">
                  ₹{formatCurrency(finalPayable)}
                </span>
              </div>

              {/* Step Context Dynamic Primary CTA */}
              <div className="pt-1">
                {currentStep === 1 && (
                  <button
                    type="button"
                    disabled={!selectedAddressId}
                    onClick={() => {
                      if (!selectedAddressId) {
                        toast.error("Please select a delivery address.");
                        return;
                      }
                      setCurrentStep(requiresPrescription ? 2 : 3);
                    }}
                    className="w-full bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer text-sm"
                  >
                    <span>{requiresPrescription ? "Continue to Step 2" : "Continue to Payment"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                {currentStep === 2 && (
                  <button
                    type="button"
                    disabled={requiresPrescription && !isRxApproved}
                    onClick={() => {
                      if (requiresPrescription && missingCheckoutRxItems.length > 0) {
                        toast.error("Please upload a prescription for each Rx product.");
                        return;
                      }
                      if (requiresPrescription && !isRxApproved) {
                        toast.error(isRxRejected ? "Prescription rejected. Please upload a valid prescription." : "Awaiting admin approval for Rx medicines.");
                        return;
                      }
                      setCurrentStep(3);
                    }}
                    className="w-full bg-[#1F5C52] hover:bg-[#174a42] disabled:bg-amber-100 disabled:text-amber-800 disabled:cursor-not-allowed text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer text-sm"
                  >
                    <span>
                      {requiresPrescription && missingCheckoutRxItems.length > 0
                        ? `Upload Rx (${missingCheckoutRxItems.length})`
                        : requiresPrescription && isRxRejected
                          ? "Rx Rejected"
                          : requiresPrescription && !isRxApproved
                            ? "Awaiting Admin Approval"
                            : "Continue to Payment"}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                {currentStep === 3 && (
                  <button
                    type="button"
                    onClick={handlePlaceOrder}
                    disabled={processing || !!pointsError}
                    className="w-full bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer text-sm"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Placing Order...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Place Order Securely</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Trust Badges Footer */}
              <div className="border-t border-slate-100 pt-4 space-y-2 text-[11px] font-medium text-slate-500">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>100% Genuine Medicines Direct from Licensed Pharmacies</span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck className="w-3.5 h-3.5 text-[#1F5C52] shrink-0" />
                  <span>WHO-GDP Cold-Chain Compliant Delivery</span>
                </div>
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>256-Bit SSL Encrypted & Protected Checkout</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Action Bar (< md) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">
              {checkoutMode === "otc"
                ? `Non-Rx Payable (${checkoutItems.length} item${checkoutItems.length === 1 ? "" : "s"})`
                : `Payable (${checkoutItems.length} item${checkoutItems.length === 1 ? "" : "s"})`}
            </p>
            <p className="text-base font-black text-[#1F5C52] leading-tight">
              ₹{formatCurrency(finalPayable)}
            </p>
          </div>

          {currentStep === 1 && (
            <button
              type="button"
              disabled={!selectedAddressId}
              onClick={() => {
                if (!selectedAddressId) {
                  toast.error("Please select a delivery address.");
                  return;
                }
                const cleanPhone = contactPhone.replace(/[\s\-+]/g, '').replace(/^91/, '');
                if (!cleanPhone || !/^[6-9]\d{9}$/.test(cleanPhone)) {
                  toast.error("Please enter a valid 10-digit mobile number before proceeding.");
                  return;
                }
                setCurrentStep(requiresPrescription ? 2 : 3);
              }}
              className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
            >
              <span>{requiresPrescription ? "Continue" : "Payment"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {currentStep === 2 && (
            isRxVerifiedForCheckout ? (
              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
              >
                <span>To Payment</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : hasPartialReadyCart && checkoutMode === "all" ? (
              <button
                type="button"
                onClick={() => {
                  setCheckoutMode("ready");
                  setCurrentStep(3);
                }}
                className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
              >
                <span>Buy Approved ({readyItems.length})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="shrink-0 bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs py-3 px-4 rounded-xl"
              >
                {missingCheckoutRxItems.length > 0 ? `Upload Rx (${missingCheckoutRxItems.length})` : isRxRejected ? "Rx Rejected" : "Awaiting Admin"}
              </button>
            )
          )}

          {currentStep === 3 && (
            <button
              type="button"
              onClick={handlePlaceOrder}
              disabled={processing || !!pointsError}
              className="shrink-0 bg-[#1F5C52] hover:bg-[#174a42] disabled:opacity-50 text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center gap-1.5 shadow-sm"
            >
              {processing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Placing...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Place Order</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Success & Failed Modals */}
      <AnimatePresence>
        {(orderComplete || paymentFailed) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="bg-white rounded-3xl shadow-2xl p-8 max-w-md w-full text-center relative overflow-hidden"
            >
              {orderComplete ? (
                <>
                  <div className="absolute top-0 left-0 w-full h-2 bg-brand-500" />
                  <div className="w-20 h-20 bg-brand-50 text-brand-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                    <CheckCircle2 className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl font-extrabold text-slate-900 mb-2">
                    Order Confirmed!
                  </h2>
                  <p className="text-slate-500 text-sm mb-4 px-4">
                    Thank you! Your order{" "}
                    {createdOrderId ? (
                      <strong className="text-slate-900">
                        #OD-{createdOrderId}
                      </strong>
                    ) : (
                      ""
                    )}{" "}
                    has been received and is being prepared.
                  </p>
                  {pointsUsed > 0 && (
                    <div className="mb-6 mx-auto bg-brand-50 border border-brand-100 rounded-lg p-3 inline-block">
                      <span className="text-sm font-bold text-brand-700 flex items-center justify-center gap-2">
                        <Sparkles className="w-4 h-4" /> {pointsUsed} DoseBox
                        Tokens Applied
                      </span>
                    </div>
                  )}
                  <div className="space-y-3">
                    <Link
                      href="/account/orders"
                      className="block w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 px-6 rounded-xl transition-colors shadow-lg shadow-brand-500/20"
                    >
                      Track Order Status
                    </Link>
                    <a
                      href={`https://wa.me/919315200190?text=${encodeURIComponent(
                        `Hi DoseBox, I just placed order #OD-${createdOrderId}. Please share my order updates here!`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold py-3 px-6 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm"
                    >
                      <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                      </svg>
                      <span>Need Help? Chat on WhatsApp</span>
                    </a>
                    <Link
                      href="/medicines"
                      className="block w-full bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold py-3.5 px-6 rounded-xl transition-colors"
                    >
                      Continue Shopping
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div className="absolute top-0 left-0 w-full h-2 bg-rose-500" />
                  <div className="w-20 h-20 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                    <svg
                      className="w-10 h-10"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </div>
                  <h2 className="text-2xl font-extrabold text-slate-900 mb-2">
                    Payment Failed
                  </h2>
                  <p className="text-slate-500 text-sm mb-8 px-4">
                    Your payment was cancelled or failed to process. Please try
                    again using a different payment method.
                  </p>
                  <button
                    onClick={() => setPaymentFailed(false)}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 px-6 rounded-xl transition-colors shadow-lg"
                  >
                    Try Again
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Prescription Image Full Lightbox Modal */}
      <AnimatePresence>
        {selectedImageModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedImageModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-4 sm:p-5 max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl relative overflow-hidden"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#1F5C52]" />
                  <h4 className="font-extrabold text-sm text-slate-900">Prescription Preview</h4>
                </div>
                <div className="flex items-center gap-3">
                  <a
                    href={selectedImageModal}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-[#1F5C52] hover:underline flex items-center gap-1"
                  >
                    Open Document
                  </a>
                  <button
                    type="button"
                    onClick={() => setSelectedImageModal(null)}
                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center p-2 min-h-[300px]">
                {selectedImageModal.toLowerCase().endsWith('.pdf') ? (
                  <iframe
                    src={selectedImageModal}
                    className="w-full h-[65vh] rounded-lg border-0 bg-white"
                  />
                ) : (
                  <img
                    src={selectedImageModal}
                    alt="Prescription Full Preview"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        "https://placehold.co/600x800/e2e8f0/1F5C52?text=Prescription+Document";
                    }}
                    className="max-h-[70vh] w-auto object-contain rounded-lg shadow-xs"
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
