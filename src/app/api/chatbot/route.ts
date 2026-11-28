export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { Medicine, Order, OrderItem, Prescription } from '../../../models';
import { authenticateJWT } from '../../../middleware/auth';
import { getLogisticsProvider } from '../../../lib/logistics';

type Language = 'en' | 'hi' | 'hinglish';
type Intent = 'greeting' | 'thanks' | 'goodbye' | 'about' | 'howToOrder' | 'deliveryInfo' | 'prescriptionInfo' | 'paymentInfo' | 'returns' | 'contact' | 'order' | 'prescriptionStatus' | 'medicineSearch' | 'unrelated';

const copy: Record<Language, Record<string, string>> = {
  en: {
    greeting: "Hi! I'm DoseBot. I can help with Dosebox orders, delivery, prescriptions, invoices, payments, and medicine searches. What do you need help with?",
    thanks: "You're welcome! Let me know if you need help with an order, prescription, delivery, invoice, or medicine.",
    goodbye: 'Take care! I’m here if you need Dosebox support.',
    about: 'Dosebox is an online specialty pharmacy. I can help you find medicines and answer questions about your Dosebox account and orders.',
    howToOrder: 'Browse medicines on Dosebox, add the items to your cart, and complete checkout. If a medicine requires a prescription, you’ll be asked to attach one during checkout.',
    deliveryInfo: 'Delivery timing depends on your location and the shipment. Sign in and ask about a specific order to see its latest status and any available tracking estimate.',
    prescriptionInfo: 'Some medicines require a valid prescription. You can upload one from the Prescriptions section or during checkout. Ask “What is my prescription status?” while signed in to check your latest submission.',
    paymentInfo: 'Available payment options are shown at checkout for your order. If you’re asking about a payment already made, ask me about that order while signed in.',
    returns: 'Returns depend on the medicine and its condition. Please see the Dosebox Return Policy for the terms, or contact support if your order arrived damaged or incorrect.',
    contact: 'You can contact Dosebox support through the Contact Us page on the website.',
    unrelated: 'I can help with Dosebox orders, deliveries, prescriptions, invoices, payments, and medicine searches. What Dosebox question can I help with?',
    signIn: 'Please sign in to Dosebox and ask again so I can securely look up your order or prescription.',
    noOrder: 'I couldn’t find that order in your Dosebox account. Please check the order number, such as OD-185, or ask about your latest order.',
    noOrders: 'I couldn’t find any orders in your Dosebox account yet.',
    noPrescriptions: 'I couldn’t find an uploaded prescription in your Dosebox account.',
    noTracking: 'There is no courier tracking ID recorded for this order yet.',
    noEta: 'The courier has not provided an estimated delivery date for this order yet.',
    noPack: 'A packing update has not been recorded for this order yet. Its current status is {status}.',
    noColdChain: 'A cold-chain packing update has not been recorded for this order yet. Its current status is {status}.',
    noCourierHandover: 'I can’t confirm courier handover from the current order updates. The latest order status is {status}.',
    noHistory: 'The order does not contain a detailed status history yet. Its current status is {status}.',
  },
  hi: {
    greeting: 'नमस्ते! मैं DoseBot हूँ। मैं Dosebox के ऑर्डर, डिलीवरी, प्रिस्क्रिप्शन, इनवॉइस, भुगतान और दवाइयाँ खोजने में मदद कर सकता हूँ। आपको किस बारे में मदद चाहिए?',
    thanks: 'आपका स्वागत है! ऑर्डर, प्रिस्क्रिप्शन, डिलीवरी, इनवॉइस या दवा के बारे में मदद चाहिए तो बताइए।',
    goodbye: 'अपना ध्यान रखें! Dosebox सहायता के लिए मैं यहीं हूँ।',
    about: 'Dosebox एक ऑनलाइन स्पेशलिटी फ़ार्मेसी है। मैं दवाइयाँ खोजने और आपके Dosebox खाते व ऑर्डर से जुड़े सवालों में मदद कर सकता हूँ।',
    howToOrder: 'Dosebox पर दवाइयाँ चुनें, उन्हें कार्ट में जोड़ें और चेकआउट पूरा करें। किसी दवा के लिए प्रिस्क्रिप्शन ज़रूरी होने पर चेकआउट में उसे जोड़ने के लिए कहा जाएगा।',
    deliveryInfo: 'डिलीवरी का समय आपके पते और शिपमेंट पर निर्भर करता है। साइन इन करके किसी खास ऑर्डर के बारे में पूछें; मैं उसका ताज़ा स्टेटस और उपलब्ध ट्रैकिंग अनुमान बता दूँगा।',
    prescriptionInfo: 'कुछ दवाइयों के लिए मान्य प्रिस्क्रिप्शन ज़रूरी है। आप इसे Prescriptions सेक्शन या चेकआउट के दौरान अपलोड कर सकते हैं। अपनी हाल की सबमिशन का स्टेटस जानने के लिए साइन इन करके पूछें: “मेरे प्रिस्क्रिप्शन का स्टेटस क्या है?”',
    paymentInfo: 'आपके ऑर्डर के लिए उपलब्ध भुगतान विकल्प चेकआउट पर दिखते हैं। पहले से किए गए भुगतान के बारे में जानने के लिए साइन इन करके उस ऑर्डर के बारे में पूछें।',
    returns: 'रिटर्न दवा और उसकी स्थिति पर निर्भर करता है। शर्तों के लिए Dosebox की Return Policy देखें। ऑर्डर खराब या गलत आया हो तो सपोर्ट से संपर्क करें।',
    contact: 'आप वेबसाइट के Contact Us पेज से Dosebox सपोर्ट से संपर्क कर सकते हैं।',
    unrelated: 'मैं Dosebox के ऑर्डर, डिलीवरी, प्रिस्क्रिप्शन, इनवॉइस, भुगतान और दवाइयों से जुड़े सवालों में मदद कर सकता हूँ। Dosebox के बारे में क्या जानना चाहेंगे?',
    signIn: 'कृपया Dosebox में साइन इन करके दोबारा पूछें, ताकि मैं आपका ऑर्डर या प्रिस्क्रिप्शन सुरक्षित रूप से देख सकूँ।',
    noOrder: 'मुझे आपके Dosebox खाते में यह ऑर्डर नहीं मिला। ऑर्डर नंबर, जैसे OD-185, जाँचें या अपने हाल के ऑर्डर के बारे में पूछें।',
    noOrders: 'मुझे अभी आपके Dosebox खाते में कोई ऑर्डर नहीं मिला।',
    noPrescriptions: 'मुझे आपके Dosebox खाते में अपलोड किया हुआ कोई प्रिस्क्रिप्शन नहीं मिला।',
    noTracking: 'इस ऑर्डर के लिए अभी कूरियर ट्रैकिंग ID दर्ज नहीं है।',
    noEta: 'कूरियर ने अभी इस ऑर्डर की अनुमानित डिलीवरी तारीख नहीं दी है।',
    noPack: 'इस ऑर्डर के लिए पैकिंग का अपडेट अभी दर्ज नहीं है। मौजूदा स्टेटस: {status}।',
    noColdChain: 'इस ऑर्डर के लिए कोल्ड-चेन पैकिंग का अपडेट अभी दर्ज नहीं है। मौजूदा स्टेटस: {status}।',
    noCourierHandover: 'मौजूदा अपडेट से मैं कूरियर को ऑर्डर सौंपे जाने की पुष्टि नहीं कर सकता। ऑर्डर का ताज़ा स्टेटस: {status}।',
    noHistory: 'ऑर्डर में अभी विस्तृत स्टेटस हिस्ट्री दर्ज नहीं है। मौजूदा स्टेटस: {status}।',
  },
  hinglish: {
    greeting: 'Hi! Main DoseBot hoon. Main Dosebox orders, delivery, prescriptions, invoices, payments aur medicines dhoondhne mein help kar sakta hoon. Aapko kis cheez mein help chahiye?',
    thanks: 'You’re welcome! Order, prescription, delivery, invoice ya medicine ke baare mein help chahiye ho toh bataiye.',
    goodbye: 'Take care! Dosebox support ke liye main yahin hoon.',
    about: 'Dosebox ek online specialty pharmacy hai. Main medicines dhoondhne aur aapke Dosebox account aur orders ke sawaalon mein help kar sakta hoon.',
    howToOrder: 'Dosebox par medicines browse kijiye, items cart mein add kijiye aur checkout complete kijiye. Agar kisi medicine ke liye prescription zaroori hai, toh checkout par upload karne ko kaha jayega.',
    deliveryInfo: 'Delivery ka time aapke location aur shipment par depend karta hai. Sign in karke kisi specific order ke baare mein poochhiye; main latest status aur available tracking estimate bata dunga.',
    prescriptionInfo: 'Kuch medicines ke liye valid prescription zaroori hota hai. Aap Prescriptions section ya checkout ke dauraan upload kar sakte hain. Latest submission ka status dekhne ke liye sign in karke poochhiye: “Mere prescription ka status kya hai?”',
    paymentInfo: 'Aapke order ke available payment options checkout par dikhte hain. Pehle se kiye payment ke baare mein jaanne ke liye sign in karke us order ke baare mein poochhiye.',
    returns: 'Return medicine aur uski condition par depend karta hai. Terms ke liye Dosebox Return Policy dekhiye. Agar order damaged ya galat aaya hai, toh support se contact kijiye.',
    contact: 'Aap website ke Contact Us page se Dosebox support ko contact kar sakte hain.',
    unrelated: 'Main Dosebox orders, delivery, prescriptions, invoices, payments aur medicines ke sawaalon mein help kar sakta hoon. Dosebox ke baare mein kya help chahiye?',
    signIn: 'Please Dosebox mein sign in karke dobara poochhiye, taaki main aapka order ya prescription securely check kar sakoon.',
    noOrder: 'Aapke Dosebox account mein mujhe yeh order nahi mila. Order number, jaise OD-185, check kijiye ya latest order ke baare mein poochhiye.',
    noOrders: 'Aapke Dosebox account mein abhi koi order nahi mila.',
    noPrescriptions: 'Aapke Dosebox account mein uploaded prescription nahi mila.',
    noTracking: 'Is order ke liye courier tracking ID abhi record nahi hui hai.',
    noEta: 'Courier ne is order ki estimated delivery date abhi provide nahi ki hai.',
    noPack: 'Is order ke liye packing update abhi record nahi hua hai. Current status: {status}.',
    noColdChain: 'Is order ke liye cold-chain packing update abhi record nahi hua hai. Current status: {status}.',
    noCourierHandover: 'Current updates se main courier ko handover confirm nahi kar sakta. Latest order status: {status}.',
    noHistory: 'Order mein detailed status history abhi record nahi hai. Current status: {status}.',
  },
};

