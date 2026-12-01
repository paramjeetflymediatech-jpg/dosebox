export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { Role } from '../../../../models';
import { ensureRbacSchemaAndRoles } from '../../../../lib/rbacSchema';
import {
  ALL_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  isSuperAdminRole,
  resolveRolePermissions,
} from '../../../../lib/rbac';

export async function GET(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'roles.manage', 'users.manage');
    if (authCheck) return authCheck;

    const roles = await Role.findAll({ order: [['id', 'ASC']] });
    const formatted = roles.map((r: any) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      permissions: resolveRolePermissions(r.name, r.permissions),
      isSuperAdmin: isSuperAdminRole(r.name),
    }));

    return NextResponse.json({
      success: true,
      data: formatted,
      permissionCatalog: PERMISSION_DEFINITIONS,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'roles.manage');
    if (authCheck) return authCheck;

    const body = await req.json();
    const { name, description, permissions } = body;

    if (!name || !String(name).trim()) {
      return NextResponse.json({ success: false, message: 'Role name is required' }, { status: 400 });
    }

    const cleanName = String(name).trim();
    const existingRole = await Role.findOne({ where: { name: cleanName } });
    if (existingRole) {
      return NextResponse.json({ success: false, message: 'Role already exists' }, { status: 400 });
    }

    const validPerms = Array.isArray(permissions)
      ? permissions.filter((p) => ALL_PERMISSIONS.includes(p))
      : ['dashboard.view'];

    const role = await Role.create({
      name: cleanName,
      description: description ? String(description).trim() : '',
      permissions: JSON.stringify(validPerms),
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          id: role.id,
          name: role.name,
          description: role.description,
          permissions: validPerms,
        },
        message: 'Role created successfully',
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * PUT /api/admin/roles
 * Allows Super Administrator to update permissions & description for a role
 * (including controlling what Main Administrator and department teams can access).
 */
export async function PUT(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'roles.manage');
    if (authCheck) return authCheck;

    const body = await req.json();
    const { id, description, permissions } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Role id is required' }, { status: 400 });
    }

    const role = await Role.findByPk(id);
    if (!role) {
      return NextResponse.json({ success: false, message: 'Role not found' }, { status: 404 });
    }

    if (isSuperAdminRole(role.name)) {
      return NextResponse.json(
        { success: false, message: 'Super Administrator always retains complete system permissions.' },
        { status: 400 }
      );
    }

    const updates: any = {};
    if (description !== undefined) updates.description = String(description).trim();
    if (Array.isArray(permissions)) {
      const validPerms = permissions.filter((p) => ALL_PERMISSIONS.includes(p));
      updates.permissions = JSON.stringify(validPerms);
    }

    await role.update(updates);

    return NextResponse.json({
      success: true,
      message: `Permissions updated for role '${role.name}'`,
      data: {
        id: role.id,
        name: role.name,
        description: role.description || '',
        permissions: resolveRolePermissions(role.name, role.permissions),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
