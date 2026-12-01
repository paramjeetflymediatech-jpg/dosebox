export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { PartnerApplication, User, Role, Notification } from '../../../models';
import { ensurePartnerTable } from '../../../lib/partnerSchema';
import { validatePartnerSubmission } from '../../../lib/partnerConstants';

export async function POST(req: NextRequest) {
  try {
    await ensurePartnerTable();

    const body = await req.json();

    // Silent honeypot check against automated spam bots
    if (body?.website_hp && String(body.website_hp).trim() !== '') {
      return NextResponse.json(
        {
          success: true,
          message: 'Thank you for your interest! Your partner application has been received.',
        },
        { status: 201 }
      );
    }

    const { valid, errors, sanitized } = validatePartnerSubmission(body || {});
    if (!valid) {
      const firstError = Object.values(errors)[0] || 'Please check the highlighted fields.';
      return NextResponse.json(
        {
          success: false,
          message: firstError,
          errors,
        },
        { status: 400 }
      );
    }

    const created = await PartnerApplication.create({
      name: sanitized.name,
      companyName: sanitized.companyName || null,
      phone: sanitized.phone,
      email: sanitized.email,
      location: sanitized.location,
      partnershipInterest: sanitized.partnershipInterest,
      businessDetails: sanitized.businessDetails,
      status: 'Pending',
    });

    const applicationCode = `PTR-${1000 + created.id}`;
    await created.update({ applicationCode });

    // Non-blocking alert for active Super Administrators
    try {
      const superRole = await Role.findOne({ where: { name: 'Super Administrator' } });
      if (superRole) {
        const admins = await User.findAll({
          where: { roleId: superRole.id, status: 'active' },
          attributes: ['id'],
        });
        await Promise.all(
          admins.map((admin) =>
            Notification.create({
              userId: admin.id,
              title: 'New Partner Application',
              message: `${sanitized.name}${sanitized.companyName ? ` (${sanitized.companyName})` : ''} applied under ${sanitized.partnershipInterest} [${applicationCode}].`,
              read: false,
            })
          )
        );
      }
    } catch {
      // Non-critical notification failure should not fail partner submission
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Partner application submitted successfully. Our partnerships team will contact you shortly.',
        data: {
          id: created.id,
          applicationCode,
          name: created.name,
          companyName: created.companyName,
          partnershipInterest: created.partnershipInterest,
          status: created.status,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Partner registration error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to submit partner application' },
      { status: 500 }
    );
  }
}
