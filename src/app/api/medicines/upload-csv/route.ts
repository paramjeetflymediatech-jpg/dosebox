export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizeRoles } from '../../../../middleware/auth';
import { Medicine, Brand, Category, MedicineSection, Inventory } from '../../../../models';
import redisClient from '../../../../config/redis';
import { resolveOrCreateCategory, ensureCategoryActiveForMedicine, slugify } from '@/lib/autoCategorize';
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

    // --- Helper: extract category name from a "CATEGORY (...)" context row ---
    const extractCategoryFromRow = (rowStr: string): string | null => {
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
    const isHeaderRow = (rowStr: string) => {
      const lower = rowStr.toLowerCase();
      return (
        lower.includes('brand name') ||
        lower.includes('generic name') ||
        lower.includes('composition') ||
        lower.includes('medicine name') ||
        lower.includes('product name') ||
        (lower.includes('name') && (lower.includes('price') || lower.includes('mrp') || lower.includes('stock') || lower.includes('hsn') || lower.includes('rate') || lower.includes('brand') || lower.includes('category')))
      );
    };

    // --- Unified Parsing with XLSX (handles XLSX, XLS, and multi-line quoted CSV flawlessly) ---
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array', raw: false });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

    let currentHeaders: string[] = [];
    let currentCategory = '';

    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row || row.every(c => !String(c ?? '').trim())) continue;
      const rowStr = row.map(c => String(c ?? '')).join('\t');

      // Detect category context rows (e.g. "CATEGORY (BY SPECIALTY)...")
      const detectedCat = extractCategoryFromRow(rowStr);
      if (detectedCat) { currentCategory = detectedCat; continue; }

      // Detect header row (first header row or re-usable section headers)
      if (isHeaderRow(rowStr)) {
        currentHeaders = row.map(h => String(h).trim().toLowerCase());
        continue;
      }

      // If headers not encountered yet, use current row as headers
      if (currentHeaders.length === 0) {
        currentHeaders = row.map(h => String(h).trim().toLowerCase());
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
        const sectionKeys = Object.keys(rowData).filter(k => k.startsWith('section: '));
        const extractedSections: Array<{ title: string; content: string }> = [];

        sectionKeys.forEach(secKey => {
          const secTitle = secKey.replace(/^section:\s*/i, '').trim();
          const secContent = rowData[secKey]?.trim();
          if (secContent) {
            extractedSections.push({ title: secTitle, content: secContent });
          }
        });

        // Check if medicine already exists in DB
        const existingMed: any = await (Medicine as any).findOne({ where: { name: rowData.name } });

        // 4. Populate rich medicine information from sections or preserve existing generated descriptions
        let resolvedDescription = rowData.description?.trim();
        let resolvedSideEffects = rowData.sideeffects?.trim();
        let resolvedDosage = rowData.dosage?.trim();
        let resolvedStorage = rowData.storageinstructions?.trim();
        let resolvedPackSize = rowData.packsize?.trim();

        // If the row has generated sections, extract and merge them
        if (extractedSections.length > 0) {
          let introPart = '';
          let usesPart = '';

          extractedSections.forEach(sec => {
            const lowerT = sec.title.toLowerCase();
            if (lowerT.includes('introduction')) {
              introPart = sec.content;
            } else if (lowerT.includes('uses') && !lowerT.includes('how to use')) {
              usesPart = sec.content;
            } else if (!introPart && lowerT.includes('about')) {
              introPart = sec.content;
            }

            if (!resolvedSideEffects && lowerT.includes('side effect')) {
              resolvedSideEffects = sec.content;
            }
            if ((!resolvedDosage || resolvedDosage.toLowerCase() === 'unknown') && (lowerT.includes('how to use') || lowerT.includes('dosage'))) {
              resolvedDosage = sec.content;
            }
            if (!resolvedStorage && (lowerT.includes('storage') || lowerT.includes('conditions'))) {
              resolvedStorage = sec.content;
            }
          });

          // Combine Introduction and Uses for full, rich description
          if (introPart && usesPart) {
            resolvedDescription = `${introPart}\n\n${usesPart}`;
          } else if (introPart) {
            resolvedDescription = introPart;
          } else if (usesPart) {
            resolvedDescription = usesPart;
          }
        }

        // If existing medicine in DB already has rich details, preserve them! Never overwrite with generic fallbacks
        if (existingMed) {
          if (!resolvedDescription && existingMed.description) {
            resolvedDescription = existingMed.description;
          }
          if (!resolvedSideEffects && existingMed.sideEffects) {
            resolvedSideEffects = existingMed.sideEffects;
          }
          if ((!resolvedDosage || resolvedDosage.toLowerCase() === 'unknown') && existingMed.dosage && existingMed.dosage !== 'Unknown') {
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
