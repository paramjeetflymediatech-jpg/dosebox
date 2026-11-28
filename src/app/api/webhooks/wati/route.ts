export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { User, Order, OrderItem, Medicine } from '@/models';
import { sendWatiTextMessage, formatWhatsAppPhone } from '@/lib/wati';

/**
 * GET: Webhook verification / healthcheck for WATI
 */
export async function GET() {
  return NextResponse.json({ status: 'active', service: 'DoseBox WATI Webhook' }, { status: 200 });
}

/**
 * POST: Handles incoming customer WhatsApp messages forwarded by WATI
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    // Log incoming webhook event for debugging
    console.log('[WATI Webhook Received]:', JSON.stringify({
      eventType: body.eventType,
      waId: body.waId,
      text: body.text,
      owner: body.owner
    }));

    // Ignore messages sent by our own business / bot (owner === true)
    if (body.owner === true) {
      return NextResponse.json({ success: true, message: 'Ignored outbound message' }, { status: 200 });
    }

    // Only process incoming text messages from customers
    const senderPhone = body.waId;
    const messageText = body.text?.trim();
    const senderName = body.senderName || 'Customer';

    if (!senderPhone || !messageText) {
      return NextResponse.json({ success: true, message: 'No text message or sender' }, { status: 200 });
    }

    // Handle customer inquiry and generate intelligent reply
    const botReply = await processCustomerInquiry(senderPhone, senderName, messageText);

    if (botReply) {
      await sendWatiTextMessage(senderPhone, botReply);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error('[WATI Webhook Error]:', error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Intelligently processes customer queries: checks for active orders first,
 * then falls back to AI pharmacy assistant for medical/ordering queries.
 */
async function processCustomerInquiry(phone: string, customerName: string, text: string): Promise<string> {
  const cleanPhone = formatWhatsAppPhone(phone).replace(/^91/, '');
  const rawClean = formatWhatsAppPhone(phone);

  // 1. Check if query is about order tracking or recent order status
  const lowerText = text.toLowerCase();
  const isOrderQuery = lowerText.includes('order') ||
                       lowerText.includes('track') ||
                       lowerText.includes('status') ||
                       lowerText.includes('where is') ||
                       lowerText.includes('delivery') ||
                       /od-\d+/i.test(text);

  if (isOrderQuery) {
    try {
      // Find customer account by phone
      const user = await User.findOne({
        where: {
          phone: [cleanPhone, rawClean]
        }
      });

      if (user) {
        // Fetch their most recent order
        const recentOrder = await Order.findOne({
          where: { userId: user.id },
          order: [['createdAt', 'DESC']],
          include: [
            {
              model: OrderItem,
              as: 'items',
              include: [{ model: Medicine, as: 'medicine' }]
            }
          ]
        });

        if (recentOrder) {
          const itemsSummary = (recentOrder as any).items
            ?.map((i: any) => `• ${i.medicine?.name || 'Item'} (x${i.quantity})`)
            .join('\n') || '';

          return `Hi ${customerName}! 🌿\n\nHere are the details for your latest order *#OD-${recentOrder.id}*:\n\n📦 *Current Status:* ${recentOrder.status}\n💰 *Amount:* ₹${recentOrder.finalAmount || recentOrder.totalAmount}\n💳 *Payment:* ${recentOrder.paymentMethod} (${recentOrder.paymentStatus})\n\n💊 *Medicines:*\n${itemsSummary}\n\nTrack full details or live shipping status:\n👉 https://dosebox.in/account/orders\n\nLet us know if you need assistance with anything else!`;
        }
      }
    } catch (dbErr) {
      console.error('[WATI DB Lookup Error]:', dbErr);
    }
  }

  // 2. Use Gemini AI for natural healthcare & pharmacy conversation if API key is present
  if (process.env.GEMINI_API_KEY) {
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

      const prompt = `You are DoseBox's friendly AI Pharmacy & Customer Care Assistant on WhatsApp.
Customer Name: ${customerName}
Customer Message: "${text}"

Guidelines:
1. DoseBox is a licensed digital pharmacy offering genuine medicines, cold-chain delivery, and doctor consultations.
2. If they want to order medicines, guide them to search on https://dosebox.in/medicines or tell them they can send prescription photos here.
3. Keep replies concise, professional, warm, and formatted cleanly for WhatsApp (use *bold* and bullet points).
4. For urgent medical emergencies, advise consulting a hospital immediately.

Respond directly as the DoseBox WhatsApp Assistant:`;

      const aiResponse = await model.generateContent(prompt);
      const responseText = aiResponse.response.text();
      if (responseText) {
        return responseText.trim();
      }
    } catch (aiErr) {
      console.error('[WATI Gemini Error]:', aiErr);
    }
  }

  // 3. Fallback default reply
  return `Hi ${customerName}! 👋 Thank you for messaging *DoseBox Pharmacy Care*.

How can we assist you today?
1️⃣ *Track your order:* Reply with your Order ID (e.g. *OD-102*)
2️⃣ *Order medicines:* Visit https://dosebox.in/medicines
3️⃣ *Upload Prescription:* Visit https://dosebox.in/upload-prescription

Our team is also reviewing your message and a pharmacist will assist you shortly.`;
}
