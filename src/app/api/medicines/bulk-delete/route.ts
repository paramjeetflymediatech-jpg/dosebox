export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { 
  Medicine, 
  Inventory, 
  MedicineSection, 
  DraftCartItem, 
  MatchedProduct, 
  Review 
} from '../../../../models';
import sequelize from '../../../../config/database';
import redisClient from '../../../../config/redis';

async function clearMedicinesCache() {
  if (redisClient.isOpen) {
    try {
      const keys = await redisClient.keys('medicines:*');
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    } catch (cacheErr) {
      console.warn('[Redis Cache Clear Failed]', cacheErr);
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ids } = body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Invalid or missing ids array' },
        { status: 400 }
      );
    }

    const numericIds = ids.map((id: any) => Number(id)).filter((id: number) => !isNaN(id) && id > 0);
    if (numericIds.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No valid numeric IDs provided' },
        { status: 400 }
      );
    }

    // 1. Clean up dependent child records across carts, matches, inventory, sections, and reviews
    try {
      await DraftCartItem.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
      await MatchedProduct.destroy({ where: { productId: { [Op.in]: numericIds } } });
      await Inventory.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
      await MedicineSection.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
      await Review.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
    } catch (cleanupErr) {
      console.warn('[Bulk Delete] Non-blocking child record cleanup:', cleanupErr);
    }

    // 2. Temporarily disable FK checks to ensure safe removal even if loose constraints exist
    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 0;');
    } catch (e) {}

    // Delete the medicines
    const deletedCount = await Medicine.destroy({
      where: {
        id: { [Op.in]: numericIds }
      }
    });

    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;');
    } catch (e) {}

    await clearMedicinesCache();

    return NextResponse.json({
      success: true,
      message: `Successfully deleted ${deletedCount} medicine${deletedCount === 1 ? '' : 's'}.`,
      deletedCount
    }, { status: 200 });
  } catch (error: any) {
    console.error('Failed to bulk delete medicines:', error);
    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;');
    } catch (e) {}
    return NextResponse.json({
      success: false,
      message: error?.message || 'Failed to delete selected medicines'
    }, { status: 500 });
  }
}
