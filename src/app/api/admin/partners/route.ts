export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { PartnerApplication, User } from '../../../../models';
import { isStaffRole } from '../../../../lib/rbac';
import { ensurePartnerTable } from '../../../../lib/partnerSchema';

export async function GET(req: NextRequest) {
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

    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get('status')?.trim() || '';
    const interestFilter = searchParams.get('interest')?.trim() || '';
    const search = searchParams.get('search')?.trim().toLowerCase() || '';
    const startDate = searchParams.get('startDate')?.trim() || '';
    const endDate = searchParams.get('endDate')?.trim() || '';

    const where: any = {};
    if (statusFilter && statusFilter.toLowerCase() !== 'all') {
      where.status = statusFilter;
    }
    if (interestFilter && interestFilter.toLowerCase() !== 'all') {
      where.partnershipInterest = interestFilter;
    }

    if (startDate || endDate) {
      const rangeCond: any = {};
      if (startDate) {
        const s = new Date(startDate);
        if (!Number.isNaN(s.getTime())) {
          s.setHours(0, 0, 0, 0);
          rangeCond[Op.gte] = s;
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!Number.isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          rangeCond[Op.lte] = e;
        }
      }
      if (Object.keys(rangeCond).length > 0 || Reflect.ownKeys(rangeCond).length > 0) {
        where.createdAt = rangeCond;
      }
    }

    const allRows = await PartnerApplication.findAll({
      where,
      include: [
        {
          model: User,
          as: 'reviewer',
          attributes: ['id', 'name', 'email'],
          required: false,
        },
      ],
      order: [['createdAt', 'DESC']],
    });

    let serialized = allRows.map((row) => row.toJSON());

    if (search) {
      serialized = serialized.filter((item: any) => {
        const haystack = [
          item.applicationCode,
          item.name,
          item.companyName,
          item.phone,
          item.email,
          item.location,
          item.partnershipInterest,
          item.businessDetails,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(search);
      });
    }

    // Overall summary counts across all applications
    const totalCount = await PartnerApplication.count();
    const pendingCount = await PartnerApplication.count({ where: { status: 'Pending' } });
    const underReviewCount = await PartnerApplication.count({ where: { status: 'Under Review' } });
    const approvedCount = await PartnerApplication.count({ where: { status: 'Approved' } });
    const rejectedCount = await PartnerApplication.count({ where: { status: 'Rejected' } });

    return NextResponse.json({
      success: true,
      data: {
        applications: serialized,
        stats: {
          total: totalCount,
          pending: pendingCount,
          underReview: underReviewCount,
          approved: approvedCount,
          rejected: rejectedCount,
        },
      },
    });
  } catch (error: any) {
    console.error('Admin partner applications GET error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to fetch partner applications' },
      { status: 500 }
    );
  }
}
