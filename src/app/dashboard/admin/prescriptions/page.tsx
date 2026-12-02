'use client';

import React, { useEffect, useState } from 'react';
import { Eye, Check, X, Loader2, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import Image from 'next/image';
import api from '@/lib/api';
import PrescriptionReviewModal from '../../../../components/admin/PrescriptionReviewModal';
import Pagination from '../../../../components/admin/Pagination';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows } from '@/lib/exportUtils';

export default function AdminPrescriptionsPage() {
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRx, setSelectedRx] = useState<any>(null);
  const [notes, setNotes] = useState('');
  const [processing, setProcessing] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'pending' | 'completed'>('all');
  
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchPrescriptions();
  }, []);

  const fetchPrescriptions = async () => {
    try {
      const res = await api.get('/admin/prescriptions');
      const data = res.data;
      if (data.success) {
        setPrescriptions(data.data);
      }
    } catch (error) {
      toast.error('Failed to load prescriptions');
    } finally {
      setLoading(false);
    }
  };

  const updateStatus = async (id: number, status: string) => {
    setProcessing(true);
    try {
      const res = await api.put('/admin/prescriptions', {
        id, status, pharmacistNotes: notes
      });
      const data = res.data;
      if (data.success) {
        toast.success(`Prescription ${status}`);
        setPrescriptions(prev => prev.map(p => p.id === id ? { ...p, status, pharmacistNotes: notes } : p));
        setSelectedRx(null);
        setNotes('');
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error('Failed to update status');
    } finally {
      setProcessing(false);
    }
  };

  const isReviewCompleted = (status: string) => ['Approved', 'Rejected'].includes(status);

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'Approved': return 'bg-emerald-100 text-emerald-700';
      case 'Rejected': return 'bg-red-100 text-red-700';
      case 'Processing': return 'bg-blue-100 text-blue-700';
      case 'Manual Review':
      case 'Pending': return 'bg-amber-100 text-amber-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  const filteredPrescriptions = prescriptions.filter((rx) => {
    if (reviewFilter === 'pending') return !isReviewCompleted(rx.status);
    if (reviewFilter === 'completed') return isReviewCompleted(rx.status);
    return true;
  });

  const totalPages = Math.ceil(filteredPrescriptions.length / itemsPerPage);
  const currentItems = filteredPrescriptions.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  if (loading) {
    return <div className="flex justify-center items-center h-96"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div>;
  }

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Prescription Reviews</h1>
          <p className="text-slate-500">Review AI extractions and approve customer prescriptions.</p>
        </div>
        <ExportButtons
          disabled={prescriptions.length === 0}
          onExport={(fmt: ExportFormat) => {
            const rows = prescriptions.map((rx) => ({
              'Prescription ID': `#${rx.id}`,
              'Date': rx.createdAt ? new Date(rx.createdAt).toLocaleString('en-IN') : '',
              'Customer Name': rx.user?.name || 'Guest',
              'Customer Email': rx.user?.email || '',
              'Customer Phone': rx.user?.phone || '',
              'Status': rx.status || 'Pending',
              'AI Extracted Medicines Count': Array.isArray(rx.extractedMedicines) ? rx.extractedMedicines.length : 0,
              'Extracted Medicines': Array.isArray(rx.extractedMedicines)
                ? rx.extractedMedicines.map((m: any) => typeof m === 'string' ? m : (m.name || '')).filter(Boolean).join('; ')
                : '',
              'Pharmacist Notes': rx.pharmacistNotes || '',
            }));
            exportRows(rows, 'dosebox_prescriptions', fmt, 'Prescriptions');
          }}
        />
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { key: 'all', label: `All (${prescriptions.length})` },
          { key: 'pending', label: `Review Pending (${prescriptions.filter(r => !isReviewCompleted(r.status)).length})` },
          { key: 'completed', label: `Review Completed (${prescriptions.filter(r => isReviewCompleted(r.status)).length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => { setReviewFilter(tab.key as any); setCurrentPage(1); }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
              reviewFilter === tab.key
                ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-6 py-4 text-sm font-semibold text-slate-600">ID / Date</th>
                <th className="px-6 py-4 text-sm font-semibold text-slate-600">Customer</th>
                <th className="px-6 py-4 text-sm font-semibold text-slate-600">AI Results</th>
                <th className="px-6 py-4 text-sm font-semibold text-slate-600">Status</th>
                <th className="px-6 py-4 text-sm font-semibold text-slate-600 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentItems.map((rx) => (
                <tr key={rx.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4">
                    <div className="font-medium text-slate-800">#{rx.id}</div>
                    <div className="text-xs text-slate-500">
                      {new Date(rx.createdAt).toLocaleDateString()} at {new Date(rx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-medium text-slate-800">{rx.user?.name}</div>
                    <div className="text-sm text-slate-500">{rx.user?.email}</div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm text-slate-700">
                      {rx.extractedMedicines?.length} medicines found
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColor(rx.status)}`}>
                      {isReviewCompleted(rx.status) ? `Review Completed (${rx.status})` : `Review Pending (${rx.status || 'Pending'})`}
                    </span>
                    {Array.isArray(rx.orders) && rx.orders.length > 0 && (
                      <div className="text-[11px] text-slate-500 mt-1">
                        Orders: {rx.orders.map((o: any) => `#OD-${o.id}`).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button 
                      onClick={() => {
                        setSelectedRx(rx);
                        setNotes(rx.pharmacistNotes || '');
                      }}
                      className="inline-flex items-center justify-center p-2 text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              
              {prescriptions.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    No prescriptions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        
        <Pagination 
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={prescriptions.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* Review Modal */}
      {selectedRx && (
        <PrescriptionReviewModal 
          rx={selectedRx} 
          onClose={() => setSelectedRx(null)} 
          onSuccess={() => {
            setSelectedRx(null);
            fetchPrescriptions();
          }}
        />
      )}
    </div>
  );
}
