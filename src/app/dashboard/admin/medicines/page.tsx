'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Pill, Plus, Search, Edit2, Trash2, ShieldAlert, Download, 
  UploadCloud, CheckCircle2, Clock, Eye, EyeOff, FileText, 
  Sparkles, Filter, Image as ImageIcon, CheckSquare, Square, 
  X, Upload 
} from 'lucide-react';
import api from '@/lib/api';
import Swal from 'sweetalert2';
import Pagination from '../../../../components/admin/Pagination';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows } from '@/lib/exportUtils';

interface Medicine {
  id: number;
  name: string;
  genericName: string;
  price: number;
  discountPrice?: number;
  stock: number;
  prescriptionRequired: boolean;
  hsnCode?: string;
  images?: string | string[];
  categoryDetail?: { id?: number; name: string };
  brand?: { id?: number; name: string };
  contentStatus?: string;
  isActive?: boolean;
  createdAt?: string;
}

// Helper to safely extract the primary image URL
function getMedicineImageUrl(images: any): string | null {
  if (!images) return null;
  if (Array.isArray(images) && images.length > 0) {
    const first = images[0];
    if (typeof first === 'string' && first.trim()) return first.trim();
    if (first && typeof first === 'object' && first.url) return first.url;
  }
  if (typeof images === 'string') {
    const trimmed = images.trim();
    if (!trimmed || trimmed === '[]' || trimmed === '""' || trimmed === "''") return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const first = parsed[0];
        if (typeof first === 'string' && first.trim()) return first.trim();
        if (first && typeof first === 'object' && first.url) return first.url;
      }
      if (typeof parsed === 'string' && parsed.trim()) return parsed.trim();
    } catch {
      if (trimmed.startsWith('http') || trimmed.startsWith('/') || trimmed.startsWith('data:')) {
        return trimmed;
      }
      if (trimmed.includes(',')) {
        return trimmed.split(',')[0].trim();
      }
    }
  }
  return null;
}

// Helper to safely extract all image URLs for preview modal
function getAllMedicineImages(images: any): string[] {
  if (!images) return [];
  if (Array.isArray(images)) {
    return images.map(img => (typeof img === 'string' ? img : img?.url)).filter(Boolean);
  }
  if (typeof images === 'string') {
    const trimmed = images.trim();
    if (!trimmed || trimmed === '[]' || trimmed === '""' || trimmed === "''") return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(img => (typeof img === 'string' ? img : img?.url)).filter(Boolean);
      }
      if (typeof parsed === 'string' && parsed.trim()) return [parsed.trim()];
    } catch {
      if (trimmed.includes(',')) {
        return trimmed.split(',').map(s => s.trim()).filter(Boolean);
      }
      if (trimmed.startsWith('http') || trimmed.startsWith('/') || trimmed.startsWith('data:')) {
        return [trimmed];
      }
    }
  }
  return [];
}

