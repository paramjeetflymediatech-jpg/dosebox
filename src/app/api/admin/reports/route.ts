export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT } from '../../../../middleware/auth';
import { isStaffRole } from '../../../../lib/rbac';
import { fetchScopedOrdersForReport } from '../../../../lib/server/orderReportQueries';

export async function GET(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    if (!isStaffRole(userAuth.roleName)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. Staff role required to view operational reports.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const result = await fetchScopedOrdersForReport({
      roleName: userAuth.roleName,
      permissions: userAuth.permissions,
      department: searchParams.get('department'),
      status: searchParams.get('status'),
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
      paymentStatus: searchParams.get('paymentStatus'),
      search: searchParams.get('search'),
    });

    if (!result.allowed) {
      return NextResponse.json({ success: false, message: result.reason }, { status: 403 });
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          role: userAuth.roleName,
          summary: result.summary,
          orders: result.orders,
          availableDepartments: result.availableDepartments,
          availableStatuses: result.availableStatuses,
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[ADMIN REPORTS ERROR]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
