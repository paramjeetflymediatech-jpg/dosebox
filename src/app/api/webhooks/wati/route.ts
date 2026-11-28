export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { sendWatiTextMessage } from '@/lib/wati';
import { processAdaptiveBotQuery } from '@/lib/botBrain';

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

    // Process using unified adaptive interaction analysis & language mirroring
    const botResult = await processAdaptiveBotQuery({
      query: messageText,
      userPhone: senderPhone,
      userName: senderName,
      platform: 'whatsapp'
    });

    if (botResult?.reply) {
      await sendWatiTextMessage(senderPhone, botResult.reply);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error('[WATI Webhook Error]:', error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
