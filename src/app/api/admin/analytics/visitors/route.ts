export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { authenticateJWT, authorizePermission } from '../../../../../middleware/auth';
import { User, UserActivity } from '../../../../../models';
import { isStaffRole } from '../../../../../lib/rbac';
import { computeVisitorAnalytics } from '../../../../../lib/visitorAnalytics';

let activityTableSynced = false;
async function ensureActivityTable() {
  if (activityTableSynced) return;
  try {
    await UserActivity.sync();
  } finally {
    activityTableSynced = true;
  }
}

export async function GET(req: NextRequest) {
  try {
    await ensureActivityTable();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 403 });
    }

    const permErr = authorizePermission(
      userAuth,
      'dashboard.view',
      'operations.manage',
      'settings.manage'
    );
    if (permErr) return permErr;

    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range')?.toLowerCase() || '';
    const startParam = searchParams.get('startDate')?.trim() || '';
    const endParam = searchParams.get('endDate')?.trim() || '';
    const deviceType = searchParams.get('deviceType')?.trim() || 'all';
    const pathFilter = searchParams.get('path')?.trim() || '';

    const where: any = {
      action: 'page_view',
      path: { [Op.notLike]: '/dashboard%' },
    };

    let resolvedStart: Date | null = null;
    let resolvedEnd: Date | null = null;
    let isSingleDay = false;

    const now = new Date();
    if (range === 'today') {
      resolvedStart = new Date(now);
      resolvedStart.setHours(0, 0, 0, 0);
      resolvedEnd = new Date(now);
      resolvedEnd.setHours(23, 59, 59, 999);
      isSingleDay = true;
    } else if (range === '7d') {
      resolvedStart = new Date(now);
      resolvedStart.setDate(resolvedStart.getDate() - 6);
      resolvedStart.setHours(0, 0, 0, 0);
      resolvedEnd = new Date(now);
      resolvedEnd.setHours(23, 59, 59, 999);
    } else if (range === '30d') {
      resolvedStart = new Date(now);
      resolvedStart.setDate(resolvedStart.getDate() - 29);
      resolvedStart.setHours(0, 0, 0, 0);
      resolvedEnd = new Date(now);
      resolvedEnd.setHours(23, 59, 59, 999);
    } else if (range !== 'all') {
      if (startParam) {
        const s = new Date(startParam);
        if (!Number.isNaN(s.getTime())) {
          s.setHours(0, 0, 0, 0);
          resolvedStart = s;
        }
      }
      if (endParam) {
        const e = new Date(endParam);
        if (!Number.isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          resolvedEnd = e;
        }
      }
      // Default to last 30 days if neither range nor explicit dates were given
      if (!resolvedStart && !resolvedEnd && !startParam && !endParam) {
        resolvedStart = new Date(now);
        resolvedStart.setDate(resolvedStart.getDate() - 29);
        resolvedStart.setHours(0, 0, 0, 0);
        resolvedEnd = new Date(now);
        resolvedEnd.setHours(23, 59, 59, 999);
      }
    }

    if (resolvedStart && resolvedEnd) {
      where.createdAt = { [Op.between]: [resolvedStart, resolvedEnd] };
      const diffHours = (resolvedEnd.getTime() - resolvedStart.getTime()) / 3600_000;
      if (diffHours <= 36) isSingleDay = true;
    } else if (resolvedStart) {
      where.createdAt = { [Op.gte]: resolvedStart };
    } else if (resolvedEnd) {
      where.createdAt = { [Op.lte]: resolvedEnd };
    }

    if (deviceType && deviceType !== 'all') {
      where.deviceType = deviceType;
    }

    if (pathFilter) {
      where.path = {
        [Op.and]: [
          { [Op.notLike]: '/dashboard%' },
          { [Op.like]: `%${pathFilter}%` },
        ],
      };
    }

    const rows = await UserActivity.findAll({
      where,
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }],
      order: [['createdAt', 'ASC']],
    });

    const plainEvents = rows.map((r: any) => r.toJSON());
    const analytics = computeVisitorAnalytics(plainEvents, { hourly: isSingleDay });

    return NextResponse.json(
      {
        success: true,
        data: {
          ...analytics,
          filters: {
            range: range || (startParam || endParam ? 'custom' : '30d'),
            startDate: resolvedStart ? resolvedStart.toISOString().split('T')[0] : '',
            endDate: resolvedEnd ? resolvedEnd.toISOString().split('T')[0] : '',
            deviceType,
            path: pathFilter,
          },
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[VISITOR ANALYTICS ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
