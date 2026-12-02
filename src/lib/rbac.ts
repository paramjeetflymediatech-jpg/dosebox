import { OrderStatusType, normalizeOrderStatus } from './orderWorkflow';

export type PermissionKey =
  | 'dashboard.view'
  | 'orders.view_all'
  | 'orders.step.confirm'
  | 'orders.step.rx_review'
  | 'orders.step.stock'
  | 'orders.step.pack'
  | 'orders.step.dispatch'
  | 'orders.cancel'
  | 'orders.remarks'
  | 'prescriptions.manage'
  | 'catalog.manage'
  | 'operations.manage'
  | 'users.manage'
  | 'roles.manage'
  | 'settings.manage';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  category: 'Order Workflow' | 'Department Modules' | 'System Administration';
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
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
    description: 'Pack orders (Packaging Pending → Packed → Dispatch Pending).',
    category: 'Order Workflow',
  },
  {
    key: 'orders.step.dispatch',
    label: 'Dispatch & Delivery Stage',
    description: 'Dispatch packed orders and mark them Delivered (Dispatch Pending → Dispatched → Delivered).',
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
    description: 'Manage coupons, blogs, FAQs, banners, testimonials, rewards, transactions, and support tickets.',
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

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

export type CanonicalRoleName =
  | 'Super Administrator'
  | 'Main Administrator'
  | 'Prescription Review Team'
  | 'Stockist'
  | 'Packaging Team'
  | 'Dispatch Team'
  | 'Customer';

export const CANONICAL_STAFF_ROLES: Array<{
  name: Exclude<CanonicalRoleName, 'Customer'>;
  description: string;
  defaultPermissions: PermissionKey[];
  portalSlug: string;
}> = [
  {
    name: 'Super Administrator',
    description: 'Complete unrestricted access to all order workflows, departments, user management, roles, and system settings.',
    defaultPermissions: ALL_PERMISSIONS,
    portalSlug: 'super-admin',
  },
  {
    name: 'Main Administrator',
    description: 'Access to the complete order workflow and all department activities, as permitted by the Super Administrator.',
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
    portalSlug: 'main-admin',
  },
  {
    name: 'Prescription Review Team',
    description: 'Handles pharmacist prescription reviews and verifying orders in Prescription Review stage.',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.rx_review',
      'orders.cancel',
      'orders.remarks',
      'prescriptions.manage',
    ],
    portalSlug: 'prescription-review',
  },
  {
    name: 'Stockist',
    description: 'Manages medicine inventory, stock replenishment orders, supplier restock exports, and moving replenished orders to Packaging Pending.',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.stock',
      'orders.remarks',
      'catalog.manage',
    ],
    portalSlug: 'stockist',
  },
  {
    name: 'Packaging Team',
    description: 'Packs verified and stocked orders from Packaging Pending to Packed and hands over to Dispatch.',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.pack',
      'orders.remarks',
    ],
    portalSlug: 'packaging',
  },
  {
    name: 'Dispatch Team',
    description: 'Handles courier assignment, Dispatch Pending to Dispatched handover, and Delivered confirmation.',
    defaultPermissions: [
      'dashboard.view',
      'orders.step.dispatch',
      'orders.remarks',
    ],
    portalSlug: 'dispatch',
  },
];

export interface DepartmentPortalConfig {
  slug: string;
  title: string;
  subtitle: string;
  roleName: Exclude<CanonicalRoleName, 'Customer'>;
  acceptedRoles: string[];
  accentColor: string;
  badgeText: string;
  defaultRedirect: string;
}

