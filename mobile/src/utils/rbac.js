import { normalizeOrderStatus } from './orderWorkflow';

export const ALL_PERMISSIONS = [
  'dashboard.view',
  'orders.view_all',
  'orders.step.confirm',
  'orders.step.rx_review',
  'orders.step.stock',
  'orders.step.pack',
  'orders.step.dispatch',
  'orders.cancel',
  'orders.remarks',
  'prescriptions.manage',
  'catalog.manage',
  'operations.manage',
  'users.manage',
  'roles.manage',
  'settings.manage',
];

export const PERMISSION_DEFINITIONS = [
  {
    key: 'dashboard.view',
    label: 'View Dashboard Overview',
    description: 'Access the portal overview and department metrics.',
    category: 'Department Modules',
  },
  {
    key: 'orders.view_all',
    label: 'View Complete Order Workflow',
    description: 'View all orders across every stage (instead of only department-assigned orders).',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.confirm',
    label: 'Confirm Pending Orders',
    description: 'Move orders from Order Pending to Order Confirmed and Prescription Review.',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.rx_review',
    label: 'Prescription Review Stage',
    description: 'Review orders in Prescription Review and advance to Stock Replenishment or Packaging Pending.',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.stock',
    label: 'Stock Replenishment Stage',
    description: 'Complete out-of-stock replenishment and move orders to Packaging Pending.',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.pack',
    label: 'Packaging Stage',
    description: 'Pack orders (Packaging Pending -> Packed -> Dispatch Pending).',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.dispatch',
    label: 'Dispatch & Delivery Stage',
    description: 'Dispatch packed orders and mark them Delivered (Dispatch Pending -> Dispatched -> Delivered).',
    category: 'Order Workflow',
  },
  {
    key: 'orders.cancel',
    label: 'Cancel Orders',
    description: 'Cancel active orders before dispatch with a cancellation reason.',
    category: 'Order Workflow',
  },
  {
    key: 'orders.remarks',
    label: 'Add Order & Department Remarks',
    description: 'Add internal notes and remarks to orders and departments.',
    category: 'Order Workflow',
  },
  {
    key: 'prescriptions.manage',
    label: 'Prescription Verification Queue',
    description: 'View, approve, or reject customer-uploaded prescriptions.',
    category: 'Department Modules',
  },
  {
    key: 'catalog.manage',
    label: 'Catalog & Inventory Management',
    description: 'Manage medicines, categories, brands, suppliers, and AI bulk generation.',
    category: 'Department Modules',
  },
  {
    key: 'operations.manage',
    label: 'Operations, Promos & Support',
    description: 'Manage coupons, blogs, FAQs, banners, rewards, transactions, partners, analytics, and support tickets.',
    category: 'Department Modules',
  },
  {
    key: 'users.manage',
    label: 'User Management',
    description: 'Create, edit, suspend, delete users, and assign department roles.',
    category: 'System Administration',
  },
  {
    key: 'roles.manage',
    label: 'Roles & Permissions Management',
    description: 'Create roles and configure permissions for Main Administrator and department teams.',
    category: 'System Administration',
  },
  {
    key: 'settings.manage',
    label: 'System Settings & Enterprise Profile',
    description: 'Configure system settings, enterprise GST/license profile, and SEO globals.',
    category: 'System Administration',
  },
];

export const CANONICAL_STAFF_ROLES = [
  {
    name: 'Super Administrator',
    defaultPermissions: ALL_PERMISSIONS,
  },
  {
    name: 'Main Administrator',
    defaultPermissions: [
      'dashboard.view',
      'orders.view_all',
      'orders.step.confirm',
      'orders.step.rx_review',
      'orders.step.stock',
      'orders.step.pack',
      'orders.step.dispatch',
      'orders.cancel',
      'orders.remarks',
      'prescriptions.manage',
      'catalog.manage',
      'operations.manage',
    ],
  },
  {
    name: 'Prescription Review Team',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.rx_review',
      'orders.cancel',
      'orders.remarks',
      'prescriptions.manage',
    ],
  },
  {
    name: 'Stockist',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.stock',
      'orders.remarks',
      'catalog.manage',
    ],
  },
  {
    name: 'Packaging Team',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.pack',
      'orders.remarks',
    ],
  },
  {
    name: 'Dispatch Team',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.dispatch',
      'orders.remarks',
    ],
  },
];

export function normalizeRoleName(roleName) {
  const lower = String(roleName || '').trim().toLowerCase();
  if (lower === 'superadmin' || lower === 'super_admin' || lower === 'super administrator' || lower === 'super admin') {
    return 'Super Administrator';
  }
  if (lower === 'admin' || lower === 'main administrator' || lower === 'main admin' || lower === 'leadership') {
    return 'Main Administrator';
  }
  if (
    lower === 'prescription review team' ||
    lower === 'prescription review' ||
    lower === 'pharmacist' ||
    lower === 'medico' ||
    lower === 'doctor'
  ) {
    return 'Prescription Review Team';
  }
  if (
    lower === 'stockist' ||
    lower === 'stock team' ||
    lower === 'stock' ||
    lower === 'inventory' ||
    lower === 'inventory team'
  ) {
    return 'Stockist';
  }
  if (lower === 'packaging team' || lower === 'packaging') {
    return 'Packaging Team';
  }
  if (lower === 'dispatch team' || lower === 'dispatch' || lower === 'delivery') {
    return 'Dispatch Team';
  }
  return 'Customer';
}

export function isSuperAdminRole(roleName) {
  return normalizeRoleName(roleName) === 'Super Administrator';
}

