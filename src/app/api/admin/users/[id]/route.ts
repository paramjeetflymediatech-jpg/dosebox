import { NextRequest, NextResponse } from 'next/server';
import models from '../../../../../models';
import bcrypt from 'bcryptjs';
import { authenticateJWT, authorizePermission } from '../../../../../middleware/auth';
import { isSuperAdminRole } from '../../../../../lib/rbac';

const { User, Role } = models;

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'users.manage');
    if (authCheck) return authCheck;

    const resolvedParams = await params;
    const userId = parseInt(resolvedParams.id, 10);
    const body = await req.json();
    const { name, email, phone, roleId, status, password } = body;

    const user: any = await User.findByPk(userId, {
      include: [{ model: Role, as: 'role', attributes: ['id', 'name'] }],
    });
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    const callerIsSuperAdmin = isSuperAdminRole(userAuth.roleName);
    if (isSuperAdminRole(user.role?.name) && !callerIsSuperAdmin) {
      return NextResponse.json(
        { success: false, message: 'Only a Super Administrator can modify a Super Administrator account.' },
        { status: 403 }
      );
    }

    if (roleId !== undefined) {
      const targetRole: any = await Role.findByPk(parseInt(roleId, 10));
      if (!targetRole) {
        return NextResponse.json({ success: false, message: 'Selected role does not exist' }, { status: 400 });
      }
      if (isSuperAdminRole(targetRole.name) && !callerIsSuperAdmin) {
        return NextResponse.json(
          { success: false, message: 'Only a Super Administrator can assign the Super Administrator role.' },
          { status: 403 }
        );
      }
    }

    if (email && email !== user.email) {
      const existingUser = await User.findOne({ where: { email } });
      if (existingUser) {
        return NextResponse.json({ success: false, message: 'Email already exists' }, { status: 400 });
      }
    }

    const updates: any = {};
    if (name !== undefined) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (phone !== undefined) updates.phone = phone;
    if (roleId !== undefined) updates.roleId = parseInt(roleId, 10);
    if (status !== undefined) updates.status = String(status).toLowerCase();

    if (password && password.trim() !== '') {
      updates.password = await bcrypt.hash(password, 10);
    }

    await user.update(updates);

    return NextResponse.json({ success: true, message: 'User updated successfully' }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'users.manage');
    if (authCheck) return authCheck;

    const resolvedParams = await params;
    const userId = parseInt(resolvedParams.id, 10);

    if (userId === userAuth.id) {
      return NextResponse.json({ success: false, message: 'You cannot delete your own active account.' }, { status: 400 });
    }

    const user: any = await User.findByPk(userId, {
      include: [{ model: Role, as: 'role', attributes: ['id', 'name'] }],
    });
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    if (isSuperAdminRole(user.role?.name) && !isSuperAdminRole(userAuth.roleName)) {
      return NextResponse.json(
        { success: false, message: 'Only a Super Administrator can delete a Super Administrator account.' },
        { status: 403 }
      );
    }

    await user.update({ status: 'deleted' });

    return NextResponse.json({ success: true, message: 'User deleted successfully' }, { status: 200 });
  } catch (error: any) {
    console.error('Delete User Error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
