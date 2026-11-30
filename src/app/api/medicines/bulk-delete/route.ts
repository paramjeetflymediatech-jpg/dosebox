export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { Medicine, Inventory, MedicineSection } from '../../../../models';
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

    // Clean up dependent records gracefully (prevent foreign key constraint blocks)
    try {
      await Inventory.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
      await MedicineSection.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
    } catch (cleanupErr) {
      console.warn('[Bulk Delete] Non-blocking child record cleanup:', cleanupErr);
    }

    // Delete the medicines
    const deletedCount = await Medicine.destroy({
      where: {
        id: { [Op.in]: numericIds }
      }
    });

    await clearMedicinesCache();

    return NextResponse.json({
      success: true,
      message: `Successfully deleted ${deletedCount} medicine${deletedCount === 1 ? '' : 's'}.`,
      deletedCount
    }, { status: 200 });
  } catch (error: any) {
    console.error('Failed to bulk delete medicines:', error);
    return NextResponse.json({
      success: false,
      message: error?.message || 'Failed to delete selected medicines'
    }, { status: 500 });
  }
}
