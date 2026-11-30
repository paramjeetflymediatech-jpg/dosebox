import { GoogleGenerativeAI } from '@google/generative-ai';
import { Medicine, MedicineSection } from '../models';
import redisClient from '../config/redis';
import { resolveOrCreateCategory, ensureCategoryActiveForMedicine } from './autoCategorize';

export interface BulkAiJob {
  id: string;
  fileName: string;
  totalRows: number;
  processedRows: number;
  successRows: number;
  errorRows: number;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'stopped';
  startedAt: string;
  completedAt?: string;
  currentMedicine?: string;
  errors: Array<{ index: number; name: string; error: string }>;
  successData: any[];
  fileHeaders: string[];
}

// Global in-memory storage to survive hot reloads and cross-request state
const globalJobs: Map<string, BulkAiJob> = (global as any).__bulkAiJobsMap || new Map();
(global as any).__bulkAiJobsMap = globalJobs;

export function createBulkJob(fileName: string, rows: any[], fileHeaders: string[]): BulkAiJob {
  const id = `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const job: BulkAiJob = {
    id,
    fileName,
    totalRows: rows.length,
    processedRows: 0,
    successRows: 0,
    errorRows: 0,
    status: 'queued',
    startedAt: new Date().toISOString(),
    errors: [],
    successData: [],
    fileHeaders
  };

  globalJobs.set(id, job);
  // Asynchronously kick off the background worker on the server
  startBackgroundWorker(id, rows).catch(err => {
    console.error(`[Bulk AI Job ${id} Fatal Error]:`, err);
    job.status = 'failed';
  });

  return job;
}

export function getBulkJob(id: string): BulkAiJob | undefined {
  return globalJobs.get(id);
}

export function getAllBulkJobs(): BulkAiJob[] {
  return Array.from(globalJobs.values()).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
}

export function getActiveJob(): BulkAiJob | undefined {
  return Array.from(globalJobs.values()).find(j => j.status === 'processing' || j.status === 'queued');
}

export function stopBulkJob(id: string): boolean {
  const job = globalJobs.get(id);
  if (job && (job.status === 'processing' || job.status === 'queued')) {
    job.status = 'stopped';
    job.completedAt = new Date().toISOString();
    return true;
  }
  return false;
}

function getFieldValue(row: any, possibleKeys: string[]): string {
  for (const key of possibleKeys) {
    const exact = row[key];
    if (exact !== undefined && exact !== null && String(exact).trim() !== '') return String(exact).trim();
    const foundKey = Object.keys(row).find(k => k.toLowerCase().trim() === key.toLowerCase().trim());
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return String(row[foundKey]).trim();
    }
  }
  return '';
}

/**
 * Robust JSON parser and extractor for AI-generated medical sections
 */
function parseGeneratedSections(rawText: string): any[] {
  let cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

  // 1. Try standard JSON.parse
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed.sections && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
      return parsed.sections;
    }
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) {
    // 2. Try sanitizing unescaped control characters/newlines inside string quotes
    try {
      const sanitized = cleaned.replace(/[\x00-\x1F\x7F]/g, (match) => {
        if (match === '\n') return '\\n';
        if (match === '\r') return '\\r';
        if (match === '\t') return '\\t';
        return '';
      });
      const parsed = JSON.parse(sanitized);
      if (parsed.sections && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
        return parsed.sections;
      }
    } catch (e) {
      // 3. Fallback: Regex extraction of individual valid section objects
      const sections: Array<{ title: string; content: string }> = [];
      const sectionRegex = /\{\s*"title"\s*:\s*"([^"]+)"\s*,\s*"content"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
      let match;
      while ((match = sectionRegex.exec(cleaned)) !== null) {
        sections.push({
          title: match[1],
          content: match[2].replace(/\\"/g, '"').replace(/\\n/g, '\n')
        });
      }
      if (sections.length > 0) {
        return sections;
      }
    }
  }

  throw new Error('Could not parse valid sections from AI response');
}

/**
 * Call Gemini AI to generate standard 9 medical sections
 */
async function generateMedicineSectionsAI(medicine: {
  name: string;
  genericName: string;
  manufacturer?: string;
  composition?: string;
  dosage?: string;
}): Promise<any> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured in .env');

  const prompt = `
You are a specialized medical content writer for a licensed digital pharmacy. 
Write high-quality, professional, and medically accurate content for the following medicine:
- Brand Name: ${medicine.name}
- Generic Name: ${medicine.genericName}
- Manufacturer: ${medicine.manufacturer || 'Standard'}
- Composition: ${medicine.composition || medicine.genericName}
- Dosage: ${medicine.dosage || 'As prescribed'}

Output strictly valid JSON with NO markdown formatting, NO backticks, NO "json" word at the start. 
The JSON must perfectly match this structure exactly, providing only the "sections" array. Make sure the content is detailed and formatted well with HTML tags (like <p>, <ul>, <li>, <strong>) as it will be rendered in a rich text editor.
{
  "sections": [
    { "title": "Introduction", "content": "Detailed introduction to the medicine." },
    { "title": "Uses", "content": "What the medicine is used for." },
    { "title": "How ${medicine.name} Works", "content": "Mechanism of action." },
    { "title": "Interaction with Other Drugs", "content": "Potential drug interactions." },
    { "title": "Storage Conditions", "content": "How to properly store it." },
    { "title": "How to Use ${medicine.name}", "content": "Dosage and administration instructions." },
    { "title": "Safety Advices", "content": "Warnings about pregnancy, alcohol, driving, kidney/liver etc." },
    { "title": "Side Effects", "content": "Common and severe side effects." },
    { "title": "Frequently Asked Questions (FAQs)", "content": "Common questions and answers." }
  ]
}
`;

  const candidateModels = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-flash-latest'
  ];

  let lastErrorDetail = '';

  for (const modelName of candidateModels) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            maxOutputTokens: 8192,
            temperature: 0.2
          }
        })
      });

      const data = await res.json();

      if (!res.ok) {
        const errorMsg = data?.error?.message || `HTTP ${res.status}: ${res.statusText}`;
        lastErrorDetail = errorMsg;
        console.warn(`[Bulk AI Worker] Model ${modelName} returned error (${res.status}):`, errorMsg);

        // If billing credits are depleted (402) or API key invalid (401), stop immediately
        if (res.status === 402 || res.status === 401) {
          throw new Error(errorMsg);
        }
        continue;
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        const sections = parseGeneratedSections(rawText);
        return { sections };
      }
    } catch (err: any) {
      lastErrorDetail = err.message || 'API request failed';
      if (err.message && (err.message.includes('prepayment credits') || err.message.includes('API key not valid'))) {
        throw err;
      }
      console.warn(`[Bulk AI Worker] Model ${modelName} failed, trying next:`, err.message);
    }
  }

  throw new Error(lastErrorDetail || 'All AI models failed to generate content');
}

/**
 * Server-Side Background Worker Loop
 */
async function startBackgroundWorker(jobId: string, rows: any[]) {
  const job = globalJobs.get(jobId);
  if (!job) return;

  job.status = 'processing';
  console.log(`[Bulk AI Job ${jobId}] Started processing ${rows.length} rows in the background.`);

  for (let i = 0; i < rows.length; i++) {
    // Check if job was paused or stopped by admin
    if ((job.status as string) === 'stopped') {
      console.log(`[Bulk AI Job ${jobId}] Stopped by user at row ${i}/${rows.length}`);
      break;
    }

    const row = rows[i];
    const name = getFieldValue(row, ['BRAND NAME', 'name', 'Brand Name', 'Item Name']);
    const genericName = getFieldValue(row, ['COMPOSITION/SALT NAME', 'genericName', 'Generic Name', 'genericname', 'Composition']);
    const manufacturer = getFieldValue(row, ['MARKETED BY', 'manufacturer', 'Manufacturer']);
    const dosage = getFieldValue(row, ['DOSAGE', 'dosage', 'Dosage']);

    job.currentMedicine = name || `Row #${i + 1}`;

    if (!name || !genericName) {
      job.errorRows++;
      job.errors.push({
        index: i + 1,
        name: name || `Row #${i + 1}`,
        error: 'Missing Brand Name or Generic Name (Composition)'
      });
      job.processedRows = i + 1;
      continue;
    }

    try {
      // 1. Check if medicine already has sections in the database to avoid duplicate AI spend
      let sections: any[] = [];
      const existingMed: any = await (Medicine as any).findOne({
        where: { name },
        include: [{ model: MedicineSection, as: 'sections' }]
      });

      if (existingMed && existingMed.sections && existingMed.sections.length > 0) {
        sections = existingMed.sections.map((s: any) => ({ title: s.title, content: s.content }));

        // Ensure medicine columns are synced if they were NULL in the database
        if (!existingMed.sideEffects || !existingMed.dosage || existingMed.dosage === 'Unknown' || !existingMed.description) {
          let sDesc = existingMed.description;
          let sSide = existingMed.sideEffects;
          let sDosage = existingMed.dosage === 'Unknown' ? '' : existingMed.dosage;
          let sStore = existingMed.storageInstructions;

          sections.forEach((sec: any) => {
            const lowerT = sec.title.toLowerCase();
            if (!sDesc && (lowerT.includes('introduction') || lowerT.includes('uses'))) sDesc = sec.content;
            if (!sSide && lowerT.includes('side effect')) sSide = sec.content;
            if (!sDosage && (lowerT.includes('how to use') || lowerT.includes('dosage'))) sDosage = sec.content;
            if (!sStore && (lowerT.includes('storage') || lowerT.includes('conditions'))) sStore = sec.content;
          });

          const syncUpdate: any = {};
          if (sDesc) syncUpdate.description = sDesc;
          if (sSide) syncUpdate.sideEffects = sSide;
          if (sDosage) syncUpdate.dosage = sDosage;
          if (sStore) syncUpdate.storageInstructions = sStore;

          if (Object.keys(syncUpdate).length > 0) {
            await existingMed.update(syncUpdate).catch(() => {});
          }
        }
      } else {
        // 2. Generate with AI
        const aiData = await generateMedicineSectionsAI({
          name,
          genericName,
          manufacturer,
          composition: genericName,
          dosage
        });
        sections = aiData?.sections || [];

        // 3. Auto-save sections directly into database and sync Medicine record
        if (existingMed && sections.length > 0) {
          await (MedicineSection as any).destroy({ where: { medicineId: existingMed.id } }).catch(() => {});

          let aiDesc = '';
          let aiSideEffects = '';
          let aiDosage = '';
          let aiStorage = '';

          for (let sIdx = 0; sIdx < sections.length; sIdx++) {
            const sec = sections[sIdx];
            const lowerT = sec.title.toLowerCase();

            if (!aiDesc && (lowerT.includes('introduction') || lowerT.includes('uses') || lowerT.includes('about'))) {
              aiDesc = sec.content;
            }
            if (!aiSideEffects && lowerT.includes('side effect')) {
              aiSideEffects = sec.content;
            }
            if (!aiDosage && (lowerT.includes('how to use') || lowerT.includes('dosage'))) {
              aiDosage = sec.content;
            }
            if (!aiStorage && (lowerT.includes('storage') || lowerT.includes('conditions'))) {
              aiStorage = sec.content;
            }

            await (MedicineSection as any).create({
              medicineId: existingMed.id,
              title: sec.title,
              content: sec.content,
              sortOrder: sIdx
            }).catch(() => {});
          }

          // Update main medicine columns so database fields are never NULL
          const updateData: any = {
            contentStatus: 'Approved',
            lastReviewedAt: new Date()
          };

          if (aiDesc) updateData.description = aiDesc;
          if (aiSideEffects) updateData.sideEffects = aiSideEffects;
          if (aiDosage) updateData.dosage = aiDosage;
          if (aiStorage) updateData.storageInstructions = aiStorage;

          // Auto-categorize if medicine category is 'General' or missing
          if (!existingMed.categoryId || existingMed.categoryId === 8) {
            try {
              const resCat = await resolveOrCreateCategory(null, existingMed.name, existingMed.composition, existingMed.genericName);
              updateData.categoryId = resCat.id;
              await ensureCategoryActiveForMedicine(resCat.id);
            } catch {}
          }

          await existingMed.update(updateData).catch(() => {});
        }
      }

      if (sections.length > 0) {
        const enrichedRow = { ...row };
        sections.forEach((sec: any) => {
          enrichedRow[`Section: ${sec.title}`] = sec.content;
        });

        job.successData.push(enrichedRow);
        job.successRows++;
      } else {
        job.errorRows++;
        job.errors.push({
          index: i + 1,
          name,
          error: 'AI generated empty sections'
        });
      }
    } catch (err: any) {
      job.errorRows++;
      job.errors.push({
        index: i + 1,
        name,
        error: err.message || 'Generation failed'
      });
      console.error(`[Bulk AI Job ${jobId}] Row error on "${name}":`, err.message);

      // If credits are depleted or key is invalid, halt early to prevent wasted requests
      if (err.message && (err.message.includes('prepayment credits') || err.message.includes('API key not valid'))) {
        console.error(`[Bulk AI Job ${jobId}] Halting job due to critical API billing/auth failure:`, err.message);
        job.status = 'failed';
        job.processedRows = i + 1;
        break;
      }
    }

    job.processedRows = i + 1;

    // Rate-limiting pause (800ms) to ensure quota compliance
    await new Promise(r => setTimeout(r, 800));
  }

  job.status = (job.status as string) === 'stopped' ? 'stopped' : 'completed';
  job.completedAt = new Date().toISOString();
  job.currentMedicine = undefined;

  // Clear medicines cache so all new AI content shows up immediately
  if (redisClient.isOpen) {
    try {
      const keys = await redisClient.keys('medicines:*');
      if (keys.length > 0) await redisClient.del(keys);
    } catch {}
  }

  console.log(`[Bulk AI Job ${jobId}] Finished. ✅ Success: ${job.successRows}, ❌ Errors: ${job.errorRows}`);
}