export const DEPARTMENT_PORTALS: DepartmentPortalConfig[] = [
  {
    slug: 'super-admin',
    title: 'Super Administrator',
    subtitle: 'Full system governance, users, roles, system settings & all workflows',
    roleName: 'Super Administrator',
    acceptedRoles: ['Super Administrator', 'SuperAdmin'],
    accentColor: 'from-purple-600 to-indigo-700',
    badgeText: 'System Root Access',
    defaultRedirect: '/dashboard/admin',
  },
  {
    slug: 'main-admin',
    title: 'Main Administrator',
    subtitle: 'Complete order workflow & all operational departments',
    roleName: 'Main Administrator',
    acceptedRoles: ['Main Administrator', 'Admin', 'Leadership', 'Super Administrator', 'SuperAdmin'],
    accentColor: 'from-brand-600 to-emerald-700',
    badgeText: 'Operations Control',
    defaultRedirect: '/dashboard/admin',
  },
  {
    slug: 'prescription-review',
    title: 'Prescription Review Team',
    subtitle: 'Pharmacist verification, Rx approvals & compliance review',
    roleName: 'Prescription Review Team',
    acceptedRoles: ['Prescription Review Team', 'Pharmacist', 'Medico', 'Doctor', 'Super Administrator', 'SuperAdmin'],
    accentColor: 'from-teal-600 to-cyan-700',
    badgeText: 'Pharmacy & Rx Desk',
    defaultRedirect: '/dashboard/admin/orders',
  },
  {
    slug: 'stockist',
    title: 'Stockist & Inventory Team',
    subtitle: 'Stock outage replenishment, supplier procurement sheets & inventory restocking',
    roleName: 'Stockist',
    acceptedRoles: ['Stockist', 'Stock Team', 'Inventory', 'Inventory Team', 'Super Administrator', 'SuperAdmin'],
    accentColor: 'from-rose-600 to-amber-700',
    badgeText: 'Inventory & Stockist',
    defaultRedirect: '/dashboard/admin/orders',
  },
  {
    slug: 'packaging',
    title: 'Packaging Team',
    subtitle: 'Cold-chain & parcel packing after stock verification',
    roleName: 'Packaging Team',
    acceptedRoles: ['Packaging Team', 'Super Administrator', 'SuperAdmin'],
    accentColor: 'from-amber-600 to-orange-700',
    badgeText: 'Warehouse & Packing',
    defaultRedirect: '/dashboard/admin/orders',
  },
  {
    slug: 'dispatch',
    title: 'Dispatch Team',
    subtitle: 'Courier handover, AWB tracking & final delivery updates',
    roleName: 'Dispatch Team',
    acceptedRoles: ['Dispatch Team', 'Delivery', 'Super Administrator', 'SuperAdmin'],
    accentColor: 'from-blue-600 to-indigo-700',
    badgeText: 'Logistics & Dispatch',
    defaultRedirect: '/dashboard/admin/orders',
  },
];

export function getPortalBySlug(slug?: string | null): DepartmentPortalConfig | undefined {
  if (!slug) return undefined;
  return DEPARTMENT_PORTALS.find((p) => p.slug === slug.trim().toLowerCase());
}

/**
 * Automatically determines the landing route after login based on the user's detected role.
 */
export function getDefaultRouteForRole(roleName?: string | null): string {
  const norm = normalizeRoleName(roleName);
  if (
    norm === 'Prescription Review Team' ||
    norm === 'Stockist' ||
    norm === 'Packaging Team' ||
    norm === 'Dispatch Team'
  ) {
    return '/dashboard/admin/orders';
  }
  return '/dashboard/admin';
}

/**
 * Normalizes legacy and canonical role names into standard display/RBAC role names.
 */
