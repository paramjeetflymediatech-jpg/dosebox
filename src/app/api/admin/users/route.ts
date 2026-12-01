export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { User, Role } from '../../../../models';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { authenticateJWT, authorizePermission } from '../../../../middleware/auth';
import { ensureRbacSchemaAndRoles } from '../../../../lib/rbacSchema';

export async function GET(req: NextRequest) {
  try {
    await ensureRbacSchemaAndRoles();
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const authCheck = authorizePermission(userAuth, 'users.manage');
    if (authCheck) return authCheck;

    const users = await User.findAll({
      where: {
        status: { [Op.ne]: 'deleted' },
        email: { [Op.ne]: 'admin@dosebox.com' }
      },
      include: [{ model: Role, as: 'role', attributes: ['id', 'name'] }],
      attributes: ['id', 'name', 'email', 'phone', 'roleId', 'status', 'createdAt'],
      order: [['id', 'ASC']]
    });
    return NextResponse.json({ success: true, data: users }, { status: 200 });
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
      roleId: roleId ? parseInt(roleId) : 3,
      status: status ? String(status).toLowerCase() : 'active'
    });

    return NextResponse.json({ success: true, message: 'User created successfully', data: { id: newUser.id } }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