function detectLanguage(message: string, previous?: string | null): Language {
  const explicit = message.match(/\b(?:reply|respond|speak|talk|answer|switch)\s+(?:to\s+me\s+)?(?:in\s+)?(english|hindi|hinglish)\b|\b(?:in|use|now use)\s+(english|hindi|hinglish)\b|\b(hindi|english|hinglish)\s+(?:mein|me)\s+(?:bolo|bataye|jawab|reply|baat)/i);
  const requested = explicit?.slice(1).find(Boolean)?.toLowerCase();
  if (requested) return requested as Language;
  if (/अंग्रेज़ी में|अंग्रेजी में/.test(message)) return 'en';
  if (/हिंदी में/.test(message)) return 'hi';
  if (/हिंग्लिश में/.test(message)) return 'hinglish';
  if (previous === 'en' || previous === 'hi' || previous === 'hinglish') return previous;
  if (/[\u0900-\u097f]/.test(message)) return 'hi';
  const hinglishWords = /\b(kya|hai|hain|hoon|mera|meri|mere|aapka|aapki|mujhe|kab|kahan|kaise|kitna|kitni|kitne|kyun|kyu|batao|bataye|dikhao|chahiye|hua|hui|mila|nahi|nahin|kar|karo|ka|ki|ke|mein|me|wala|wali|please batao)\b/i;
  if (hinglishWords.test(message)) return 'hinglish';
  return 'en';
}