export default function AdminMedicinesPage() {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [importStatusMode, setImportStatusMode] = useState<'Approved' | 'Draft'>('Approved');
  
  // Selection and Bulk Actions
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Image Preview & Quick Upload Modals
  const [previewMedicine, setPreviewMedicine] = useState<Medicine | null>(null);
  const [selectedPreviewImg, setSelectedPreviewImg] = useState<string>('');
  const [uploadMedicine, setUploadMedicine] = useState<Medicine | null>(null);
  const [uploadingQuickImage, setUploadingQuickImage] = useState(false);
  const [quickImageUrl, setQuickImageUrl] = useState('');

  // Filtering & Sorting States
  const [statusFilter, setStatusFilter] = useState<'all' | 'Approved' | 'Draft' | 'Under Review' | 'Active' | 'Inactive' | 'LowStock'>('all');
  const [imageFilter, setImageFilter] = useState<'all' | 'with_image' | 'no_image'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [categories, setCategories] = useState<{ id: number; name: string; slug: string }[]>([]);
  const [sortBy, setSortBy] = useState<string>('newest');
  
  const itemsPerPage = 10;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sf = new URLSearchParams(window.location.search).get('stockFilter');
      if (sf === 'low_or_out' || sf === 'out_of_stock') {
        setStatusFilter('LowStock');
        setSortBy('stockAsc');
      }
    }
    loadMedicines();
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const res = await api.get('/medicines/categories');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setCategories(res.data.data);
      }
    } catch (e) {}
  };

  const loadMedicines = async () => {
    setLoading(true);
    try {
      const res = await api.get('/medicines?limit=10000&sortBy=newest&isActive=all');
      if (res.data?.success) {
        setMedicines(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load medicines', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    const result = await Swal.fire({
      title: 'Are you sure?',
      text: `Are you sure you want to delete ${name}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete it!'
    });
    if (!result.isConfirmed) return;
    try {
      await api.delete(`/medicines/${id}`);
      setMedicines(prev => prev.filter(m => m.id !== id));
      setSelectedIds(prev => prev.filter(selId => selId !== id));
      Swal.fire({
        title: 'Deleted',
        text: 'Medicine removed successfully',
        icon: 'success',
        toast: true,
        position: 'bottom-end',
        showConfirmButton: false,
        timer: 3000
      });
    } catch (err) {
      console.error('Failed to delete medicine', err);
      alert('Failed to delete medicine. Please try again.');
    }
  };

  const handleOpenPreview = (med: Medicine) => {
    setPreviewMedicine(med);
    const first = getMedicineImageUrl(med.images);
    setSelectedPreviewImg(first || '');
  };

  // Bulk Selection Handlers
  const toggleSelectRow = (id: number) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const toggleSelectCurrentPage = () => {
    if (isAllCurrentPageSelected) {
      setSelectedIds(prev => prev.filter(id => !currentPageIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...currentPageIds])));
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(filteredMedicines.map(m => m.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;

    const result = await Swal.fire({
      title: `Delete ${selectedIds.length} Selected Medicine${selectedIds.length === 1 ? '' : 's'}?`,
      text: `Are you sure you want to delete ${selectedIds.length} selected medicine(s)? This action cannot be undone.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: `Yes, Delete (${selectedIds.length})!`,
      cancelButtonText: 'Cancel'
    });

    if (!result.isConfirmed) return;

    setBulkDeleting(true);
    try {
      const res = await api.post('/medicines/bulk-delete', { ids: selectedIds });
      if (res.data?.success) {
        const deletedIdsSet = new Set(selectedIds);
        setMedicines(prev => prev.filter(m => !deletedIdsSet.has(m.id)));
        setSelectedIds([]);
        Swal.fire({
          title: 'Deleted!',
          text: res.data.message || `${selectedIds.length} medicines deleted successfully.`,
          icon: 'success',
          toast: true,
          position: 'bottom-end',
          showConfirmButton: false,
          timer: 3000
        });
      } else {
        Swal.fire('Error', res.data?.message || 'Failed to delete selected medicines.', 'error');
      }
    } catch (err: any) {
      console.error('Failed to bulk delete', err);
      Swal.fire('Error', err.response?.data?.message || 'Failed to delete selected medicines.', 'error');
    } finally {
      setBulkDeleting(false);
    }
  };

  // Quick Image Upload Handlers
  const handleQuickFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!uploadMedicine || !e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    const formData = new FormData();
    formData.append('file', file);

    setUploadingQuickImage(true);
    try {
      const uploadRes = await api.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (uploadRes.data?.success && uploadRes.data.fileUrl) {
        const newUrl = uploadRes.data.fileUrl;
        const existing = getAllMedicineImages(uploadMedicine.images);
        const updatedImages = [newUrl, ...existing.filter(u => u !== newUrl)];

        await api.put(`/medicines/${uploadMedicine.id}`, {
          images: JSON.stringify(updatedImages)
        });

        setMedicines(prev => prev.map(m => m.id === uploadMedicine.id ? { ...m, images: JSON.stringify(updatedImages) } : m));
        
        Swal.fire({
          title: 'Image Uploaded!',
          text: 'Medicine image updated successfully.',
          icon: 'success',
          toast: true,
          position: 'bottom-end',
          showConfirmButton: false,
          timer: 3000
        });

        setUploadMedicine(null);
      } else {
        Swal.fire('Upload Failed', uploadRes.data?.message || 'Failed to upload image.', 'error');
      }
    } catch (err: any) {
      console.error('Failed to upload image', err);
      Swal.fire('Error', err.response?.data?.message || 'Failed to upload image file.', 'error');
    } finally {
      setUploadingQuickImage(false);
      e.target.value = '';
    }
  };

  const handleSaveQuickImageUrl = async () => {
    if (!uploadMedicine || !quickImageUrl.trim()) return;
    const url = quickImageUrl.trim();

    setUploadingQuickImage(true);
    try {
      const existing = getAllMedicineImages(uploadMedicine.images);
      const updatedImages = [url, ...existing.filter(u => u !== url)];

      await api.put(`/medicines/${uploadMedicine.id}`, {
        images: JSON.stringify(updatedImages)
      });

      setMedicines(prev => prev.map(m => m.id === uploadMedicine.id ? { ...m, images: JSON.stringify(updatedImages) } : m));

      Swal.fire({
        title: 'Image Saved!',
        text: 'Medicine image URL saved successfully.',
        icon: 'success',
        toast: true,
        position: 'bottom-end',
        showConfirmButton: false,
        timer: 3000
      });

      setQuickImageUrl('');
      setUploadMedicine(null);
    } catch (err: any) {
      console.error('Failed to save image URL', err);
      Swal.fire('Error', err.response?.data?.message || 'Failed to update image URL.', 'error');
    } finally {
      setUploadingQuickImage(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];

    const formData = new FormData();
    formData.append('file', file);
    formData.append('status', importStatusMode);

    setUploadingCsv(true);
    try {
      const res = await api.post('/medicines/upload-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data?.success) {
        Swal.fire({
          title: 'Catalog Refresh Successful!',
          html: `<div class="text-left text-sm space-y-1">
                   <p class="text-emerald-700 font-semibold">${res.data.message}</p>
                   <p class="text-slate-600 mt-2 text-xs">Import Mode: <b>${importStatusMode === 'Approved' ? 'Live & Published (Approved)' : 'Draft (Needs Review)'}</b></p>
                   <p class="text-slate-500 text-xs mt-1">Your newly added medicines are now displayed at the top of the list.</p>
                 </div>`,
          icon: 'success'
        });
        setIsCsvModalOpen(false);
        setSortBy('newest');
        setCurrentPage(1);
        setStatusFilter('all');
        setSelectedIds([]);
        await loadMedicines();
      }
    } catch (err: any) {
      console.error('Failed to upload CSV', err);
      Swal.fire('Import Failed', err.response?.data?.message || 'Failed to process catalog file.', 'error');
    } finally {
      setUploadingCsv(false);
      e.target.value = '';
    }
  };

  const handleStatusChange = async (id: number, newStatus: string) => {
    try {
      const res = await api.put(`/medicines/${id}`, { contentStatus: newStatus });
      if (res.data?.success) {
        setMedicines(medicines.map(m => m.id === id ? { ...m, contentStatus: newStatus } : m));
        Swal.fire({
          title: 'Status Updated',
          text: `Medicine status changed to ${newStatus}`,
          icon: 'success',
          toast: true,
          position: 'bottom-end',
          showConfirmButton: false,
          timer: 3000
        });
      }
    } catch (err) {
      console.error('Failed to update status', err);
      Swal.fire('Error', 'Failed to update status', 'error');
    }
  };

  const handleIsActiveChange = async (id: number, isActive: boolean) => {
    try {
      const res = await api.put(`/medicines/${id}`, { isActive });
      if (res.data?.success) {
        setMedicines(medicines.map(m => m.id === id ? { ...m, isActive } : m));
        Swal.fire({
          title: 'Visibility Updated',
          text: `Medicine is now ${isActive ? 'Active' : 'Inactive'}`,
          icon: 'success',
          toast: true,
          position: 'bottom-end',
          showConfirmButton: false,
          timer: 3000
        });
      }
    } catch (err) {
      console.error('Failed to update visibility', err);
      Swal.fire('Error', 'Failed to update visibility', 'error');
    }
  };

  const handleBulkActiveState = async (makeActive: boolean) => {
    const result = await Swal.fire({
      title: 'Are you sure?',
      text: `Are you sure you want to make ALL filtered medicines ${makeActive ? 'Active' : 'Inactive'}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: `Yes, make ${makeActive ? 'Active' : 'Inactive'}!`
    });
    if (!result.isConfirmed) return;
    try {
      setLoading(true);
      const ids = filteredMedicines.map(m => m.id);
      const res = await api.post('/medicines/bulk-update', { ids, updates: { isActive: makeActive } });
      if (res.data?.success) {
        setMedicines(medicines.map(m => ids.includes(m.id) ? { ...m, isActive: makeActive } : m));
        Swal.fire('Success', `Successfully updated medicines to ${makeActive ? 'Active' : 'Inactive'}.`, 'success');
      } else {
        Swal.fire('Error', 'Failed to update medicines.', 'error');
      }
    } catch (err) {
      console.error('Failed to bulk update', err);
      Swal.fire('Error', 'Failed to bulk update medicines.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleApproveAllDrafts = async () => {
    const draftIds = medicines.filter(m => m.contentStatus === 'Draft').map(m => m.id);
    if (draftIds.length === 0) {
      Swal.fire('No Drafts', 'There are no medicines in Draft status to approve.', 'info');
      return;
    }

    const result = await Swal.fire({
      title: `Publish ${draftIds.length} Draft Medicines?`,
      text: `This will mark all ${draftIds.length} draft medicines as "Approved" and "Active", making them immediately live on the storefront and mobile app.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#10B981',
      cancelButtonColor: '#6B7280',
      confirmButtonText: 'Yes, Publish All!'
    });

    if (!result.isConfirmed) return;

    try {
      setLoading(true);
      const res = await api.post('/medicines/bulk-update', {
        ids: draftIds,
        updates: { contentStatus: 'Approved', isActive: true }
      });
      if (res.data?.success) {
        setMedicines(prev => prev.map(m => draftIds.includes(m.id) ? { ...m, contentStatus: 'Approved', isActive: true } : m));
        Swal.fire('Published!', `Successfully published ${draftIds.length} medicines to live catalog.`, 'success');
      } else {
        Swal.fire('Error', res.data?.message || 'Failed to update medicines', 'error');
      }
    } catch (err: any) {
      console.error('Failed to approve drafts', err);
      Swal.fire('Error', err.response?.data?.message || 'Failed to approve drafts', 'error');
    } finally {
      setLoading(false);
    }
  };

  const [exporting, setExporting] = useState(false);

  const handleExportCatalog = async (format: ExportFormat = 'csv') => {
    if (filteredMedicines.length === 0) {
      alert('No data to export.');
      return;
    }

    setExporting(true);
    try {
      const res = await api.get('/medicines?limit=50000&includeSections=true&isActive=all');
      const allExportData = res.data?.data || [];

      let finalExportData = allExportData;
      if (search && search.trim().length > 0) {
        const exportIds = new Set(filteredMedicines.map(m => m.id));
        finalExportData = allExportData.filter((m: any) => exportIds.has(m.id));
      }

      const sectionTitles = new Set<string>();
      finalExportData.forEach((m: any) => {
        if (m.sections && Array.isArray(m.sections)) {
          m.sections.forEach((s: any) => sectionTitles.add(s.title));
        }
      });
      const sectionHeaders = Array.from(sectionTitles);

      const rows = finalExportData.map((m: any) => {
        const record: Record<string, any> = {
          'ID': m.id,
          'Name': m.name || '',
          'Generic Name': m.genericName || '',
          'Manufacturer': m.manufacturer || '',
          'Brand': m.brand?.name || '',
          'Category': m.categoryDetail?.name || '',
          'Price': m.price,
          'Discount Price': m.discountPrice || '',
          'Stock': m.stock,
          'HSN Code': m.hsnCode || '',
          'Prescription Required': m.prescriptionRequired ? 'Yes' : 'No',
          'Status': m.contentStatus || 'Draft',
          'Is Active': m.isActive !== false ? 'Active' : 'Inactive',
        };

        sectionHeaders.forEach(title => {
          const sec = m.sections?.find((s: any) => s.title === title);
          record[`Section: ${title}`] = sec ? sec.content : '';
        });

        return record;
      });

      exportRows(rows, 'medicines_export', format, 'Medicines Catalog');
    } catch (error) {
      console.error('Failed to export catalog', error);
      alert('Failed to export catalog. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAll = async () => {
    const result = await Swal.fire({
      title: 'Are you sure?',
      text: 'Are you absolutely sure you want to delete ALL medicines in the database? This action cannot be undone.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete all!'
    });
    if (!result.isConfirmed) return;
    try {
      setLoading(true);
      const res = await api.delete('/medicines');
      if (res.data?.success) {
        setMedicines([]);
        setSelectedIds([]);
        Swal.fire('Deleted!', 'All medicines deleted successfully.', 'success');
      } else {
        alert(res.data?.message || 'Failed to delete all medicines.');
      }
    } catch (err: any) {
      console.error('Failed to delete all medicines', err);
      alert(err.response?.data?.message || 'Failed to delete all medicines. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Filter & Sort calculation
  const counts = {
    total: medicines.length,
    approved: medicines.filter(m => m.contentStatus === 'Approved').length,
    drafts: medicines.filter(m => m.contentStatus === 'Draft').length,
    active: medicines.filter(m => m.isActive !== false).length,
    inactive: medicines.filter(m => m.isActive === false).length,
    withImages: medicines.filter(m => !!getMedicineImageUrl(m.images)).length,
    withoutImages: medicines.filter(m => !getMedicineImageUrl(m.images)).length,
    lowStock: medicines.filter(m => Number(m.stock ?? 0) <= 10).length,
  };

  const filteredMedicines = medicines
    .filter(m => {
      // 1. Search filter
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesName = (m.name || '').toLowerCase().includes(q);
        const matchesGeneric = (m.genericName || '').toLowerCase().includes(q);
        const matchesBrand = (m.brand?.name || '').toLowerCase().includes(q);
        const matchesCategory = (m.categoryDetail?.name || '').toLowerCase().includes(q);
        if (!matchesName && !matchesGeneric && !matchesBrand && !matchesCategory) return false;
      }

      // 2. Status Quick Tabs Filter
      if (statusFilter === 'Approved' && m.contentStatus !== 'Approved') return false;
      if (statusFilter === 'Draft' && m.contentStatus !== 'Draft') return false;
      if (statusFilter === 'Under Review' && m.contentStatus !== 'Under Review') return false;
      if (statusFilter === 'Active' && m.isActive === false) return false;
      if (statusFilter === 'Inactive' && m.isActive !== false) return false;
      if (statusFilter === 'LowStock' && Number(m.stock ?? 0) > 10) return false;

      // 3. Image Status Filter
      if (imageFilter === 'with_image' && !getMedicineImageUrl(m.images)) return false;
      if (imageFilter === 'no_image' && getMedicineImageUrl(m.images)) return false;

      // 4. Category Filter
      if (selectedCategory !== 'all' && m.categoryDetail?.name !== selectedCategory) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'newest') return b.id - a.id;
      if (sortBy === 'oldest') return a.id - b.id;
      if (sortBy === 'nameAsc') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'nameDesc') return (b.name || '').localeCompare(a.name || '');
      if (sortBy === 'priceAsc') return Number(a.price || 0) - Number(b.price || 0);
      if (sortBy === 'priceDesc') return Number(b.price || 0) - Number(a.price || 0);
      if (sortBy === 'stockAsc') return (a.stock || 0) - (b.stock || 0);
      return b.id - a.id;
    });

  // Current page medicines
  const currentPageMedicines = filteredMedicines.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const currentPageIds = currentPageMedicines.map(m => m.id);
  const isAllCurrentPageSelected = currentPageIds.length > 0 && currentPageIds.every(id => selectedIds.includes(id));
  const isSomeCurrentPageSelected = currentPageIds.some(id => selectedIds.includes(id));

  return (
    <div className="p-4 md:p-8 space-y-6">
      {/* Header and Main Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2">
            <Pill className="w-8 h-8 text-brand-600" /> Medicines Catalog
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Manage your pharmaceuticals, pricing, inventory stock, images, and bulk imports.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {counts.drafts > 0 && (
            <button
              onClick={handleApproveAllDrafts}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm"
              title="Publish all newly imported draft medicines"
            >
              <CheckCircle2 className="w-4 h-4" />
              Publish All Drafts ({counts.drafts})
            </button>
          )}

          {/* Template Download Links */}
          <div className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200">
            <a
              href="/dosebox_catalog_template.xlsx"
              download="dosebox_catalog_template.xlsx"
              className="px-2.5 py-1.5 text-slate-700 hover:text-emerald-700 hover:bg-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
              title="Download Ready-to-use Excel Template"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              Template (.xlsx)
            </a>
            <a
              href="/dosebox_catalog_template.csv"
              download="dosebox_catalog_template.csv"
              className="px-2.5 py-1.5 text-slate-700 hover:text-blue-700 hover:bg-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
              title="Download Ready-to-use CSV Template"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              Template (.csv)
            </a>
          </div>

          <button
            onClick={() => setIsCsvModalOpen(true)}
            className="bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm border border-brand-200"
          >
            <UploadCloud className="w-4 h-4 text-brand-600" />
            Bulk Import (CSV / Excel)
          </button>

          <ExportButtons
            compact
            disabled={exporting || filteredMedicines.length === 0}
            onExport={handleExportCatalog}
          />

          <button
            type="button"
            onClick={async () => {
              try {
                const token = localStorage.getItem('token');
                const res = await fetch('/api/admin/stocks/export?format=xlsx&scope=restock', {
                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                });
                if (!res.ok) throw new Error('Download failed');
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `dosebox_what_to_stock_up_${new Date().toISOString().split('T')[0]}.xlsx`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch {
                Swal.fire('Export Failed', 'Could not download Stock Replenishment sheet.', 'error');
              }
            }}
            className="bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold py-2 px-3.5 rounded-xl transition-all shadow-sm flex items-center gap-1.5 text-xs border border-amber-200"
            title="Download Excel list of out-of-stock & low-stock medicines to restock"
          >
            <Download className="w-3.5 h-3.5 text-amber-700" />
            Stock-Up Sheet (.xlsx)
          </button>

          <Link
            href="/dashboard/admin/medicines/new"
            className="bg-brand-600 hover:bg-brand-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4" /> Add Medicine
          </Link>
        </div>
      </div>

      {/* Quick Status Filter Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
        <button
          onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'all'
              ? 'bg-slate-900 border-slate-900 text-white shadow-md'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80">All Medicines</div>
          <div className="text-xl font-extrabold mt-0.5">{counts.total}</div>
        </button>

        <button
          onClick={() => { setStatusFilter('Approved'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'Approved'
              ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
              : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-200'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span> Live / Approved
          </div>
          <div className="text-xl font-extrabold mt-0.5">{counts.approved}</div>
        </button>

        <button
          onClick={() => { setStatusFilter('Draft'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'Draft'
              ? 'bg-amber-600 border-amber-600 text-white shadow-md'
              : 'bg-white border-slate-200 text-slate-700 hover:border-amber-200'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span> Drafts (Unpublished)
          </div>
          <div className="text-xl font-extrabold mt-0.5">{counts.drafts}</div>
        </button>

        <button
          onClick={() => { setStatusFilter('Active'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'Active'
              ? 'bg-blue-600 border-blue-600 text-white shadow-md'
              : 'bg-white border-slate-200 text-slate-700 hover:border-blue-200'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" /> Visible (Active)
          </div>
          <div className="text-xl font-extrabold mt-0.5">{counts.active}</div>
        </button>

        <button
          onClick={() => { setStatusFilter('Inactive'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'Inactive'
              ? 'bg-rose-600 border-rose-600 text-white shadow-md'
              : 'bg-white border-slate-200 text-slate-700 hover:border-rose-200'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80 flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5" /> Hidden (Inactive)
          </div>
          <div className="text-xl font-extrabold mt-0.5">{counts.inactive}</div>
        </button>

        <button
          onClick={() => { setStatusFilter('LowStock'); setSortBy('stockAsc'); setCurrentPage(1); }}
          className={`p-3.5 rounded-2xl border text-left transition-all ${
            statusFilter === 'LowStock'
              ? 'bg-orange-600 border-orange-600 text-white shadow-md'
              : 'bg-white border-orange-200 text-orange-800 hover:border-orange-300'
          }`}
        >
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-orange-400"></span> Out / Nearing Outage
          </div>
          <div className="text-xl font-extrabold mt-0.5">{counts.lowStock}</div>
        </button>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 shadow-sm overflow-hidden">
        
        {/* Filters and Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, generic composition, brand, or category..."
              value={search}
              onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 transition-colors text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Image Status Filter */}
            <select
              value={imageFilter}
              onChange={e => { setImageFilter(e.target.value as any); setCurrentPage(1); }}
              className="bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl px-3 py-2.5 focus:outline-none focus:border-brand-500 cursor-pointer"
              title="Filter by image availability"
            >
              <option value="all">Images: All ({counts.total})</option>
              <option value="with_image">Has Image ({counts.withImages})</option>
              <option value="no_image">Missing Image ({counts.withoutImages})</option>
            </select>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={e => { setSelectedCategory(e.target.value); setCurrentPage(1); }}
              className="bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl px-3 py-2.5 focus:outline-none focus:border-brand-500 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map(c => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>

            {/* Sort Selector */}
            <select
              value={sortBy}
              onChange={e => { setSortBy(e.target.value); setCurrentPage(1); }}
              className="bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl px-3 py-2.5 focus:outline-none focus:border-brand-500 cursor-pointer"
            >
              <option value="newest">Sort: Newest Added First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="nameAsc">Sort: Name (A - Z)</option>
              <option value="nameDesc">Sort: Name (Z - A)</option>
              <option value="priceDesc">Sort: Price (High to Low)</option>
              <option value="priceAsc">Sort: Price (Low to High)</option>
              <option value="stockAsc">Sort: Low Stock First</option>
            </select>

            {/* Bulk Visibility Actions */}
            <button
              onClick={() => handleBulkActiveState(true)}
              className="bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold px-3 py-2.5 rounded-xl text-xs transition-colors"
              title="Activate all currently filtered medicines"
            >
              Active All
            </button>
            <button
              onClick={() => handleBulkActiveState(false)}
              className="bg-orange-50 hover:bg-orange-100 text-orange-700 font-bold px-3 py-2.5 rounded-xl text-xs transition-colors"
              title="Deactivate all currently filtered medicines"
            >
              Inactive All
            </button>

            {/* Bulk Delete Selected Button */}
            {selectedIds.length > 0 ? (
              <button
                onClick={handleDeleteSelected}
                disabled={bulkDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                title={`Delete ${selectedIds.length} selected medicines`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedIds.length})
              </button>
            ) : (
              <button
                onClick={handleDeleteAll}
                className="p-2.5 text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                title="Delete all medicines in database"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Floating Bulk Selection Action Banner */}
        {selectedIds.length > 0 && (
          <div className="mb-4 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-200 border border-slate-800">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-teal-500 text-white font-bold text-xs shadow-sm">
                {selectedIds.length}
              </span>
              <span className="text-sm font-semibold text-slate-200">
                <b>{selectedIds.length}</b> medicine{selectedIds.length === 1 ? '' : 's'} selected
              </span>
              
              <div className="hidden sm:flex items-center gap-2 ml-2 border-l border-slate-700 pl-3">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="text-xs text-teal-300 hover:text-teal-200 underline font-medium cursor-pointer"
                >
                  Select all {filteredMedicines.length} filtered
                </button>
                <span className="text-slate-600">•</span>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="text-xs text-slate-400 hover:text-white font-medium cursor-pointer"
                >
                  Deselect all
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={bulkDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {bulkDeleting ? (
                  <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"></div>
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Delete Selected ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="sm:hidden text-xs text-slate-400 hover:text-white px-2 py-1"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Results Info */}
        <div className="flex items-center justify-between text-xs text-slate-500 mb-3 px-1">
          <div>
            Showing <b>{filteredMedicines.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0}</b> to{' '}
            <b>{Math.min(currentPage * itemsPerPage, filteredMedicines.length)}</b> of <b>{filteredMedicines.length}</b> medicines
            {statusFilter !== 'all' && <span className="ml-1 text-brand-600 font-semibold">(Status: {statusFilter})</span>}
            {imageFilter !== 'all' && <span className="ml-1 text-teal-600 font-semibold">({imageFilter === 'with_image' ? 'Has Image' : 'No Image'})</span>}
          </div>
          <div>Page {currentPage} of {Math.max(1, Math.ceil(filteredMedicines.length / itemsPerPage))}</div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-slate-500 font-semibold animate-pulse">
            <Pill className="w-8 h-8 mx-auto text-slate-400 mb-2 animate-bounce" />
            Loading catalog...
          </div>
        ) : filteredMedicines.length === 0 ? (
          <div className="py-16 text-center text-slate-500 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 my-4">
            <Pill className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="font-bold text-slate-700 text-base">No medicines found</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {search || statusFilter !== 'all' || selectedCategory !== 'all' || imageFilter !== 'all'
                ? 'Try clearing your search query or reset the status and image filters.'
                : 'Your catalog is empty. Click "Bulk Import (CSV / Excel)" above to import your medications.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {(search || statusFilter !== 'all' || selectedCategory !== 'all' || imageFilter !== 'all') && (
                <button
                  onClick={() => { setSearch(''); setStatusFilter('all'); setSelectedCategory('all'); setImageFilter('all'); }}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50 shadow-sm"
                >
                  Clear Filters
                </button>
              )}
              <button
                onClick={() => setIsCsvModalOpen(true)}
                className="px-4 py-2 bg-brand-600 text-white rounded-xl text-xs font-bold hover:bg-brand-700 shadow-sm"
              >
                Bulk Import Medicines
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
            <table className="w-full text-left border-collapse min-w-[950px]">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/60">
                  {/* Select All Checkbox Header */}
                  <th className="py-3 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      ref={el => {
                        if (el) el.indeterminate = isSomeCurrentPageSelected && !isAllCurrentPageSelected;
                      }}
                      onChange={toggleSelectCurrentPage}
                      className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer accent-teal-600"
                      title="Select all on this page"
                    />
                  </th>
                  {/* Image Column Header */}
                  <th className="py-3 px-3 w-16 text-center whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5" />
                      Image
                    </span>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Medicine &amp; Generic Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category / Brand</th>
                  <th className="py-3 px-4 whitespace-nowrap">Price (MRP / Offer)</th>
                  <th className="py-3 px-4 whitespace-nowrap">Stock</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status &amp; Visibility</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-slate-100">
                {currentPageMedicines.map((med) => {
                  const isSelected = selectedIds.includes(med.id);
                  const firstImg = getMedicineImageUrl(med.images);
                  const allImgs = getAllMedicineImages(med.images);

                  return (
                    <tr 
                      key={med.id} 
                      className={`transition-colors ${
                        isSelected ? 'bg-teal-50/50 hover:bg-teal-50/80' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Row Checkbox */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(med.id)}
                          className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer accent-teal-600"
                        />
                      </td>

                      {/* Image Thumbnail / Quick Upload */}
                      <td className="py-3 px-3 text-center">
                        {firstImg ? (
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(med)}
                            className="relative group w-12 h-12 mx-auto rounded-xl border border-slate-200 bg-white p-1 hover:border-brand-500 hover:shadow-md transition-all flex items-center justify-center overflow-hidden cursor-pointer"
                            title="Click to view full image"
                          >
                            <img
                              src={firstImg}
                              alt={med.name}
                              className="w-full h-full object-contain mix-blend-multiply group-hover:scale-110 transition-transform"
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none';
                              }}
                            />
                            <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl">
                              <Eye className="w-4 h-4 text-white drop-shadow" />
                            </div>
                            {allImgs.length > 1 && (
                              <span className="absolute bottom-0 right-0 bg-slate-900 text-[9px] font-extrabold text-white px-1 rounded-tl-md">
                                +{allImgs.length}
                              </span>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setUploadMedicine(med)}
                            className="w-12 h-12 mx-auto rounded-xl border border-dashed border-slate-200 bg-slate-50/80 hover:bg-teal-50/50 hover:border-teal-300 flex flex-col items-center justify-center text-slate-400 hover:text-teal-600 transition-all group cursor-pointer"
                            title="No image uploaded. Click to upload."
                          >
                            <ImageIcon className="w-4 h-4 group-hover:scale-110 transition-transform" />
                            <span className="text-[9px] font-bold text-slate-400 group-hover:text-teal-600 mt-0.5">+Img</span>
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-xs font-mono text-slate-400 font-bold">
                        #{med.id}
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-bold text-slate-900 line-clamp-1">{med.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">{med.genericName}</div>
                        {med.prescriptionRequired && (
                          <div className="inline-flex items-center gap-1 bg-rose-50 text-rose-600 text-[10px] font-bold px-1.5 py-0.5 rounded mt-1">
                            <ShieldAlert className="w-3 h-3" /> Rx Required
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800 text-xs">
                          {med.categoryDetail?.name || 'General'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {med.brand?.name || '-'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-extrabold text-slate-900">
                          ₹{med.discountPrice ? med.discountPrice : med.price}
                        </div>
                        {med.discountPrice && med.discountPrice < med.price && (
                          <div className="text-[11px] text-slate-400 line-through">
                            MRP ₹{med.price}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          med.stock > 20 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {med.stock} units
                        </span>
                      </td>

                      <td className="py-3.5 px-4 w-44">
                        <div className="space-y-1.5">
                          <select 
                            value={med.contentStatus || 'Draft'}
                            onChange={(e) => handleStatusChange(med.id, e.target.value)}
                            className={`text-xs font-bold px-2 py-1 rounded-lg border-none focus:ring-2 focus:ring-brand-500 cursor-pointer w-full ${
                              med.contentStatus === 'Approved' ? 'bg-emerald-100 text-emerald-800' :
                              med.contentStatus === 'Under Review' ? 'bg-amber-100 text-amber-800' :
                              med.contentStatus === 'Rejected' ? 'bg-rose-100 text-rose-800' :
                              'bg-slate-100 text-slate-800'
                            }`}
                          >
                            <option value="Approved">Approved (Live)</option>
                            <option value="Draft">Draft (Unpublished)</option>
                            <option value="Under Review">Under Review</option>
                            <option value="Rejected">Rejected</option>
                          </select>
                          
                          <select
                            value={med.isActive !== false ? 'true' : 'false'}
                            onChange={(e) => handleIsActiveChange(med.id, e.target.value === 'true')}
                            className={`text-xs font-bold px-2 py-1 rounded-lg border-none focus:ring-2 focus:ring-brand-500 cursor-pointer w-full ${
                              med.isActive !== false ? 'bg-blue-100 text-blue-800' : 'bg-orange-100 text-orange-800'
                            }`}
                          >
                            <option value="true">Active (Visible)</option>
                            <option value="false">Inactive (Hidden)</option>
                          </select>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/dashboard/admin/medicines/${med.id}`}
                            className="p-2 text-slate-500 hover:text-brand-600 hover:bg-slate-100 rounded-lg transition-colors"
                            title="Edit Medicine"
                          >
                            <Edit2 className="w-4 h-4" />
                          </Link>
                          <button
                            onClick={() => handleDelete(med.id, med.name)}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Medicine"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-6 sm:mt-8 flex justify-center">
          <Pagination 
            currentPage={currentPage}
            totalPages={Math.ceil(filteredMedicines.length / itemsPerPage)}
            totalItems={filteredMedicines.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      </div>

      {/* Image Preview Modal */}
      {previewMedicine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 flex flex-col max-h-[90vh]">
            <div className="p-5 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
              <div className="pr-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-slate-400">#{previewMedicine.id}</span>
                  <h3 className="font-extrabold text-base sm:text-lg text-slate-900 line-clamp-1">
                    {previewMedicine.name}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{previewMedicine.genericName}</p>
              </div>
              <button
                onClick={() => setPreviewMedicine(null)}
                className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center justify-center overflow-y-auto">
              <div className="w-full max-w-sm h-64 sm:h-72 bg-slate-50 rounded-2xl border border-slate-200/80 p-4 flex items-center justify-center relative shadow-inner">
                {selectedPreviewImg ? (
                  <img
                    src={selectedPreviewImg}
                    alt={previewMedicine.name}
                    className="max-h-full max-w-full object-contain mix-blend-multiply"
                  />
                ) : (
                  <div className="text-slate-400 text-xs flex flex-col items-center gap-2">
                    <ImageIcon className="w-10 h-10 text-slate-300" />
                    <span>No image available</span>
                  </div>
                )}
              </div>

              {getAllMedicineImages(previewMedicine.images).length > 1 && (
                <div className="flex items-center gap-2 mt-4 overflow-x-auto max-w-full p-1">
                  {getAllMedicineImages(previewMedicine.images).map((imgUrl, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSelectedPreviewImg(imgUrl)}
                      className={`w-14 h-14 rounded-xl border p-1 bg-white shrink-0 overflow-hidden transition-all ${
                        selectedPreviewImg === imgUrl 
                          ? 'border-brand-600 ring-2 ring-brand-500/20' 
                          : 'border-slate-200 hover:border-slate-300 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={imgUrl} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-contain mix-blend-multiply" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = previewMedicine;
                  setPreviewMedicine(null);
                  setUploadMedicine(target);
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                Upload / Change Image
              </button>

              <div className="flex items-center gap-2">
                <Link
                  href={`/dashboard/admin/medicines/${previewMedicine.id}`}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit Medicine
                </Link>
                <button
                  onClick={() => setPreviewMedicine(null)}
                  className="px-4 py-2 text-slate-600 font-bold hover:bg-slate-200/70 rounded-xl text-xs transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Image Upload Modal */}
      {uploadMedicine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-100">
            <div className="p-5 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-brand-600" />
                  Update Medicine Image
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-medium line-clamp-1">{uploadMedicine.name}</p>
              </div>
              <button
                onClick={() => setUploadMedicine(null)}
                className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Option A: File Upload */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Upload Image File (PNG, JPG, WEBP)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleQuickFileUpload}
                  disabled={uploadingQuickImage}
                  className="file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100 w-full border border-slate-200 rounded-xl p-2 cursor-pointer text-xs"
                />
              </div>

              <div className="flex items-center gap-3 my-2">
                <div className="flex-1 h-px bg-slate-200"></div>
                <span className="text-[11px] font-bold text-slate-400 uppercase">OR</span>
                <div className="flex-1 h-px bg-slate-200"></div>
              </div>

              {/* Option B: Image URL */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Paste Image Web URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="https://example.com/medicine.jpg"
                    value={quickImageUrl}
                    onChange={e => setQuickImageUrl(e.target.value)}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveQuickImageUrl}
                    disabled={uploadingQuickImage || !quickImageUrl.trim()}
                    className="px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    Save
                  </button>
                </div>
              </div>

              {uploadingQuickImage && (
                <div className="p-3 bg-brand-50 border border-brand-100 rounded-xl flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-xs text-brand-700 font-bold">Uploading &amp; saving image...</span>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setUploadMedicine(null)}
                disabled={uploadingQuickImage}
                className="px-4 py-2 text-slate-600 font-bold hover:bg-slate-200/70 rounded-xl text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {isCsvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-100">
            
            {/* Modal Header */}
            <div className="p-6 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900 flex items-center gap-2">
                  <UploadCloud className="w-5 h-5 text-brand-600" />
                  Bulk Catalog Import
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your master distributor list or standard inventory spreadsheet.
                </p>
              </div>
              <button 
                onClick={() => setIsCsvModalOpen(false)} 
                className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors text-lg"
              >
                &times;
              </button>
            </div>

            <div className="p-6 space-y-5">
              
              {/* Step 1: Download Template */}
              <div className="bg-emerald-50/80 border border-emerald-200/80 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-600" /> Need the exact format?
                  </div>
                  <div className="text-xs text-emerald-700">
                    Download ready-to-use sample templates with distributor column headers.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/dosebox_catalog_template.xlsx"
                    download="dosebox_catalog_template.xlsx"
                    className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all whitespace-nowrap flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
                  </a>
                  <a
                    href="/dosebox_catalog_template.csv"
                    download="dosebox_catalog_template.csv"
                    className="px-3 py-2 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-xs font-bold rounded-xl shadow-sm transition-all whitespace-nowrap flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV (.csv)
                  </a>
                </div>
              </div>

              {/* Step 2: Choose Publishing Status */}
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  Default Publishing Status for Imported Items
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label 
                    onClick={() => setImportStatusMode('Approved')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                      importStatusMode === 'Approved'
                        ? 'border-emerald-500 bg-emerald-50/40 text-emerald-900 font-bold'
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="importMode"
                      checked={importStatusMode === 'Approved'}
                      onChange={() => setImportStatusMode('Approved')}
                      className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <div className="text-xs font-bold">Publish Live Immediately</div>
                      <div className="text-[11px] opacity-75 font-normal">Active &amp; Approved (recommended)</div>
                    </div>
                  </label>

                  <label 
                    onClick={() => setImportStatusMode('Draft')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                      importStatusMode === 'Draft'
                        ? 'border-amber-500 bg-amber-50/40 text-amber-900 font-bold'
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="importMode"
                      checked={importStatusMode === 'Draft'}
                      onChange={() => setImportStatusMode('Draft')}
                      className="mt-0.5 text-amber-600 focus:ring-amber-500"
                    />
                    <div>
                      <div className="text-xs font-bold">Import as Draft</div>
                      <div className="text-[11px] opacity-75 font-normal">Review before publishing</div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Supported Columns Guide */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 text-[11px] text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800 text-xs">Recognized Column Headers:</div>
                <div className="text-slate-500">
                  <b>Distributor Format:</b> BRAND NAME, COMPOSITION/SALT NAME, MARKETED BY, MRP, DOSEBOX RATE, PACK SIZE, CATEGORY, STOCK, HSN CODE, PAP OFFER, STORAGE REQUIREMENT.
                </div>
                <div className="text-slate-400 text-[10px]">
                  * Existing medicines in the database will be updated automatically without duplicates.
                </div>
              </div>

              {/* Step 3: File Input */}
              <div className="flex flex-col gap-2 pt-1">
                <label className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                  Select CSV or Excel (.xlsx / .xls) File
                </label>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleCsvUpload}
                  disabled={uploadingCsv}
                  className="file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100 w-full border border-slate-200 rounded-2xl p-2 cursor-pointer text-xs"
                />
                {uploadingCsv && (
                  <div className="p-3 bg-brand-50 border border-brand-100 rounded-xl flex items-center gap-2.5 mt-2">
                    <div className="w-4 h-4 border-2 border-brand-300 border-t-brand-700 rounded-full animate-spin"></div>
                    <p className="text-xs text-brand-700 font-bold">Processing spreadsheet &amp; updating catalog... please wait.</p>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
                <button 
                  type="button" 
                  onClick={() => setIsCsvModalOpen(false)} 
                  disabled={uploadingCsv}
                  className="px-5 py-2.5 text-slate-600 font-bold hover:bg-slate-100 rounded-xl transition-colors text-xs"
                >
                  Close
                </button>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}
