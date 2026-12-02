/**
 * Idempotent seed script for all DoseBox Department & Administrator accounts
 * (including Stockist, Prescription Review Team, Packaging Team, Dispatch Team,
 * Main Administrator, and Super Administrator).
 *
 * Usage on local or live server:
 *   node seed_department_users.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const DEFAULT_PASS = process.env.DEPT_DEMO_PASSWORD || 'Dosebox@123';

const ROLES_TO_SEED = [
  {
    name: 'Super Administrator',
    description: 'Complete unrestricted access to all order workflows, departments, user management, roles, and system settings.',
    permissions: [
      'dashboard.view', 'orders.view_all', 'orders.step.confirm', 'orders.step.rx_review',
      'orders.step.stock', 'orders.step.pack', 'orders.step.dispatch', 'orders.cancel',
      'orders.remarks', 'prescriptions.manage', 'catalog.manage', 'operations.manage',
      'users.manage', 'roles.manage', 'settings.manage'
    ],
  },
  {
    name: 'Main Administrator',
    description: 'Access to the complete order workflow and all department activities, as permitted by the Super Administrator.',
    permissions: [
      'dashboard.view', 'orders.view_all', 'orders.step.confirm', 'orders.step.rx_review',
      'orders.step.stock', 'orders.step.pack', 'orders.step.dispatch', 'orders.cancel',
      'orders.remarks', 'prescriptions.manage', 'catalog.manage', 'operations.manage'
    ],
  },
  {
    name: 'Prescription Review Team',
    description: 'Handles pharmacist prescription reviews and verifying orders in Prescription Review stage.',
    permissions: [
      'dashboard.view', 'orders.step.rx_review', 'orders.cancel', 'orders.remarks', 'prescriptions.manage'
    ],
  },
  {
    name: 'Stockist',
    description: 'Manages medicine inventory, stock replenishment orders, supplier restock exports, and moving replenished orders to Packaging Pending.',
    permissions: [
      'dashboard.view', 'orders.step.stock', 'orders.remarks', 'catalog.manage'
    ],
  },
  {
    name: 'Packaging Team',
    description: 'Packs verified and stocked orders from Packaging Pending to Packed and hands over to Dispatch.',
    permissions: [
      'dashboard.view', 'orders.step.pack', 'orders.remarks'
    ],
  },
  {
    name: 'Dispatch Team',
    description: 'Handles courier assignment, Dispatch Pending to Dispatched handover, and Delivered confirmation.',
    permissions: [
      'dashboard.view', 'orders.step.dispatch', 'orders.remarks'
    ],
  },
];

const STAFF_ACCOUNTS = [
  {
    name: 'Super Administrator (Test)',
    email: 'superadmin@dosebox.in',
    phone: '9999000001',
    roleName: 'Super Administrator',
    portal: '/admin/login/super-admin',
  },
  {
    name: 'Main Administrator',
    email: 'mainadmin@dosebox.in',
    phone: '9999000002',
    roleName: 'Main Administrator',
    portal: '/admin/login/main-admin',
  },
  {
    name: 'Prescription Review Team',
    email: 'rxreview@dosebox.in',
    phone: '9999000003',
    roleName: 'Prescription Review Team',
    portal: '/admin/login/prescription-review',
  },
  {
    name: 'Stockist Manager',
    email: 'stockist@dosebox.in',
    phone: '9999000004',
    roleName: 'Stockist',
    portal: '/admin/login/stockist',
  },
  {
    name: 'Packaging Team Lead',
    email: 'packaging@dosebox.in',
    phone: '9999000005',
    roleName: 'Packaging Team',
    portal: '/admin/login/packaging',
  },
  {
    name: 'Dispatch Team Lead',
    email: 'dispatch@dosebox.in',
    phone: '9999000006',
    roleName: 'Dispatch Team',
    portal: '/admin/login/dispatch',
  },
];

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS ?? 'root',
    database: process.env.DB_NAME || 'mrmed_db',
  });

  try {
    // Ensure description & permissions columns exist on roles
    const [roleCols] = await conn.query('SHOW COLUMNS FROM roles');
    const colNames = roleCols.map((c) => c.Field);
    if (!colNames.includes('description')) {
      await conn.query('ALTER TABLE roles ADD COLUMN description VARCHAR(255) NULL');
    }
    if (!colNames.includes('permissions')) {
      await conn.query('ALTER TABLE roles ADD COLUMN permissions TEXT NULL');
    }

    const roleIdMap = new Map();

    for (const r of ROLES_TO_SEED) {
      const [existing] = await conn.query('SELECT id, permissions FROM roles WHERE name = ? LIMIT 1', [r.name]);
      if (existing.length > 0) {
        await conn.query(
          'UPDATE roles SET description = ?, permissions = COALESCE(permissions, ?) WHERE id = ?',
          [r.description, JSON.stringify(r.permissions), existing[0].id]
        );
        roleIdMap.set(r.name, existing[0].id);
      } else {
        const [ins] = await conn.query(
          'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
          [r.name, r.description, JSON.stringify(r.permissions)]
        );
        roleIdMap.set(r.name, ins.insertId);
      }
    }

    const hashedPassword = await bcrypt.hash(DEFAULT_PASS, 10);

    for (const acc of STAFF_ACCOUNTS) {
      const roleId = roleIdMap.get(acc.roleName);
      const [existing] = await conn.query('SELECT id FROM users WHERE email = ? LIMIT 1', [acc.email]);
      if (existing.length > 0) {
        await conn.query(
          'UPDATE users SET name = ?, phone = ?, password = ?, roleId = ?, status = "active", updatedAt = NOW() WHERE id = ?',
          [acc.name, acc.phone, hashedPassword, roleId, existing[0].id]
        );
        console.log(`Updated account: ${acc.email} (${acc.roleName})`);
      } else {
        await conn.query(
          'INSERT INTO users (name, email, phone, password, roleId, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, "active", NOW(), NOW())',
          [acc.name, acc.email, acc.phone, hashedPassword, roleId]
        );
        console.log(`Created account: ${acc.email} (${acc.roleName})`);
      }
    }

    console.log('\nAll department test logins seeded successfully!');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
