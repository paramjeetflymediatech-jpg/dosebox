export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizeRoles } from '../../../../middleware/auth';
import { Medicine, Brand, Category, MedicineSection, Inventory } from '../../../../models';
import redisClient from '../../../../config/redis';
import { resolveOrCreateCategory, ensureCategoryActiveForMedicine, slugify } from '@/lib/autoCategorize';
import { Sequelize } from 'sequelize';
import * as XLSX from 'xlsx';

export async function POST(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;
    const roleAuth = authorizeRoles(userAuth, 'Admin', 'SuperAdmin', 'Pharmacist', 'Medico', 'Leadership');
    if (roleAuth instanceof NextResponse) return roleAuth;

    const formData = (await req.formData()) as any;
    const file = (formData as any).get('file') as File;
    const statusParam = (formData as any).get('status') as string; // 'Approved' | 'Draft'
    const defaultStatus = statusParam === 'Draft' ? 'Draft' : 'Approved';

    if (!file) {
      return NextResponse.json({ success: false, message: 'No file uploaded' }, { status: 400 });
    }

    const fileName = file.name.toLowerCase();
    const isExcel = fileName.endsWith('.xlsx') || fileName.endsWith('.xls');
    const isCsv = fileName.endsWith('.csv');

    if (!isExcel && !isCsv) {
      return NextResponse.json({ success: false, message: 'Only CSV and Excel (.xlsx/.xls) files are supported.' }, { status: 400 });
    }

    let rows: Record<string, string>[] = [];

    const KNOWN_EXACT_HEADERS = new Set([
      'id', 'name', 'brand name', 'medicine name', 'product name', 'item name', 'medicine',
      'generic name', 'genericname', 'composition/salt name', 'composition', 'salt name',
      'salt', 'active ingredient', 'molecules', 'marketed by', 'manufacturer', 'brand',
      'mfg by', 'company', 'make', 'dosebox rate', 'discount price', 'discountprice',
      'offer price', 'sale price', 'selling price', 'our price', 'mrp', 'price', 'rate',
      'maximum retail price', 'pack size', 'packsize', 'packaging', 'packing', 'package size',
      'unit', 'storage requirement', 'storageinstructions', 'storage instructions', 'storage',
      'storage conditions', 'storage condition', 'dosage', 'dose', 'how to use', 'usage',
      'administration', 'dosage instructions', 'directions', 'direction for use',
      'description', 'details', 'overview', 'about', 'uses', 'indications',
      'product description', 'side effects', 'sideeffects', 'side_effects', 'adverse effects',
      'adverse reactions', 'side effect', 'pap offer', 'papoffer', 'pap', 'hsn code',
      'hsn_code', 'hsncode', 'hsn code/sac', 'hsn/sac', 'hsn', 'prescription required',
      'prescriptionrequired', 'rx required', 'rx', 'prescription', 'category', 'categories',
      'category name', 'department', 'specialty', 'speciality', 'therapeutic class',
      'therapeutic category', 'therapy', 'condition', 'group', 'class', 'sub category',
      'stock', 'status', 'contentstatus', 'is active', 'image', 'images', 'image url', 'photo'
    ]);

    // --- Helper: extract category name from a "CATEGORY (...)" context row ---
    // Only matches short section-divider rows (<= 4 non-empty cells, no HTML prose)
    const extractCategoryFromRow = (row: any[]): string | null => {
      const nonEmpty = row.map(c => String(c ?? '').trim()).filter(Boolean);
      if (nonEmpty.length === 0 || nonEmpty.length > 4) return null;
      if (nonEmpty.some(c => c.length > 180 || /<[a-z!/][^>]*>/i.test(c))) return null;

      const rowStr = nonEmpty.join('\t');
      const lower = rowStr.toLowerCase();
      if (
        !lower.includes('category (by specialty)') &&
        !lower.includes('category (by speciality)') &&
        !lower.includes('category (by condition)') &&
        !lower.includes('category:')
      ) return null;

      const condMatch = rowStr.match(/BY\s*\(CONDITION\)\s*(.+?)(?:$|\t|\r|\n)/i);
      const specMatch = rowStr.match(/CATEGORY\s*\(BY SPECIALI?TY\)\s*(.+?)(?:\/\/|$|\t|\r|\n)/i);
      const colonMatch = rowStr.match(/CATEGORY\s*:\s*(.+?)(?:\/\/|$|\t|\r|\n)/i);

      if (condMatch) return condMatch[1].trim();
      if (specMatch) return specMatch[1].trim();
      if (colonMatch) return colonMatch[1].trim();
      return null;
    };

    // --- Helper: is this row a column-header row ---
    // Inspects individual cells so HTML descriptions mentioning words like "composition" never hijack headers
    const isHeaderRow = (row: any[]): boolean => {
      const cells = row.map(c => String(c ?? '').trim());
      if (cells.some(c => c.length > 150 || /<[a-z!/][^>]*>/i.test(c))) {
        return false;
      }

      const lowerCells = cells.map(c => c.toLowerCase()).filter(Boolean);
      if (lowerCells.length === 0) return false;

      const exactMatches = lowerCells.filter(c => KNOWN_EXACT_HEADERS.has(c) || c.startsWith('section:'));
      return exactMatches.length >= 2;
    };

    // --- Unified Parsing with XLSX (handles XLSX, XLS, and multi-line quoted CSV flawlessly) ---
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array', raw: false });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

    let currentHeaders: string[] = [];
    const originalSectionTitles: Record<string, string> = {};
    let currentCategory = '';

    const setHeadersFromRow = (row: any[]) => {
      currentHeaders = row.map(h => {
        const trimmed = String(h ?? '').trim();
        const lower = trimmed.toLowerCase();
        if (lower.startsWith('section:')) {
          const origTitle = trimmed.replace(/^section:\s*/i, '').trim();
          if (origTitle && !originalSectionTitles[lower]) {
            originalSectionTitles[lower] = origTitle;
          }
        }
        return lower;
      });
    };

    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row || row.every(c => !String(c ?? '').trim())) continue;

      // Detect category context rows (e.g. "CATEGORY (BY SPECIALTY)...")
      const detectedCat = extractCategoryFromRow(row);
      if (detectedCat) { currentCategory = detectedCat; continue; }

      // Detect header row (first header row or re-usable section headers)
      if (isHeaderRow(row)) {
        setHeadersFromRow(row);
        continue;
      }

      // If headers not encountered yet, use current row as headers
      if (currentHeaders.length === 0) {
        setHeadersFromRow(row);
        continue;
      }

      const rowDataObj: Record<string, string> = {};
      if (currentCategory) rowDataObj._category = currentCategory;

      currentHeaders.forEach((h, index) => {
        const val = String(row[index] ?? '').trim();
        if (h) {
          // If key not set or incoming value is non-empty, keep it
          // This prevents duplicate columns with empty string from erasing non-empty values
          if (!rowDataObj[h] || val) {
            rowDataObj[h] = val;
          }
        }
      });

      // Ensure row has at least some data values
      const hasValues = Object.entries(rowDataObj).some(([k, v]) => k !== '_category' && v !== '');
      if (hasValues) {
        rows.push(rowDataObj);
      }
    }

    // --- Comprehensive Header Mapping & Normalization ---
    rows = rows.map(row => {
      const normalizedRow: Record<string, string> = {};
      Object.entries(row).forEach(([k, v]) => {
        const lowerKey = k.trim().toLowerCase().replace(/^"|"$/g, '');
        let mappedKey = lowerKey;
        
        // Brand / Medicine Name
        if (
          lowerKey === 'name' ||
          lowerKey === 'brand name' || 
          lowerKey === 'medicine name' || 
          lowerKey === 'product name' || 
          lowerKey === 'item name' ||
          lowerKey === 'medicine'
        ) {
          mappedKey = 'name';
        }
        // Generic / Composition
        else if (
          lowerKey === 'generic name' || 
          lowerKey === 'genericname' || 
          lowerKey === 'composition/salt name' || 
          lowerKey === 'composition' || 
          lowerKey === 'salt name' ||
          lowerKey === 'salt' ||
          lowerKey === 'active ingredient' ||
          lowerKey === 'molecules'
        ) {
          mappedKey = 'genericname';
        }
        // Manufacturer / Brand
        else if (
          lowerKey === 'marketed by' || 
          lowerKey === 'manufacturer' || 
          lowerKey === 'brand' ||
          lowerKey === 'mfg by' ||
          lowerKey === 'company' ||
          lowerKey === 'make'
        ) {
          mappedKey = 'manufacturer';
        }
        // Discount Price
        else if (
          lowerKey === 'dosebox rate' || 
          lowerKey === 'discount price' || 
          lowerKey === 'discountprice' || 
          lowerKey === 'offer price' ||
          lowerKey === 'sale price' ||
          lowerKey === 'selling price' ||
          lowerKey === 'our price'
        ) {
          mappedKey = 'discountprice';
        }
        // Price / MRP
        else if (
          lowerKey === 'mrp' || 
          lowerKey === 'price' || 
          lowerKey === 'rate' ||
          lowerKey === 'maximum retail price'
        ) {
          mappedKey = 'price';
        }
        // Pack Size
        else if (
          lowerKey === 'pack size' || 
          lowerKey === 'packsize' || 
          lowerKey === 'packaging' ||
          lowerKey === 'packing' ||
          lowerKey === 'package size' ||
          lowerKey === 'unit'
        ) {
          mappedKey = 'packsize';
        }
        // Storage Instructions
        else if (
          lowerKey === 'storage requirement' || 
          lowerKey === 'storageinstructions' || 
          lowerKey === 'storage instructions' || 
          lowerKey === 'storage' ||
          lowerKey === 'storage conditions' ||
          lowerKey === 'storage condition'
        ) {
          mappedKey = 'storageinstructions';
        }
        // Dosage / Administration
        else if (
          lowerKey === 'dosage' ||
          lowerKey === 'dose' ||
          lowerKey === 'how to use' ||
          lowerKey === 'usage' ||
          lowerKey === 'administration' ||
          lowerKey === 'dosage instructions' ||
          lowerKey === 'directions' ||
          lowerKey === 'direction for use'
        ) {
          mappedKey = 'dosage';
        }
        // Description / Overview / Uses
        else if (
          lowerKey === 'description' ||
          lowerKey === 'details' ||
          lowerKey === 'overview' ||
          lowerKey === 'about' ||
          lowerKey === 'uses' ||
          lowerKey === 'indications' ||
          lowerKey === 'product description'
        ) {
          mappedKey = 'description';
        }
        // Side Effects
        else if (
          lowerKey === 'side effects' ||
          lowerKey === 'sideeffects' ||
          lowerKey === 'side_effects' ||
          lowerKey === 'adverse effects' ||
          lowerKey === 'adverse reactions' ||
          lowerKey === 'side effect'
        ) {
          mappedKey = 'sideeffects';
        }
        // PAP Offer
        else if (lowerKey === 'pap offer' || lowerKey === 'papoffer' || lowerKey === 'pap') {
          mappedKey = 'papoffer';
        }
        // HSN Code
        else if (
          lowerKey === 'hsn code' || 
          lowerKey === 'hsn_code' || 
          lowerKey === 'hsncode' || 
          lowerKey === 'hsn code/sac' || 
          lowerKey === 'hsn/sac' || 
          lowerKey === 'hsn'
        ) {
          mappedKey = 'hsncode';
        }
        // Prescription Required
        else if (
          lowerKey === 'prescription required' || 
          lowerKey === 'prescriptionrequired' || 
          lowerKey === 'rx required' || 
          lowerKey === 'rx' ||
          lowerKey === 'prescription'
        ) {
          mappedKey = 'prescriptionrequired';
        }
        // Category
        else if (
          lowerKey === 'category' || 
          lowerKey === 'categories' || 
          lowerKey === 'category name' ||
          lowerKey === 'department' ||
          lowerKey === 'specialty' ||
          lowerKey === 'speciality' ||
          lowerKey === 'therapeutic class' ||
          lowerKey === 'therapeutic category' ||
          lowerKey === 'therapy' ||
          lowerKey === 'condition' ||
          lowerKey === 'group' ||
          lowerKey === 'class' ||
          lowerKey === 'sub category'
        ) {
          mappedKey = 'category';
        }
        // Images
        else if (
          lowerKey === 'image' ||
          lowerKey === 'images' ||
          lowerKey === 'image url' ||
          lowerKey === 'photo'
        ) {
          mappedKey = 'image';
        }
        // Status
        else if (lowerKey === 'status' || lowerKey === 'contentstatus') {
          mappedKey = 'status';
        }
        
        if (!normalizedRow[mappedKey] || v) {
          normalizedRow[mappedKey] = v;
        }
      });

      // Special case: copy genericname to composition if missing
      if (normalizedRow['genericname'] && !normalizedRow['composition']) {
        normalizedRow['composition'] = normalizedRow['genericname'];
      }
      if (normalizedRow['name'] && !normalizedRow['genericname']) {
        normalizedRow['genericname'] = normalizedRow['name'];
      }
      
      // Defaults for missing required fields
      if (!normalizedRow['stock']) normalizedRow['stock'] = '100';
      return normalizedRow;
    });

    // --- Pre-resolve Brand IDs (findOrCreate by manufacturer name) ---
    const brandCache: Record<string, number> = {};
    const getBrandId = async (manufacturerName: string): Promise<number> => {
      const key = manufacturerName.trim().toLowerCase();
      if (brandCache[key]) return brandCache[key];
      const name = manufacturerName.trim() || 'General';
      const slug = slugify(name);
      const [brand] = await (Brand as any).findOrCreate({ where: { slug }, defaults: { name, slug } });
      brandCache[key] = brand.id;
      return brand.id;
    };

    // Validation: require name column
    if (rows.length > 0) {
      const firstRowKeys = Object.keys(rows[0]);
      if (!firstRowKeys.includes('name')) {
        return NextResponse.json({
          success: false,
          message: `File is missing required column: Name / BRAND NAME.`
        }, { status: 400 });
      }
    }

    // Ensure dosage and storageInstructions columns support full clinical instructions (>255 chars)
    try {
      const seq = (Medicine as any).sequelize;
      if (seq) {
        const [cols]: any = await seq.query(
          "SHOW COLUMNS FROM medicines WHERE Field IN ('dosage', 'storageInstructions')"
        );
        const needsAlter = Array.isArray(cols) && cols.some((c: any) => String(c.Type || '').toLowerCase().startsWith('varchar'));
        if (needsAlter) {
          await seq.query('ALTER TABLE medicines MODIFY COLUMN dosage TEXT NOT NULL, MODIFY COLUMN storageInstructions TEXT NULL');
          console.log('[Upload-CSV] Automatically widened dosage & storageInstructions columns to TEXT.');
        }
      }
    } catch (schemaErr) {
      console.warn('[Upload-CSV Schema Check Warning]:', schemaErr);
    }

    let successCount = 0;
    let errorCount = 0;
    let createdCount = 0;
    let updatedCount = 0;
    const affectedCategoryIds = new Set<number>();

    for (const rowData of rows) {
      if (!rowData.name) continue;
      try {
        let imagesArr = '[]';
        if (rowData.images) {
          imagesArr = rowData.images;
        } else if (rowData.image) {
          imagesArr = JSON.stringify([rowData.image]);
        }

        // 1. Resolve brandId: prefer explicit column, else use manufacturer name
        let brandId: number;
        if (rowData.brandid && !isNaN(parseInt(rowData.brandid, 10))) {
          brandId = parseInt(rowData.brandid, 10);
        } else {
          const brandName = rowData.manufacturer || rowData.name.split(' ')[0] || 'General';
          brandId = await getBrandId(brandName);
        }

        // 2. Resolve Category Dynamically
        let categoryId: number;
        if (rowData.categoryid && !isNaN(parseInt(rowData.categoryid, 10))) {
          categoryId = parseInt(rowData.categoryid, 10);
        } else {
          const rawCatName = (rowData.category || rowData._category || '').trim();
          const validCatName = rawCatName && rawCatName.toLowerCase() !== 'general' ? rawCatName : null;

          const resolvedCat = await resolveOrCreateCategory(
            validCatName,
            rowData.name,
            rowData.composition || rowData.genericname,
            rowData.genericname
          );
          categoryId = resolvedCat.id;
        }
        affectedCategoryIds.add(categoryId);

        // 3. Extract dynamic sections if present in row (e.g. from exported excel with Section: ...)
        const sectionKeys = Object.keys(rowData).filter(k => k.startsWith('section:'));
        const extractedSections: Array<{ title: string; content: string }> = [];

        sectionKeys.forEach(secKey => {
          const secTitle = originalSectionTitles[secKey] || secKey.replace(/^section:\s*/i, '').trim();
          const secContent = rowData[secKey]?.trim();
          if (secContent) {
            extractedSections.push({ title: secTitle, content: secContent });
          }
        });

        const cleanName = rowData.name.trim();

        // Case-insensitive & trimmed lookup so exported/distributor names always match existing rows
        let existingMed: any = await (Medicine as any).findOne({
          where: { name: cleanName },
          include: [{ model: MedicineSection, as: 'sections' }]
        });
        if (!existingMed) {
          existingMed = await (Medicine as any).findOne({
            where: Sequelize.where(
              Sequelize.fn('LOWER', Sequelize.fn('TRIM', Sequelize.col('name'))),
              cleanName.toLowerCase()
            ),
            include: [{ model: MedicineSection, as: 'sections' }]
          });
        }

        const isStaticFallback = (val?: string | null): boolean => {
          if (!val) return true;
          const v = val.trim();
          if (!v || v.toLowerCase() === 'unknown') return true;
          return (
            v.includes('Formulated for clinical therapeutic management under medical guidance') ||
            v.includes('Take as prescribed by your treating physician or oncologist according to clinical instructions') ||
            v.includes('Common side effects may include mild gastrointestinal discomfort, dizziness, or headache depending on individual tolerance') ||
            v.includes('is a high-grade pharmaceutical formulation containing active ingredient')
          );
        };

        const extractFromSections = (sectionsList: Array<{ title: string; content: string }>) => {
          let introPart = '';
          let usesPart = '';
          let side = '';
          let dose = '';
          let store = '';

          for (const sec of sectionsList) {
            const lowerT = (sec.title || '').toLowerCase();
            if (lowerT.includes('introduction')) introPart = sec.content;
            else if (lowerT.includes('uses') && !lowerT.includes('how to use')) usesPart = sec.content;
            else if (!introPart && lowerT.includes('about')) introPart = sec.content;

            if (!side && lowerT.includes('side effect')) side = sec.content;
            if (!dose && (lowerT.includes('how to use') || lowerT.includes('dosage'))) dose = sec.content;
            if (!store && (lowerT.includes('storage') || lowerT.includes('conditions'))) store = sec.content;
          }

          const desc = introPart && usesPart
            ? `${introPart}\n\n${usesPart}`
            : (introPart || usesPart || '');
          return { desc, side, dose, store };
        };

        // 4. Populate rich medicine information from CSV sections, DB sections, or existing rich columns
        let resolvedDescription = rowData.description?.trim();
        let resolvedSideEffects = rowData.sideeffects?.trim();
        let resolvedDosage = rowData.dosage?.trim();
        let resolvedStorage = rowData.storageinstructions?.trim();
        let resolvedPackSize = rowData.packsize?.trim();

        if (extractedSections.length > 0) {
          const parsed = extractFromSections(extractedSections);
          if (parsed.desc) resolvedDescription = parsed.desc;
          if (isStaticFallback(resolvedSideEffects) && parsed.side) resolvedSideEffects = parsed.side;
          if (isStaticFallback(resolvedDosage) && parsed.dose) resolvedDosage = parsed.dose;
          if (!resolvedStorage && parsed.store) resolvedStorage = parsed.store;
        }

        // Recover from DB MedicineSections if CSV row lacked sections (e.g. distributor sheet upload)
        if (existingMed) {
          const dbSections = Array.isArray(existingMed.sections)
            ? existingMed.sections.map((s: any) => ({ title: s.title, content: s.content }))
            : [];
          if (dbSections.length > 0) {
            const dbParsed = extractFromSections(dbSections);
            if (isStaticFallback(resolvedDescription) && dbParsed.desc) resolvedDescription = dbParsed.desc;
            if (isStaticFallback(resolvedSideEffects) && dbParsed.side) resolvedSideEffects = dbParsed.side;
            if (isStaticFallback(resolvedDosage) && dbParsed.dose) resolvedDosage = dbParsed.dose;
            if (!resolvedStorage && dbParsed.store) resolvedStorage = dbParsed.store;
          }

          // Preserve non-static existing details if incoming row didn't supply them
          if (isStaticFallback(resolvedDescription) && !isStaticFallback(existingMed.description)) {
            resolvedDescription = existingMed.description;
          }
          if (isStaticFallback(resolvedSideEffects) && !isStaticFallback(existingMed.sideEffects)) {
            resolvedSideEffects = existingMed.sideEffects;
          }
          if (isStaticFallback(resolvedDosage) && !isStaticFallback(existingMed.dosage)) {
            resolvedDosage = existingMed.dosage;
          }
          if (!resolvedStorage && existingMed.storageInstructions) {
            resolvedStorage = existingMed.storageInstructions;
          }
          if (!resolvedPackSize && existingMed.packSize) {
            resolvedPackSize = existingMed.packSize;
          }
        }

        // Dynamic Non-Null Intelligent Medical Fallbacks:
        const genericOrComp = rowData.genericname || rowData.composition || rowData.name;

        if (!resolvedDescription) {
          resolvedDescription = `<p><strong>${rowData.name}</strong> contains active ingredient <strong>${genericOrComp}</strong>. Formulated for clinical therapeutic management under medical guidance.</p>`;
        }

        if (!resolvedDosage || resolvedDosage.toLowerCase() === 'unknown') {
          resolvedDosage = `Take as prescribed by your treating physician or oncologist according to clinical instructions.`;
        }

        if (!resolvedStorage) {
          resolvedStorage = `Store below 25°C in a cool, dry place. Protect from direct heat, light, and moisture.`;
        }

        if (!resolvedSideEffects) {
          resolvedSideEffects = `<p>Common side effects may include mild gastrointestinal discomfort, dizziness, or headache depending on individual tolerance. Contact your doctor immediately if severe reactions occur.</p>`;
        }

        if (!resolvedPackSize) {
          resolvedPackSize = '1 Unit / Pack';
        }

        // Row status: if row has Status column (e.g. 'Approved') use it, else defaultStatus
        const rowStatus = rowData.status && ['Approved', 'Draft', 'Under Review', 'Rejected'].includes(rowData.status)
          ? rowData.status
          : defaultStatus;

        // Prescription required: handles 'yes', 'no', 'true', 'false'
        const rxReq = rowData.prescriptionrequired
          ? (rowData.prescriptionrequired.toLowerCase() === 'no' || rowData.prescriptionrequired.toLowerCase() === 'false' ? false : true)
          : true;

        const medicineData = {
          name: rowData.name,
          genericName: genericOrComp,
          manufacturer: rowData.manufacturer || 'Standard Care Healthcare',
          composition: genericOrComp,
          dosage: resolvedDosage,
          description: resolvedDescription,
          sideEffects: resolvedSideEffects,
          storageInstructions: resolvedStorage,
          papOffer: rowData.papoffer || undefined,
          packSize: resolvedPackSize,
          price: parseFloat(rowData.price || '0'),
          discountPrice: rowData.discountprice ? parseFloat(rowData.discountprice) : undefined,
          stock: parseInt(rowData.stock || '100', 10),
          categoryId,
          brandId,
          supplierId: rowData.supplierid ? parseInt(rowData.supplierid, 10) : undefined,
          hsnCode: rowData.hsncode || rowData.hsn || undefined,
          images: imagesArr,
          prescriptionRequired: rxReq,
          contentStatus: rowStatus,
          isActive: true
        };

        let currentMedId: number;

        if (existingMed) {
          await existingMed.update(medicineData);
          currentMedId = existingMed.id;
          updatedCount++;
        } else {
          const newMed = await (Medicine as any).create(medicineData);
          currentMedId = newMed.id;
          createdCount++;
        }

        // Ensure inventory record
        await (Inventory as any).findOrCreate({
          where: { medicineId: currentMedId },
          defaults: {
            medicineId: currentMedId,
            minStockAlertThreshold: 10,
            locationInWarehouse: 'Unassigned'
          }
        }).catch(() => {});

        // Save dynamic sections if present in the imported row
        if (extractedSections.length > 0) {
          await (MedicineSection as any).destroy({ where: { medicineId: currentMedId } }).catch(() => {});
          
          for (let sIdx = 0; sIdx < extractedSections.length; sIdx++) {
            const sec = extractedSections[sIdx];
            await (MedicineSection as any).create({
              medicineId: currentMedId,
              title: sec.title,
              content: sec.content,
              sortOrder: sIdx
            }).catch(() => {});
          }
        }

        successCount++;
      } catch (err) {
        errorCount++;
        console.error('Row failed:', rowData.name, err);
      }
    }

    // 1. Ensure all affected categories are marked active
    for (const catId of Array.from(affectedCategoryIds)) {
      await ensureCategoryActiveForMedicine(catId);
    }

    // 2. Clear Redis cache completely so list reflects changes immediately
    if (redisClient.isOpen) {
      try {
        const keys = await redisClient.keys('medicines:*');
        if (keys.length > 0) {
          await redisClient.del(keys);
          console.log('[Redis] Cleared medicines caches on bulk upload:', keys.length);
        }
      } catch (cacheErr) {
        console.warn('[Redis Cache Clear Failed]', cacheErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Catalog processed successfully! ✅ Added: ${createdCount}, 🔄 Updated: ${updatedCount}, ❌ Failed: ${errorCount}. All generated descriptions and sections have been preserved and synchronized.`,
      data: {
        totalProcessed: successCount,
        created: createdCount,
        updated: updatedCount,
        failed: errorCount,
        status: defaultStatus
      }
    }, { status: 200 });
  } catch (error: any) {
    console.error('[Upload-CSV Route Error]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
