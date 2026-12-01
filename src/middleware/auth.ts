import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { User, Role } from '../models';
import {
  CanonicalRoleName,
  PermissionKey,
  isSuperAdminRole,
  normalizeRoleName,
  resolveRolePermissions,
} from '../lib/rbac';
import { ensureRbacSchemaAndRoles } from '../lib/rbacSchema';

export interface AuthenticatedUser {
  id: number;
  email: string;
  roleId: number;
  roleName: string;
  canonicalRole: CanonicalRoleName;
  permissions: PermissionKey[];
}

export const authenticateJWT = async (req: NextRequest): Promise<AuthenticatedUser | NextResponse> => {
  const authHeader = req.headers.get('authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ success: false, message: 'Authentication token missing or invalid' }, { status: 401 });
  }

  const token = authHeader.split(' ')[1];

  try {
    await ensureRbacSchemaAndRoles();
    const secret = process.env.JWT_SECRET || 'supersecretjwtkeyforauth';
    const decoded = jwt.verify(token, secret) as { id: number; email: string; roleId: number };

    const user = await User.findByPk(decoded.id, {
      include: [{ model: Role, as: 'role' }],
    });

    if (!user || user.status?.trim().toLowerCase() !== 'active') {
      return NextResponse.json({ success: false, message: 'User is suspended or does not exist' }, { status: 401 });
    }

    const roleObj = user.role as any;
    const roleName = roleObj?.name || 'Customer';
    const canonicalRole = normalizeRoleName(roleName);
    const permissions = resolveRolePermissions(roleName, roleObj?.permissions);

    return {
      id: user.id,
      email: user.email,
      roleId: user.roleId,
      roleName,
      canonicalRole,
      permissions,
    };
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      return NextResponse.json({ success: false, message: 'Token has expired', code: 'TOKEN_EXPIRED' }, { status: 401 });
    }
    return NextResponse.json({ success: false, message: 'Token is invalid or expired' }, { status: 401 });
  }
};

export const authorizeRoles = (user: AuthenticatedUser, ...allowedRoles: string[]): NextResponse | null => {
  if (!user || !user.roleName) {
    return NextResponse.json(
      {
        success: false,
        message: 'Unauthorized: User role is missing',
      },
      { status: 403 }
    );
  }

  // Super Administrator / SuperAdmin always has complete access
  if (isSuperAdminRole(user.roleName)) return null;

  const userRoleLower = user.roleName.trim().toLowerCase();
  const canonicalLower = user.canonicalRole.trim().toLowerCase();

  const allowedLower = allowedRoles.map((r) => r.trim().toLowerCase());
  const allowedCanonical = allowedRoles.map((r) => normalizeRoleName(r).trim().toLowerCase());

  const matchesRaw = allowedLower.includes(userRoleLower);
  const matchesCanonical =
    user.canonicalRole !== 'Customer' &&
    (allowedLower.includes(canonicalLower) || allowedCanonical.includes(canonicalLower));

  if (!matchesRaw && !matchesCanonical) {
    return NextResponse.json(
      {
        success: false,
        message: `Role '${user.roleName}' is unauthorized to access this resource. Required: [${allowedRoles.join(', ')}]`,
      },
      { status: 403 }
    );
  }
  return null;
};

/**
 * Checks whether the authenticated user holds at least one of the required granular permissions.
 * Super Administrator automatically passes all permission checks.
 */
export const authorizePermission = (
  user: AuthenticatedUser,
  ...requiredPermissions: PermissionKey[]
): NextResponse | null => {
  if (!user) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  if (isSuperAdminRole(user.roleName)) return null;

  const hasAny = requiredPermissions.some((perm) => user.permissions?.includes(perm));
  if (!hasAny) {
    return NextResponse.json(
      {
        success: false,
        message: `Access denied for role '${user.roleName}'. Missing required permission: ${requiredPermissions.join(' or ')}`,
      },
      { status: 403 }
    );
  }
  return null;
};
