'use client';

import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { X, Check, Search, AlertCircle, Trash2, Edit2, Plus, Loader2 } from 'lucide-react';
import Image from 'next/image';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

const CartItemEditor = ({ item, idx, onSelectProduct, onQuantityChange, onRemove }: any) => {
  const [isEditing, setIsEditing] = useState(!item.product);
  const [searchQuery, setSearchQuery] = useState(item.extractedName !== 'Manual Entry' ? item.extractedName : '');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    // Optionally auto-search if it's missing a product and has a decent query length
    if (!item.product && searchQuery.length >= 3 && searchResults.length === 0) {
      performSearch(searchQuery);
    }
  }, []);

  const performSearch = async (query: string) => {
    setIsSearching(true);
    
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    try {
      const res = await api.get(`/admin/medicines/search?q=${encodeURIComponent(query)}`, {
        signal: abortControllerRef.current.signal
      });
      if (res.data.success) {
        setSearchResults(res.data.data);
      }
    } catch (error) {
      if (axios.isCancel(error)) {
        console.log('Admin review search aborted:', query);
      } else {
        toast.error('Search failed');
      }
    } finally {
      if (!abortControllerRef.current || !abortControllerRef.current.signal.aborted) {
        setIsSearching(false);
      }
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.length < 2) return;
    performSearch(searchQuery);
  };

  return (
    <div className={`p-4 rounded-xl border ${!item.product ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
      <div className="flex justify-between items-start mb-3">
        <div>
          <span className="font-bold text-slate-800 text-sm">Requested: {item.extractedName}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setIsEditing(!isEditing)} className="text-slate-400 hover:text-brand-600">
            <Edit2 className="w-4 h-4" />
          </button>
          <button onClick={() => onRemove(idx)} className="text-slate-400 hover:text-red-500">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {item.product ? (
        <div className="bg-white p-3 rounded-lg border border-slate-100 flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-500" />
              <span className="font-semibold text-slate-700">{item.product.name}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">{item.product.genericName}</p>
          </div>
          <div className="text-right">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs text-slate-500">Qty:</span>
              <input 
                type="number" 
                min="1" 
                value={item.requestedQuantity}
                onChange={(e) => onQuantityChange(idx, parseInt(e.target.value) || 1)}
                className="w-16 p-1 text-sm border rounded text-center"
              />
            </div>
            {item.product.stock >= item.requestedQuantity ? (
              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">In Stock ({item.product.stock})</span>
            ) : (
              <span className="text-[10px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">Out of Stock ({item.product.stock})</span>
            )}
          </div>
        </div>
      ) : (
        <div className="text-sm text-amber-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> No product matched. Please select one.
        </div>
      )}

      {isEditing && (
        <div className="mt-3 p-3 bg-slate-100 rounded-lg border border-slate-200">
          <form onSubmit={handleSearch} className="flex gap-2 mb-3">
            <input 
              type="text" 
              placeholder="Search generic or brand..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 p-2 text-sm rounded border border-slate-300"
            />
            <button type="submit" className="px-3 py-2 bg-brand-600 text-white rounded hover:bg-brand-700">
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </button>
          </form>
          
          {searchResults.length > 0 && (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {searchResults.map(res => (
                <div key={res.id} className="flex justify-between items-center p-2 bg-white rounded border border-slate-200 hover:border-brand-300 cursor-pointer" onClick={() => { onSelectProduct(idx, res); setIsEditing(false); }}>
                  <div>
                    <div className="font-semibold text-sm text-slate-800">{res.name}</div>
                    <div className="text-xs text-slate-500">{res.genericName}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-brand-600">₹{formatCurrency((res.discountPrice || res.price))}</div>
                    <div className={`text-[10px] ${res.stock > 0 ? 'text-emerald-600' : 'text-red-500'}`}>Stock: {res.stock}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default function PrescriptionReviewModal({ rx, onClose, onSuccess }: { rx: any, onClose: () => void, onSuccess: () => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [processing, setProcessing] = useState(false);
  const [notes, setNotes] = useState('');

  const getSafeFileUrl = (url: any) => {
    let finalUrl = '';
    if (!url) return '';
    if (typeof url === 'string') {
      try {
        const parsed = JSON.parse(url);
        if (Array.isArray(parsed) && parsed.length > 0) finalUrl = parsed[0];
        else finalUrl = url;
      } catch(e) {
        finalUrl = url;
      }
    } else if (Array.isArray(url) && url.length > 0) {
      finalUrl = url[0];
    } else {
      finalUrl = url;
    }
    
    if (typeof finalUrl === 'string') {
      return finalUrl.replace(/^\/uploads\//, '/api/file/');
    }
    return finalUrl;
  };

  const safeFileUrl = getSafeFileUrl(rx?.fileUrl);

  // Initialize notes and optional AI matches when opening a prescription
  useEffect(() => {
    setNotes(rx?.pharmacistNotes || '');
    if (rx?.extractedMedicines) {
      const initialItems = rx.extractedMedicines.map((med: any) => {
        const product = med.matchedProduct?.product;
        return {
          id: Math.random().toString(),
          extractedName: med.medicineName,
          requestedQuantity: parseInt(med.quantity, 10) || 1,
          product: product || null,
          matchType: product ? (med.matchedProduct.matchType === 'Exact' ? 'exact' : 'alternative') : 'none',
        };
      });
      setItems(initialItems);
    } else {
      setItems([]);
    }
  }, [rx]);

  const handleSelectProduct = (index: number, product: any) => {
    const newItems = [...items];
    newItems[index].product = product;
    newItems[index].matchType = 'alternative';
    setItems(newItems);
  };

  const handleQuantityChange = (index: number, qty: number) => {
    const newItems = [...items];
    newItems[index].requestedQuantity = qty;
    setItems(newItems);
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const handleAddItem = () => {
    setItems([...items, { id: Math.random().toString(), extractedName: 'Manual Entry', requestedQuantity: 1, product: null, matchType: 'none' }]);
  };

  const handleApprove = async (withDraftCart = true) => {
    const mappedItems = withDraftCart ? items.filter((item) => item.product) : [];

    if (withDraftCart && items.length > 0 && items.some((item) => !item.product)) {
      toast.error('Remove unmapped items or click "Approve Rx Only (Skip Draft Cart)".');
      return;
    }

    setProcessing(true);
    try {
      const res = await api.post('/admin/prescriptions/approve', {
        prescriptionId: rx.id,
        userId: rx.userId || rx.user?.id,
        notes,
        items: mappedItems.map((i) => ({
          medicineId: i.product.id,
          quantity: i.requestedQuantity,
          price: i.product.discountPrice || i.product.price,
          type: i.matchType,
        })),
      });
      const data = res.data;
      if (data.success) {
        toast.success(data.message || 'Prescription approved (Review Completed)!');
        onSuccess();
      } else {
        toast.error(data.message || 'Approval failed');
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to approve prescription');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    setProcessing(true);
    try {
      const res = await api.put('/admin/prescriptions', { 
        id: rx.id, 
        status: 'Rejected', 
        pharmacistNotes: notes 
      });
      if (res.status === 200 || res.data?.success) {
        toast.success('Prescription rejected');
        onSuccess();
      }
    } catch (error) {
      toast.error('Failed to reject');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <h3 className="text-lg font-bold text-slate-800">Review Prescription #{rx.id} - {rx.user?.name}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto flex flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
          {/* Left: Image */}
          <div className="w-full lg:w-1/2 p-6 flex flex-col bg-slate-50">
            <h4 className="font-semibold text-slate-700 mb-4">Uploaded Document</h4>
            <div className="flex-1 relative w-full min-h-[400px] bg-slate-200 rounded-xl overflow-hidden border border-slate-300">
              {!safeFileUrl ? (
                <div className="flex items-center justify-center h-full text-slate-500 font-medium">No document available</div>
              ) : safeFileUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe src={safeFileUrl} className="w-full h-full" />
              ) : (
                <Image src={safeFileUrl} alt="Prescription" fill className="object-contain" unoptimized={true} />
              )}
            </div>
            <div className="mt-4">
              <label className="block text-sm font-semibold text-slate-700 mb-2">Pharmacist Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-200 focus:ring-2 focus:ring-brand-500 outline-none text-sm min-h-[100px]"
                placeholder="Add notes for the customer..."
              ></textarea>
            </div>
          </div>

          {/* Right: Optional Draft Cart Builder */}
          <div className="w-full lg:w-1/2 p-6 flex flex-col bg-white">
            <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
              <p className="font-bold">Direct Verification Supported</p>
              <p className="mt-0.5 text-teal-800">
                Customers who already built their cart or placed an order do not need a Draft Cart. You can approve this prescription directly, or optionally map medicines below if they only uploaded an Rx image.
              </p>
              {Array.isArray(rx?.orders) && rx.orders.length > 0 && (
                <p className="mt-1.5 font-bold text-teal-950">
                  Linked Order(s): {rx.orders.map((o: any) => `#OD-${o.id} (${o.status})`).join(', ')}
                </p>
              )}
            </div>

            <div className="flex justify-between items-center mb-4">
              <h4 className="font-semibold text-slate-700">Optional: Suggest Draft Cart Items</h4>
              <button onClick={handleAddItem} className="text-sm text-brand-600 font-semibold flex items-center gap-1 hover:text-brand-700">
                <Plus className="w-4 h-4" /> Add Optional Item
              </button>
            </div>

            <div className="space-y-4 flex-1 overflow-y-auto pr-2">
              {items.map((item, idx) => (
                <CartItemEditor
                  key={item.id}
                  item={item}
                  idx={idx}
                  onSelectProduct={handleSelectProduct}
                  onQuantityChange={handleQuantityChange}
                  onRemove={handleRemoveItem}
                />
              ))}
              {items.length === 0 && (
                <div className="text-center py-8 text-slate-500 text-sm border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                  No Draft Cart items needed — ready to approve prescription verification directly.
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 mt-4 flex flex-wrap gap-2.5">
              <button 
                onClick={handleReject}
                disabled={processing}
                className="flex-1 min-w-[130px] py-3 px-3 bg-red-50 text-red-600 font-semibold rounded-xl hover:bg-red-100 transition-colors text-sm"
              >
                Reject Rx
              </button>
              <button 
                onClick={() => handleApprove(false)}
                disabled={processing}
                className="flex-[1.5] min-w-[170px] py-3 px-3 bg-teal-600 text-white font-semibold rounded-xl hover:bg-teal-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
              >
                {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Approve Rx (Review Completed)
              </button>
              {items.some((i) => i.product) && (
                <button 
                  onClick={() => handleApprove(true)}
                  disabled={processing}
                  className="flex-[1.5] min-w-[170px] py-3 px-3 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
                >
                  {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Approve &amp; Send Draft Cart
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
