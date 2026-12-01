/**
 * DoseBox WATI WhatsApp Service (v3 REST API)
 * Handles dispatching direct order details, payment confirmations,
 * status updates, and auto-replying to customer inquiries.
 */

const WATI_BASE_URL = (process.env.WATI_BASE_URL || 'https://live-mt-server.wati.io/api/ext/v3').replace(/\/+$/, '');
const WATI_API_KEY = process.env.WATI_API_KEY;
export const WATI_ADMIN_PHONE = process.env.WATI_ADMIN_PHONE || '';
const WATI_ORDER_TEMPLATE_NAME = process.env.WATI_ORDER_TEMPLATE_NAME || '';
const WATI_ADMIN_TEMPLATE_NAME = process.env.WATI_ADMIN_TEMPLATE_NAME || '';
const WATI_STATUS_TEMPLATE_NAME = process.env.WATI_STATUS_TEMPLATE_NAME || '';

/**
 * Safely parse WATI response body (handles both JSON and text/plain errors like 404s)
 */
async function parseWatiResponse(res: Response): Promise<any> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) return {};
  try {
    return JSON.parse(rawText);
  } catch {
    return { message: rawText };
  }
}

/**
 * Standardize phone number for WhatsApp / WATI (e.g. 919315200190)
 */
export function formatWhatsAppPhone(phone: string | number | undefined | null): string {
  if (!phone) return '';
  let clean = String(phone).replace(/[\s\-+()]/g, '').trim();
  // If 10-digit Indian number without country code, prepend 91
  if (/^[6-9]\d{9}$/.test(clean)) {
    clean = `91${clean}`;
  }
  return clean;
}

/**
 * Send a session / direct text message via WATI v3 API
 */
