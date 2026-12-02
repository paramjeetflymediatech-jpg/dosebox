export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import models from '../../../../../models';
import { authenticateJWT, authorizePermission } from '../../../../../middleware/auth';
import sequelize from '../../../../../config/database';
import { sendPushToUser } from '../../../../../lib/push';
import { parseTrackingTimeline, normalizeOrderStatus, doesOrderNeedStockReplenishment } from '../../../../../lib/orderWorkflow';

const { Prescription, DraftCart, DraftCartItem, Notification, AuditLog, Order, OrderItem, Medicine } = models;

export async function POST(req: NextRequest) {
  const transaction = await sequelize.transaction();
  try {
    const authResult = await authenticateJWT(req);
    if (authResult instanceof NextResponse) {
      await transaction.rollback();
      return authResult;
    }

    const authCheck = authorizePermission(authResult, 'prescriptions.manage');
    if (authCheck instanceof NextResponse) {
      await transaction.rollback();
      return authCheck;
    }

    const body = await req.json().catch(() => ({}));
    const { prescriptionId, userId, notes, items } = body;

    if (!prescriptionId) {
      await transaction.rollback();
      return NextResponse.json({ success: false, message: 'prescriptionId is required' }, { status: 400 });
    }

    const prescription = await Prescription.findByPk(prescriptionId);
    if (!prescription) {
      await transaction.rollback();
      return NextResponse.json({ success: false, message: 'Prescription not found' }, { status: 404 });
    }

    const targetUserId = userId || prescription.userId;
    const validItems = Array.isArray(items)
      ? items.filter((i: any) => i && i.medicineId && Number(i.quantity) > 0)
      : [];

    // 1. Optionally create Draft Cart ONLY when pharmacist maps medicines for a standalone Rx upload
    if (validItems.length > 0) {
      const draftCart = await DraftCart.create(
        {
          userId: targetUserId,
          prescriptionId,
          status: 'approved',
        },
        { transaction }
      );

      const cartItemsData = validItems.map((i: any) => ({
        draftCartId: draftCart.id,
        medicineId: i.medicineId,
        quantity: Number(i.quantity) || 1,
        price: Number(i.price) || 0,
        type: i.type || 'exact',
      }));
      await DraftCartItem.bulkCreate(cartItemsData, { transaction });
    }

    // 2. Mark Prescription Approved (Review Completed)
    await prescription.update(
      {
        status: 'Approved',
        pharmacistNotes: notes !== undefined ? notes : prescription.pharmacistNotes || '',
      },
      { transaction }
    );

    // 3. Log verification on any linked Order(s) & auto-advance orders waiting in Prescription Review
    const linkedOrders = await Order.findAll({
      where: { prescriptionId },
      include: [{ model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine' }] }],
      transaction,
    });

    for (const ord of linkedOrders as any[]) {
      const timeline = parseTrackingTimeline(ord.trackingTimeline);
      const normStatus = normalizeOrderStatus(ord.status);
      timeline.push({
        status: normStatus === 'Prescription Review' ? 'Prescription Review' : normStatus,
        time: new Date().toISOString(),
        desc: `Prescription #${prescriptionId} Review Completed (Approved)${notes ? ` — ${notes}` : ''}`,
        department: 'Pharmacy / Rx Review',
        remark: notes || `Prescription #${prescriptionId} verified`,
        updatedBy: authResult.email || authResult.roleName || 'Pharmacist',
      });

      const orderUpdates: any = { trackingTimeline: JSON.stringify(timeline) };
      if (normStatus === 'Prescription Review') {
        const nextStage = doesOrderNeedStockReplenishment(ord) ? 'Stock Replenishment' : 'Packaging Pending';
        timeline.push({
          status: nextStage,
          time: new Date().toISOString(),
          desc:
            nextStage === 'Stock Replenishment'
              ? 'Out-of-stock medicine detected — automatically moved to Stock Replenishment.'
              : 'All medicines in stock — automatically moved to Packaging Pending.',
          department: nextStage === 'Stock Replenishment' ? 'Inventory / Stock' : 'Packaging',
          updatedBy: 'System Automation',
        });
        orderUpdates.status = nextStage;
        orderUpdates.trackingTimeline = JSON.stringify(timeline);
      }

      await ord.update(orderUpdates, { transaction });
    }

    // 4. Create Notification for Customer
    const notifMsg =
      validItems.length > 0
        ? `Your prescription #${prescriptionId} has been verified! Your custom cart is ready for checkout.`
        : `Your prescription #${prescriptionId} has been verified and approved by our pharmacy team.`;

    await Notification.create(
      {
        userId: targetUserId,
        title: 'Prescription Approved',
        message: notifMsg,
        read: false,
      },
      { transaction }
    );

    // 5. Create Audit Log
    await AuditLog.create(
      {
        adminId: authResult.id,
        prescriptionId,
        action: validItems.length > 0 ? 'APPROVE_DRAFT_CART' : 'APPROVE_PRESCRIPTION',
        details: JSON.stringify({
          itemCount: validItems.length,
          linkedOrderIds: linkedOrders.map((o: any) => o.id),
          notes: notes || '',
        }),
      },
      { transaction }
    );

    await transaction.commit();

    // Send push notification to customer
    sendPushToUser(targetUserId, 'Prescription Approved! ✅', notifMsg, {
      prescriptionId: String(prescriptionId),
      type: 'prescription_approved',
    }).catch((e) => console.error('[Prescription Push] Failed to notify customer:', e));

    return NextResponse.json(
      {
        success: true,
        message:
          validItems.length > 0
            ? 'Prescription approved & optional Draft Cart created!'
            : 'Prescription approved (Review Completed)!',
      },
      { status: 200 }
    );
  } catch (error: any) {
    await transaction.rollback();
    console.error('Approve Error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
