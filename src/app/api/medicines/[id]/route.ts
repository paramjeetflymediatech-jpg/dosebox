export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Medicine, Category, Brand, Inventory, Review, User, MedicineSection, DraftCartItem, MatchedProduct, Order, OrderItem } from '../../../../models';
import sequelize from '../../../../config/database';
import redisClient from '../../../../config/redis';
import { detectCategoryId, ensureCategoryActiveForMedicine } from '@/lib/autoCategorize';
import { buildMedicineSyncUpdate, ensureMedicineTextColumns } from '@/lib/medicineSections';
import { normalizeOrderStatus, parseTrackingTimeline } from '@/lib/orderWorkflow';

async function clearMedicinesCache() {
  if (redisClient.isOpen) {
    try {
      const keys = await redisClient.keys('medicines:list:*');
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    } catch (cacheErr) {}
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const medicine = await Medicine.findByPk(id, {
      include: [
        { model: Category, as: 'categoryDetail' },
        { model: Brand, as: 'brand' },
        { model: Inventory, as: 'inventory' },
        { 
          model: Review, 
          as: 'reviews',
          include: [{ model: User, as: 'user', attributes: ['id', 'name'] }]
        },
        { model: MedicineSection, as: 'sections' }
      ],
      order: [
        [{ model: MedicineSection, as: 'sections' }, 'sortOrder', 'ASC']
      ]
    });

    if (!medicine) {
      return NextResponse.json({ success: false, message: 'Medicine not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: medicine }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const medicine = await Medicine.findByPk(id);

    if (!medicine) {
      return NextResponse.json({ success: false, message: 'Medicine not found' }, { status: 404 });
    }

    const prevStock = Number(medicine.stock ?? 0);

    // Auto-detect categoryId if not provided or missing
    if (!body.categoryId && !medicine.categoryId) {
      body.categoryId = detectCategoryId(
        body.name || medicine.name,
        body.composition || medicine.composition,
        body.genericName || medicine.genericName
      );
    }

    await medicine.update(body);

    const newStockVal = Number(medicine.stock ?? 0);
    // When Stockist refills an out-of-stock medicine, append an inventory audit note on pending Stock Replenishment orders
    if (prevStock <= 0 && newStockVal > 0) {
      try {
        const affectedItems = await OrderItem.findAll({
          where: { medicineId: medicine.id },
          attributes: ['orderId'],
        });
        const orderIds = Array.from(new Set(affectedItems.map((i: any) => i.orderId)));
        if (orderIds.length > 0) {
          const openOrders = await Order.findAll({
            where: { id: orderIds },
            include: [{ model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine', attributes: ['id', 'name', 'stock'] }] }],
          });
          for (const ord of openOrders as any[]) {
            const norm = normalizeOrderStatus(ord.status);
            if (norm !== 'Stock Replenishment' && !ord.stockReplenishmentRequired) continue;
            const stillOut = (ord.items || []).some((it: any) => Number(it?.medicine?.stock ?? 0) <= 0);
            const timeline = parseTrackingTimeline(ord.trackingTimeline);
            timeline.push({
              status: norm,
              time: new Date().toISOString(),
              desc: stillOut
                ? `Stock refilled for ${medicine.name} (New Stock: ${newStockVal}). Some items in order still need restocking.`
                : `Stock refilled for ${medicine.name} (New Stock: ${newStockVal}). All items now in stock — ready to move to Packaging Pending!`,
              department: 'Inventory / Stock',
              updatedBy: 'Stockist Update',
            });
            await ord.update({ trackingTimeline: JSON.stringify(timeline) });
          }
        }
      } catch (stockSyncErr) {
        console.warn('[Stock Refill Timeline Sync Warning]:', stockSyncErr);
      }
    }

    // If medicine is activated, automatically ensure its category is also active!
    if (medicine.isActive || body.isActive || body.contentStatus === 'Approved') {
      await ensureCategoryActiveForMedicine(medicine.categoryId || body.categoryId);
    }

    if (body.minStockAlertThreshold || body.locationInWarehouse) {
      const inv = await Inventory.findOne({ where: { medicineId: id } });
      if (inv) {
        await inv.update({
          minStockAlertThreshold: body.minStockAlertThreshold ?? inv.minStockAlertThreshold,
          locationInWarehouse: body.locationInWarehouse ?? inv.locationInWarehouse
        });
      }
    }

    if (body.sections && Array.isArray(body.sections)) {
      // Get existing sections
      const existingSections = await MedicineSection.findAll({ where: { medicineId: id } });
      const existingIds = existingSections.map(s => s.id);
      
      const updatedIds: number[] = [];
      
      for (const section of body.sections) {
        if (section.id && existingIds.includes(section.id)) {
          // Update existing
          await MedicineSection.update({
            title: section.title,
            content: section.content,
            sortOrder: section.sortOrder
          }, { where: { id: section.id } });
          updatedIds.push(section.id);
        } else {
          // Create new
          const newSec = await MedicineSection.create({
            medicineId: Number(id),
            title: section.title,
            content: section.content,
            sortOrder: section.sortOrder
          });
          updatedIds.push(newSec.id);
        }
      }
      
      // Delete removed sections
      const toDelete = existingIds.filter(id => !updatedIds.includes(id));
      if (toDelete.length > 0) {
        await MedicineSection.destroy({ where: { id: toDelete } });
      }

      // Keep parent medicines summary columns synchronized with edited/AI-generated sections
      const syncPayload = buildMedicineSyncUpdate(
        medicine,
        body.sections,
        !body.description || !body.sideEffects || !body.dosage
      );
      if (Object.keys(syncPayload).length > 0) {
        await ensureMedicineTextColumns(sequelize);
        await medicine.update(syncPayload);
      }
    }

    await clearMedicinesCache();

    return NextResponse.json({ success: true, message: 'Medicine updated successfully', data: medicine }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const medicine = await Medicine.findByPk(id);

    if (!medicine) {
      return NextResponse.json({ success: false, message: 'Medicine not found' }, { status: 404 });
    }

    const numId = Number(id);

    // 1. Clean up dependent child records across carts, matches, inventory, sections, and reviews
    try {
      await DraftCartItem.destroy({ where: { medicineId: numId } });
      await MatchedProduct.destroy({ where: { productId: numId } });
      await Inventory.destroy({ where: { medicineId: numId } });
      await MedicineSection.destroy({ where: { medicineId: numId } });
      await Review.destroy({ where: { medicineId: numId } });
    } catch (cleanupErr) {
      console.warn('[Delete Medicine] Child cleanup note:', cleanupErr);
    }

    // 2. Wrap delete with FK checks toggle to guarantee no DB constraint aborts
    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 0;');
    } catch (e) {}

    await medicine.destroy();

    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;');
    } catch (e) {}
    
    await clearMedicinesCache();

    return NextResponse.json({ success: true, message: 'Medicine deleted successfully' }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