export function isStaffRole(roleName) {
  if (!roleName) return false;
  const norm = normalizeRoleName(roleName);
  if (norm !== 'Customer') return true;
  const lower = String(roleName).trim().toLowerCase();
  return lower !== 'customer' && lower !== 'user';
}

export function resolveRolePermissions(roleName, storedPermissions) {
  const norm = normalizeRoleName(roleName);
  if (norm === 'Super Administrator') {
    return [...ALL_PERMISSIONS];
  }
  if (Array.isArray(storedPermissions) && storedPermissions.length > 0) {
    return storedPermissions.filter((p) => ALL_PERMISSIONS.includes(p));
  }
  if (typeof storedPermissions === 'string' && storedPermissions.trim()) {
    try {
      const parsed = JSON.parse(storedPermissions);
      if (Array.isArray(parsed)) {
        return parsed.filter((p) => ALL_PERMISSIONS.includes(p));
      }
    } catch {
      // fall through to defaults
    }
  }
  const preset = CANONICAL_STAFF_ROLES.find((r) => r.name === norm);
  return preset ? [...preset.defaultPermissions] : [];
}

export function hasPermission(user, required) {
  if (!required) return true;
  if (!user) return false;
  const roleName = user.canonicalRole || user.role;
  if (isSuperAdminRole(roleName)) return true;
  const effective = resolveRolePermissions(roleName, user.permissions);
  return effective.includes(required);
}

export function getDepartmentForRole(user) {
  if (!user) return 'Customer';
  const roleName = user.canonicalRole || user.role;
  if (!isStaffRole(roleName)) return 'Customer';
  const norm = normalizeRoleName(roleName);
  if (norm === 'Super Administrator') return 'System Administration';
  if (norm === 'Main Administrator') return 'Operations Management';
  if (norm === 'Prescription Review Team') return 'Prescription Review';
  if (norm === 'Stockist') return 'Inventory & Stockist';
  if (norm === 'Packaging Team') return 'Packaging';
  if (norm === 'Dispatch Team') return 'Dispatch & Logistics';
  return 'Custom Department';
}

/**
 * Determines which root tab navigator a logged-in user should be routed to on mobile.
 */
export function getMobileRouteForUser(user) {
  if (!user) return 'MainTabs';
  const rawRole = String(user.role || '').trim().toLowerCase();
  const canonical = normalizeRoleName(user.canonicalRole || user.role);

  if (rawRole === 'medico') {
    return 'MedicoTabs';
  }
  if (rawRole === 'leadership') {
    return 'LeadershipTabs';
  }
  if (isStaffRole(canonical) || isStaffRole(user.role)) {
    return 'AdminTabs';
  }
  return 'MainTabs';
}

export function canPerformOrderTransition(user, fromStatus, toStatus) {
  if (!user) return { allowed: false, reason: 'Unauthorized' };
  const roleName = user.canonicalRole || user.role;
  if (isSuperAdminRole(roleName)) {
    return { allowed: true };
  }

  const effective = resolveRolePermissions(roleName, user.permissions);
  const from = normalizeOrderStatus(fromStatus);
  const to = normalizeOrderStatus(toStatus);

  if (from === to) return { allowed: true };

  if (to === 'Cancelled') {
    if (effective.includes('orders.cancel') || (from === 'Prescription Review' && effective.includes('orders.step.rx_review'))) {
      return { allowed: true };
    }
    return { allowed: false, reason: 'Your role does not have permission to cancel orders.' };
  }

  if (from === 'Order Pending' && to === 'Order Confirmed') {
    return effective.includes('orders.step.confirm')
      ? { allowed: true }
      : { allowed: false, reason: 'Only Admin / Order Verification can confirm pending orders.' };
  }

  if (from === 'Order Confirmed' && (to === 'Prescription Review' || to === 'Stock Replenishment' || to === 'Packaging Pending')) {
    return effective.includes('orders.step.confirm') || effective.includes('orders.step.rx_review')
      ? { allowed: true }
      : { allowed: false, reason: 'Only Order Verification or Prescription Review Team can advance confirmed orders.' };
  }

  if (from === 'Prescription Review' && (to === 'Stock Replenishment' || to === 'Packaging Pending')) {
    return effective.includes('orders.step.rx_review')
      ? { allowed: true }
      : { allowed: false, reason: 'Only the Prescription Review Team can approve and advance orders from Prescription Review.' };
  }

  if (from === 'Stock Replenishment' && to === 'Packaging Pending') {
    return effective.includes('orders.step.stock')
      ? { allowed: true }
      : { allowed: false, reason: 'Only the Stockist / Inventory Team can complete Stock Replenishment.' };
  }

  if (from === 'Packaging Pending' && to === 'Packed') {
    return effective.includes('orders.step.pack')
      ? { allowed: true }
      : { allowed: false, reason: 'Only the Packaging Team can mark orders as Packed.' };
  }

  if (from === 'Packed' && to === 'Dispatch Pending') {
    return effective.includes('orders.step.pack') || effective.includes('orders.step.dispatch')
      ? { allowed: true }
      : { allowed: false, reason: 'Only Packaging Team or Dispatch Team can move packed orders to Dispatch Pending.' };
  }

  if (from === 'Dispatch Pending' && to === 'Dispatched') {
    return effective.includes('orders.step.dispatch')
      ? { allowed: true }
      : { allowed: false, reason: 'Only the Dispatch Team can mark orders as Dispatched.' };
  }

  if (from === 'Dispatched' && to === 'Delivered') {
    return effective.includes('orders.step.dispatch')
      ? { allowed: true }
      : { allowed: false, reason: 'Only the Dispatch Team can mark orders as Delivered.' };
  }

  return { allowed: false, reason: 'Your role is not authorized to perform this workflow transition.' };
}
