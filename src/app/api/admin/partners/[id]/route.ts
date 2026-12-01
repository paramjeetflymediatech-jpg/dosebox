export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizePermission } from '../../../../../middleware/auth';
import { PartnerApplication, User } from '../../../../../models';
import { isStaffRole } from '../../../../../lib/rbac';
import { ensurePartnerTable } from '../../../../../lib/partnerSchema';
import { PARTNER_APPLICATION_STATUSES, PartnerStatusType } from '../../../../../lib/partnerConstants';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensurePartnerTable();

    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 403 });
    }

    const permErr = authorizePermission(
      userAuth,
      'operations.manage',
      'users.manage',
      'settings.manage'
    );
    if (permErr) return permErr;

    const { id } = await params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ success: false, message: 'Invalid application ID' }, { status: 400 });
    }

    const application = await PartnerApplication.findByPk(numericId);
    if (!application) {
      return NextResponse.json({ success: false, message: 'Partner application not found' }, { status: 404 });
    }

    const body = await req.json();
    const updates: any = {
      reviewedById: userAuth.id,
      reviewedAt: new Date(),
    };

    if (body.status !== undefined) {
      const nextStatus = String(body.status).trim() as PartnerStatusType;
      if (!PARTNER_APPLICATION_STATUSES.includes(nextStatus)) {
        return NextResponse.json(
          { success: false, message: 'Invalid status value' },
          { status: 400 }
        );
      }
      updates.status = nextStatus;
    }

    if (body.adminNotes !== undefined) {
      updates.adminNotes = String(body.adminNotes ?? '').trim() || null;
    }

    await application.update(updates);

    const refreshed = await PartnerApplication.findByPk(numericId, {
      include: [
        {
          model: User,
          as: 'reviewer',
          attributes: ['id', 'name', 'email'],
          required: false,
        },
      ],
    });

    return NextResponse.json({
      success: true,
      message: 'Partner application updated successfully',
      data: refreshed ? refreshed.toJSON() : application.toJSON(),
    });
  } catch (error: any) {
    console.error('Admin partner application PATCH error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to update partner application' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensurePartnerTable();

    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 403 });
    }

    const permErr = authorizePermission(
      userAuth,
      'operations.manage',
      'users.manage',
      'settings.manage'
    );
    if (permErr) return permErr;

    const { id } = await params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ success: false, message: 'Invalid application ID' }, { status: 400 });
    }

    const application = await PartnerApplication.findByPk(numericId);
    if (!application) {
      return NextResponse.json({ success: false, message: 'Partner application not found' }, { status: 404 });
    }

    await application.destroy();
    return NextResponse.json({
      success: true,
      message: 'Partner application deleted successfully',
    });
  } catch (error: any) {
    console.error('Admin partner application DELETE error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to delete partner application' },
      { status: 500 }
    );
  }
}
