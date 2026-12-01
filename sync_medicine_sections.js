/**
 * One-command script to sync generated content from `medicine_sections`
 * into the `medicines` summary columns (`description`, `sideEffects`, `dosage`, `storageInstructions`),
 * replacing NULL, 'Unknown', or static fallback placeholder strings.
 *
 * Usage on live server:
 *   node sync_medicine_sections.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

function isStaticFallback(val) {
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

function extractFromSections(sections) {
  let intro = '';
  let uses = '';
  let sideEffects = '';
  let dosage = '';
  let storageInstructions = '';

  for (const sec of sections) {
    const t = String(sec.title || '').toLowerCase();
    const content = String(sec.content || '').trim();
    if (!content) continue;

    if (t.includes('introduction')) intro = content;
    else if (t.includes('uses') && !t.includes('how to use')) uses = content;
    else if (!intro && t.includes('about')) intro = content;

    if (!sideEffects && t.includes('side effect')) sideEffects = content;
    if (!dosage && (t.includes('how to use') || t.includes('dosage'))) dosage = content;
    if (!storageInstructions && (t.includes('storage') || t.includes('conditions'))) storageInstructions = content;
  }

  const description = intro && uses ? `${intro}\n\n${uses}` : (intro || uses || '');
  return { description, sideEffects, dosage, storageInstructions };
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS ?? 'root',
    database: process.env.DB_NAME || 'mrmed_db',
  });

  try {
    console.log('Connected to MySQL:', process.env.DB_NAME || 'mrmed_db');

    // 1. Ensure dosage and storageInstructions are TEXT columns
    const [cols] = await conn.query(
      "SHOW COLUMNS FROM medicines WHERE Field IN ('dosage', 'storageInstructions')"
    );
    const needsAlter = cols.some((c) => String(c.Type || '').toLowerCase().startsWith('varchar'));
    if (needsAlter) {
      await conn.query(
        'ALTER TABLE medicines MODIFY COLUMN dosage TEXT NOT NULL, MODIFY COLUMN storageInstructions TEXT NULL'
      );
      console.log('Widened medicines.dosage & medicines.storageInstructions to TEXT.');
    }

    // 2. Load all sections grouped by medicineId
    const [sectionRows] = await conn.query(
      'SELECT medicineId, title, content FROM medicine_sections ORDER BY medicineId ASC, sortOrder ASC, id ASC'
    );

    const sectionsByMed = new Map();
    for (const row of sectionRows) {
      if (!sectionsByMed.has(row.medicineId)) sectionsByMed.set(row.medicineId, []);
      sectionsByMed.get(row.medicineId).push(row);
    }
    console.log(`Found sections for ${sectionsByMed.size} medicines.`);

    // 3. Inspect all medicines that have sections
    const [medicines] = await conn.query(
      'SELECT id, name, description, sideEffects, dosage, storageInstructions FROM medicines'
    );

    const force = process.argv.includes('--force');
    let updatedCount = 0;
    for (const med of medicines) {
      const secs = sectionsByMed.get(med.id);
      if (!secs || secs.length === 0) continue;

      const extracted = extractFromSections(secs);
      const sets = [];
      const params = [];

      if (extracted.description && (force || isStaticFallback(med.description))) {
        sets.push('description = ?');
        params.push(extracted.description);
      }
      if (extracted.sideEffects && (force || isStaticFallback(med.sideEffects))) {
        sets.push('sideEffects = ?');
        params.push(extracted.sideEffects);
      }
      if (extracted.dosage && (force || isStaticFallback(med.dosage))) {
        sets.push('dosage = ?');
        params.push(extracted.dosage);
      }
      if (extracted.storageInstructions && (force || isStaticFallback(med.storageInstructions))) {
        sets.push('storageInstructions = ?');
        params.push(extracted.storageInstructions);
      }

      if (sets.length > 0) {
        sets.push('updatedAt = NOW()');
        params.push(med.id);
        await conn.query(`UPDATE medicines SET ${sets.join(', ')} WHERE id = ?`, params);
        updatedCount++;
      }
    }

    // 4. Print final summary
    const [summary] = await conn.query(`
      SELECT
        COUNT(*) AS totalMedicines,
        SUM(CASE WHEN description LIKE '%Formulated for clinical therapeutic management under medical guidance%' THEN 1 ELSE 0 END) AS staticFallbackRemaining,
        SUM(CASE WHEN description IS NULL OR description = '' THEN 1 ELSE 0 END) AS nullDescriptions
      FROM medicines
    `);

    console.log(`Synced ${updatedCount} medicine row(s) from medicine_sections.`);
    console.log('Database Summary:', summary[0]);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
