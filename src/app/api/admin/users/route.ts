export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { User, Role } from '../../../../models';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { ensureRbacSchemaAndRoles } from '../../../../lib/rbacSchema';
import {
  isStaffRole,
  isSuperAdminRole,
  normalizeRoleName,
  resolveRolePermissions,
  getDepartmentForRole,
  getPermissionLabels,
} from '../../../../lib/rbac';

export async function GET(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'users.manage');
    if (authCheck) return authCheck;

    const { searchParams } = new URL(req.url);
    const userTypeFilter = searchParams.get('userType')?.toLowerCase() || 'all';
    const search = searchParams.get('search')?.trim().toLowerCase() || '';
    const departmentFilter = searchParams.get('department')?.trim().toLowerCase() || '';
    const roleFilter = searchParams.get('role')?.trim().toLowerCase() || '';
    const roleIdFilter = searchParams.get('roleId')?.trim() || '';
    const responsibilityFilter = searchParams.get('responsibility')?.trim() || '';
    const statusFilter = searchParams.get('status')?.trim().toLowerCase() || '';
    const registeredFrom = searchParams.get('registeredFrom')?.trim() || '';
    const registeredTo = searchParams.get('registeredTo')?.trim() || '';

    const users = await User.findAll({
      where: {
        status: { [Op.ne]: 'deleted' },
        email: { [Op.ne]: 'admin@dosebox.com' }
      },
      include: [{ model: Role, as: 'role', attributes: ['id', 'name', 'description', 'permissions'] }],
      attributes: ['id', 'name', 'email', 'phone', 'roleId', 'status', 'createdAt'],
      order: [['id', 'ASC']]
    });

    const enriched = users.map((u: any) => {
      const plain = u.toJSON();
      const rawRoleName = plain.role?.name || 'Customer';
      const permissions = resolveRolePermissions(rawRoleName, plain.role?.permissions);
      const staff = isStaffRole(rawRoleName);
      const userType: 'employee' | 'customer' = staff ? 'employee' : 'customer';
      const canonicalRole = normalizeRoleName(rawRoleName);
      const department = getDepartmentForRole(rawRoleName, permissions);

      return {
        ...plain,
        userType,
        canonicalRole,
        department,
        permissions,
        responsibilities: getPermissionLabels(permissions),
      };
    });

    const counts = {
      total: enriched.length,
      customers: enriched.filter((u) => u.userType === 'customer').length,
      employees: enriched.filter((u) => u.userType === 'employee').length,
      active: enriched.filter((u) => String(u.status || 'active').toLowerCase() === 'active').length,
    };

    const filtered = enriched.filter((u) => {
      if (userTypeFilter === 'customer' && u.userType !== 'customer') return false;
      if (userTypeFilter === 'employee' && u.userType !== 'employee') return false;

      if (search) {
        const haystacks = [
          u.name || '',
          u.email || '',
          u.phone || '',
          String(u.id),
          `#${u.id}`,
          u.role?.name || '',
          u.department || '',
        ];
        if (!haystacks.some((h) => h.toLowerCase().includes(search))) return false;
      }

      if (departmentFilter && departmentFilter !== 'all') {
        if (u.department.toLowerCase() !== departmentFilter) return false;
      }

      if (roleIdFilter && roleIdFilter !== 'all') {
        if (String(u.roleId) !== roleIdFilter) return false;
      }

      if (roleFilter && roleFilter !== 'all') {
        const matchRaw = (u.role?.name || '').toLowerCase() === roleFilter;
        const matchNorm = u.canonicalRole.toLowerCase() === roleFilter;
        if (!matchRaw && !matchNorm) return false;
      }

      if (responsibilityFilter && responsibilityFilter !== 'all') {
        if (!u.permissions.includes(responsibilityFilter as any)) return false;
      }

      if (statusFilter && statusFilter !== 'all') {
        if (String(u.status || 'active').toLowerCase() !== statusFilter) return false;
      }

      if (registeredFrom) {
        const fromDate = new Date(registeredFrom);
        if (!Number.isNaN(fromDate.getTime())) {
          fromDate.setHours(0, 0, 0, 0);
          if (new Date(u.createdAt) < fromDate) return false;
        }
      }

      if (registeredTo) {
        const toDate = new Date(registeredTo);
        if (!Number.isNaN(toDate.getTime())) {
          toDate.setHours(23, 59, 59, 999);
          if (new Date(u.createdAt) > toDate) return false;
        }
      }

      return true;
    });

    return NextResponse.json({ success: true, data: filtered, counts }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'users.manage');
    if (authCheck) return authCheck;

    const body = await req.json();
    const { name, email, password, phone, roleId, status } = body;

    if (!name || !email || !password) {
      return NextResponse.json({ success: false, message: 'Name, email, and password are required' }, { status: 400 });
    }

    const parsedRoleId = roleId ? parseInt(roleId, 10) : 2;
    const targetRole: any = await Role.findByPk(parsedRoleId);
    if (!targetRole) {
      return NextResponse.json({ success: false, message: 'Selected role does not exist' }, { status: 400 });
    }

    // Only Super Administrator can provision a Super Administrator account
    if (isSuperAdminRole(targetRole.name) && !isSuperAdminRole(userAuth.roleName)) {
      return NextResponse.json(
        { success: false, message: 'Only a Super Administrator can create Super Administrator accounts.' },
        { status: 403 }
      );
    }

    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ success: false, message: 'Email already exists' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name,
      email,
      password: hashedPassword,
      phone: phone || '',
      roleId: targetRole.id,
      status: status ? String(status).toLowerCase() : 'active'
    });

    return NextResponse.json({ success: true, message: 'User created successfully', data: { id: newUser.id } }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
