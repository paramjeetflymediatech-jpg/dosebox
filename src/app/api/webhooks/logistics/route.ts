export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Order, OrderItem, Medicine, Prescription, Notification, User } from '../../../../models';
import { authenticateJWT } from '../../../../middleware/auth';
import { isStaffRole, hasPermission } from '../../../../lib/rbac';
import { ensureOrderWorkflowColumns } from '../../../../lib/orderWorkflowSchema';
import {
  normalizeOrderStatus,
  parseTrackingTimeline,
  validateDeliveryPaymentAuditControl,
  mapOrderStatusForCustomer,
} from '../../../../lib/orderWorkflow';
import { sendOrderStatusEmail } from '../../../../lib/email';
import { sendPushToUser } from '../../../../lib/push';
import { sendWatiOrderStatusUpdate } from '../../../../lib/wati';

function authorizeLogisticsPartner(req: NextRequest): Promise<{ ok: true; actor: string } | { ok: false; response: NextResponse }> {
  return (async () => {
    const apiKeyHeader =
      req.headers.get('x-logistics-api-key') ||
      req.headers.get('x-api-key') ||
      req.headers.get('x-webhook-secret') ||
      req.headers.get('token') ||
      '';

    const authHeader = (req.headers.get('authorization') || '').trim();
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : authHeader;

    const configuredSecrets = [
      process.env.LOGISTICS_WEBHOOK_SECRET,
      process.env.SHIPROCKET_WEBHOOK_TOKEN,
    ].filter((v): v is string => Boolean(v && v.trim() && v.trim() !== 'test_api_key'));

    const candidateTokens = [apiKeyHeader.trim(), authHeader, bearer].filter(Boolean);

    if (configuredSecrets.length > 0 && candidateTokens.some((tok) => configuredSecrets.includes(tok))) {
      return { ok: true, actor: 'Delivery Partner Webhook' };
    }

    // Also allow authenticated Dispatch / Admin staff JWT calls
    if (authHeader.toLowerCase().startsWith('bearer ') && bearer) {
      const userAuth = await authenticateJWT(req);
      if (!(userAuth instanceof NextResponse)) {
        if (
          isStaffRole(userAuth.roleName) &&
          hasPermission(userAuth.roleName, userAuth.permissions, 'orders.step.dispatch')
        ) {
          return { ok: true, actor: userAuth.email || userAuth.roleName };
        }
        return {
          ok: false,
          response: NextResponse.json(
            { success: false, message: 'Forbidden: Dispatch or Logistics API credentials required.' },
            { status: 403 }
          ),
        };
      }
    }

    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          message: 'Unauthorized logistics webhook request. Provide valid x-api-key / Authorization token or Dispatch Bearer token.',
        },
        { status: 401 }
      ),
    };
  })();
}

/**
 * GET: Healthcheck & integration contract for Shiprocket / delivery partner webhooks.
 */
export async function GET() {
  return NextResponse.json({
    success: true,
    provider: 'Shiprocket',
    service: 'DoseBox Shiprocket & Delivery Partner Webhook / COD Settlement API',
    authHeaders: ['x-logistics-api-key: <SHIPROCKET_WEBHOOK_TOKEN or LOGISTICS_WEBHOOK_SECRET>', 'x-api-key: <SHIPROCKET_WEBHOOK_TOKEN>', 'Authorization: Bearer <token>'],
    supportedEvents: ['In Transit', 'Out for Delivery', 'Delivered', 'RTO', 'Exception'],
    codAuditRule: 'For COD orders, event="Delivered" strictly requires codCollected=true (or paymentCollected=true / paymentStatus="Paid"). Unpaid COD deliveries are blocked with HTTP 400 AUDIT_PAYMENT_REQUIRED.',
    prepaidRule: 'Online/UPI/NEFT/Card orders are marked Paid automatically via payment gateway verification and confirmed Paid before delivery.',
  });
}

/**
 * POST: Delivery partner callback to update live transit scan, COD collection & Paid/Delivered status.
 */