export function normalizeRoleName(roleName?: string | null): CanonicalRoleName {
  const lower = String(roleName || '').trim().toLowerCase();
  if (lower === 'superadmin' || lower === 'super administrator' || lower === 'super admin') {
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

export function isSuperAdminRole(roleName?: string | null): boolean {
  return normalizeRoleName(roleName) === 'Super Administrator';
}

export function isStaffRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const norm = normalizeRoleName(roleName);
  if (norm !== 'Customer') return true;
  // Also allow custom non-customer roles created by Super Admin
  return roleName.trim().toLowerCase() !== 'customer' && roleName.trim().toLowerCase() !== 'user';
}

export function parseStoredPermissions(raw?: string | string[] | null): PermissionKey[] | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.filter((p): p is PermissionKey => ALL_PERMISSIONS.includes(p as PermissionKey));
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((p): p is PermissionKey => ALL_PERMISSIONS.includes(p as PermissionKey));
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Resolves effective permissions for a role given optional DB-stored permissions JSON.
 * Super Administrator ALWAYS receives all permissions.
 */
export function resolveRolePermissions(
  roleName?: string | null,
  storedPermissions?: string | string[] | null
): PermissionKey[] {
  const norm = normalizeRoleName(roleName);
  if (norm === 'Super Administrator') {
    return [...ALL_PERMISSIONS];
  }

  const parsed = parseStoredPermissions(storedPermissions);
  if (parsed !== null) {
    return parsed;
  }

  const preset = CANONICAL_STAFF_ROLES.find((r) => r.name === norm);
  if (preset) {
    return [...preset.defaultPermissions];
  }

  return [];
}

export function hasPermission(
  roleName?: string | null,
  permissions?: PermissionKey[] | null,
  required?: PermissionKey
): boolean {
  if (!required) return true;
  if (isSuperAdminRole(roleName)) return true;
  const effective = permissions && permissions.length > 0 ? permissions : resolveRolePermissions(roleName);
  return effective.includes(required);
}

/**
 * Returns the list of workflow order statuses a team is permitted to view.
 * Returns `null` when the user has full access (`orders.view_all` or Super Administrator).
 */
export function getAllowedOrderStatusesToView(
  roleName?: string | null,
  permissions?: PermissionKey[] | null
): OrderStatusType[] | null {
  if (isSuperAdminRole(roleName)) return null;
  const effective = permissions || resolveRolePermissions(roleName);
  if (effective.includes('orders.view_all')) return null;

  const statuses = new Set<OrderStatusType>();
  if (effective.includes('orders.step.confirm')) {
    statuses.add('Order Pending');
    statuses.add('Order Confirmed');
  }
  if (effective.includes('orders.step.rx_review')) {
    statuses.add('Order Confirmed');
    statuses.add('Prescription Review');
    statuses.add('Stock Replenishment');
  }
  if (effective.includes('orders.step.stock')) {
    statuses.add('Prescription Review');
    statuses.add('Stock Replenishment');
    statuses.add('Packaging Pending');
  }
  if (effective.includes('orders.step.pack')) {
    statuses.add('Stock Replenishment');
    statuses.add('Packaging Pending');
    statuses.add('Packed');
    statuses.add('Dispatch Pending');
  }
  if (effective.includes('orders.step.dispatch')) {
    statuses.add('Packed');
    statuses.add('Dispatch Pending');
    statuses.add('Dispatched');
    statuses.add('Delivered');
  }

  return Array.from(statuses);
}

/**
 * Checks whether a user with given role & permissions can perform a specific workflow step transition.
 */
export function canPerformOrderTransition(
  roleName: string | undefined | null,
  permissions: PermissionKey[] | undefined | null,
  fromStatus: string,
  toStatus: string
): { allowed: boolean; reason?: string } {
  if (isSuperAdminRole(roleName)) {
    return { allowed: true };
  }

  const effective = permissions || resolveRolePermissions(roleName);
  const from = normalizeOrderStatus(fromStatus);
  const to = normalizeOrderStatus(toStatus);

  if (from === to) {
    return { allowed: true };
  }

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

/**
 * Checks whether a user belongs to the selected department login portal.
 */
export function isRoleAllowedForPortal(roleName: string | undefined | null, portalSlug?: string | null): boolean {
  if (!portalSlug) return isStaffRole(roleName);
  const portal = getPortalBySlug(portalSlug);
  if (!portal) return isStaffRole(roleName);

  const norm = normalizeRoleName(roleName);
  if (norm === 'Super Administrator') return true;
  if (norm === portal.roleName) return true;

  const rawLower = String(roleName || '').trim().toLowerCase();
  return portal.acceptedRoles.some((r) => r.toLowerCase() === rawLower);
}

export const EMPLOYEE_DEPARTMENTS = [
  'System Administration',
  'Operations Management',
  'Prescription Review',
  'Inventory & Stockist',
  'Packaging',
  'Dispatch & Logistics',
  'Custom Department',
] as const;

export type EmployeeDepartment = (typeof EMPLOYEE_DEPARTMENTS)[number] | 'Customer';

/**
 * Classifies an account's primary department from its role name and permissions.
 */
export function getDepartmentForRole(
  roleName?: string | null,
  permissions?: PermissionKey[] | null
): EmployeeDepartment {
  if (!isStaffRole(roleName)) return 'Customer';

  const norm = normalizeRoleName(roleName);
  if (norm === 'Super Administrator') return 'System Administration';
  if (norm === 'Main Administrator') return 'Operations Management';
  if (norm === 'Prescription Review Team') return 'Prescription Review';
  if (norm === 'Stockist') return 'Inventory & Stockist';
  if (norm === 'Packaging Team') return 'Packaging';
  if (norm === 'Dispatch Team') return 'Dispatch & Logistics';

  const effective = permissions || resolveRolePermissions(roleName);
  if (effective.includes('settings.manage') || effective.includes('roles.manage')) return 'System Administration';
  if (effective.includes('orders.view_all') || effective.includes('operations.manage')) return 'Operations Management';
  if (effective.includes('orders.step.rx_review') || effective.includes('prescriptions.manage')) return 'Prescription Review';
  if (effective.includes('orders.step.stock') && !effective.includes('orders.step.pack')) return 'Inventory & Stockist';
  if (effective.includes('orders.step.pack')) return 'Packaging';
  if (effective.includes('orders.step.dispatch')) return 'Dispatch & Logistics';
  return 'Custom Department';
}

export function getPermissionLabels(permissions: PermissionKey[]): Array<{ key: PermissionKey; label: string }> {
  const defMap = new Map(PERMISSION_DEFINITIONS.map((p) => [p.key, p.label]));
  return permissions.map((key) => ({
    key,
    label: defMap.get(key) || key,
  }));
}
