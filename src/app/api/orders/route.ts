export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizeRoles } from '../../../middleware/auth';
import { Order, OrderItem, Medicine, Coupon, Address, User, Notification, Prescription, Supplier, DoseboxTokenTransaction } from '../../../models';
import { sendPushToUser, sendPushToAdmins } from '../../../lib/push';
import { sendWatiOrderAlertToAdmin, sendWatiOrderConfirmationToCustomer } from '../../../lib/wati';
import { ensureOrderWorkflowColumns } from '../../../lib/orderWorkflowSchema';
import { mapOrderStatusForCustomer, sanitizeTimelineForCustomer } from '../../../lib/orderWorkflow';
import { getAllowedOrderStatusesToView, isStaffRole } from '../../../lib/rbac';
import { Op } from 'sequelize';

export async function POST(req: NextRequest) {
  try {
    await ensureOrderWorkflowColumns();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth; // Return error response

    const userId = userAuth.id;
    const body = await req.json().catch(() => ({}));
    const { items, couponCode, shippingAddressId, shippingAddress, paymentMethod, prescriptionId, useDoseboxTokens, doseboxTokensToUse, phone } = body;

    const user = await User.findByPk(userId);
    const orderPhone = phone || user?.phone;
    if (!orderPhone) {
      return NextResponse.json({ success: false, message: 'A valid 10-digit mobile phone number is required to place an order.' }, { status: 400 });
    }
    const cleanPhone = String(orderPhone).replace(/[\s\-+]/g, '').replace(/^91/, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return NextResponse.json({ success: false, message: 'Please provide a valid 10-digit Indian mobile number.' }, { status: 400 });
    }
    if (user && (!user.phone || user.phone !== cleanPhone)) {
      await user.update({ phone: cleanPhone });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, message: 'Shopping cart items are required' }, { status: 400 });
    }

    let finalAddressId = shippingAddressId;

    if (shippingAddress) {
      const [addr] = await Address.findOrCreate({
        where: { userId, street: shippingAddress.street, zipCode: shippingAddress.zipCode },
        defaults: {
          title: shippingAddress.title || 'Home',
          street: shippingAddress.street,
          city: shippingAddress.city,
          state: shippingAddress.state,
          zipCode: shippingAddress.zipCode,
          country: shippingAddress.country || 'India',
          isDefault: true,
          userId
        }
      });
      finalAddressId = addr.id;
    }

    if (!finalAddressId) {
      return NextResponse.json({ success: false, message: 'Shipping address is required' }, { status: 400 });
    }

    const address = await Address.findByPk(finalAddressId);
    if (!address || address.userId !== userId) {
      return NextResponse.json({ success: false, message: 'Invalid shipping address' }, { status: 400 });
    }

    // Pass the real DB ID to the order creation
    const dbShippingAddressId = finalAddressId;

    let subtotal = 0;
    let totalSavings = 0;
    let requiresPrescription = false;
    const checkedItems: Array<{
      medicine: any;
      quantity: number;
      billingPrice: number;
      prescriptionId: number | null;
    }> = [];

    for (const item of items) {
      if (!item.medicineId) {
        return NextResponse.json({ success: false, message: `Invalid item: missing medicineId` }, { status: 400 });
      }
      const medicine = await Medicine.findByPk(item.medicineId);
      if (!medicine) {
        return NextResponse.json({ success: false, message: `Medicine ID ${item.medicineId} not found` }, { status: 404 });
      }

      if (medicine.stock < item.quantity) {
        return NextResponse.json({
          success: false,
          message: `Insufficient stock for ${medicine.name}. Available: ${medicine.stock}`
        }, { status: 400 });
      }

      const itemRxId = medicine.prescriptionRequired
        ? Number(item.prescriptionId || prescriptionId || 0) || null
        : null;

      if (medicine.prescriptionRequired) {
        requiresPrescription = true;
      }

      const price = Number(medicine.price);
      const discPrice = medicine.discountPrice ? Number(medicine.discountPrice) : price;

      subtotal += price * item.quantity;
      totalSavings += (price - discPrice) * item.quantity;

      checkedItems.push({
        medicine,
        quantity: item.quantity,
        billingPrice: discPrice,
        prescriptionId: itemRxId,
      });
    }

    let orderPrimaryPrescriptionId: number | null = null;
    if (requiresPrescription) {
      const checkedRxCache = new Map<number, any>();

      for (const entry of checkedItems) {
        if (!entry.medicine.prescriptionRequired) continue;

        const targetRxId = entry.prescriptionId;
        if (!targetRxId) {
          return NextResponse.json({
            success: false,
            message: `${entry.medicine.name} requires a prescription upload. Please upload a valid prescription for each Rx product.`
          }, { status: 400 });
        }

        let prescription = checkedRxCache.get(targetRxId);
        if (!prescription) {
          prescription = await Prescription.findByPk(targetRxId);
          if (!prescription || prescription.userId !== userId) {
            return NextResponse.json({
              success: false,
              message: `Invalid prescription selected for ${entry.medicine.name}.`
            }, { status: 400 });
          }

          const normalizedPrescStatus = String(prescription.status || '').trim().toLowerCase();
          if (normalizedPrescStatus === 'rejected') {
            return NextResponse.json({
              success: false,
              message: `Prescription #RX-${targetRxId} for ${entry.medicine.name} was rejected. Please upload a valid prescription.`
            }, { status: 400 });
          }
          if (normalizedPrescStatus !== 'approved' && normalizedPrescStatus !== 'verified') {
            return NextResponse.json({
              success: false,
              message: `Prescription #RX-${targetRxId} for ${entry.medicine.name} is awaiting admin approval. You can buy approved products separately.`
            }, { status: 400 });
          }

          // Enforce fresh prescription upload per separate order (cannot reuse an already-ordered Rx on subsequent product purchases)
          const existingOrderWithRx = await Order.findOne({
            where: {
              userId,
              prescriptionId: targetRxId,
              status: { [Op.ne]: 'Cancelled' },
            },
            attributes: ['id'],
          });
          const existingOrderItemWithRx = existingOrderWithRx
            ? null
            : await OrderItem.findOne({
                where: { prescriptionId: targetRxId },
                include: [{
                  model: Order,
                  as: 'order',
                  where: { userId, status: { [Op.ne]: 'Cancelled' } },
                  attributes: ['id'],
                }],
              }).catch(() => null);

          if (existingOrderWithRx || existingOrderItemWithRx) {
            return NextResponse.json({
              success: false,
              message: `Prescription #RX-${targetRxId} was already used in a previous order. Please upload a new prescription for ${entry.medicine.name}.`
            }, { status: 400 });
          }

          checkedRxCache.set(targetRxId, prescription);
        }

        if (!orderPrimaryPrescriptionId) {
          orderPrimaryPrescriptionId = targetRxId;
        }
      }
    }

    // All orders start at Step 1: Order Pending in the step-by-step workflow
    const orderStatus = 'Order Pending';
    let couponDiscount = 0;
    let couponObj: any = null;
    if (couponCode) {
      couponObj = await Coupon.findOne({ where: { code: couponCode, active: true } });
      if (couponObj) {
        const now = new Date();
        if (new Date(couponObj.expiryDate) > now && subtotal >= Number(couponObj.minOrderValue)) {
          if (couponObj.discountType === 'Percentage') {
            couponDiscount = (subtotal - totalSavings) * (Number(couponObj.discountValue) / 100);
            if (couponObj.maxDiscount && couponDiscount > Number(couponObj.maxDiscount)) {
              couponDiscount = Number(couponObj.maxDiscount);
            }
          } else {
            couponDiscount = Number(couponObj.discountValue);
          }
        }
      }
    }

    const totalBill = subtotal - totalSavings - couponDiscount;
    // GST is 5% inclusive in prices
    const gstAmount = totalBill - (totalBill / 1.05);
    const shippingFee = totalBill > 500 ? 0 : 50.00;
    let finalAmount = totalBill + shippingFee;

    let pointsUsed = 0;
    const userRecord = await User.findByPk(userId);
    if (useDoseboxTokens && userRecord && (userRecord.doseboxTokens || 0) > 0) {
      if (doseboxTokensToUse !== undefined) {
        pointsUsed = Math.min(Number(doseboxTokensToUse), userRecord.doseboxTokens || 0, finalAmount);
      } else {
        pointsUsed = Math.min(userRecord.doseboxTokens || 0, finalAmount);
      }
      finalAmount = Math.max(0, finalAmount - pointsUsed);
    }

    const trackingTimeline: any[] = [
      {
        status: 'Order Pending',
        time: new Date().toISOString(),
        desc: 'Order placed and awaiting confirmation.',
        department: 'Order Verification'
      }
    ];

    const order = await Order.create({
      userId,
      prescriptionId: requiresPrescription && orderPrimaryPrescriptionId ? orderPrimaryPrescriptionId : undefined,
      status: orderStatus,
      totalAmount: subtotal,
      discountAmount: totalSavings + couponDiscount + pointsUsed,
      gstAmount,
      finalAmount,
      paymentStatus: 'Unpaid',
      paymentMethod,
      trackingTimeline: JSON.stringify(trackingTimeline),
      couponId: couponObj ? couponObj.id : null,
      shippingAddressId: dbShippingAddressId,
      tokensUsed: pointsUsed,
      stockReplenishmentRequired: false
    });

    let hasOutOfStockItem = false;
    const outOfStockNotices: string[] = [];
    for (const entry of checkedItems) {
      await OrderItem.create({
        orderId: order.id,
        medicineId: entry.medicine.id,
        quantity: entry.quantity,
        price: entry.billingPrice,
        prescriptionId: entry.medicine.prescriptionRequired ? entry.prescriptionId : null,
      });

      const newStock = entry.medicine.stock - entry.quantity;
      await entry.medicine.update({
        stock: newStock
      });

      // OUT OF STOCK NOTIFICATION & AUTOMATIC REPLENISHMENT FLAG LOGIC
      if (newStock <= 0) {
        hasOutOfStockItem = true;
        outOfStockNotices.push(`${entry.medicine.name} (Stock: ${newStock})`);
        if (entry.medicine.supplierId) {
          const supplier = await Supplier.findByPk(entry.medicine.supplierId);
          if (supplier) {
            // Log the simulated email to console
            console.log(`\n======================================================`);
            console.log(`[AUTOMATIC SUPPLIER NOTIFICATION] - OUT OF STOCK ALERT`);
            console.log(`To: ${supplier.email} (${supplier.name})`);
            console.log(`Subject: Urgent: Restock Request for ${entry.medicine.name}`);
            console.log(`Message: Dear ${supplier.name}, the medicine "${entry.medicine.name}" has gone out of stock. Please supply more inventory. Current stock: ${newStock}.`);
            console.log(`======================================================\n`);

            // Optionally create an admin notification in system
            await Notification.create({
              userId: 1, // Assumes Admin user ID is 1 (or can be broadcast to admins)
              title: 'Supplier Notification Sent',
              message: `Automated out of stock request sent to supplier ${supplier.name} for ${entry.medicine.name}.`
            });
          }
        } else {
          // Admin notification if no supplier is linked
          await Notification.create({
            userId: 1,
            title: 'Out of Stock (No Supplier)',
            message: `${entry.medicine.name} is out of stock but has no linked supplier.`
          });
        }
      } else if (newStock <= 10) {
        // Low stock / nearing outage alert
        await Notification.create({
          userId: 1,
          title: 'Stock Nearing Outage',
          message: `${entry.medicine.name} dropped to ${newStock} unit(s) after Order #OD-${order.id}. Restock soon.`
        }).catch(() => {});
      }
    }

    if (hasOutOfStockItem) {
      trackingTimeline.push({
        status: 'Order Pending',
        time: new Date().toISOString(),
        desc: `Stock outage detected for: ${outOfStockNotices.join(', ')}. Step 4 (Stock Replenishment) will trigger automatically after Prescription Review.`,
        department: 'Inventory / Stock',
        remark: `Auto-flagged for Stock Replenishment (${outOfStockNotices.join(', ')})`,
        updatedBy: 'System Automation',
      });
      await order.update({
        stockReplenishmentRequired: true,
        trackingTimeline: JSON.stringify(trackingTimeline),
      });
    }

    if (pointsUsed > 0 && userRecord) {
      await userRecord.update({
        doseboxTokens: (userRecord.doseboxTokens || 0) - pointsUsed
      });

      await DoseboxTokenTransaction.create({
        userId: userRecord.id,
        orderId: order.id,
        tokens: pointsUsed,
        type: 'Redeemed',
        description: `Redeemed for Order #${order.id}`
      });
    }

    await Notification.create({
      userId,
      title: 'Order Placed successfully',
      message: `Your order #${order.id} has been placed. Status: ${order.status}`,
      read: false
    });

    // 1. Dispatch Push Notification to Customer mobile app
    sendPushToUser(
      userId,
      'Order Placed Successfully! 🛒',
      `Your order #OD-${order.id} (₹${order.finalAmount || order.totalAmount}) has been placed. Status: ${order.status}.`,
      { orderId: String(order.id), status: String(order.status), type: 'order_placed' }
    ).catch(e => console.error('[Order Push] Failed to notify customer:', e));

    // 2. Dispatch Push Notification and In-App alert to Admin / Staff
    const customerName = userRecord?.name || 'Customer';
    sendPushToAdmins(
      '📦 New Order Received!',
      `Order #OD-${order.id} placed by ${customerName} for ₹${order.finalAmount || order.totalAmount}.`,
      { orderId: String(order.id), status: String(order.status), type: 'new_order_admin' }
    ).catch(e => console.error('[Order Push] Failed to notify admins:', e));

    // 3. Dispatch WhatsApp Notifications via WATI (Admin Desk & Customer)
    const orderDetailsForWati = {
      orderId: order.id,
      customerName,
      phone: cleanPhone,
      address,
      items: checkedItems,
      totalAmount: order.finalAmount || order.totalAmount,
      paymentMethod,
      paymentStatus: order.paymentStatus,
      requiresPrescription
    };

    // Send complete order details directly to Admin on WhatsApp
    sendWatiOrderAlertToAdmin(orderDetailsForWati).catch(e =>
      console.error('[WATI Order Alert] Failed to notify admin desk:', e)
    );

    // Send instant confirmation message to Customer on WhatsApp
    sendWatiOrderConfirmationToCustomer(orderDetailsForWati).catch(e =>
      console.error('[WATI Order Alert] Failed to notify customer:', e)
    );

    return NextResponse.json({
      success: true,
      message: 'Order created successfully',
      data: order
    }, { status: 201 });
  } catch (error: any) {
    console.error('[ORDER API ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    await ensureOrderWorkflowColumns();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const offset = (page - 1) * limit;

    // Staff roles (Super Administrator, Main Administrator, Prescription Review Team, Packaging Team, Dispatch Team, etc.)
    if (isStaffRole(userAuth.roleName)) {
      const status = searchParams.get('status');
      const allowedStatuses = getAllowedOrderStatusesToView(userAuth.roleName, userAuth.permissions);
      const filter: any = {};

      if (allowedStatuses !== null) {
        // Expand canonical statuses with any legacy aliases so team queues never miss older orders
        const expandedAllowed = new Set<string>(allowedStatuses);
        if (allowedStatuses.includes('Order Pending')) { expandedAllowed.add('Pending'); expandedAllowed.add('Payment Pending'); }
        if (allowedStatuses.includes('Order Confirmed')) expandedAllowed.add('Confirmed');
        if (allowedStatuses.includes('Packaging Pending')) expandedAllowed.add('Packaging');
        if (allowedStatuses.includes('Dispatch Pending')) expandedAllowed.add('Dispatch');
        if (allowedStatuses.includes('Dispatched')) { expandedAllowed.add('Shipped'); expandedAllowed.add('Out For Delivery'); }

        const allowedList = Array.from(expandedAllowed);
        if (status) {
          filter.status = allowedList.includes(status) ? status : '__none__';
        } else {
          filter.status = { [Op.in]: allowedList };
        }
      } else if (status) {
        filter.status = status;
      }

      const { count, rows: orders } = await Order.findAndCountAll({
        where: filter,
        include: [
          { model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] },
          { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] },
          { model: Address, as: 'shippingAddress' },
          { model: Prescription, as: 'prescription' }
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset
      });

      for (const ord of orders) {
        if (ord.paymentStatus === 'Paid' && ['Payment Pending', 'Pending', 'Order Pending'].includes(ord.status)) {
          const nextStatus = 'Order Confirmed';
          ord.status = nextStatus;
          ord.update({ status: nextStatus }).catch(() => {});
        }
      }

      return NextResponse.json({
        success: true,
        data: orders,
        pagination: {
          totalItems: count,
          totalPages: Math.ceil(count / limit),
          currentPage: page,
          pageSize: limit
        }
      }, { status: 200 });
    } else {
      // Customer
      const { count, rows: orders } = await Order.findAndCountAll({
        where: { userId: userAuth.id },
        include: [
          { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine', attributes: ['id', 'name', 'images', 'papOffer', 'prescriptionRequired', 'packSize', 'manufacturer'] }] },
          { model: Address, as: 'shippingAddress' },
          { model: Prescription, as: 'prescription' }
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset
      });

      for (const ord of orders) {
        if (ord.paymentStatus === 'Paid' && ['Payment Pending', 'Pending', 'Order Pending'].includes(ord.status)) {
          const nextStatus = 'Order Confirmed';
          ord.status = nextStatus;
          ord.update({ status: nextStatus }).catch(() => {});
        }
      }

      const customerOrders = orders.map((ord) => {
        const plain = ord.toJSON() as any;
        plain.status = mapOrderStatusForCustomer(plain.status);
        plain.trackingTimeline = JSON.stringify(
          sanitizeTimelineForCustomer(plain.trackingTimeline, {
            status: ord.status,
            createdAt: plain.createdAt,
            courierName: ord.courierName,
            trackingId: ord.trackingId,
          })
        );
        delete plain.remarks;
        delete plain.stockReplenishmentRequired;
        return plain;
      });

      return NextResponse.json({
        success: true,
        data: customerOrders,
        pagination: {
          totalItems: count,
          totalPages: Math.ceil(count / limit),
          currentPage: page,
          pageSize: limit
        }
      }, { status: 200 });
    }
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
