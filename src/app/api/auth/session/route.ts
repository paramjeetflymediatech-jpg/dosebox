export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT } from '../../../../middleware/auth';
import { User } from '../../../../models';

/**
 * GET /api/auth/session
 * Returns live role & resolved permissions for the authenticated user so permission
 * changes made by Super Administrator take effect immediately.
 */
export async function GET(req: NextRequest) {
  const userAuth = await authenticateJWT(req);
  if (userAuth instanceof NextResponse) return userAuth;

  const dbUser = await User.findByPk(userAuth.id, {
    attributes: ['id', 'name', 'email', 'phone', 'avatar', 'doseboxTokens'],
  });

  if (!dbUser) {
    return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      phone: dbUser.phone,
      avatar: dbUser.avatar,
      doseboxTokens: dbUser.doseboxTokens,
      role: userAuth.roleName,
      canonicalRole: userAuth.canonicalRole,
      permissions: userAuth.permissions,
    },
  });
}