export async function sendWatiTextMessage(phone: string, text: string): Promise<{ success: boolean; data?: any; error?: string }> {
  if (!WATI_API_KEY) {
    console.warn('[WATI WhatsApp] WATI_API_KEY is not defined in environment variables.');
    return { success: false, error: 'WATI_API_KEY missing' };
  }

  const targetPhone = formatWhatsAppPhone(phone);
  if (!targetPhone) {
    return { success: false, error: 'Invalid recipient phone number' };
  }

  const endpoint = `${WATI_BASE_URL}/conversations/messages/text`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WATI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        target: targetPhone,
        text: text,
        is_bot: true
      })
    });

    const data = await parseWatiResponse(res);

    if (!res.ok) {
      console.error("[WATI Text Error]", {
        status: res.status,
        data: data,
        url: res.url || endpoint,
        method: 'POST'
      });
      console.error(`[WATI Text Error] Failed to send to ${targetPhone} (${res.status}):`, data?.message || data);
      return { success: false, error: data?.message || `HTTP ${res.status}`, data };
    }

    console.log(`[WATI WhatsApp] Text message sent successfully to ${targetPhone}`);
    return { success: true, data };
  } catch (err: any) {
    console.error(`[WATI Network Error] Exception while sending to ${targetPhone}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send an approved WhatsApp template message via WATI v3 API
 */
export async function sendWatiTemplateMessage({
  phone,
  templateName,
  broadcastName,
  parameters
}: {
  phone: string;
  templateName: string;
  broadcastName?: string;
  parameters: Array<{ name: string; value: string }>;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  if (!WATI_API_KEY) {
    console.warn('[WATI WhatsApp] WATI_API_KEY is not defined in environment variables.');
    return { success: false, error: 'WATI_API_KEY missing' };
  }

  const targetPhone = formatWhatsAppPhone(phone);
  if (!targetPhone) {
    return { success: false, error: 'Invalid recipient phone number' };
  }

  const endpoint = `${WATI_BASE_URL}/messageTemplates/send`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WATI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        template_name: templateName,
        broadcast_name: broadcastName || `dosebox_broadcast_${Date.now()}`,
        recipients: [
          {
            phone_number: targetPhone,
            custom_params: parameters
          }
        ]
      })
    });

    const data = await parseWatiResponse(res);

    if (!res.ok) {
      console.error(`[WATI Template Error] Failed to send template ${templateName} to ${targetPhone} (${res.status}):`, data?.message || data);
      return { success: false, error: data?.message || `HTTP ${res.status}`, data };
    }

    console.log(`[WATI WhatsApp] Template ${templateName} sent successfully to ${targetPhone}`);
    return { success: true, data };
  } catch (err: any) {
    console.error(`[WATI Network Error] Template exception for ${targetPhone}:`, err.message);
    return { success: false, error: err.message };
  }
}

export interface WatiOrderDetails {
  orderId: string | number;
  customerName: string;
  phone: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  } | null;
  items: Array<{
    medicine?: { name?: string };
    name?: string;
    quantity: number;
    billingPrice?: number;
    price?: number;
  }>;
  totalAmount: number | string;
  paymentMethod: string;
  paymentStatus: string;
  requiresPrescription?: boolean;
  prescriptionUrl?: string | null;
}

/**
 * Sends complete order details directly to Admin / Pharmacy Desk on WhatsApp
 */
export async function sendWatiOrderAlertToAdmin(details: WatiOrderDetails): Promise<boolean> {
  const adminPhone = WATI_ADMIN_PHONE;
  if (!adminPhone) {
    console.warn('[WATI WhatsApp] No WATI_ADMIN_PHONE defined to receive order alert.');
    return false;
  }

  const itemsList = details.items.map((item, idx) => {
    const name = item.medicine?.name || item.name || 'Medicine';
    const price = item.billingPrice || item.price || 0;
    return `${idx + 1}. *${name}* x ${item.quantity} (₹${price})`;
  }).join('\n');

  const addr = details.address
    ? `${details.address.street || ''}, ${details.address.city || ''}, ${details.address.state || ''} - ${details.address.zipCode || ''}`.replace(/^, |, $/g, '')
    : 'Not provided';

  const adminMessage = `🚨 *NEW DOSEBOX ORDER: #OD-${details.orderId}*
━━━━━━━━━━━━━━━━━━━━
👤 *Customer:* ${details.customerName}
📞 *Mobile:* ${details.phone}
📍 *Delivery Address:*
${addr}

💊 *Ordered Medicines:*
${itemsList}

━━━━━━━━━━━━━━━━━━━━
💰 *Bill Total:* ₹${details.totalAmount}
💳 *Payment Mode:* ${details.paymentMethod} (*${details.paymentStatus}*)
📋 *Prescription:* ${details.requiresPrescription ? '⚠️ YES (Verification Required)' : 'No'}
🔗 *Admin Panel:* https://dosebox.in/dashboard/admin/orders
━━━━━━━━━━━━━━━━━━━━`;

  const itemsInline = details.items.map((item) => {
    const name = item.medicine?.name || item.name || 'Medicine';
    return `${name} x${item.quantity}`;
  }).join(', ');

  // 1. Try session text first (delivers full rich itemized order slip if 24h chat is active)
  const res = await sendWatiTextMessage(adminPhone, adminMessage);
  if (res.success) return true;

  // 2. If 24h window is closed (404 Conversation not found), fall back to approved admin template
  if (WATI_ADMIN_TEMPLATE_NAME) {
    const tplRes = await sendWatiTemplateMessage({
      phone: adminPhone,
      templateName: WATI_ADMIN_TEMPLATE_NAME,
      broadcastName: `admin_order_od_${details.orderId}`,
      parameters: [
        { name: 'order_id', value: `OD-${details.orderId}` },
        { name: 'customer_name', value: details.customerName || 'Customer' },
        { name: 'phone', value: String(details.phone) },
        { name: 'items', value: itemsInline.slice(0, 500) },
        { name: 'amount', value: `₹${details.totalAmount}` },
        { name: 'payment', value: `${details.paymentMethod} (${details.paymentStatus})` }
      ]
    });
    return tplRes.success;
  }

  return false;
}

/**
 * Sends order confirmation message directly to Customer on WhatsApp
 */
export async function sendWatiOrderConfirmationToCustomer(details: WatiOrderDetails): Promise<boolean> {
  const customerPhone = formatWhatsAppPhone(details.phone);
  if (!customerPhone) return false;

  // If client has configured an approved WATI template, prioritize it
  if (WATI_ORDER_TEMPLATE_NAME) {
    const templateRes = await sendWatiTemplateMessage({
      phone: customerPhone,
      templateName: WATI_ORDER_TEMPLATE_NAME,
      broadcastName: `order_od_${details.orderId}`,
      parameters: [
        { name: 'name', value: details.customerName || 'Valued Customer' },
        { name: 'order_id', value: `OD-${details.orderId}` },
        { name: 'amount', value: `₹${details.totalAmount}` },
        { name: 'tracking_url', value: 'https://dosebox.in/account/orders' }
      ]
    });

    if (templateRes.success) return true;
    console.warn(`[WATI WhatsApp] Template send failed or not yet active. Falling back to session text message.`);
  }

  // Fallback to rich session text message
  const customerMessage = `Hi ${details.customerName || 'Valued Customer'}! 🌿

Thank you for choosing *DoseBox*! Your order *#OD-${details.orderId}* for *₹${details.totalAmount}* has been received.

📦 *Status:* Confirmed & being processed by our licensed pharmacy team.
💳 *Payment:* ${details.paymentMethod} (${details.paymentStatus})

You can track your live order updates or download your invoice here:
👉 https://dosebox.in/account/orders

Need help with this order? Just reply to this WhatsApp message!`;

  const res = await sendWatiTextMessage(customerPhone, customerMessage);
  return res.success;
}

/**
 * Sends status update alert to customer on WhatsApp (Packed, Dispatched, Delivered)
 */
export async function sendWatiOrderStatusUpdate({
  phone,
  customerName,
  orderId,
  status,
  courierName,
  trackingId
}: {
  phone: string;
  customerName: string;
  orderId: string | number;
  status: string;
  courierName?: string;
  trackingId?: string;
}): Promise<boolean> {
  const targetPhone = formatWhatsAppPhone(phone);
  if (!targetPhone) return false;

  let emoji = '📦';
  let statusDetail = `Your order status is now: *${status}*.`;

  switch (status) {
    case 'Order Pending':
    case 'Pending':
      emoji = '⏳';
      statusDetail = 'Your order has been received and is pending confirmation.';
      break;
    case 'Order Confirmed':
    case 'Confirmed':
      emoji = '✅';
      statusDetail = 'Your order is confirmed and moving to pharmacist review.';
      break;
    case 'Prescription Review':
      emoji = '📋';
      statusDetail = 'Your order is currently under pharmacist prescription verification.';
      break;
    case 'Stock Replenishment':
      emoji = '🔄';
      statusDetail = 'Restocking is underway for an item in your order. We will pack it as soon as it arrives.';
      break;
    case 'Packaging Pending':
      emoji = '📦';
      statusDetail = 'Your order is approved and queued for temperature-controlled packaging.';
      break;
    case 'Packed':
      emoji = '📦';
      statusDetail = 'Your medicines are securely packed and awaiting dispatch.';
      break;
    case 'Dispatch Pending':
      emoji = '🏷️';
      statusDetail = 'Your parcel is labeled and queued for courier handover.';
      break;
    case 'Shipped':
    case 'Dispatched':
      emoji = '🚚';
      statusDetail = `Your package has been dispatched${courierName ? ` via *${courierName}*` : ''}${trackingId ? ` (Tracking AWB: *${trackingId}*)` : ''}.`;
      break;
    case 'Out For Delivery':
      emoji = '🛵';
      statusDetail = 'Your delivery executive is out for delivery today. Please keep your phone reachable!';
      break;
    case 'Delivered':
      emoji = '🎉';
      statusDetail = 'Your order has been successfully delivered! Thank you for trusting DoseBox for your healthcare needs.';
      break;
    case 'Cancelled':
      emoji = '❌';
      statusDetail = 'Your order has been cancelled. Please visit your DoseBox account for details and refund options.';
      break;
  }

  const message = `${emoji} *DoseBox Order Update (#OD-${orderId})*

Dear ${customerName || 'Customer'},
${statusDetail}

Track your order anytime:
👉 https://dosebox.in/account/orders`;

  if (WATI_STATUS_TEMPLATE_NAME) {
    const tplRes = await sendWatiTemplateMessage({
      phone: targetPhone,
      templateName: WATI_STATUS_TEMPLATE_NAME,
      broadcastName: `status_od_${orderId}_${Date.now()}`,
      parameters: [
        { name: 'name', value: customerName || 'Customer' },
        { name: 'order_id', value: `OD-${orderId}` },
        { name: 'status', value: status }
      ]
    });
    if (tplRes.success) return true;
  }

  const res = await sendWatiTextMessage(targetPhone, message);
  return res.success;
}
