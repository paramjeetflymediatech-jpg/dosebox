'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Wand2, Upload, Download, CheckCircle, AlertCircle, FileSpreadsheet, ArrowRight, Server, Play, StopCircle, RefreshCw } from 'lucide-react';
import api from '@/lib/api';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';

interface JobState {
  id: string;
  fileName: string;
  totalRows: number;
  processedRows: number;
  successRows: number;
  errorRows: number;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'stopped';
  startedAt: string;
  completedAt?: string;
  currentMedicine?: string;
  errors?: Array<{ index: number; name: string; error: string }>;
  successData?: any[];
}

export default function GenerateAIBulkPage() {
  const [fileData, setFileData] = useState<any[]>([]);
  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');

  const [activeJob, setActiveJob] = useState<JobState | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [recentJobs, setRecentJobs] = useState<any[]>([]);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Initial check: Fetch any currently active background job or recent jobs from server
  const fetchCurrentJobStatus = async () => {
    try {
      const res = await api.get('/admin/medicines/generate-ai-bulk');
      if (res.data?.success) {
        if (res.data.activeJob) {
          setActiveJob(res.data.activeJob);
        } else if (res.data.recentJobs && res.data.recentJobs.length > 0 && !activeJob) {
          // If no active job, show the latest completed job
          const latest = res.data.recentJobs[0];
          const fullJobRes = await api.get(`/admin/medicines/generate-ai-bulk?jobId=${latest.id}`);
          if (fullJobRes.data?.job) {
            setActiveJob(fullJobRes.data.job);
          }
        }
        if (res.data.recentJobs) {
          setRecentJobs(res.data.recentJobs);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch background job status', err);
    }
  };

  useEffect(() => {
    fetchCurrentJobStatus();
  }, []);

  // 2. Real-time background polling when a job is active
  useEffect(() => {
    if (activeJob && (activeJob.status === 'processing' || activeJob.status === 'queued')) {
      pollingRef.current = setInterval(async () => {
        try {
          const res = await api.get(`/admin/medicines/generate-ai-bulk?jobId=${activeJob.id}`);
          if (res.data?.success && res.data.job) {
            setActiveJob(res.data.job);
            if (res.data.job.status === 'completed' || res.data.job.status === 'failed' || res.data.job.status === 'stopped') {
              if (pollingRef.current) clearInterval(pollingRef.current);
            }
          }
        } catch (err) {
          console.error('Polling error:', err);
        }
      }, 2000);
    }

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [activeJob?.id, activeJob?.status]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    try {
      const isExcel = file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls');
      const isCsv = file.name.toLowerCase().endsWith('.csv');

      if (!isExcel && !isCsv) {
        Swal.fire('Error', 'Only CSV and Excel files are supported.', 'error');
        return;
      }

      const reader = new FileReader();
      reader.onload = (evt) => {
        const bstr = evt.target?.result;
        const workbook = XLSX.read(bstr, { type: 'binary' });
        const wsname = workbook.SheetNames[0];
        const ws = workbook.Sheets[wsname];

        const rawData: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        const parsedData: any[] = [];
        let currentHeaders: string[] = [];

        for (let i = 0; i < rawData.length; i++) {
          const row = rawData[i];
          const rowStr = row.map(c => String(c ?? '').toLowerCase()).join('\t');

          if (rowStr.includes('brand name') || (rowStr.includes('name') && rowStr.includes('price'))) {
            currentHeaders = row.map(h => String(h).trim());
            continue;
          }

          if (currentHeaders.length === 0 || row.every(c => !String(c).trim())) continue;

          const rowObj: any = {};
          currentHeaders.forEach((h, idx) => {
            if (h) rowObj[h] = row[idx];
          });

          parsedData.push(rowObj);
        }

        if (parsedData.length > 0) {
          setFileHeaders(currentHeaders.filter(Boolean));
          setFileData(parsedData);
          Swal.fire('File Loaded', `${parsedData.length} medicines detected. Click "Start Background Generation" to proceed!`, 'success');
        } else {
          Swal.fire('Error', 'The file appears to be empty or missing headers.', 'error');
          setFileData([]);
        }
      };
      reader.readAsBinaryString(file);
    } catch (err) {
      console.error(err);
      Swal.fire('Error', 'Failed to read file.', 'error');
    }
  };

  // 3. Start Server-Side Background Job
  const handleStartBackgroundJob = async () => {
    if (fileData.length === 0) return;

    setIsStarting(true);
    try {
      const res = await api.post('/admin/medicines/generate-ai-bulk', {
        fileName,
        rows: fileData,
        fileHeaders
      });

      if (res.data?.success) {
        Swal.fire({
          icon: 'success',
          title: 'Background Job Started! 🚀',
          html: `<p class="text-sm">The server is now generating content for <strong>${fileData.length}</strong> medicines.</p><p class="text-xs text-slate-500 mt-2">✓ You can safely close this tab or navigate anywhere. The server will continue processing in the background.</p>`,
          confirmButtonColor: '#059669'
        });

        // Set initial active job state and begin polling
        setActiveJob({
          id: res.data.jobId,
          fileName,
          totalRows: fileData.length,
          processedRows: 0,
          successRows: 0,
          errorRows: 0,
          status: 'processing',
          startedAt: new Date().toISOString()
        });
      } else {
        Swal.fire('Notice', res.data?.message || 'Could not start job.', 'info');
      }
    } catch (err: any) {
      Swal.fire('Error', err.response?.data?.message || err.message, 'error');
    } finally {
      setIsStarting(false);
    }
  };

  // 4. Stop Active Job
  const handleStopJob = async () => {
    if (!activeJob) return;

    const confirm = await Swal.fire({
      title: 'Stop Background Generation?',
      text: 'This will pause generation after the current item. Processed items are already saved.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Stop Job',
      confirmButtonColor: '#dc2626'
    });

    if (confirm.isConfirmed) {
      try {
        await api.delete(`/admin/medicines/generate-ai-bulk?jobId=${activeJob.id}`);
        setActiveJob(prev => prev ? { ...prev, status: 'stopped' } : null);
        Swal.fire('Job Stopped', 'The background generation was stopped.', 'info');
      } catch (err: any) {
        Swal.fire('Error', err.message, 'error');
      }
    }
  };

  const downloadExcel = (data: any[], filename: string) => {
    if (!data || data.length === 0) return;
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');
    XLSX.writeFile(workbook, filename);
  };

  const isRunning = activeJob?.status === 'processing' || activeJob?.status === 'queued';
  const isFinished = activeJob?.status === 'completed' || activeJob?.status === 'stopped' || activeJob?.status === 'failed';
  const progressPercent = activeJob && activeJob.totalRows > 0
    ? Math.round((activeJob.processedRows / activeJob.totalRows) * 100)
    : 0;

  return (
    <div className="p-4 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2">
            <Wand2 className="w-8 h-8 text-brand-600" /> Generate AI (Bulk)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Server-side asynchronous AI generation for medicine descriptions, safety tips, and FAQs.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchCurrentJobStatus}
            title="Refresh Server Job Status"
            className="p-2.5 bg-white border border-slate-200 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-50 transition-all shadow-sm"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <Link
            href="/dashboard/admin/medicines"
            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm text-sm"
          >
            Go to Medicines Catalog
          </Link>
        </div>
      </div>

      {/* Background Processing Highlight Banner */}
      <div className="bg-emerald-50 border border-emerald-200/80 rounded-2xl p-4 sm:p-5 flex items-start gap-3">
        <Server className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
        <div className="text-sm">
          <p className="font-bold text-emerald-950">Runs in Background on the Server</p>
          <p className="text-emerald-800 text-xs sm:text-sm mt-0.5">
            Once started, this job runs directly on the server. <strong>You can safely close this browser tab, navigate to other pages, or shut down your laptop.</strong> The server will continue generating content and auto-saving medicines to your catalog.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Upload & Actions */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-lg mb-4 flex items-center gap-2">
              <Upload className="w-5 h-5 text-indigo-500" /> Step 1: Upload File
            </h3>
            
            <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl text-sm text-blue-800 mb-4">
              <p className="font-bold mb-1">Required Columns:</p>
              <ul className="list-disc pl-4 text-xs space-y-1">
                <li>BRAND NAME (or name)</li>
                <li>COMPOSITION/SALT NAME (or genericName)</li>
              </ul>
            </div>

            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              disabled={isRunning}
              className="file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 w-full border border-slate-200 rounded-xl p-2 cursor-pointer disabled:opacity-50"
            />
            
            {fileName && (
              <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm">
                <span className="font-semibold text-slate-700">Selected: </span> 
                <span className="text-slate-600">{fileName}</span>
                <span className="block text-xs text-slate-500 mt-1">({fileData.length} rows ready)</span>
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-lg mb-4 flex items-center gap-2">
              <Wand2 className="w-5 h-5 text-brand-500" /> Step 2: Start Generation
            </h3>
            
            {!isRunning ? (
              <button
                onClick={handleStartBackgroundJob}
                disabled={isStarting || fileData.length === 0}
                className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isStarting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                    Starting Background Job...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" /> Start Background AI Generation
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-4">
                <button
                  onClick={handleStopJob}
                  className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
                >
                  <StopCircle className="w-4 h-4" /> Stop Running Job
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Server Progress & Results */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm min-h-[420px] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-500" /> Server Job Status
                </h3>
                {isRunning && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 animate-pulse">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Running in Background
                  </span>
                )}
                {activeJob?.status === 'completed' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle className="w-3.5 h-3.5" /> Completed
                  </span>
                )}
                {activeJob?.status === 'stopped' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                    Stopped by User
                  </span>
                )}
                {activeJob?.status === 'failed' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                    <AlertCircle className="w-3.5 h-3.5" /> Failed / Quota Limit
                  </span>
                )}
              </div>

              {!activeJob && (
                <div className="flex flex-col items-center justify-center text-slate-400 py-20 text-center">
                  <FileSpreadsheet className="w-16 h-16 mb-4 opacity-20" />
                  <p className="font-semibold text-lg text-slate-600">No Active Background Job</p>
                  <p className="text-sm mt-1 max-w-sm">
                    Upload your Excel or CSV file on the left and click start. You can close this tab anytime while it runs.
                  </p>
                </div>
              )}

              {/* Running State */}
              {isRunning && activeJob && (
                <div className="space-y-6 py-6">
                  <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                    <div className="flex justify-between items-center text-sm font-semibold text-slate-700 mb-2">
                      <span>Server Progress:</span>
                      <span className="text-brand-600 font-bold">{activeJob.processedRows} / {activeJob.totalRows} ({progressPercent}%)</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                      <div 
                        className="bg-brand-600 h-full transition-all duration-500"
                        style={{ width: `${Math.max(4, progressPercent)}%` }}
                      ></div>
                    </div>
                    {activeJob.currentMedicine && (
                      <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
                        <Wand2 className="w-3.5 h-3.5 text-brand-500 animate-spin" />
                        Currently generating: <strong className="text-slate-700">{activeJob.currentMedicine}</strong>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                      <p className="text-xs text-emerald-700 font-semibold uppercase tracking-wider">Success</p>
                      <p className="text-2xl font-extrabold text-emerald-950 mt-1">{activeJob.successRows}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-100">
                      <p className="text-xs text-rose-700 font-semibold uppercase tracking-wider">Errors / Skipped</p>
                      <p className="text-2xl font-extrabold text-rose-950 mt-1">{activeJob.errorRows}</p>
                    </div>
                  </div>

                  <div className="p-4 bg-amber-50/80 border border-amber-200/60 rounded-xl text-xs text-amber-800 space-y-1">
                    <p className="font-bold">✨ Safe to leave this page:</p>
                    <p>The server manages API limits, automatic retries, and database saving in the background. Return anytime to view or download results.</p>
                  </div>
                </div>
              )}

              {/* Completed / Stopped State */}
              {isFinished && activeJob && (
                <div className="space-y-6 py-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Success Card */}
                    <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-5 flex flex-col justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center shrink-0">
                          <CheckCircle className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-bold text-emerald-950 text-base">Successfully Generated</h4>
                          <p className="text-emerald-700 text-xs">{activeJob.successRows} medicines processed & auto-saved</p>
                        </div>
                      </div>
                      <button
                        onClick={() => downloadExcel(activeJob.successData || [], 'AI_Generated_Success.xlsx')}
                        disabled={!activeJob.successData || activeJob.successData.length === 0}
                        className="mt-4 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-xs disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Download className="w-4 h-4" /> Download Success Excel
                      </button>
                    </div>

                    {/* Error Card */}
                    <div className="bg-rose-50 border border-rose-100 rounded-2xl p-5 flex flex-col justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center shrink-0">
                          <AlertCircle className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-bold text-rose-950 text-base">Failed / Skipped</h4>
                          <p className="text-rose-700 text-xs">{activeJob.errorRows} medicines had errors</p>
                        </div>
                      </div>
                      <button
                        onClick={() => downloadExcel(activeJob.errors || [], 'AI_Generated_Errors.xlsx')}
                        disabled={!activeJob.errors || activeJob.errors.length === 0}
                        className="mt-4 w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-xs disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Download className="w-4 h-4" /> Download Error Log
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <h5 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2 mb-2">
                      <ArrowRight className="w-4 h-4 text-brand-500" /> Next Steps & Status
                    </h5>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      1. All <strong className="text-emerald-700">{activeJob.successRows} successfully generated medicines</strong> have already been automatically saved to your database and catalog.<br />
                      2. If there were errors, review the failure reasons in the table below or download the Error Log to check missing columns or composition names, and re-upload when ready.
                    </p>
                  </div>
                </div>
              )}

              {/* Detailed Live Error List on UI (Visible both during processing and on completion) */}
              {activeJob && activeJob.errors && activeJob.errors.length > 0 && (
                <div className="mt-6 bg-white border border-rose-200 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rose-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center font-bold text-sm shrink-0">
                        <AlertCircle className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-extrabold text-slate-900 text-sm">
                          Generation Errors ({activeJob.errors.length})
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          {isRunning ? 'Errors encountered so far during generation' : 'Detailed failure logs for skipped rows'}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => downloadExcel(activeJob.errors || [], 'AI_Generated_Errors.xlsx')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer self-start sm:self-auto"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Errors (.xlsx)
                    </button>
                  </div>

                  {/* Gemini API Billing / Quota Alert Banner */}
                  {activeJob.errors.some(e => e.error?.includes('prepayment credits') || e.error?.includes('402') || e.error?.includes('RESOURCE_EXHAUSTED')) && (
                    <div className="mt-3 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-bold text-rose-950">⚠️ Google Gemini API Prepayment Credits Depleted</p>
                        <p className="text-[11px] text-rose-800 mt-0.5 leading-relaxed">
                          Your Google AI Studio account has exhausted its available credits. Please recharge your project credits at <a href="https://ai.studio/projects" target="_blank" rel="noopener noreferrer" className="underline font-bold text-rose-900">Google AI Studio</a> or update your <code>GEMINI_API_KEY</code> in <code>.env</code> on the server.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Table of Failed Rows */}
                  <div className="mt-3 overflow-x-auto max-h-72 overflow-y-auto border border-slate-100 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider font-bold sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 w-16">Row #</th>
                          <th className="py-2.5 px-3 w-44 sm:w-56">Medicine Name</th>
                          <th className="py-2.5 px-3">Failure Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeJob.errors.map((errItem, idx) => (
                          <tr key={idx} className="hover:bg-rose-50/40 transition-colors">
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-400">
                              #{errItem.index}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">
                              {errItem.name}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="inline-block px-2 py-1 rounded-md bg-rose-50 text-rose-700 font-medium border border-rose-200/80 leading-relaxed text-[11px]">
                                {errItem.error}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Recent Jobs Footer */}
            {recentJobs.length > 0 && (
              <div className="border-t border-slate-100 pt-4 mt-6">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Recent Server Jobs</p>
                <div className="space-y-1.5">
                  {recentJobs.slice(0, 3).map((job: any) => (
                    <div
                      key={job.id}
                      onClick={async () => {
                        const fullJob = await api.get(`/admin/medicines/generate-ai-bulk?jobId=${job.id}`);
                        if (fullJob.data?.job) setActiveJob(fullJob.data.job);
                      }}
                      className="flex items-center justify-between text-xs p-2 rounded-lg hover:bg-slate-50 cursor-pointer text-slate-600 transition-colors"
                    >
                      <span className="font-medium text-slate-800 truncate max-w-[200px]">{job.fileName}</span>
                      <span className="text-slate-400">
                        {job.successRows}/{job.totalRows} ({job.status})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
        
      </div>
    </div>
  );
}
