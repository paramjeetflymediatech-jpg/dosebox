import * as XLSX from 'xlsx';
import api from './api';
import toast from 'react-hot-toast';
import { normalizeOrderStatus, STEP_METADATA, OrderWorkflowStep } from './orderWorkflow';

export type ExportFormat = 'xlsx' | 'csv';

function todayStamp(): string {
  return new Date().toISOString().split('T')[0];
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

/**
 * Exports an array of flat row objects to Excel (.xlsx) or UTF-8 BOM CSV (.csv).
 */
export function exportRows(
  rows: Record<string, any>[],
  filenameBase: string,
  format: ExportFormat = 'xlsx',
  sheetName: string = 'Report'
): boolean {
  if (!rows || rows.length === 0) {
    toast.error('No records available to export.');
    return false;
  }

  const safeSheet = sheetName.slice(0, 31) || 'Report';
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const safeBase = `${filenameBase}_${todayStamp()}`;

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `${safeBase}.csv`);
    return true;
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);
  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${safeBase}.xlsx`);
  return true;
}

/**
 * Downloads a pre-built Excel/CSV file from a server API endpoint with auth token attached.
 */
export async function downloadServerReport(endpoint: string, fallbackFilename: string): Promise<void> {
  const response = await api.get(endpoint, { responseType: 'blob' });
  const disposition = response.headers?.['content-disposition'] as string | undefined;
  let filename = fallbackFilename;
  if (disposition) {
    const match = disposition.match(/filename="?([^"]+)"?/i);
    if (match?.[1]) filename = match[1];
  }
  triggerBlobDownload(new Blob([response.data]), filename);
}

/**
 * Maps DoseBox Order records into clean flat spreadsheet rows for client-side export.
 */
export function mapOrdersToExportRows(orders: any[]): Record<string, any>[] {
  return orders.map((order) => {
    const normStatus = normalizeOrderStatus(order.status);
    const dept =
      normStatus === 'Cancelled'
        ? 'Cancellations & Refunds'
        : STEP_METADATA[normStatus as OrderWorkflowStep]?.department || 'Operations';

    const itemsSummary = Array.isArray(order.items)
      ? order.items
          .map((i: any) => `${i.medicine?.name || `Item #${i.medicineId}`} x${i.quantity}`)
          .join('; ')
      : '';

    const addr = order.shippingAddress;
    const addressLine = addr
      ? [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ')
      : '';

    return {
      'Order ID': `OD-${order.id}`,
      'Order Date': order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : '',
      'Order Status': normStatus,
      'Department': dept,
      'Customer Name': order.user?.name || 'Guest',
      'Customer Email': order.user?.email || '',
      'Customer Phone': order.user?.phone || '',
      'Items': itemsSummary,
      'Payment Method': order.paymentMethod || '',
      'Payment Status': order.paymentStatus || '',
      'Subtotal (INR)': Number(order.totalAmount || 0),
      'Discount (INR)': Number(order.discountAmount || 0),
      'GST (INR)': Number(order.gstAmount || 0),
      'Final Amount (INR)': Number(order.finalAmount || 0),
      'Stock Replenishment': order.stockReplenishmentRequired ? 'Required' : 'No',
      'Latest Remarks': order.remarks || '',
      'Courier Name': order.courierName || '',
      'Tracking AWB': order.trackingId || '',
      'Delivery Address': addressLine,
    };
  });
}
