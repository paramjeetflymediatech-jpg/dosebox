import { Category, Medicine } from '../models';

/**
 * Normalizes text to a clean URL-friendly slug
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'general';
}

/**
 * Capitalizes category name cleanly, preserving pharmaceutical acronyms (e.g. "ANTI BACTERIALS" -> "Anti Bacterials", "OTC" -> "OTC Medicines")
 */
export function formatCategoryTitle(str: string): string {
  if (!str) return 'General';
  const clean = str.trim();
  const lower = clean.toLowerCase();

  // Standardized mapping for known category variations
  if (lower === 'anti cancer' || lower === 'anticancer') return 'Anti Cancer';
  if (lower === 'anti bacterials' || lower === 'antibacterials' || lower === 'anti-bacterials' || lower === 'antibiotics') return 'Anti Bacterials';
  if (lower === 'otc' || lower === 'otc medicines' || lower === 'otc medicine' || lower === 'over the counter') return 'OTC Medicines';
  if (lower === 'gastro' || lower === 'gastroenterology' || lower === 'gastro care') return 'Gastro';
  if (lower === 'arthritis' || lower === 'arthritis care') return 'Arthritis';
  if (lower === 'vaccines' || lower === 'vaccine') return 'Vaccines';
  if (lower === 'anti fungals' || lower === 'antifungals' || lower === 'anti-fungals') return 'Anti Fungals';

  const words = clean.split(/\s+/);
  return words
    .map(w => {
      const upper = w.toUpperCase();
      if (upper === 'OTC' || upper === 'GI' || upper === 'CNS' || upper === 'IV' || upper === 'ENT') {
        return upper;
      }
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Automatically classifies pharmaceutical medicines based on medicine name, composition & generic name.
 * Returns the proper medical specialty/condition name.
 */
export function detectCategoryName(name: string = '', comp?: string | null, generic?: string | null): string {
  const text = `${name || ''} ${comp || ''} ${generic || ''}`.toLowerCase();

  // 1. Vaccines & Immunoglobulins
  if (
    text.includes('vaccine') || 
    text.includes('gardasil') || 
    text.includes('cervavac') || 
    text.includes('boostrix') || 
    text.includes('hexaxim') || 
    text.includes('hpv') || 
    text.includes('dpt') ||
    text.includes('pertussis') || 
    text.includes('tetanus') ||
    text.includes('rabies') ||
    text.includes('immunoglobulin')
  ) {
    return 'Vaccines';
  }

  // 2. Anti Bacterials & Antibiotics / Critical Care
  if (
    text.includes('dalbavancin') || 
    text.includes('meropenem') || 
    text.includes('sulbactam') || 
    text.includes('teicoplanin') || 
    text.includes('dalbavan') || 
    text.includes('dalbonova') || 
    text.includes('merowemb') || 
    text.includes('tecowem') ||
    text.includes('amoxicillin') ||
    text.includes('clavulanate') ||
    text.includes('azithromycin') ||
    text.includes('ceftriaxone') ||
    text.includes('cefixime') ||
    text.includes('cefuroxime') ||
    text.includes('ciprofloxacin') ||
    text.includes('levofloxacin') ||
    text.includes('moxifloxacin') ||
    text.includes('vancomycin') ||
    text.includes('linezolid') ||
    text.includes('colistin') ||
    text.includes('piperacillin') ||
    text.includes('tazobactam') ||
    text.includes('doxycycline') ||
    text.includes('antibiotic') ||
    text.includes('antibacterial')
  ) {
    return 'Anti Bacterials';
  }

  // 3. Anti Fungals
  if (
    text.includes('posaconazole') || 
    text.includes('fluconazole') ||
    text.includes('itraconazole') ||
    text.includes('voriconazole') ||
    text.includes('amphotericin') ||
    text.includes('caspofungin') ||
    text.includes('anidulafungin') ||
    text.includes('terbinafine') ||
    text.includes('ketoconazole') ||
    text.includes('antifungal')
  ) {
    return 'Anti Fungals';
  }

  // 4. Anti Virals
  if (
    text.includes('acyclovir') ||
    text.includes('valacyclovir') ||
    text.includes('ganciclovir') ||
    text.includes('remdesivir') ||
    text.includes('oseltamivir') ||
    text.includes('sofosbuvir') ||
    text.includes('velpatasvir') ||
    text.includes('tenofovir') ||
    text.includes('entecavir') ||
    text.includes('antiviral')
  ) {
    return 'Anti Virals';
  }

  // 5. Arthritis & Orthopaedics
  if (
    text.includes('teriparatide') || 
    text.includes('bonmax') || 
    text.includes('terifrac') || 
    text.includes('nu pth') ||
    text.includes('zoledronic') ||
    text.includes('ibandronic') ||
    text.includes('arthritis') ||
    text.includes('rheumatology') ||
    text.includes('osteoarthritis') ||
    text.includes('osteoporosis')
  ) {
    return 'Arthritis';
  }

  // 6. Diabetes Care & Endocrinology
  if (
    text.includes('metformin') ||
    text.includes('glimepiride') ||
    text.includes('gliclazide') ||
    text.includes('sitagliptin') ||
    text.includes('vildagliptin') ||
    text.includes('linagliptin') ||
    text.includes('teneligliptin') ||
    text.includes('dapagliflozin') ||
    text.includes('empagliflozin') ||
    text.includes('semaglutide') ||
    text.includes('liraglutide') ||
    text.includes('insulin') ||
    text.includes('thyroxine') ||
    text.includes('levothyroxine') ||
    text.includes('diabetes')
  ) {
    return 'Diabetes Care';
  }

  // 7. Cardiology & Cardiovascular
  if (
    text.includes('amlodipine') ||
    text.includes('atorvastatin') ||
    text.includes('rosuvastatin') ||
    text.includes('telmisartan') ||
    text.includes('losartan') ||
    text.includes('olmesartan') ||
    text.includes('ramipril') ||
    text.includes('bisoprolol') ||
    text.includes('metoprolol') ||
    text.includes('clopidogrel') ||
    text.includes('ticagrelor') ||
    text.includes('diltiazem') ||
    text.includes('lipitor') ||
    text.includes('cardio') ||
    text.includes('hypertension')
  ) {
    return 'Cardiology';
  }

  // 8. Gastroenterology & Acid Reflux
  if (
    text.includes('pantoprazole') ||
    text.includes('omeprazole') ||
    text.includes('rabeprazole') ||
    text.includes('esomeprazole') ||
    text.includes('ondansetron') ||
    text.includes('domperidone') ||
    text.includes('sucralfate') ||
    text.includes('lactulose') ||
    text.includes('mesalamine') ||
    text.includes('pan 40') ||
    text.includes('antacid') ||
    text.includes('gastro')
  ) {
    return 'Gastroenterology';
  }

  // 9. Neurology & CNS Care
  if (
    text.includes('gabapentin') ||
    text.includes('pregabalin') ||
    text.includes('levetiracetam') ||
    text.includes('valproate') ||
    text.includes('carbamazepine') ||
    text.includes('escitalopram') ||
    text.includes('sertraline') ||
    text.includes('clonazepam') ||
    text.includes('alprazolam') ||
    text.includes('quetiapine') ||
    text.includes('neuro') ||
    text.includes('psychiatry')
  ) {
    return 'Neurology';
  }

  // 10. Pulmonology & Respiratory
  if (
    text.includes('montelukast') ||
    text.includes('levocetirizine') ||
    text.includes('bilastine') ||
    text.includes('salbutamol') ||
    text.includes('budesonide') ||
    text.includes('formoterol') ||
    text.includes('fluticasone') ||
    text.includes('tiotropium') ||
    text.includes('pirfenidone') ||
    text.includes('nintedanib') ||
    text.includes('respiratory') ||
    text.includes('asthma')
  ) {
    return 'Pulmonology';
  }

  // 11. Nephrology & Urology
  if (
    text.includes('tamsulosin') ||
    text.includes('silodosin') ||
    text.includes('finasteride') ||
    text.includes('dutasteride') ||
    text.includes('furosemide') ||
    text.includes('torsemide') ||
    text.includes('sevelamer') ||
    text.includes('ketoanalogues') ||
    text.includes('nephro') ||
    text.includes('urology')
  ) {
    return 'Nephrology & Urology';
  }

  // 12. Dermatology & Skin Care
  if (
    text.includes('clobetasol') ||
    text.includes('betamethasone') ||
    text.includes('mometasone') ||
    text.includes('isotretinoin') ||
    text.includes('adapalene') ||
    text.includes('minoxidil') ||
    text.includes('tacrolimus') ||
    text.includes('derma')
  ) {
    return 'Dermatology';
  }

  // 13. Hematology & Anticoagulants
  if (
    text.includes('heparin') ||
    text.includes('enoxaparin') ||
    text.includes('warfarin') ||
    text.includes('apixaban') ||
    text.includes('rivaroxaban') ||
    text.includes('dabigatran') ||
    text.includes('erythropoietin') ||
    text.includes('darbepoetin') ||
    text.includes('anticoagulant')
  ) {
    return 'Hematology';
  }

  // 14. Oncology / Anti Cancer (Default core specialty for high-value specialty medications)
  return 'Oncology';
}

/**
 * Cache for resolved categories during batch imports
 */
const dynamicCategoryCache: Map<string, { id: number; name: string; slug: string }> = new Map();

/**
 * Dynamically resolves an existing category or creates a new one in the database.
 * Never defaults to 'General' unless absolutely no context is available.
 */
export async function resolveOrCreateCategory(
  explicitName?: string | null,
  medicineName?: string,
  composition?: string,
  genericName?: string
): Promise<{ id: number; name: string; slug: string }> {
  let targetName = (explicitName || '').trim();

  // If explicit category is missing, empty, or 'General', auto-detect from medicine details
  if (!targetName || targetName.toLowerCase() === 'general') {
    targetName = detectCategoryName(medicineName || '', composition, genericName);
  }

  targetName = formatCategoryTitle(targetName);
  const targetSlug = slugify(targetName);

  if (dynamicCategoryCache.has(targetSlug)) {
    return dynamicCategoryCache.get(targetSlug)!;
  }

  try {
    // 1. Try finding existing category by slug or name
    let category = await (Category as any).findOne({
      where: { slug: targetSlug }
    });

    if (!category) {
      category = await (Category as any).findOne({
        where: { name: targetName }
      });
    }

    // Check slug aliases (e.g. 'anti-bacterials' matching existing 'antibacterials' or 'anti-cancer')
    if (!category) {
      const slugAliases: Record<string, string[]> = {
        'anti-bacterials': ['antibacterials', 'anti_bacterials'],
        'antibacterials': ['anti-bacterials'],
        'anti-cancer': ['anticancer', 'oncology'],
        'anticancer': ['anti-cancer', 'oncology'],
        'oncology': ['anti-cancer'],
        'anti-fungals': ['antifungals'],
        'antifungals': ['anti-fungals'],
        'gastro': ['gastroenterology'],
        'gastroenterology': ['gastro'],
        'otc-medicines': ['otc', 'over-the-counter'],
        'otc': ['otc-medicines']
      };

      const aliases = slugAliases[targetSlug];
      if (aliases && aliases.length > 0) {
        for (const alias of aliases) {
          category = await (Category as any).findOne({ where: { slug: alias } });
          if (category) break;
        }
      }
    }

    // 2. If category doesn't exist, create it dynamically with active state!
    if (!category) {
      category = await (Category as any).create({
        name: targetName,
        slug: targetSlug,
        description: `${targetName} medicines and healthcare solutions.`,
        isActive: true
      });
      console.log(`[AutoCategory] ✨ Dynamically created new active category: "${targetName}" (slug: ${targetSlug}, id: ${category.id})`);
    } else if (!category.isActive) {
      // Ensure existing category is marked active
      await category.update({ isActive: true });
    }

    const result = { id: category.id, name: category.name, slug: category.slug };
    dynamicCategoryCache.set(targetSlug, result);
    return result;
  } catch (err) {
    console.error(`[AutoCategory] Error resolving/creating category "${targetName}":`, err);
    // Fallback: try finding any active category or Category ID 1
    const fallback = await (Category as any).findByPk(1).catch(() => null);
    if (fallback) {
      return { id: fallback.id, name: fallback.name, slug: fallback.slug };
    }
    return { id: 1, name: 'Oncology', slug: 'oncology' };
  }
}

/**
 * Backward compatibility synchronous/async category ID detector
 */
export function detectCategoryId(name: string, comp?: string | null, generic?: string | null): number {
  const catName = detectCategoryName(name, comp, generic);
  switch (catName) {
    case 'Arthritis': return 4;
    case 'Vaccines': return 5;
    case 'Anti Bacterials': return 2;
    case 'Anti Fungals': return 3;
    case 'Oncology': return 1;
    default: return 1;
  }
}

/**
 * When any medicine is activated or created, automatically ensure its category is marked active
 */
export async function ensureCategoryActiveForMedicine(categoryId?: number | null) {
  if (!categoryId) return;
  try {
    await Category.update({ isActive: true }, { where: { id: categoryId } });
  } catch (err) {
    console.error('Failed to auto-activate category for medicine:', err);
  }
}
