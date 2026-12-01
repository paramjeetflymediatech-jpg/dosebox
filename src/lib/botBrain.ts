import { Op } from 'sequelize';
import { Medicine, Order, OrderItem, Prescription, User } from '../models';
import { mapOrderStatusForCustomer } from './orderWorkflow';

export type DetectedLanguage = 'en' | 'hi' | 'hinglish' | 'other';
export type DetectedIntent = 'greeting' | 'smalltalk' | 'order' | 'medicine' | 'prescription' | 'general';

interface BotBrainInput {
  query: string;
  userId?: number;
  userPhone?: string;
  userName?: string;
  contextOrderId?: number | null;
  platform?: 'web' | 'whatsapp';
}

interface BotBrainOutput {
  reply: string;
  type: 'text' | 'medicine';
  medicines?: any[];
  action?: { label: string; href: string };
  contextOrderId?: number | null;
  language: DetectedLanguage;
  intent: DetectedIntent;
}

/**
 * Detect language style of the incoming user text.
 * Rule: If the user writes in Hindi (Devanagari or Roman Hinglish), target is Hinglish
 * (conversational Hindi in English alphabet) as requested, which is most natural for Indian users.
 */
export function analyzeLanguage(text: string): DetectedLanguage {
  const norm = text.toLowerCase().trim();

  // Explicit requests
  if (/\b(in english|english mein|reply in english|speak in english)\b/i.test(norm)) return 'en';
  if (/\b(in hindi|hindi mein|shuddh hindi)\b/i.test(norm)) return 'hi';
  if (/\b(in hinglish|hinglish mein)\b/i.test(norm)) return 'hinglish';

  // Devanagari script presence -> treat as Hindi / Hinglish response
  if (/[\u0900-\u097f]/.test(text)) return 'hinglish';

  // Common Hinglish / Roman Hindi vocabulary
  const hinglishPattern = /\b(kya|hai|hain|hoon|hu|mera|meri|mere|aap|aapka|aapki|aapke|tum|mujhe|hum|humein|kab|kahan|kaise|kese|kitna|kitni|kitne|kyun|kyu|batao|bataye|batana|dikhao|chahiye|mangta|hua|hui|mila|milega|nahi|nahin|na|kar|karo|karna|ka|ki|ke|ko|se|mein|me|par|wala|wali|wale|bhai|yaar|dawa|dawai|dawaai|bukhar|sardi|khasi|dard|pet|sar|sir|jalan|doctor|parchi|shukriya|dhanyawad|namaste|pranam|ram|alvida)\b/i;
  if (hinglishPattern.test(norm)) return 'hinglish';

  // Regional languages detection (e.g. Punjabi)
  if (/\b(sat sri akal|ki haal|tussi|kiddan|changel|dhannvaad)\b/i.test(norm)) return 'other';

  return 'en';
}

/**
 * Detect user interaction style / intent
 */
export function analyzeIntent(text: string): DetectedIntent {
  const norm = text.toLowerCase().trim();

  // Pure Greetings & Pleasantries
  if (/^(hi|hello|hey|namaste|namaskar|pranam|good\s*(morning|evening|afternoon|day)|sup|yo|hola|assalam|sat\s*sri\s*akal|kem\s*cho)\b/i.test(norm) && norm.split(/\s+/).length <= 4) {
    return 'greeting';
  }

  // Friendly conversational small talk / checking in
  if (/\b(kaise ho|kese ho|how are you|how r u|kya haal|kya haal hai|sab theek|who are you|tum kaun ho|aap kaun ho|what is your name|tera naam kya|kya karte ho)\b/i.test(norm)) {
    return 'smalltalk';
  }

  if (/^(thanks|thank you|dhanyawad|shukriya|thx|great|ok|theek hai|accha|bye|alvida|goodbye)\b/i.test(norm) && norm.split(/\s+/).length <= 4) {
    return 'smalltalk';
  }

  // Orders and Tracking
  if (/\b(order|od-\d+|delivery|deliver|courier|tracking|track|awb|dispatch|shipment|invoice|bill|receipt|eta)\b/i.test(norm) ||
      /\b(mera order|order kab|kahan pahucha|order status|order cancel|invois|rasid)\b/i.test(norm) ||
      /ऑर्डर|डिलीवरी|कूरियर|ट्रैक|पहुंचा/.test(norm)) {
    return 'order';
  }

  // Prescription Queries
  if (/\b(prescription|parchi|rx|doctor slip|pacha|doctor ka pacha)\b/i.test(norm) || /प्रिस्क्रिप्शन|पर्ची/.test(norm)) {
    return 'prescription';
  }

  // Medicines or Health Symptoms
  if (/\b(tablet|capsule|syrup|gel|cream|drop|injection|mg|ml|dose|medicine|dawa|dawai|bukhar|fever|cough|cold|headache|pain|sardi|khasi|dard|vomit|gas|acidity|allergy|infection|paracetamol|dolo|crocin|azithromycin|pantocid|pan\s*d|combiflam)\b/i.test(norm) ||
      /दवा|दवाई|बुखार|दर्द|खांसी|जुकाम/.test(norm)) {
    return 'medicine';
  }

  return 'general';
}

