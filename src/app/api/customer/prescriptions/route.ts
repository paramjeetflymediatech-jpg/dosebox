export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import models from '../../../../models';
import { authenticateJWT } from '../../../../middleware/auth';
import { Op } from 'sequelize';

const { Prescription, DraftCart, DraftCartItem, Medicine, Order, OrderItem } = models;

export async function GET(req: NextRequest) {
  try {
    const authResult = await authenticateJWT(req);
    if (authResult instanceof NextResponse) return authResult;

    const prescriptions = await Prescription.findAll({
      where: { userId: authResult.id },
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
      order: [['createdAt', 'DESC']]
    });

    const rxIds = prescriptions.map((p: any) => p.id);
    const usedRxMap = new Map<number, number[]>();
    if (rxIds.length > 0) {
      const priorOrders = await Order.findAll({
        where: {
          userId: authResult.id,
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
          where: { userId: authResult.id, status: { [Op.ne]: 'Cancelled' } },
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

    return NextResponse.json({ success: true, data: enrichedPrescriptions }, { status: 200 });
  } catch (error: any) {
    console.error('Error fetching customer prescriptions:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
