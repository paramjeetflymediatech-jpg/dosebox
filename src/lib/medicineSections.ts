export interface SectionItem {
  title: string;
  content: string;
}

export interface ExtractedMedicineFields {
  description: string;
  sideEffects: string;
  dosage: string;
  storageInstructions: string;
}

/**
 * Checks whether a stored field is empty, 'Unknown', or generic fallback placeholder text
 * rather than rich AI/clinical content.
 */
export function isStaticMedicineFallback(val?: string | null): boolean {
  if (!val) return true;
  const v = String(val).trim();
  if (!v || v.toLowerCase() === 'unknown') return true;
  return (
    v.includes('Formulated for clinical therapeutic management under medical guidance') ||
    v.includes('Take as prescribed by your treating physician or oncologist according to clinical instructions') ||
    v.includes('Take as prescribed by your treating physician or specialist according to individual clinical condition') ||
    v.includes('Common side effects may include mild gastrointestinal discomfort, dizziness, or headache depending on individual tolerance') ||
    v.includes('is a high-grade pharmaceutical formulation containing active ingredient') ||
    v.includes('Store below 25°C in a cool, dry place. Protect from direct heat, light, and moisture')
  );
}

/**
 * Extracts summary columns (description, sideEffects, dosage, storageInstructions)
 * from a medicine's clinical sections list.
 */
export function extractMedicineFieldsFromSections(sections: SectionItem[]): ExtractedMedicineFields {
  let introPart = '';
  let usesPart = '';
  let sideEffects = '';
  let dosage = '';
  let storageInstructions = '';

  for (const sec of sections) {
    const lowerT = (sec.title || '').toLowerCase();
    const content = (sec.content || '').trim();
    if (!content) continue;

    if (lowerT.includes('introduction')) {
      introPart = content;
    } else if (lowerT.includes('uses') && !lowerT.includes('how to use')) {
      usesPart = content;
    } else if (!introPart && lowerT.includes('about')) {
      introPart = content;
    }

    if (!sideEffects && lowerT.includes('side effect')) {
      sideEffects = content;
    }
    if (!dosage && (lowerT.includes('how to use') || lowerT.includes('dosage'))) {
      dosage = content;
    }
    if (!storageInstructions && (lowerT.includes('storage') || lowerT.includes('conditions'))) {
      storageInstructions = content;
    }
  }

  const description = introPart && usesPart
    ? `${introPart}\n\n${usesPart}`
    : (introPart || usesPart || '');

  return {
    description,
    sideEffects,
    dosage,
    storageInstructions,
  };
}

/**
 * Builds the column update payload for a Medicine row from its sections,
 * replacing NULL, 'Unknown', or static fallback strings (or all fields when force=true).
 */
export function buildMedicineSyncUpdate(
  medicine: {
    description?: string | null;
    sideEffects?: string | null;
    dosage?: string | null;
    storageInstructions?: string | null;
  },
  sections: SectionItem[],
  force = false
): Record<string, string> {
  if (!Array.isArray(sections) || sections.length === 0) return {};
  const extracted = extractMedicineFieldsFromSections(sections);
  const updateData: Record<string, string> = {};

  if (extracted.description && (force || isStaticMedicineFallback(medicine.description))) {
    updateData.description = extracted.description;
  }
  if (extracted.sideEffects && (force || isStaticMedicineFallback(medicine.sideEffects))) {
    updateData.sideEffects = extracted.sideEffects;
  }
  if (extracted.dosage && (force || isStaticMedicineFallback(medicine.dosage))) {
    updateData.dosage = extracted.dosage;
  }
  // Never force-overwrite a real Excel/custom storage requirement with long AI Storage HTML
  if (extracted.storageInstructions && isStaticMedicineFallback(medicine.storageInstructions)) {
    updateData.storageInstructions = extracted.storageInstructions;
  }

  return updateData;
}

/**
 * Ensures MySQL dosage and storageInstructions columns are TEXT rather than VARCHAR(255)
 * so rich clinical section text never fails with ER_DATA_TOO_LONG.
 */
export async function ensureMedicineTextColumns(sequelizeInstance: any): Promise<void> {
  if (!sequelizeInstance) return;
  try {
    const [cols]: any = await sequelizeInstance.query(
      "SHOW COLUMNS FROM medicines WHERE Field IN ('dosage', 'storageInstructions')"
    );
    const needsAlter =
      Array.isArray(cols) &&
      cols.some((c: any) => String(c.Type || '').toLowerCase().startsWith('varchar'));
    if (needsAlter) {
      await sequelizeInstance.query(
        'ALTER TABLE medicines MODIFY COLUMN dosage TEXT NOT NULL, MODIFY COLUMN storageInstructions TEXT NULL'
      );
      console.log('[Schema] Widened medicines.dosage and medicines.storageInstructions to TEXT.');
    }
  } catch (err) {
    console.warn('[Schema Check Warning]:', err);
  }
}