/**
 * Extract an order ID from text (e.g. OD-105, #105, order 105)
 */
function extractOrderId(text: string): number | null {
  const matches = [
    text.match(/\bOD\s*[-#]?\s*(\d+)\b/i),
    text.match(/\border\s*(?:number|no\.?|id|#)?\s*#?\s*(\d+)\b/i),
    text.match(/(?:ऑर्डर|आर्डर)\s*(?:नंबर|संख्या|#)?\s*#?\s*(\d+)/),
    text.match(/#\s*(\d+)\b/)
  ];
  const found = matches.find(Boolean)?.[1];
  if (!found) return null;
  const num = Number(found);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * Call Gemini AI with multi-model fallback
 */
async function callGeminiAI(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const candidateModels = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-flash-latest'
  ];

  for (const model of candidateModels) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 350
          }
        })
      });

      const data = await res.json().catch(() => ({}));
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        return text.trim();
      }
    } catch {
      // Continue to next candidate model
    }
  }

  return null;
}

/**
 * Primary processor: Analyzes tone, interaction style, and language,
 * then generates a natural, adaptive response with real database context.
 */
export async function processAdaptiveBotQuery(input: BotBrainInput): Promise<BotBrainOutput> {
  const { query, userId, userPhone, userName, contextOrderId, platform } = input;
  const language = analyzeLanguage(query);
  const intent = analyzeIntent(query);
  const explicitOrderId = extractOrderId(query) || contextOrderId || null;

  // 1. ORDER QUERY HANDLING (Live DB lookup)
  if (intent === 'order' || explicitOrderId) {
    let order: any = null;
    try {
      let whereClause: any = {};
      if (explicitOrderId) {
        whereClause.id = explicitOrderId;
        if (userId) whereClause.userId = userId;
      } else if (userId) {
        whereClause.userId = userId;
      } else if (userPhone) {
        const u = await User.findOne({ where: { phone: [userPhone, userPhone.replace(/^91/, '')] } });
        if (u) whereClause.userId = u.id;
      }

      if (Object.keys(whereClause).length > 0) {
        order = await Order.findOne({
          where: whereClause,
          order: [['createdAt', 'DESC']],
          include: [
            {
              model: OrderItem,
              as: 'items',
              include: [{ model: Medicine, as: 'medicine', attributes: ['id', 'name', 'price'] }]
            }
          ]
        });
      }
    } catch (e) {
      console.error('[BotBrain Order DB Lookup Error]:', e);
    }

    if (order) {
      const customerStatus = mapOrderStatusForCustomer(order.status);
      const itemsList = order.items?.map((i: any) => `${i.medicine?.name || 'Item'} (x${i.quantity})`).join(', ') || '';
      const orderContext = `
Order ID: #OD-${order.id}
Status: ${customerStatus}
Total Amount: ₹${order.finalAmount || order.totalAmount}
Payment: ${order.paymentMethod} (${order.paymentStatus})
Items: ${itemsList}
Courier: ${order.courierName || 'Being assigned'}
Tracking AWB: ${order.trackingId || 'Generated once dispatched'}
Created Date: ${new Date(order.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
`;

      const aiPrompt = `You are DoseBot, the friendly AI health & pharmacy assistant for DoseBox.
User: "${query}"
Context Order Information:
${orderContext}

Guidelines:
- Language: ${language === 'hinglish' || language === 'hi' ? 'Reply in friendly, conversational HINGLISH (Hindi written in English alphabets).' : 'Reply in friendly English.'}
- Keep it natural, reassuring, clear, and concise. Explain the current status (${customerStatus}) of order #OD-${order.id}. Never mention internal steps like prescription review, stock replenishment, or packaging queues.
- Inform them they can track live status at https://dosebox.in/account/orders.`;

      const aiReply = await callGeminiAI(aiPrompt);
      if (aiReply) {
        return {
          reply: aiReply,
          type: 'text',
          contextOrderId: order.id,
          action: { label: `Track Order #OD-${order.id}`, href: `/account/orders` },
          language,
          intent
        };
      }

      // Fallback response for order
      const fallbackReply = (language === 'hinglish' || language === 'hi')
        ? `Aapke order *#OD-${order.id}* ka current status *${customerStatus}* hai. Total bill ₹${order.finalAmount || order.totalAmount} hai (${order.paymentStatus}). Aap isse apne DoseBox account mein track kar sakte hain!`
        : `Your order *#OD-${order.id}* is currently *${customerStatus}*. Total amount is ₹${order.finalAmount || order.totalAmount} (${order.paymentStatus}). You can track live updates in your DoseBox account.`;

      return {
        reply: fallbackReply,
        type: 'text',
        contextOrderId: order.id,
        action: { label: `Track Order #OD-${order.id}`, href: `/account/orders` },
        language,
        intent
      };
    } else if (explicitOrderId) {
      const notFoundReply = (language === 'hinglish' || language === 'hi')
        ? `Mujhe aapke account mein order *#OD-${explicitOrderId}* nahi mila. Kripya order number check karke dobara batayein.`
        : `I couldn't find order *#OD-${explicitOrderId}* in your account. Please check the order ID and try again.`;
      return { reply: notFoundReply, type: 'text', language, intent };
    }
  }

  // 2. MEDICINE / SYMPTOM SEARCH (Live DB search + cards)
  let foundMedicines: any[] = [];
  if (intent === 'medicine') {
    try {
      // Clean query terms to extract potential medicine or symptom words
      const cleanTerms = query
        .toLowerCase()
        .replace(/\b(i need|i want|please give|do you have|mujhe|chahiye|dawa|dawai|tablet|capsule|syrup|hai|kya|price|cost|hai kya|dikhao|batao|de do)\b/gi, '')
        .replace(/[^\w\s]/g, '')
        .trim();

      const searchKeywords = cleanTerms.split(/\s+/).filter(w => w.length >= 3);
      if (searchKeywords.length > 0) {
        const orConditions = searchKeywords.flatMap(kw => [
          { name: { [Op.like]: `%${kw}%` } },
          { genericName: { [Op.like]: `%${kw}%` } },
          { composition: { [Op.like]: `%${kw}%` } }
        ]);

        foundMedicines = await Medicine.findAll({
          where: {
            isActive: true,
            [Op.or]: orConditions
          },
          limit: 3
        });
      }
    } catch (e) {
      console.error('[BotBrain Medicine Search Error]:', e);
    }
  }

  // 3. GENERATE ADAPTIVE AI CONVERSATIONAL RESPONSE
  const medicinesContext = foundMedicines.length > 0
    ? `Matching medicines found in DoseBox inventory: ${foundMedicines.map(m => `${m.name} (₹${m.discountPrice || m.price})`).join(', ')}`
    : 'No direct database match or not a specific medicine brand query.';

  const systemInstructions = `You are DoseBot, the warm, empathetic, and intelligent digital pharmacy assistant for DoseBox (a premier licensed online pharmacy in India).

USER INTERACTION ANALYSIS & CONVERSATION RULES:
1. FIRST ANALYZE HOW THE USER INTERACTS:
   - GREETING: If the user says "hi", "hello", "namaste", "good morning", "kaise ho", etc., treat them in the exact same casual and warm way! Greet them warmly and ask casually how they are doing or how you can help. DO NOT dump a robotic feature list or canned menu.
   - CASUAL CHAT / SMALL TALK: If they ask "kya haal hai", "how are you", "who are you", etc., chat normally like a friendly person.
   - HEALTH SYMPTOM / MEDICINE: Show care and empathy. Suggest general OTC guidance (e.g. Paracetamol for fever, saline drops for blocked nose), advise consulting a doctor for severe symptoms, and mention that DoseBox has genuine medicines delivered with cold-chain care.
   - PRESCRIPTIONS: Tell them they can easily upload their prescription at https://dosebox.in/upload-prescription or during checkout.

2. LANGUAGE & DIALECT MIRRORING:
   - If the user speaks in HINDI (whether in Devanagari script or Roman HINGLISH like "mujhe bukhar ki dawai chahiye", "kaise ho bhai"):
     -> ALWAYS reply in conversational HINGLISH (Hindi in English letters). Make it friendly, respectful ("aap", "kariye"), and natural.
   - If the user speaks in ENGLISH:
     -> Reply in friendly, polite English.
   - If the user speaks in ANOTHER LANGUAGE (e.g. Punjabi "ki haal hai"):
     -> Mirror their dialect or reply in polite Hinglish.

3. CONVERSATIONAL TONE:
   - Keep answers concise (2-4 sentences max), easy to read, and friendly.
   - Avoid sounding like a rigid legal bot or robotic menu.

DoseBox Inventory Context:
${medicinesContext}
`;

  const aiReply = await callGeminiAI(`${systemInstructions}\n\nUser: "${query}"`);

  if (aiReply) {
    return {
      reply: aiReply,
      type: foundMedicines.length > 0 ? 'medicine' : 'text',
      medicines: foundMedicines.length > 0 ? foundMedicines : undefined,
      language,
      intent
    };
  }

  // 4. RULE-BASED ADAPTIVE FALLBACK (If Gemini AI is offline/unreachable)
  let fallbackReply = '';
  if (language === 'hinglish' || language === 'hi') {
    if (intent === 'greeting') {
      fallbackReply = 'Namaste! Main DoseBot hoon. Aap kaise hain? DoseBox par main aapki kya madad kar sakta hoon?';
    } else if (intent === 'smalltalk') {
      fallbackReply = 'Main bilkul badhiya hoon! Aap bataiye, aaj aapki sehat ya dawaiyon ke baare mein kya madad chahiye?';
    } else if (intent === 'medicine' && foundMedicines.length > 0) {
      fallbackReply = `Maine aapke liye DoseBox par ${foundMedicines.length} medicine options find kiye hain. Aap yahan se direct cart mein add kar sakte hain:`;
    } else if (intent === 'prescription') {
      fallbackReply = 'Aap apne doctor ki parchi (prescription) aasaani se DoseBox par upload kar sakte hain. Checkout par ya "Upload Prescription" page par photo upload kijiye, humare pharmacists verify kar denge!';
    } else {
      fallbackReply = 'Main DoseBox par aapke orders, delivery, prescription aur medicines dhoondhne mein poori help kar sakta hoon. Kripya batayein aapko kis cheez mein sahayata chahiye?';
    }
  } else {
    if (intent === 'greeting') {
      fallbackReply = "Hello! I'm DoseBot. How are you doing today? How can I assist you with your medicines or healthcare needs?";
    } else if (intent === 'smalltalk') {
      fallbackReply = "I'm doing well, thank you for asking! How are you? How can I help you on DoseBox today?";
    } else if (intent === 'medicine' && foundMedicines.length > 0) {
      fallbackReply = `I found ${foundMedicines.length} matching medicine(s) on DoseBox. You can review and add them directly to your cart below:`;
    } else if (intent === 'prescription') {
      fallbackReply = 'You can easily upload your prescription during checkout or via the "Upload Prescription" section. Our licensed pharmacists will verify and process it quickly!';
    } else {
      fallbackReply = "I'm here to help you with DoseBox orders, delivery tracking, prescriptions, and genuine medicines. What can I help you find today?";
    }
  }

  return {
    reply: fallbackReply,
    type: foundMedicines.length > 0 ? 'medicine' : 'text',
    medicines: foundMedicines.length > 0 ? foundMedicines : undefined,
    language,
    intent
  };
}
