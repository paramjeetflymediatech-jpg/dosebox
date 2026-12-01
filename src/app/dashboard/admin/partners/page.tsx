'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Handshake,
  Search,
  Loader2,
  Eye,
  Trash2,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  FileSearch,
  Phone,
  Mail,
  MapPin,
  Building2,
  RefreshCw,
} from 'lucide-react';
import api from '@/lib/api';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows } from '@/lib/exportUtils';
import {
  PARTNERSHIP_INTEREST_OPTIONS,
  PARTNER_APPLICATION_STATUSES,
  PartnerStatusType,
} from '@/lib/partnerConstants';
import toast from 'react-hot-toast';

interface PartnerRecord {
  id: number;
  applicationCode?: string | null;
  name: string;
  companyName?: string | null;
  phone: string;
  email: string;
  location: string;
  partnershipInterest: string;
  businessDetails: string;
  status: PartnerStatusType;
  adminNotes?: string | null;
  reviewedById?: number | null;
  reviewedAt?: string | null;
  createdAt: string;
  reviewer?: {
    id: number;
    name?: string;
    email?: string;
  } | null;
}

interface PartnerStats {
  total: number;
  pending: number;
  underReview: number;
  approved: number;
  rejected: number;
}

export default function AdminPartnerApplicationsPage() {
  const [applications, setApplications] = useState<PartnerRecord[]>([]);
  const [stats, setStats] = useState<PartnerStats>({
    total: 0,
    pending: 0,
    underReview: 0,
    approved: 0,
    rejected: 0,
  });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [interestFilter, setInterestFilter] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [selectedApp, setSelectedApp] = useState<PartnerRecord | null>(null);
  const [modalStatus, setModalStatus] = useState<PartnerStatusType>('Pending');
  const [modalNotes, setModalNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (interestFilter !== 'All') params.set('interest', interestFilter);
      if (search.trim()) params.set('search', search.trim());
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await api.get(`/admin/partners?${params.toString()}`);
      if (res.data?.success) {
        setApplications(res.data.data?.applications || []);
        if (res.data.data?.stats) {
          setStats(res.data.data.stats);
        }
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load partner applications');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, interestFilter, search, startDate, endDate]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedApp) {
        setSelectedApp(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedApp]);

  const openReviewModal = (app: PartnerRecord) => {
    setSelectedApp(app);
    setModalStatus(app.status);
    setModalNotes(app.adminNotes || '');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    setIsSaving(true);
    try {
      const res = await api.patch(`/admin/partners/${selectedApp.id}`, {
        status: modalStatus,
        adminNotes: modalNotes,
      });
      if (res.data?.success) {
        toast.success('Partner application updated');
        setSelectedApp(res.data.data);
        await fetchApplications();
      } else {
        toast.error(res.data?.message || 'Could not update application');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (app: PartnerRecord) => {
    if (!confirm(`Delete partner application ${app.applicationCode || `#${app.id}`} from ${app.name}?`)) {
      return;
    }
    try {
      const res = await api.delete(`/admin/partners/${app.id}`);
      if (res.data?.success) {
        toast.success('Partner application deleted');
        if (selectedApp?.id === app.id) {
          setSelectedApp(null);
        }
        await fetchApplications();
      } else {
        toast.error(res.data?.message || 'Failed to delete application');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Error deleting application');
    }
  };

  const handleExport = (fmt: ExportFormat) => {
    if (applications.length === 0) {
      toast.error('No partner applications match the current filters.');
      return;
    }
    const rows = applications.map((a) => ({
      'Reference ID': a.applicationCode || `PTR-${1000 + a.id}`,
      'Applicant Name': a.name,
      'Company Name': a.companyName || 'Individual',
      'Contact Number': a.phone,
      Email: a.email,
      Location: a.location,
      'Partnership Interest': a.partnershipInterest,
      'Business Details': a.businessDetails,
      Status: a.status,
      'Admin Notes': a.adminNotes || '',
      'Reviewed By': a.reviewer?.name || '',
      'Submitted Date': new Date(a.createdAt).toLocaleString(),
    }));
    exportRows(rows, 'dosebox_partner_applications', fmt, 'Partner Applications');
  };

  const getStatusBadge = (status: PartnerStatusType) => {
    switch (status) {
      case 'Pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3 h-3" /> Pending
          </span>
        );
      case 'Under Review':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <FileSearch className="w-3 h-3" /> Under Review
          </span>
        );
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Approved
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3 h-3" /> Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('All');
    setInterestFilter('All');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100">
              <Handshake className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Partner Applications</h1>
              <p className="text-sm text-slate-500">
                Review incoming partnership inquiries from pharmacies, distributors, hospitals, and individuals.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={fetchApplications}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <ExportButtons onExport={handleExport} />
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Inquiries</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-2xs">
          <div className="text-xs font-bold text-amber-600 uppercase tracking-wider">Pending</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{stats.pending}</div>
        </div>
        <div className="bg-white rounded-2xl border border-blue-200/80 p-4 shadow-2xs">
          <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">Under Review</div>
          <div className="text-2xl font-extrabold text-blue-700 mt-1">{stats.underReview}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-2xs">
          <div className="text-xs font-bold text-emerald-600 uppercase tracking-wider">Approved</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.approved}</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-2xs col-span-2 sm:col-span-1">
          <div className="text-xs font-bold text-rose-600 uppercase tracking-wider">Rejected</div>
          <div className="text-2xl font-extrabold text-rose-700 mt-1">{stats.rejected}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, email, phone, location..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-brand-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-brand-500"
          >
            <option value="All">All Statuses</option>
            {PARTNER_APPLICATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={interestFilter}
            onChange={(e) => setInterestFilter(e.target.value)}
            aria-label="Filter by partnership interest"
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-brand-500"
          >
            <option value="All">All Partner Types</option>
            {PARTNERSHIP_INTEREST_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="From date"
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-brand-500"
          />

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="To date"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-brand-500"
            />
            {(search || statusFilter !== 'All' || interestFilter !== 'All' || startDate || endDate) && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Applications Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
          </div>
        ) : applications.length === 0 ? (
          <div className="text-center py-16 px-4">
            <Handshake className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">No Partner Applications Found</h3>
            <p className="text-sm text-slate-500 mt-1">
              Partner submissions from the website /partner page will appear here for team review.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Reference &amp; Date</th>
                  <th className="py-3.5 px-4">Applicant &amp; Company</th>
                  <th className="py-3.5 px-4">Contact &amp; Location</th>
                  <th className="py-3.5 px-4">Partnership Interest</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-mono text-xs font-bold text-brand-700">
                        {app.applicationCode || `PTR-${1000 + app.id}`}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {new Date(app.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-bold text-slate-900">{app.name}</div>
                      {app.companyName ? (
                        <div className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                          <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{app.companyName}</span>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 mt-0.5 italic">Individual Applicant</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top space-y-0.5 text-xs">
                      <div className="text-slate-700 font-medium flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{app.phone}</span>
                      </div>
                      <div className="text-slate-600 flex items-center gap-1">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{app.email}</span>
                      </div>
                      <div className="text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{app.location}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                        {app.partnershipInterest}
                      </span>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 max-w-xs">
                        {app.businessDetails}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      {getStatusBadge(app.status)}
                      {app.reviewer?.name && (
                        <div className="text-[11px] text-slate-400 mt-1">
                          Reviewed by {app.reviewer.name}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openReviewModal(app)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(app)}
                          aria-label={`Delete application ${app.applicationCode || app.id}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review & Status Management Modal */}
      {selectedApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="partner-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-100">
                    {selectedApp.applicationCode || `PTR-${1000 + selectedApp.id}`}
                  </span>
                  {getStatusBadge(selectedApp.status)}
                </div>
                <h2 id="partner-modal-title" className="text-xl font-extrabold text-slate-900">
                  {selectedApp.name}
                </h2>
                {selectedApp.companyName && (
                  <p className="text-sm text-slate-500">{selectedApp.companyName}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                aria-label="Close partner review dialog"
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {/* Contact & Business Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm">
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400">Contact Number</div>
                  <a href={`tel:${selectedApp.phone}`} className="font-semibold text-brand-700 hover:underline">
                    {selectedApp.phone}
                  </a>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400">Email Address</div>
                  <a href={`mailto:${selectedApp.email}`} className="font-semibold text-brand-700 hover:underline break-all">
                    {selectedApp.email}
                  </a>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400">Location</div>
                  <div className="font-semibold text-slate-800">{selectedApp.location}</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400">Partnership Interest</div>
                  <div className="font-semibold text-slate-800">{selectedApp.partnershipInterest}</div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Submitted Business &amp; Partnership Details
                </h3>
                <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {selectedApp.businessDetails}
                </div>
              </div>

              {/* Admin Review Controls */}
              <form onSubmit={handleSaveReview} className="space-y-4 border-t border-slate-100 pt-5">
                <div>
                  <label htmlFor="partner-review-status" className="block text-sm font-bold text-slate-800 mb-1.5">
                    Application Status
                  </label>
                  <select
                    id="partner-review-status"
                    value={modalStatus}
                    onChange={(e) => setModalStatus(e.target.value as PartnerStatusType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-brand-500"
                  >
                    {PARTNER_APPLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="partner-review-notes" className="block text-sm font-bold text-slate-800 mb-1.5">
                    Internal Team Notes
                  </label>
                  <textarea
                    id="partner-review-notes"
                    rows={3}
                    value={modalNotes}
                    onChange={(e) => setModalNotes(e.target.value)}
                    placeholder="Record follow-up calls, Drug License verification notes, or onboarding terms..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:border-brand-500"
                  />
                </div>

                {selectedApp.reviewedAt && (
                  <p className="text-xs text-slate-500">
                    Last updated {new Date(selectedApp.reviewedAt).toLocaleString()}
                    {selectedApp.reviewer?.name ? ` by ${selectedApp.reviewer.name}` : ''}.
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Save Review Decision</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