export async function POST(req: NextRequest) {
  try {
    await ensureOrderWorkflowColumns();

    const auth = await authorizeLogisticsPartner(req);
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => ({}));

    // Handle Shiprocket "Test Webhook" pings cleanly with HTTP 200
    if (
      !body ||
      typeof body !== 'object' ||
      Object.keys(body).length === 0 ||
      body.test === true ||
      String(body.event ?? body.current_status ?? '').trim().toLowerCase() === 'test'
    ) {
      return NextResponse.json(
        {
          success: true,
          test: true,
          message: 'Shiprocket webhook endpoint verified successfully.',
        },
        { status: 200 }
      );
    }

    const rawOrderId = body.orderId ?? body.order_id;
    const rawTrackingId = body.trackingId ?? body.tracking_id ?? body.awb ?? body.awb_code;
    const eventStatus = String(body.status ?? body.event ?? body.current_status ?? '').trim();
    const codCollected =
      body.codCollected === true ||
      body.cod_collected === true ||
      body.paymentCollected === true ||
      body.payment_collected === true ||
      String(body.paymentStatus || '').trim().toLowerCase() === 'paid';
    const courierName = body.courierName ?? body.courier_name ?? body.courier;
    const transactionRef = body.transactionRef ?? body.paymentRef ?? body.utr;
    const collectedAmount = body.collectedAmount;
    const remarks = String(body.remarks ?? body.note ?? '').trim();

    if (!rawOrderId && !rawTrackingId) {
      return NextResponse.json(
        { success: false, message: 'Either orderId or trackingId (AWB) is required.' },
        { status: 400 }
      );
    }

    let order: any = null;
    const includeRelations = [
      { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] },
      { model: Prescription, as: 'prescription' },
    ];

    if (rawOrderId) {
      const numericId = parseInt(String(rawOrderId).replace(/^#?OD-/i, ''), 10);
      if (!Number.isNaN(numericId) && numericId > 0) {
        order = await Order.findByPk(numericId, { include: includeRelations });
      }
    }
    if (!order && rawTrackingId) {
      order = await Order.findOne({
        where: { trackingId: String(rawTrackingId).trim() },
        include: includeRelations,
      });
    }

    if (!order) {
      // Return HTTP 200 so Shiprocket sample/test webhook payloads do not fail verification
      return NextResponse.json(
        { success: true, ignored: true, message: 'Webhook received; no matching DoseBox order found.' },
        { status: 200 }
      );
    }

    const currentNorm = normalizeOrderStatus(order.status);
    const isCod = String(order.paymentMethod || '').toUpperCase() === 'COD';
    const eventLower = eventStatus.toLowerCase();

    const timeline = parseTrackingTimeline(order.trackingTimeline);

    if (courierName && String(courierName).trim()) {
      order.courierName = String(courierName).trim();
    }
    if (rawTrackingId && !order.trackingId) {
      order.trackingId = String(rawTrackingId).trim();
    }

    if (eventLower === 'delivered') {
      // Only allow delivery completion from Dispatched (or already Delivered idempotent check)
      if (currentNorm !== 'Dispatched' && currentNorm !== 'Delivered') {
        return NextResponse.json(
          {
            success: false,
            message: `Audit Control Block: Order #OD-${order.id} is currently "${currentNorm}". It must reach "Dispatched" before courier can mark it "Delivered".`,
          },
          { status: 400 }
        );
      }

      const incomingPayStatus = isCod && codCollected ? 'Paid' : body.paymentStatus;
      const auditControl = validateDeliveryPaymentAuditControl(order, 'Delivered', incomingPayStatus);
      if (!auditControl.allowed) {
        return NextResponse.json(
          {
            success: false,
            code: 'AUDIT_PAYMENT_REQUIRED',
            message: auditControl.message,
          },
          { status: 400 }
        );
      }

      const paymentWasUpdated = isCod && codCollected && order.paymentStatus !== 'Paid';
      if (paymentWasUpdated) {
        order.paymentStatus = 'Paid';
      }
      order.status = 'Delivered';

      const detailRemark = [
        isCod
          ? `COD collected${collectedAmount ? ` (₹${collectedAmount})` : ''}${transactionRef ? ` Ref: ${transactionRef}` : ''} & marked Paid by ${auth.actor}`
          : `Delivered via courier (${order.courierName || 'Partner'})`,
        remarks,
      ]
        .filter(Boolean)
        .join(' — ');

      order.remarks = detailRemark;
      timeline.push({
        status: 'Delivered',
        time: new Date().toISOString(),
        desc: detailRemark,
        department: 'Delivery',
        remark: detailRemark,
        updatedBy: auth.actor,
      });
      order.trackingTimeline = JSON.stringify(timeline);
      await order.save();

      const user = await User.findByPk(order.userId);
      if (user) {
        const customerStatus = mapOrderStatusForCustomer('Delivered');
        const msg = `Your order #OD-${order.id} has been successfully delivered${paymentWasUpdated ? ' and COD payment received' : ''}. Thank you for choosing DoseBox!`;

        await Notification.create({
          userId: order.userId,
          title: 'Order Delivered! 🎉',
          message: msg,
          read: false,
        }).catch(() => {});

        sendOrderStatusEmail(user, order, customerStatus).catch(() => {});
        sendPushToUser(order.userId, 'Order Delivered! 🎉', msg, {
          orderId: String(order.id),
          status: customerStatus,
          type: 'order_status_update',
        }).catch(() => {});

        if ((user as any).phone) {
          sendWatiOrderStatusUpdate({
            phone: (user as any).phone,
            customerName: (user as any).name || 'Customer',
            orderId: order.id,
            status: customerStatus,
            courierName: order.courierName,
            trackingId: order.trackingId,
          }).catch(() => {});
        }
      }

      return NextResponse.json(
        {
          success: true,
          message: `Order #OD-${order.id} marked Delivered${isCod ? ' and Paid (COD Settled)' : ''}.`,
          data: {
            orderId: order.id,
            status: order.status,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            trackingId: order.trackingId,
          },
        },
        { status: 200 }
      );
    }

    // Handle intermediate transit events ('In Transit', 'Out for Delivery', 'Picked Up', etc.)
    timeline.push({
      status: currentNorm,
      time: new Date().toISOString(),
      desc: `Courier Update (${eventStatus || 'Scan'}): ${remarks || `Shipment update from ${order.courierName || 'Logistics Partner'}`}`,
      department: 'Dispatch / Logistics',
      remark: remarks || eventStatus,
      updatedBy: auth.actor,
    });
    order.trackingTimeline = JSON.stringify(timeline);
    await order.save();

    return NextResponse.json(
      {
        success: true,
        message: `Tracking update recorded for Order #OD-${order.id}.`,
        data: {
          orderId: order.id,
          status: order.status,
          paymentStatus: order.paymentStatus,
          trackingId: order.trackingId,
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[LOGISTICS WEBHOOK ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
