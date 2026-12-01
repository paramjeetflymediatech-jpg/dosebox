export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Op, col } from 'sequelize';
import { Medicine, Category, Brand, Inventory, MedicineSection, DraftCartItem, MatchedProduct, Review } from '../../../models';
import sequelize from '../../../config/database';
import redisClient from '../../../config/redis';
import { detectCategoryId, ensureCategoryActiveForMedicine } from '@/lib/autoCategorize';
import { buildMedicineSyncUpdate, ensureMedicineTextColumns } from '@/lib/medicineSections';

async function clearMedicinesCache() {
  if (redisClient.isOpen) {
    try {
      const keys = await redisClient.keys('medicines:*');
      if (keys.length > 0) {
        await redisClient.del(keys);
        console.log('[Redis] Cleared medicines caches:', keys.length);
      }
    } catch (cacheErr) {
      console.warn('[Redis Cache Clear Failed]', cacheErr);
    }
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const category = searchParams.get('category');
    const brand = searchParams.get('brand');
    const minPrice = searchParams.get('minPrice');
    const maxPrice = searchParams.get('maxPrice');
    const prescription = searchParams.get('prescription');
    const sortBy = searchParams.get('sortBy');
    const page = searchParams.get('page') || '1';
    const limit = searchParams.get('limit') || '10';
    const includeSections = searchParams.get('includeSections') === 'true';
    const contentStatus = searchParams.get('contentStatus');
    const pap = searchParams.get('pap');
    const isActiveParam = searchParams.get('isActive');

    const cacheKey = `medicines:list:${searchParams.toString()}`;
    
    if (redisClient.isOpen) {
      try {
        const cachedData = await redisClient.get(cacheKey);
        if (cachedData) {
          return NextResponse.json({ success: true, fromCache: true, ...JSON.parse(cachedData) }, { status: 200 });
        }
      } catch (cacheErr) {
        console.warn('[Redis Cache Read Failed]', cacheErr);
      }
    }

    const whereClause: any = {};

    if (search) {
      let searchTerm = search;
      if (searchTerm.toLowerCase() === 'pcm') {
        searchTerm = 'paracetamol';
      }

      // Split by spaces to allow "Galvus 50mg" to match "Galvus" and "50mg"
      const searchTerms = searchTerm.split(' ').filter(t => t.trim().length > 0);
      
      const searchConditions = searchTerms.map(term => ({
        [Op.or]: [
          { name: { [Op.like]: `%${term}%` } },
          { genericName: { [Op.like]: `%${term}%` } },
          { composition: { [Op.like]: `%${term}%` } },
          { manufacturer: { [Op.like]: `%${term}%` } },
          { '$categoryDetail.name$': { [Op.like]: `%${term}%` } },
          { '$brand.name$': { [Op.like]: `%${term}%` } }
        ]
      }));

      whereClause[Op.and] = searchConditions;
    }

    if (minPrice || maxPrice) {
      whereClause.price = {};
      if (minPrice) whereClause.price[Op.gte] = parseFloat(minPrice);
      if (maxPrice) whereClause.price[Op.lte] = parseFloat(maxPrice);
    }

    if (prescription !== null && prescription !== undefined) {
      whereClause.prescriptionRequired = prescription === 'true';
    }

    if (contentStatus) {
      whereClause.contentStatus = contentStatus;
    }

    if (pap === 'true') {
      whereClause.papOffer = {
        [Op.and]: [
          { [Op.ne]: null },
          { [Op.ne]: '' }
        ]
      };
    }

    if (isActiveParam !== 'all') {
      whereClause.isActive = isActiveParam === 'false' ? false : true;
    }

    const includeOptions: any[] = [
      { model: Brand, as: 'brand', attributes: ['id', 'name', 'slug'] }
    ];

    if (category) {
      includeOptions.push({
        model: Category,
        as: 'categoryDetail',
        where: { slug: category },
        attributes: ['id', 'name', 'slug']
      });
    } else {
      includeOptions.push({
        model: Category,
        as: 'categoryDetail',
        attributes: ['id', 'name', 'slug']
      });
    }

    if (brand && !whereClause.brandId) {
      includeOptions[0].where = { slug: brand };
    }

    if (includeSections) {
      includeOptions.push({
        model: MedicineSection,
        as: 'sections',
        attributes: ['title', 'content']
      });
    }

    let order: any[] = [['id', 'DESC']];
    if (sortBy) {
      switch (sortBy) {
        case 'newest': order = [['id', 'DESC']]; break;
        case 'oldest': order = [['id', 'ASC']]; break;
        case 'priceAsc': order = [['price', 'ASC']]; break;
        case 'priceDesc': order = [['price', 'DESC']]; break;
        case 'nameAsc': order = [['name', 'ASC']]; break;
        case 'nameDesc': order = [['name', 'DESC']]; break;
        case 'stockAsc': order = [['stock', 'ASC']]; break;
        case 'stockDesc': order = [['stock', 'DESC']]; break;
      }
    }

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const offset = (pageNum - 1) * limitNum;

    const { count, rows } = await Medicine.findAndCountAll({
      where: whereClause,
      include: includeOptions,
      order,
      limit: limitNum,
      offset
    });

    const totalPages = Math.ceil(count / limitNum);

    const responsePayload = {
      data: rows,
      pagination: {
        totalItems: count,
        totalPages,
        currentPage: pageNum,
        pageSize: limitNum
      }
    };

    if (redisClient.isOpen) {
      try {
        await redisClient.setEx(cacheKey, 300, JSON.stringify(responsePayload));
      } catch (cacheErr) {}
    }

    return NextResponse.json({ success: true, fromCache: false, ...responsePayload }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    // Note: Admin authentication should be applied here (e.g. verifyAuth)
    const body = await req.json();

    if (!body.categoryId) {
      body.categoryId = detectCategoryId(body.name, body.composition, body.genericName);
    }

    const medicine = await Medicine.create(body);
    
    if (medicine.isActive || body.isActive) {
      await ensureCategoryActiveForMedicine(medicine.categoryId);
    }
    
    await Inventory.create({
      medicineId: medicine.id,
      minStockAlertThreshold: body.minStockAlertThreshold || 10,
      locationInWarehouse: body.locationInWarehouse || 'Unassigned'
    });

    if (body.sections && Array.isArray(body.sections)) {
      for (const section of body.sections) {
        await MedicineSection.create({
          medicineId: medicine.id,
          title: section.title,
          content: section.content,
          sortOrder: section.sortOrder
        });
      }

      const syncPayload = buildMedicineSyncUpdate(medicine, body.sections);
      if (Object.keys(syncPayload).length > 0) {
        await ensureMedicineTextColumns(sequelize);
        await medicine.update(syncPayload);
      }
    }

    await clearMedicinesCache();

    return NextResponse.json({ success: true, message: 'Medicine created successfully', data: medicine }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.ids && Array.isArray(body.ids) && body.ids.length > 0) {
      const numericIds = body.ids.map((id: any) => Number(id)).filter((id: number) => !isNaN(id) && id > 0);
      try {
        await DraftCartItem.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
        await MatchedProduct.destroy({ where: { productId: { [Op.in]: numericIds } } });
        await Inventory.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
        await MedicineSection.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
        await Review.destroy({ where: { medicineId: { [Op.in]: numericIds } } });
      } catch (cleanupErr) {}

      try {
        await sequelize.query('SET FOREIGN_KEY_CHECKS = 0;');
      } catch (e) {}

      const deletedCount = await Medicine.destroy({ where: { id: { [Op.in]: numericIds } } });

      try {
        await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;');
      } catch (e) {}

      await clearMedicinesCache();
      return NextResponse.json({ success: true, message: `Successfully deleted ${deletedCount} medicine(s)`, deletedCount }, { status: 200 });
    }

    try {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 0;');
      await DraftCartItem.destroy({ where: {} }).catch(() => {});
      await MatchedProduct.destroy({ where: {} }).catch(() => {});
      await Inventory.destroy({ where: {} }).catch(() => {});
      await MedicineSection.destroy({ where: {} }).catch(() => {});
      await Review.destroy({ where: {} }).catch(() => {});
      await Medicine.destroy({ where: {} });
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;');
    } catch (e) {
      try { await sequelize.query('SET FOREIGN_KEY_CHECKS = 1;'); } catch (_) {}
      throw e;
    }

    await clearMedicinesCache();
    return NextResponse.json({ success: true, message: 'All medicines deleted successfully' }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
