'use client';

import React, { useState } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { ExportFormat } from '@/lib/exportUtils';

interface ExportButtonsProps {
  onExport: (format: ExportFormat) => void | Promise<void>;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable Excel (.xlsx) and CSV (.csv) download button pair for admin views.
 */
export default function ExportButtons({
  onExport,
  disabled = false,
  compact = false,
  className = '',
}: ExportButtonsProps) {
  const [loadingFormat, setLoadingFormat] = useState<ExportFormat | null>(null);

  const handleClick = async (format: ExportFormat) => {
    if (disabled || loadingFormat) return;
    setLoadingFormat(format);
    try {
      await onExport(format);
    } finally {
      setLoadingFormat(null);
    }
  };

  const baseBtn = compact
    ? 'px-3 py-1.5 text-xs rounded-lg gap-1.5'
    : 'px-4 py-2.5 text-xs sm:text-sm rounded-xl gap-2';

  return (
    <div className={`inline-flex items-center gap-2 flex-wrap ${className}`}>
      <button
        type="button"
        disabled={disabled || loadingFormat !== null}
        onClick={() => handleClick('xlsx')}
        className={`inline-flex items-center font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-sm transition-colors ${baseBtn}`}
        title="Download Excel (.xlsx)"
      >
        {loadingFormat === 'xlsx' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <FileSpreadsheet className="w-4 h-4" />
        )}
        <span>Excel (.xlsx)</span>
      </button>

      <button
        type="button"
        disabled={disabled || loadingFormat !== null}
        onClick={() => handleClick('csv')}
        className={`inline-flex items-center font-bold bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 shadow-sm transition-colors ${baseBtn}`}
        title="Download CSV (.csv)"
      >
        {loadingFormat === 'csv' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Download className="w-4 h-4 text-brand-600" />
        )}
        <span>CSV</span>
      </button>
    </div>
  );
}
