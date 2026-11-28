export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizeRoles } from '../../../../middleware/auth';
import { Order, Notification, User, Address, OrderItem, Medicine } from '../../../../models';
import { sendOrderStatusEmail, sendOrderCancelledEmail } from '../../../../lib/email';
import { initiatePhonePeRefund } from '../../payments/phonepe/refund/route';
import { getLogisticsProvider } from '../../../../lib/logistics';
import { sendPushNotification, sendPushToUser } from '../../../../lib/push';
import { sendWatiOrderStatusUpdate } from '../../../../lib/wati';

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizeRoles(userAuth, 'SuperAdmin', 'Admin', 'Pharmacist', 'Leadership', 'Medico', 'Doctor');
    if (authCheck instanceof NextResponse) return authCheck;

    const body = await req.json();
    const { status, paymentStatus, trackingMessage, cancelReason } = body;

    const order = await Order.findByPk(params.id, {
      include: [
        { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] }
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

    if (status && status !== order.status) {
      order.status = status;
      updated = true;
    }

    if (paymentStatus && paymentStatus !== order.paymentStatus) {
      order.paymentStatus = paymentStatus;
      updated = true;
    }

    if (trackingMessage) {
      let timeline = [];
      try { timeline = JSON.parse(order.trackingTimeline || '[]'); } catch(e){}
      timeline.push({
        status: status || order.status,
        time: new Date().toISOString(),
        desc: trackingMessage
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
        // No auto-refunding happens here.
        order.refundStatus = 'Pending User Choice';
        order.refundMethod = 'None';
        
        // Send a generic cancellation email (the refund claim email will be sent later once they claim it)
        sendOrderStatusEmail(user, order, 'Cancelled (Please choose a refund option in your account)').catch(console.error);
      } else if (status) {
        // Logistics Integration
        if ((status === 'Packed' || status === 'Dispatched') && !order.trackingId && shippingAddress) {
          try {
            const logistics = getLogisticsProvider();
            
            // Map items for logistics
            const items = (order as any).items?.map((i: any) => ({
              name: i.medicine?.name || 'Medical Supplies',
              quantity: i.quantity,
              price: i.price
            })) || [];

            const shipmentRes = await logistics.createShipment({
              orderId: order.id,
              weightInKg: 0.5, // Default weight
              paymentMethod: order.paymentMethod === 'COD' ? 'COD' : 'Prepaid',
              codAmount: order.paymentMethod === 'COD' ? Number(order.finalAmount) : 0,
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

            if (shipmentRes.success && shipmentRes.trackingId) {
              order.trackingId = shipmentRes.trackingId;
              order.shipmentId = shipmentRes.shipmentId;
              order.courierName = process.env.LOGISTICS_PROVIDER || 'Ekart Logistics';
              
              // Add tracking info to timeline
              let timeline = [];
              try { timeline = JSON.parse(order.trackingTimeline || '[]'); } catch(e){}
              timeline.push({
                status: 'Shipping Initiated',
                time: new Date().toISOString(),
                desc: `Courier: ${order.courierName} | AWB: ${order.trackingId}`
              });
              order.trackingTimeline = JSON.stringify(timeline);
            }
          } catch (logisticsErr) {
            console.error('Failed to create logistics shipment:', logisticsErr);
          }
        }

        // Send normal status update email
        sendOrderStatusEmail(user, order, status).catch(console.error);
      }

      await order.save();
      
      if (status || trackingMessage || paymentStatus) {
        let title = 'Order Update';
        let msg = `Your order #OD-${order.id} has an update: ${status || order.status}`;

        if (status) {
          switch (status) {
            case 'Confirmed':
              title = 'Order Confirmed! ✅';
              msg = `Your order #OD-${order.id} has been confirmed and is being packed.`;
              break;
            case 'Packed':
              title = 'Order Packed! 📦';
              msg = `Your order #OD-${order.id} is packed and ready for dispatch.`;
              break;
            case 'Shipped':
              title = 'Order Shipped! 🚚';
              msg = `Your order #OD-${order.id} has been shipped${order.courierName ? ` via ${order.courierName}` : ''}${order.trackingId ? ` (AWB: ${order.trackingId})` : ''}.`;
              break;
            case 'Out For Delivery':
              title = 'Out For Delivery! 🛵';
              msg = `Your order #OD-${order.id} is out for delivery today. Please keep your phone available!`;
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
              msg = `Your order #OD-${order.id} status is now: ${status}`;
          }
        } else if (trackingMessage) {
          title = 'Order Tracking Update 📍';
          msg = `Update for order #OD-${order.id}: ${trackingMessage}`;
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
            status: String(status || order.status),
            type: 'order_status_update'
          }
        ).catch(e => console.error('[Order Update Push] Failed to notify user:', e));

        // Send WhatsApp status notification via WATI
        if (status && user.phone) {
          sendWatiOrderStatusUpdate({
            phone: user.phone,
            customerName: user.name || 'Customer',
            orderId: order.id,
            status,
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
