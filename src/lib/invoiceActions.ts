import api from './api';
import { normalizeOrderStatus } from './orderWorkflow';
import toast from 'react-hot-toast';

const INVOICE_READY_STATUSES = new Set([
  'Packed',
  'Dispatch Pending',
  'Dispatched',
  'Delivered',
]);

/**
 * Once an order is packed (or beyond: Dispatch Pending, Dispatched, Delivered),
 * the invoice is ready to print and attach to the package.
 */
export function isInvoiceReadyForPrint(status?: string | null): boolean {
  const norm = normalizeOrderStatus(status);
  return INVOICE_READY_STATUSES.has(norm);
}

/**
 * Generates and downloads Invoice_OD-<id>.pdf directly for the linked order.
 */
export async function downloadOrderInvoicePdf(orderId: number | string): Promise<void> {
  try {
    const res = await api.get(`/orders/${orderId}/invoice`, { responseType: 'blob' });
    const blobUrl = window.URL.createObjectURL(
      new Blob([res.data], { type: 'application/pdf' })
    );
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', `Invoice_OD-${orderId}.pdf`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
    toast.success(`Downloaded invoice for #OD-${orderId}`);
  } catch (err: any) {
    toast.error(err?.response?.data?.message || `Failed to download invoice for #OD-${orderId}`);
  }
}

/**
 * Loads the linked order PDF inline and triggers browser print dialog directly
 * so dispatch staff can print & attach without leaving their queue.
 */
export async function printOrderInvoicePdf(orderId: number | string): Promise<void> {
  try {
    const res = await api.get(`/orders/${orderId}/invoice?inline=1`, {
      responseType: 'blob',
    });
    const blobUrl = window.URL.createObjectURL(
      new Blob([res.data], { type: 'application/pdf' })
    );

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = blobUrl;

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => {
        iframe.remove();
        window.URL.revokeObjectURL(blobUrl);
      }, 60_000);
    };

    document.body.appendChild(iframe);
  } catch (err: any) {
    toast.error(err?.response?.data?.message || `Failed to print invoice for #OD-${orderId}`);
  }
}
