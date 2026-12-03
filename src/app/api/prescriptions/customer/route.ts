export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT } from '../../../../middleware/auth';
import { Prescription, DraftCart, DraftCartItem, Medicine, Order, OrderItem } from '../../../../models';
import { Op } from 'sequelize';

export async function GET(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const url = new URL(req.url);
    const page = parseInt(url.searchParams.get('page') || '1', 10);
    const limit = parseInt(url.searchParams.get('limit') || '10', 10);
    const offset = (page - 1) * limit;

    const { count, rows: prescriptions } = await Prescription.findAndCountAll({
      where: { userId: userAuth.id },
      include: [
        {
          model: DraftCart,
          as: 'draftCart',
          include: [
            {
              model: DraftCartItem,
              as: 'items',
              include: [{ model: Medicine, as: 'medicine' }]
            }
          ]
        }
      ],
      order: [['createdAt', 'DESC']],
      limit,
      offset
    });

    // Track which prescriptions have already been used in non-cancelled orders
    const rxIds = prescriptions.map((p: any) => p.id);
    const usedRxMap = new Map<number, number[]>();
    if (rxIds.length > 0) {
      const priorOrders = await Order.findAll({
        where: {
          userId: userAuth.id,
          prescriptionId: { [Op.in]: rxIds },
          status: { [Op.ne]: 'Cancelled' },
        },
        attributes: ['id', 'prescriptionId'],
      });
      priorOrders.forEach((o: any) => {
        if (o.prescriptionId) {
          const list = usedRxMap.get(Number(o.prescriptionId)) || [];
          list.push(o.id);
          usedRxMap.set(Number(o.prescriptionId), list);
        }
      });

      const priorOrderItems = await OrderItem.findAll({
        where: { prescriptionId: { [Op.in]: rxIds } },
        include: [{
          model: Order,
          as: 'order',
          where: { userId: userAuth.id, status: { [Op.ne]: 'Cancelled' } },
          attributes: ['id'],
        }],
      }).catch(() => []);
      priorOrderItems.forEach((oi: any) => {
        if (oi.prescriptionId && oi.order?.id) {
          const list = usedRxMap.get(Number(oi.prescriptionId)) || [];
          if (!list.includes(oi.order.id)) list.push(oi.order.id);
          usedRxMap.set(Number(oi.prescriptionId), list);
        }
      });
    }

    const enrichedPrescriptions = prescriptions.map((p: any) => {
      const plain = p.toJSON ? p.toJSON() : p;
      const usedOrderIds = usedRxMap.get(Number(plain.id)) || [];
      return {
        ...plain,
        usedOrderIds,
        isUsedInOrder: usedOrderIds.length > 0,
      };
    });

    return NextResponse.json({
      success: true,
      data: enrichedPrescriptions,
      pagination: {
        totalItems: count,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
        pageSize: limit
      }
    }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