function normalizeMessage(message: string): string {
  return message.normalize('NFKC').toLowerCase().replace(/[’']/g, "'").replace(/\bwhat's\b/g, 'what is').replace(/\bwhats\b/g, 'what is').replace(/\s+/g, ' ').trim();
}

function classifyIntent(message: string, normalized: string): Intent {
  if (/^(hi|hello|hey|namaste|good morning|good evening|good afternoon)\b/i.test(normalized) || /^(नमस्ते|नमस्कार)/.test(normalized)) return 'greeting';
  if (/\b(thanks|thank you|thx)\b/i.test(normalized) || /धन्यवाद|शुक्रिया/.test(normalized)) return 'thanks';
  if (/\b(bye|goodbye|see you|alvida)\b/i.test(normalized) || /अलविदा/.test(normalized)) return 'goodbye';
  if (/\bhow are you(?: doing)?\b/i.test(normalized) || /आप कैसे हैं|तुम कैसे हो/.test(normalized)) return 'greeting';

  // Handle general Dosebox questions before account-specific order details.
  if (/\b(what is dosebox|about dosebox|who is dosebox|dosebox kya hai)\b/i.test(normalized) || /डोज़बॉक्स क्या है/.test(normalized)) return 'about';
  if (/\b(how (do i|to) order|place an order|how can i buy|order kaise)\b/i.test(normalized) || /ऑर्डर कैसे/.test(normalized)) return 'howToOrder';
  if (/\b(delivery time|do you deliver|shipping|delivery available|delivery kitne din)\b/i.test(normalized) || /डिलीवरी कितने दिन|डिलीवरी करते/.test(normalized)) return 'deliveryInfo';
  if (/\b(is prescription required|do i need (a )?prescription|upload prescription|prescription kaise)\b/i.test(normalized) || /प्रिस्क्रिप्शन जरूरी|पर्ची जरूरी/.test(normalized)) return 'prescriptionInfo';
  if (/\b(payment methods|how to pay|payment options|cod available)\b/i.test(normalized) || /भुगतान के तरीके|पेमेंट कैसे/.test(normalized)) return 'paymentInfo';
  if (/\b(return policy|refund policy|can i return|return medicine)\b/i.test(normalized) || /वापसी नीति|रिफंड नीति/.test(normalized)) return 'returns';
  if (/\b(contact support|customer care|support number|helpdesk|contact dosebox)\b/i.test(normalized) || /कस्टमर केयर|सपोर्ट से संपर्क/.test(normalized)) return 'contact';
  if (/पर्ची|प्रिस्क्रिप्शन/.test(normalized) && /चाहिए|जरूरी|ज़रूरी/.test(normalized) && !/मेरा|मेरी|मेरे/.test(normalized)) return 'prescriptionInfo';
  if (getOrderId(message)) return 'order';

  const accountOrderWords = /\b(my|mine|mera|meri|mere|last|latest|recent|this|that|these|those|order|ordered|purchase|purchased|delivery|shipment|courier|tracking|track|parcel|package|dispatch|packed|packaging|prepared|ready|cold.?chain|status|invoice|bill|gst|pharmacy|pharmacist|medicine|medication|prescription|refund|payment|paid|charged|mrp|discount|saved|saving|eta|estimated|accepted|approved|shipped|delayed)\b/i.test(normalized) || /ऑर्डर|आर्डर|मेरा|मेरी|मेरे|इस|उस|हाल का|नवीनतम|दवा|डिलीवरी|कूरियर|स्टेटस|स्थिति|इनवॉइस|बिल|प्रिस्क्रिप्शन|पर्ची|भुगतान|छूट|एमआरपी|कोल्ड.?चेन|पैक/.test(normalized);
  const orderSpecific = /\b(order|ordered|purchase|purchased|delivery|shipment|courier|tracking|track|parcel|package|dispatch|packed|packaging|prepared|ready|cold.?chain|status|invoice|bill|gst|pharmacy|pharmacist|prescription|mrp|discount|saved|saving|paid|charged|payment|eta|estimated|delivery date|handed over|picked by courier|accepted|approved|shipped|delayed)\b/i.test(normalized) || /ऑर्डर|आर्डर|डिलीवरी|कूरियर|इनवॉइस|प्रिस्क्रिप्शन|पर्ची|छूट|एमआरपी|कोल्ड.?चेन|पैक/.test(normalized);

  const userReference = /\b(my|mine|mera|meri|mere|latest|recent|this|that|order|ordered|prescription)\b/i.test(normalized) || /ऑर्डर|आर्डर|मेरा|मेरी|मेरे|इस|उस|मेरा प्रिस्क्रिप्शन|मेरी पर्ची/.test(normalized);
  if (accountOrderWords && orderSpecific && (userReference || /\b(mrp|discount|saved|saving|cold.?chain|packaging|handed over|picked by courier|estimated|eta|delivery date)\b/i.test(normalized) || /छूट|एमआरपी|कोल्ड.?चेन|पैक/.test(normalized))) {
    if (/\bprescription\b/i.test(normalized) && !/\b(order|ordered|delivery|shipment)\b/i.test(normalized) || /प्रिस्क्रिप्शन|पर्ची/.test(normalized) && !/ऑर्डर|आर्डर|डिलीवरी/.test(normalized)) return 'prescriptionStatus';
    return 'order';
  }

  // A medicine name or composition may be typed without a complete sentence.
  if (!accountOrderWords || !orderSpecific) return 'medicineSearch';
  if (message.length > 0) return 'order';
  return 'unrelated';
}

function getOrderId(message: string): number | null {
  const matches = [
    message.match(/\bOD\s*[-#]?\s*(\d+)\b/i),
    message.match(/\border\s*(?:number|no\.?|id|#)?\s*#?\s*(\d+)\b/i),
    message.match(/(?:ऑर्डर|आर्डर)\s*(?:नंबर|संख्या|#)?\s*#?\s*(\d+)/),
    message.match(/#\s*(\d+)\b/),
  ];
  const value = matches.find(Boolean)?.[1];
  if (!value) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function amount(value: unknown): string {
  const numeric = Number(value || 0);
  return `₹${numeric.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function orderDate(value: Date | string, language: Language): string {
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(new Date(value));
}

function readTimeline(raw?: string): Array<{ status?: string; desc?: string; time?: string }> {
  try {
    const value = JSON.parse(raw || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function detailIntent(message: string): 'placed' | 'items' | 'price' | 'discount' | 'confirmed' | 'whyConfirmed' | 'packed' | 'coldChain' | 'handover' | 'tracking' | 'eta' | 'invoice' | 'gst' | 'details' {
  const q = normalizeMessage(message);
  if (/\b(invoice|tax invoice|bill)\b/i.test(q) || /इनवॉइस|बिल/.test(q)) return 'invoice';
  if (/\b(gst|tax included|gst included|gst extra|pay extra)\b/i.test(q) || /जीएसटी|टैक्स/.test(q)) return 'gst';
  if (/\b(where.*(order|parcel|package)|delivery update|any update on (my )?(order|delivery|shipment))\b/i.test(q)) return 'tracking';
  if (/\b(cold.?chain|temperature.?controlled|cold storage)\b/i.test(q) || /कोल्ड.?चेन|ठंडी पैकिंग/.test(q)) return 'coldChain';
  if (/\b(handed over|handed to|picked by courier|courier picked|courier handover)\b/i.test(q) || /कूरियर को/.test(q)) return 'handover';
  if (/\b(packed|packing|packaging|prepared|ready)\b/i.test(q) || /पैक|पैकिंग|तैयार/.test(q)) return 'packed';
  if (/\b(handed over|handed to|picked by courier|courier picked|courier partner|which courier|who is delivering|tracking id|tracking number|tracking|track|awb|\bcourier\b)\b/i.test(q) || /कूरियर को|ट्रैकिंग|कूरियर पार्टनर/.test(q)) return /\b(when|estimated|expected|delivery date|कब तक|डिलीवरी तारीख)\b/i.test(q) ? 'eta' : 'tracking';
  if (/\b(estimated delivery|delivery date|eta|when will.*arrive|when.*deliver|late|delayed|overdue|delivery delay)\b/i.test(q) || /कब तक मिलेगा|डिलीवरी तारीख|डिलीवरी.*कब|डिलीवरी में देरी/.test(q)) return 'eta';
  if (/\b(why|kyun|kyu|stuck)\b/i.test(q) && /pharmacy|confirmed|confirm|showing/.test(q) || /क्यों/.test(q) && /फार्मेसी|पुष्टि|कन्फर्म/.test(q)) return 'whyConfirmed';
  if (/\bpharmacy.{0,30}(confirm(?:ed)?|accept(?:ed)?|approv(?:ed)?)\b/i.test(q) || /\b(confirm(?:ed)?|accept(?:ed)?|approv(?:ed)?) by (the )?pharmacy\b/i.test(q) || /फार्मेसी.*(पुष्टि|कन्फर्म|स्वीकार)|पुष्टि.*फार्मेसी/.test(q)) return 'confirmed';
  if (/\b(when.*place|when.*placed|place.*order|order date|exactly when)\b/i.test(q) || /कब.*ऑर्डर|ऑर्डर.*कब|किस तारीख|कब रखा/.test(q)) return 'placed';
  if (/\b(which medicine|what medicine|medicine.*quantity|quantity.*medicine|items.*order)\b/i.test(q) || /कौन सी दवा|कितनी दवा|मात्रा/.test(q)) return 'items';
  if (/\b(original mrp|mrp|discount|saved)\b/i.test(q) || /बचत|छूट|एमआरपी/.test(q)) return 'discount';
  if (/\b(price|cost|rate)\b/i.test(q) || /कीमत|दाम/.test(q)) return 'price';
  return 'details';
}

function orderHeader(order: any, language: Language): string {
  const statusLabel = language === 'hi' ? 'स्टेटस' : language === 'hinglish' ? 'status' : 'status';
  const placedLabel = language === 'hi' ? 'ऑर्डर की तारीख' : language === 'hinglish' ? 'Order date' : 'Placed';
  return `OD-${order.id} · ${statusLabel}: ${order.status} · ${placedLabel}: ${orderDate(order.createdAt, language)}`;
}

async function answerOrder(
  message: string,
  language: Language,
  userId?: number,
  contextOrderId?: number | null,
): Promise<{ message: string; action?: { label: string; href: string }; contextOrderId?: number }> {
  if (!userId) return { message: copy[language].signIn };

  const explicitId = getOrderId(message);
  const normalized = normalizeMessage(message);
  const asksLatest = /\b(last|latest|most recent|recent|new|newest)\b/i.test(normalized) || /नया|नवीनतम|हाल का|सबसे नया/.test(normalized);
  const selectedId = explicitId || (!asksLatest ? contextOrderId || undefined : undefined);
  const where: any = { userId };
  if (selectedId) where.id = selectedId;

  const order: any = await Order.findOne({
    where,
    include: [
      { model: OrderItem, as: 'items', include: [{ model: Medicine, as: 'medicine', attributes: ['id', 'name', 'isColdChain'] }] },
    ],
    order: selectedId ? undefined : [['createdAt', 'DESC']],
  });

  if (!order) {
    return { message: selectedId ? `${copy[language].noOrder} (OD-${selectedId})` : copy[language].noOrders };
  }
  if (order.paymentStatus === 'Paid' && order.status === 'Payment Pending') {
    order.status = order.prescriptionId ? 'Prescription Review' : 'Confirmed';
  }

  const timeline = readTimeline(order.trackingTimeline);
  const timelineText = timeline.map(event => `${event.status || ''} ${event.desc || ''}`.toLowerCase()).join(' | ');
  const hasColdChainItem = (order.items || []).some((item: any) => item.medicine?.isColdChain);
  const packed = /\b(packed|medicine packed|cold chain packed)\b/.test(timelineText) || ['Packed', 'Shipped', 'Dispatched', 'Out For Delivery', 'Delivered'].includes(order.status);
  const coldPacked = /cold.?chain packed|cold.?chain packaging complete|temperature.?controlled packaging complete/i.test(timelineText);
  const handedOverFromTimeline = /picked by courier|handed over to courier|courier picked up|shipment picked up/i.test(timelineText) || ['Shipped', 'Out For Delivery', 'Delivered'].includes(order.status);
  const intent = detailIntent(message);
  let response = '';
  let action: { label: string; href: string } | undefined;

  switch (intent) {
    case 'placed':
      response = language === 'hi'
        ? `आपने ऑर्डर OD-${order.id} ${orderDate(order.createdAt, language)} को दिया था।`
        : language === 'hinglish'
          ? `Aapne order OD-${order.id} ${orderDate(order.createdAt, language)} ko place kiya tha.`
          : `You placed order OD-${order.id} on ${orderDate(order.createdAt, language)}.`;
      break;
    case 'items': {
      const items = (order.items || []).map((item: any) => `• ${item.medicine?.name || `Medicine #${item.medicineId}`} — ${item.quantity} ${language === 'hi' ? 'यूनिट' : 'unit(s)'}`).join('\n');
      response = `${orderHeader(order, language)}\n${items || (language === 'hi' ? 'इस ऑर्डर में आइटम की जानकारी उपलब्ध नहीं है।' : 'No item details are available for this order.')}`;
      break;
    }
    case 'price': {
      const lines = (order.items || []).map((item: any) => `• ${item.medicine?.name || `Medicine #${item.medicineId}`}: ${amount(item.price)} × ${item.quantity} = ${amount(Number(item.price) * Number(item.quantity))}`).join('\n');
      response = language === 'hi'
        ? `${orderHeader(order, language)}\nऑर्डर में दर्ज प्रति-यूनिट कीमत:\n${lines}\nकुल बिल: ${amount(order.finalAmount)}।`
        : language === 'hinglish'
          ? `${orderHeader(order, language)}\nOrder mein recorded per-unit price:\n${lines}\nFinal bill: ${amount(order.finalAmount)}.`
          : `${orderHeader(order, language)}\nRecorded price per unit:\n${lines}\nFinal order total: ${amount(order.finalAmount)}.`;
      break;
    }
    case 'discount':
      response = language === 'hi'
        ? `${orderHeader(order, language)}\nऑर्डर के समय दर्ज दवाइयों का कुल MRP-सबटोटल ${amount(order.totalAmount)} था। कुल छूट ${amount(order.discountAmount)} दर्ज है; इसमें दवा की छूट, कूपन और इस्तेमाल किए गए Dosebox टोकन शामिल हो सकते हैं। प्रति दवा का पुराना MRP अलग से सेव नहीं है।`
        : language === 'hinglish'
          ? `${orderHeader(order, language)}\nOrder ke waqt recorded medicines ka total MRP subtotal ${amount(order.totalAmount)} tha. Total discount ${amount(order.discountAmount)} record hai; ismein medicine discount, coupon aur use kiye Dosebox tokens ho sakte hain. Har medicine ka historical MRP alag se save nahi hai.`
          : `${orderHeader(order, language)}\nThe order records a medicine MRP subtotal of ${amount(order.totalAmount)} at checkout and total discounts of ${amount(order.discountAmount)}. The total discount may include medicine discounts, a coupon, and Dosebox tokens used. Historical MRP is not stored separately for each item.`;
      break;
    case 'confirmed': {
      const confirmed = ['Confirmed', 'Pharmacy Confirmed', 'Packed', 'Shipped', 'Dispatched', 'Out For Delivery', 'Delivered'].includes(order.status) || /pharmacy confirmed/.test(timelineText);
      response = language === 'hi'
        ? `ऑर्डर OD-${order.id} का मौजूदा स्टेटस ${order.status} है। ${confirmed ? 'फार्मेसी की पुष्टि दर्ज है।' : 'फार्मेसी की पुष्टि अभी दर्ज नहीं है।'}`
        : language === 'hinglish'
          ? `Order OD-${order.id} ka current status ${order.status} hai. ${confirmed ? 'Pharmacy confirmation record hai.' : 'Pharmacy confirmation abhi record nahi hui hai.'}`
          : `Order OD-${order.id} is currently ${order.status}. ${confirmed ? 'Pharmacy confirmation is recorded.' : 'Pharmacy confirmation has not been recorded yet.'}`;
      break;
    }
    case 'whyConfirmed':
      response = language === 'hi'
        ? `ऑर्डर OD-${order.id} अभी ${order.status} दिख रहा है। ${order.status.toLowerCase().includes('confirm') ? 'इसका मतलब फार्मेसी की पुष्टि दर्ज है; पैकिंग या डिस्पैच का अगला अपडेट अभी दर्ज नहीं हुआ है।' : `आगे का अपडेट आने तक इसका मौजूदा स्टेटस ${order.status} है।`} सिस्टम में इससे अधिक विस्तृत कारण उपलब्ध नहीं है।`
        : language === 'hinglish'
          ? `Order OD-${order.id} abhi ${order.status} dikh raha hai. ${order.status.toLowerCase().includes('confirm') ? 'Iska matlab pharmacy confirmation record hai; packing ya dispatch ka next update abhi record nahi hua.' : `Next update aane tak current status ${order.status} hai.`} System mein isse zyada detailed reason available nahi hai.`
          : `Order OD-${order.id} is currently ${order.status}. ${order.status.toLowerCase().includes('confirm') ? 'That means pharmacy confirmation is recorded; the next packing or dispatch update has not been recorded yet.' : `It remains at this status until the next fulfillment update is recorded.`} The system does not contain a more detailed reason.`;
      break;
    case 'packed':
      response = packed
        ? (language === 'hi' ? `हाँ, ऑर्डर OD-${order.id} पैक दिख रहा है। मौजूदा स्टेटस: ${order.status}।` : language === 'hinglish' ? `Haan, order OD-${order.id} packed dikh raha hai. Current status: ${order.status}.` : `Yes. Order OD-${order.id} is marked as packed. Current status: ${order.status}.`)
        : copy[language].noPack.replace('{status}', order.status);
      break;
    case 'coldChain':
      if (!hasColdChainItem) {
        response = language === 'hi' ? `इस ऑर्डर में कोई दवा अभी कोल्ड-चेन हैंडलिंग के लिए चिह्नित नहीं है।` : language === 'hinglish' ? `Is order mein koi medicine abhi cold-chain handling ke liye flagged nahi hai.` : `No medicine in this order is currently flagged for cold-chain handling.`;
      } else {
        response = coldPacked
          ? (language === 'hi' ? `हाँ, ऑर्डर OD-${order.id} के अपडेट में कोल्ड-चेन पैकिंग दर्ज है।` : language === 'hinglish' ? `Haan, order OD-${order.id} ke updates mein cold-chain packing record hai.` : `Yes. A cold-chain packing update is recorded for order OD-${order.id}.`)
          : copy[language].noColdChain.replace('{status}', order.status);
      }
      break;
    case 'handover':
    case 'tracking':
    case 'eta': {
      if (!order.trackingId) {
        if (intent === 'handover') {
          response = handedOverFromTimeline
            ? (language === 'hi' ? `ऑर्डर OD-${order.id} के अपडेट में कूरियर को सौंपना दर्ज है, लेकिन ट्रैकिंग ID अभी उपलब्ध नहीं है।` : language === 'hinglish' ? `Order OD-${order.id} ke updates mein courier handover record hai, lekin tracking ID abhi available nahi hai.` : `Courier handover is recorded for order OD-${order.id}, but a tracking ID is not available yet.`)
            : copy[language].noCourierHandover.replace('{status}', order.status);
        } else {
          const unavailable = intent === 'eta' ? copy[language].noEta : copy[language].noTracking;
          response = language === 'hi'
            ? `${unavailable} मौजूदा ऑर्डर स्टेटस: ${order.status}।`
            : language === 'hinglish'
              ? `${unavailable} Current order status: ${order.status}.`
              : `${unavailable} Current order status: ${order.status}.`;
        }
        break;
      }
      let tracking: any = null;
      if (process.env.EKART_MOCK_MODE !== 'true') {
        try {
          tracking = await getLogisticsProvider().trackShipment(order.trackingId);
        } catch (error) {
          console.error('Chatbot live tracking lookup failed:', error);
        }
      }
      const courier = tracking?.courier || order.courierName;
      const checkpoints = tracking?.checkpoints || [];
      const handedOver = handedOverFromTimeline || checkpoints.some((entry: any) => /picked up|picked by courier|handed over/i.test(`${entry.status || ''} ${entry.desc || ''}`));
      if (intent === 'handover') {
        response = language === 'hi'
          ? `ऑर्डर OD-${order.id}: ${handedOver ? 'कूरियर को सौंपना दर्ज है।' : copy[language].noCourierHandover.replace('{status}', order.status)}${courier ? ` कूरियर: ${courier}.` : ''} ट्रैकिंग ID: ${order.trackingId}.`
          : language === 'hinglish'
            ? `Order OD-${order.id}: ${handedOver ? 'courier handover record hai.' : copy[language].noCourierHandover.replace('{status}', order.status)}${courier ? ` Courier: ${courier}.` : ''} Tracking ID: ${order.trackingId}.`
            : `Order OD-${order.id}: ${handedOver ? 'Courier handover is recorded.' : copy[language].noCourierHandover.replace('{status}', order.status)}${courier ? ` Courier: ${courier}.` : ''} Tracking ID: ${order.trackingId}.`;
      } else if (intent === 'eta') {
        const eta = tracking?.estimatedDeliveryDate;
        if (!eta) response = copy[language].noEta;
        else {
          const date = orderDate(eta, language).split(', ').slice(0, 2).join(', ');
          response = language === 'hi' ? `ऑर्डर OD-${order.id} की अनुमानित डिलीवरी ${date} है। यह कूरियर का मौजूदा अनुमान है।` : language === 'hinglish' ? `Order OD-${order.id} ki estimated delivery ${date} hai. Yeh courier ka current estimate hai.` : `The courier currently estimates delivery for order OD-${order.id} on ${date}.`;
        }
      } else {
        response = language === 'hi'
          ? `ऑर्डर OD-${order.id} · स्टेटस: ${tracking?.status || order.status}${courier ? ` · कूरियर: ${courier}` : ''} · ट्रैकिंग ID: ${order.trackingId}${tracking?.estimatedDeliveryDate ? ` · अनुमानित डिलीवरी: ${orderDate(tracking.estimatedDeliveryDate, language)}` : ''}`
          : language === 'hinglish'
            ? `Order OD-${order.id} · Status: ${tracking?.status || order.status}${courier ? ` · Courier: ${courier}` : ''} · Tracking ID: ${order.trackingId}${tracking?.estimatedDeliveryDate ? ` · Estimated delivery: ${orderDate(tracking.estimatedDeliveryDate, language)}` : ''}`
            : `Order OD-${order.id} · Status: ${tracking?.status || order.status}${courier ? ` · Courier: ${courier}` : ''} · Tracking ID: ${order.trackingId}${tracking?.estimatedDeliveryDate ? ` · Estimated delivery: ${orderDate(tracking.estimatedDeliveryDate, language)}` : ''}`;
      }
      break;
    }
    case 'invoice':
      response = language === 'hi'
        ? `ऑर्डर OD-${order.id} का पूरा GST ब्रेकडाउन इनवॉइस में है। दर्ज GST ${amount(order.gstAmount)} है। इनवॉइस यहाँ देखें या डाउनलोड करें।`
        : language === 'hinglish'
          ? `Order OD-${order.id} ka complete GST breakdown invoice mein hai. Recorded GST ${amount(order.gstAmount)} hai. Invoice yahan dekhiye ya download kijiye.`
          : `The invoice for order OD-${order.id} includes the full GST breakdown. Recorded GST is ${amount(order.gstAmount)}. Open or download it here.`;
      action = { label: language === 'hi' ? 'इनवॉइस खोलें' : language === 'hinglish' ? 'Invoice kholen' : 'Open invoice', href: `/invoice/${order.id}` };
      break;
    case 'gst':
      response = language === 'hi'
        ? `ऑर्डर OD-${order.id} में ₹${Number(order.gstAmount || 0).toFixed(2)} GST दर्ज है। Dosebox के ऑर्डर में दवाइयों की कीमतों में GST शामिल होता है, इसलिए यह अतिरिक्त GST के रूप में अलग से नहीं जोड़ा जाता। अंतिम बिल ${amount(order.finalAmount)} है।`
        : language === 'hinglish'
          ? `Order OD-${order.id} mein ₹${Number(order.gstAmount || 0).toFixed(2)} GST record hai. Dosebox orders mein medicines ki prices GST-inclusive hoti hain, isliye yeh extra GST ke taur par alag se add nahi hota. Final bill ${amount(order.finalAmount)} hai.`
          : `Order OD-${order.id} records ${amount(order.gstAmount)} GST. Dosebox medicine prices are GST-inclusive, so GST is not added again as an extra charge. The final bill is ${amount(order.finalAmount)}.`;
      break;
    default: {
      const lines = (order.items || []).map((item: any) => `• ${item.medicine?.name || `Medicine #${item.medicineId}`} × ${item.quantity} (${amount(Number(item.price) * Number(item.quantity))})`).join('\n');
      const latestEvent = timeline[timeline.length - 1];
      const latestUpdate = latestEvent?.desc || latestEvent?.status;
      const updateLine = latestUpdate
        ? `\n${language === 'hi' ? 'नवीनतम अपडेट' : language === 'hinglish' ? 'Latest update' : 'Latest update'}: ${latestUpdate}`
        : '';
      response = `${orderHeader(order, language)}${updateLine}\n${lines}\n${language === 'hi' ? 'कुल बिल' : language === 'hinglish' ? 'Final bill' : 'Final total'}: ${amount(order.finalAmount)} · ${language === 'hi' ? 'भुगतान' : language === 'hinglish' ? 'Payment' : 'Payment'}: ${order.paymentStatus}`;
      break;
    }
  }

  return { message: response, action, contextOrderId: order.id };
}

async function answerPrescription(language: Language, userId?: number) {
  if (!userId) return { message: copy[language].signIn };
  const prescription: any = await Prescription.findOne({ where: { userId }, order: [['createdAt', 'DESC']] });
  if (!prescription) return { message: copy[language].noPrescriptions };
  const date = orderDate(prescription.createdAt, language);
  const message = language === 'hi'
    ? `आपके नवीनतम प्रिस्क्रिप्शन #${prescription.id} का स्टेटस ${prescription.status} है। सबमिट किया: ${date}.`
    : language === 'hinglish'
      ? `Aapke latest prescription #${prescription.id} ka status ${prescription.status} hai. Submit kiya: ${date}.`
      : `Your latest prescription #${prescription.id} is ${prescription.status}. Submitted: ${date}.`;
  return { message };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = typeof body.query === 'string' ? body.query.trim() : '';
    if (!message) return NextResponse.json({ success: false, message: 'Please enter a message.' }, { status: 400 });
    if (message.length > 1000) return NextResponse.json({ success: false, message: 'Please keep your message under 1,000 characters.' }, { status: 400 });

    const language = detectLanguage(message, body.language);
    const normalized = normalizeMessage(message);
    let intent = classifyIntent(message, normalized);
    const contextOrderId = Number.isSafeInteger(Number(body.contextOrderId)) && Number(body.contextOrderId) > 0 ? Number(body.contextOrderId) : null;
    const contextualOrderDetail = /\b(status|when|quantity|price|cost|mrp|discount|saved|packed|packaging|cold.?chain|confirm|pharmacy|courier|handover|tracking|eta|delivery date|invoice|bill|gst|tax|delayed|delay)\b/i.test(normalized) || /कब|कितनी|कीमत|दाम|एमआरपी|छूट|पैक|कोल्ड.?चेन|फार्मेसी|कूरियर|ट्रैक|स्टेटस|डिलीवरी|इनवॉइस|बिल|जीएसटी|देरी/.test(normalized);
    if (contextOrderId && contextualOrderDetail && (intent === 'medicineSearch' || intent === 'unrelated')) intent = 'order';
    let userId: number | undefined;

    if (req.headers.has('authorization')) {
      const authenticated = await authenticateJWT(req);
      if (authenticated instanceof NextResponse) {
        return NextResponse.json({ success: false, message: copy[language].signIn, code: 'AUTH_REQUIRED' }, { status: 401 });
      }
      userId = authenticated.id;
    }

    if (intent === 'order') {
      const answer = await answerOrder(message, language, userId, contextOrderId);
      return NextResponse.json({ success: true, data: { type: 'text', message: answer.message, action: answer.action, contextOrderId: answer.contextOrderId, language } });
    }

    if (intent === 'prescriptionStatus') {
      const answer = await answerPrescription(language, userId);
      return NextResponse.json({ success: true, data: { type: 'text', ...answer, language } });
    }

    if (intent !== 'medicineSearch' && intent !== 'unrelated') {
      return NextResponse.json({ success: true, data: { type: 'text', message: copy[language][intent], language } });
    }

    // A clear off-topic question should not be treated as a medicine search.
    const offTopic = /\b(date with me|go on a date|weather|football|cricket score|politics|write.*poem|tell me a joke|who won|capital of|dating|girlfriend|boyfriend)\b/i.test(normalized) || /\b(date|weather|politics|football|cricket)\b/i.test(normalized) || /डेट|मौसम|क्रिकेट|फुटबॉल|राजनीति|कविता|चुटकुला/.test(normalized);
    if (offTopic) return NextResponse.json({ success: true, data: { type: 'text', message: copy[language].unrelated, language } });

    const terms = normalized
      .replace(/\b(find|search|help|assist|medicine|medication|tablet|capsule|prices?|cost|available|dosebox|please|show|me|for|mujhe|dawa|dawai|chahiye|hai|kya|do|you|have|can|could|would|i|tell|get|what|which|if|is|the|of|a|an|need|want|am|are|does|did|how|much|many|looking|to|buy|sell|selling|in|stock|give|suggest|recommend)\b/gi, ' ')
      .replace(/मुझे|चाहिए|दवा|दवाई|है|क्या|कीमत|खोजो|दिखाओ|बताइए|बताओ/g, ' ')
      .replace(/[?!,;:.]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!terms) return NextResponse.json({ success: true, data: { type: 'text', message: copy[language].unrelated, language } });

    const medicines = await Medicine.findAll({
      where: {
        isActive: true,
        [Op.or]: [
          { name: { [Op.like]: `%${terms}%` } },
          { genericName: { [Op.like]: `%${terms}%` } },
          { composition: { [Op.like]: `%${terms}%` } },
        ],
      },
      limit: 3,
    });

    if (medicines.length > 0) {
      const medicineMessage = language === 'hi' ? `आपके अनुरोध से मेल खाने वाली ${medicines.length} दवा मिली।` : language === 'hinglish' ? `Aapki request se match karti ${medicines.length} medicine mili.` : `I found ${medicines.length} medicine${medicines.length === 1 ? '' : 's'} matching your request.`;
      return NextResponse.json({ success: true, data: { type: 'medicine', message: medicineMessage, medicines, language } });
    }

    return NextResponse.json({ success: true, data: { type: 'text', message: copy[language].unrelated, language } });
  } catch (error) {
    console.error('Chatbot API Error:', error);
    return NextResponse.json({ success: false, message: 'The support assistant is temporarily unavailable.' }, { status: 500 });
  }
}
