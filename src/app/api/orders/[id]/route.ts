export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { Order, Notification, User, Address, OrderItem, Medicine, Prescription } from '../../../../models';
import { sendOrderStatusEmail } from '../../../../lib/email';
import { getLogisticsProvider } from '../../../../lib/logistics';
import { sendPushToUser } from '../../../../lib/push';
import { sendWatiOrderStatusUpdate } from '../../../../lib/wati';
import {
  normalizeOrderStatus,
  validateStatusTransition,
  validateDeliveryPaymentAuditControl,
  isOrderPrescriptionAlreadyVerified,
  parseTrackingTimeline,
  mapOrderStatusForCustomer,
  STEP_METADATA,
  OrderWorkflowStep,
} from '../../../../lib/orderWorkflow';
import { ensureOrderWorkflowColumns } from '../../../../lib/orderWorkflowSchema';
import { canPerformOrderTransition, isStaffRole } from '../../../../lib/rbac';

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    await ensureOrderWorkflowColumns();
    const params = await props.params;
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json(
        { success: false, message: `Role '${userAuth.roleName}' is unauthorized to update orders.` },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      status,
      paymentStatus,
      trackingMessage,
      cancelReason,
      remarks,
      department,
      courierName,
      trackingId,
    } = body;

    const order = await Order.findByPk(params.id, {
      include: [
        { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] },
        { model: Prescription, as: 'prescription' },
      ]
    });
    if (!order) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }

    const shippingAddress = await Address.findByPk(order.shippingAddressId);

    const user = await User.findByPk(order.userId);
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    let updated = false;
    let statusChanged = false;
    const previousNormalizedStatus = normalizeOrderStatus(order.status);
    let targetStatus = previousNormalizedStatus;

    // Audit control point: cannot mark Delivered (especially COD) unless Paid
    const auditControl = validateDeliveryPaymentAuditControl(order, status, paymentStatus);
    if (!auditControl.allowed) {
      return NextResponse.json(
        { success: false, message: auditControl.message, code: 'AUDIT_PAYMENT_REQUIRED' },
        { status: 400 }
      );
    }

    // Enforce strict step-by-step workflow transitions
    if (status) {
      const validation = validateStatusTransition(order, status);
      if (!validation.valid) {
        return NextResponse.json(
          { success: false, message: validation.message },
          { status: 400 }
        );
      }

      targetStatus = validation.normalizedTarget;

      // Enforce department-wise role permission for this exact workflow step transition
      if (targetStatus !== previousNormalizedStatus) {
        const deptPermCheck = canPerformOrderTransition(
          userAuth.roleName,
          userAuth.permissions,
          previousNormalizedStatus,
          targetStatus
        );
        if (!deptPermCheck.allowed) {
          return NextResponse.json({ success: false, message: deptPermCheck.reason }, { status: 403 });
        }
      }

      if (targetStatus !== order.status) {
        order.status = targetStatus;
        updated = true;
        statusChanged = targetStatus !== previousNormalizedStatus;

        // Clear replenishment flag once replenishment step is completed
        if (previousNormalizedStatus === 'Stock Replenishment' && targetStatus === 'Packaging Pending') {
          order.stockReplenishmentRequired = false;
        }
      }
    }

    if (paymentStatus && paymentStatus !== order.paymentStatus) {
      const isCodDeliveryMarkPaid =
        String(order.paymentMethod || '').toUpperCase() === 'COD' &&
        paymentStatus === 'Paid' &&
        (targetStatus === 'Delivered' || previousNormalizedStatus === 'Dispatched');

      const payAuth = isCodDeliveryMarkPaid
        ? authorizePermission(userAuth, 'orders.step.confirm', 'orders.view_all', 'orders.step.dispatch')
        : authorizePermission(userAuth, 'orders.step.confirm', 'orders.view_all');
      if (payAuth) return payAuth;
      order.paymentStatus = paymentStatus;
      updated = true;
    }

    if (courierName !== undefined && String(courierName).trim()) {
      order.courierName = String(courierName).trim();
      updated = true;
    }

    if (trackingId !== undefined && String(trackingId).trim()) {
      order.trackingId = String(trackingId).trim();
      updated = true;
    }

    const cleanRemark = typeof remarks === 'string' ? remarks.trim() : '';
    const cleanTrackingMsg = typeof trackingMessage === 'string' ? trackingMessage.trim() : '';

    if (cleanRemark) {
      const remarkAuth = authorizePermission(userAuth, 'orders.remarks');
      if (remarkAuth) return remarkAuth;
      order.remarks = cleanRemark;
      updated = true;
    }

    // Append timeline / audit entry for status transitions, tracking messages, or department remarks
    if (statusChanged || cleanTrackingMsg || cleanRemark) {
      const timeline = parseTrackingTimeline(order.trackingTimeline);
      const stepMeta = targetStatus !== 'Cancelled' ? STEP_METADATA[targetStatus as OrderWorkflowStep] : null;
      const entryDesc =
        cleanTrackingMsg ||
        cleanRemark ||
        stepMeta?.description ||
        (targetStatus === 'Cancelled' ? cancelReason || 'Order cancelled by admin.' : `Status updated to ${targetStatus}`);

      if (
        previousNormalizedStatus === 'Order Confirmed' &&
        (targetStatus === 'Stock Replenishment' || targetStatus === 'Packaging Pending') &&
        isOrderPrescriptionAlreadyVerified(order)
      ) {
        timeline.push({
          status: 'Prescription Review',
          time: new Date().toISOString(),
          desc: (order as any).prescriptionId
            ? `Prescription #${(order as any).prescriptionId} was already approved — Rx Review step completed automatically.`
            : 'OTC Order (No Prescription Required) — Rx Review skipped automatically.',
          department: 'Pharmacy / Rx Review',
          updatedBy: 'System Automation',
        });
      }

      timeline.push({
        status: targetStatus,
        time: new Date().toISOString(),
        desc: entryDesc,
        department: department || stepMeta?.department || 'General',
        remark: cleanRemark || undefined,
        updatedBy: userAuth.email || userAuth.roleName || 'Admin',
      });

      order.trackingTimeline = JSON.stringify(timeline);
      updated = true;
    }

    if (updated) {
      // ----------------------------------------------------
      // ADMIN CANCELLATION LOGIC
      // ----------------------------------------------------
      if (order.status === 'Cancelled' && !order.cancelledBy) {
        order.cancelledBy = 'admin';
        order.cancelReason = cancelReason || 'Cancelled by DoseBox Admin';

        // Wait for the user to login and choose their refund method (Bank vs Tokens)
        order.refundStatus = 'Pending User Choice';
        order.refundMethod = 'None';

        sendOrderStatusEmail(user, order, 'Cancelled (Please choose a refund option in your account)').catch(console.error);
      } else if (statusChanged) {
        // Logistics Integration
        if ((targetStatus === 'Packed' || targetStatus === 'Dispatch Pending' || targetStatus === 'Dispatched') && !order.trackingId && shippingAddress) {
          try {
            const logistics = getLogisticsProvider();

            const items = (order as any).items?.map((i: any) => ({
              name: i.medicine?.name || 'Medical Supplies',
              sku: i.medicineId ? `MED-${i.medicineId}` : undefined,
              quantity: i.quantity,
              price: i.price
            })) || [];

            const shipmentRes = await logistics.createShipment({
              orderId: order.id,
              weightInKg: 0.5,
              paymentMethod: order.paymentMethod === 'COD' ? 'COD' : 'Prepaid',
              codAmount: order.paymentMethod === 'COD' ? Number(order.finalAmount) : 0,
              subTotal: Number(order.finalAmount),
              customerEmail: user.email,
              deliveryAddress: {
                name: user.name,
                phone: user.phone || '',
                street: shippingAddress.street,
                city: shippingAddress.city,
                state: shippingAddress.state,
                zipCode: shippingAddress.zipCode,
                country: shippingAddress.country || 'India'
              },
              items
            });

            if (shipmentRes.success) {
              if (shipmentRes.shipmentId) {
                order.shipmentId = shipmentRes.shipmentId;
              }
              if (shipmentRes.trackingId) {
                order.trackingId = shipmentRes.trackingId;
                order.courierName = shipmentRes.courierName || 'Shiprocket';

                const timeline = parseTrackingTimeline(order.trackingTimeline);
                timeline.push({
                  status: 'Shipping Initiated',
                  time: new Date().toISOString(),
                  desc: `Courier: ${order.courierName} | AWB: ${order.trackingId}`,
                  department: 'Dispatch / Logistics',
                });
                order.trackingTimeline = JSON.stringify(timeline);
              }
            }
          } catch (logisticsErr) {
            console.error('Failed to create logistics shipment:', logisticsErr);
          }
        }

        // Send normal status update email using customer-facing milestone
        const prevCustomerStatus = mapOrderStatusForCustomer(previousNormalizedStatus);
        const customerTargetStatus = mapOrderStatusForCustomer(targetStatus);
        if (!statusChanged || prevCustomerStatus !== customerTargetStatus) {
          sendOrderStatusEmail(user, order, customerTargetStatus).catch(console.error);
        }
      }

      await order.save();

      const prevCustomerStatus = mapOrderStatusForCustomer(previousNormalizedStatus);
      const customerTargetStatus = mapOrderStatusForCustomer(targetStatus);
      const customerMilestoneChanged = statusChanged && prevCustomerStatus !== customerTargetStatus;

      if (customerMilestoneChanged || cleanTrackingMsg || paymentStatus) {
        let title = 'Order Update';
        let msg = `Your order #OD-${order.id} has an update: ${customerTargetStatus}`;

        if (customerMilestoneChanged) {
          switch (customerTargetStatus) {
            case 'Order Confirmed':
              title = 'Order Confirmed! ✅';
              msg = `Your order #OD-${order.id} has been confirmed.`;
              break;
            case 'Order In Progress':
              title = 'Order In Progress 📦';
              msg = `Your order #OD-${order.id} is in progress and being prepared for dispatch.`;
              break;
            case 'Dispatched':
              title = 'Order Dispatched! 🚚';
              msg = `Your order #OD-${order.id} has been dispatched${order.courierName ? ` via ${order.courierName}` : ''}${order.trackingId ? ` (AWB: ${order.trackingId})` : ''}.`;
              break;
            case 'Delivered':
              title = 'Order Delivered! 🎉';
              msg = `Your order #OD-${order.id} has been successfully delivered. Thank you for choosing DoseBox!`;
              break;
            case 'Cancelled':
              title = 'Order Cancelled ❌';
              msg = `Your order #OD-${order.id} was cancelled${order.cancelReason ? `: ${order.cancelReason}` : ''}.`;
              break;
            default:
              title = 'Order Status Updated';
              msg = `Your order #OD-${order.id} status is now: ${customerTargetStatus}`;
          }
        } else if (cleanTrackingMsg) {
          title = 'Order Tracking Update 📍';
          msg = `Update for order #OD-${order.id}: ${cleanTrackingMsg}`;
        } else if (paymentStatus) {
          title = 'Payment Update 💳';
          msg = `Payment status for order #OD-${order.id} is now ${paymentStatus}.`;
        }

        await Notification.create({
          userId: order.userId,
          title,
          message: msg,
          read: false
        });

        // Send push to customer's active devices
        sendPushToUser(
          order.userId,
          title,
          msg,
          {
            orderId: String(order.id),
            status: String(customerTargetStatus),
            type: 'order_status_update'
          }
        ).catch(e => console.error('[Order Update Push] Failed to notify user:', e));

        // Send WhatsApp status notification via WATI
        if (customerMilestoneChanged && user.phone) {
          sendWatiOrderStatusUpdate({
            phone: user.phone,
            customerName: user.name || 'Customer',
            orderId: order.id,
            status: customerTargetStatus,
            courierName: order.courierName,
            trackingId: order.trackingId
          }).catch(e => console.error('[WATI Status Update] Failed to notify customer:', e));
        }
      }
    }

    return NextResponse.json({ success: true, message: 'Order updated successfully', data: order });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
