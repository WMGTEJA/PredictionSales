import type { SsoUserRole } from './sso';

export type AccessLevel = 'none' | 'view' | 'edit';

export type ModuleKey =
  | 'so'
  | 'si'
  | 'fulfillment'
  | 'suppliers_master'
  | 'suppliers_raw_materials'
  | 'planning_recipe'
  | 'planning_products'
  | 'planning_summary'
  | 'users';

export type PermissionsMap = Partial<Record<ModuleKey, AccessLevel>>;

export interface ModuleDefinition {
  key: ModuleKey;
  group: 'Sales Analytics' | 'Supplier & Halal' | 'Planning' | 'Administration';
  label: string;
  description: string;
  allowedLevels: AccessLevel[];
  adminOnly?: boolean;
  restrictedHint?: string;
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    key: 'so',
    group: 'Sales Analytics',
    label: 'Sales Orders',
    description: 'Sales Order dashboard & demand prediction (read from SQL/Supabase)',
    allowedLevels: ['none', 'view'],
  },
  {
    key: 'si',
    group: 'Sales Analytics',
    label: 'Sales Invoices',
    description: 'Sales Invoice dashboard & prediction (read from SQL/Supabase)',
    allowedLevels: ['none', 'view'],
  },
  {
    key: 'fulfillment',
    group: 'Sales Analytics',
    label: 'SO vs SI',
    description: 'Order fulfillment variance comparison',
    allowedLevels: ['none', 'view'],
  },
  {
    key: 'suppliers_master',
    group: 'Supplier & Halal',
    label: 'Master Supplier Sheet',
    description: 'Supplier directory, contact details, bulk upload & Halal overview',
    allowedLevels: ['none', 'view', 'edit'],
  },
  {
    key: 'suppliers_raw_materials',
    group: 'Supplier & Halal',
    label: 'Raw Materials',
    description: 'Raw material list, Halal certificates, expiry dates, UOM & pricing',
    allowedLevels: ['none', 'view', 'edit'],
  },
  {
    key: 'planning_recipe',
    group: 'Planning',
    label: 'Recipe',
    description: 'Product recipes, sizes & raw material costs',
    allowedLevels: ['none', 'view', 'edit'],
    restrictedHint: 'Restricted to Teja & Mr. Dev by default',
  },
  {
    key: 'planning_products',
    group: 'Planning',
    label: 'Product Planning',
    description: 'Raw material requirements calculated per product & month',
    allowedLevels: ['none', 'view', 'edit'],
    restrictedHint: 'Restricted to Teja & Mr. Dev by default',
  },
  {
    key: 'planning_summary',
    group: 'Planning',
    label: 'Raw Material Summary',
    description: 'Aggregated monthly raw material purchase totals & balance tracking',
    allowedLevels: ['none', 'view', 'edit'],
  },
  {
    key: 'users',
    group: 'Administration',
    label: 'User Management',
    description: 'Manage per-user page & tab access levels (Admin only)',
    allowedLevels: ['none', 'edit'],
    adminOnly: true,
  },
];

export interface PermissionPreset {
  id: string;
  label: string;
  description: string;
  permissions: Record<ModuleKey, AccessLevel>;
}

export const PERMISSION_PRESETS: PermissionPreset[] = [
  {
    id: 'purchase_manager',
    label: 'Purchase Manager',
    description: 'View sales analytics, edit suppliers, raw materials & planning summary',
    permissions: {
      so: 'view',
      si: 'view',
      fulfillment: 'view',
      suppliers_master: 'edit',
      suppliers_raw_materials: 'edit',
      planning_recipe: 'none',
      planning_products: 'none',
      planning_summary: 'edit',
      users: 'none',
    },
  },
  {
    id: 'purchase_staff',
    label: 'Purchase Staff',
    description: 'View-only access across sales, suppliers, raw materials & planning summary',
    permissions: {
      so: 'view',
      si: 'view',
      fulfillment: 'view',
      suppliers_master: 'view',
      suppliers_raw_materials: 'view',
      planning_recipe: 'none',
      planning_products: 'none',
      planning_summary: 'view',
      users: 'none',
    },
  },
  {
    id: 'supplier_editor',
    label: 'Supplier & Halal Editor',
    description: 'Edit Master Supplier Sheet & Raw Materials only',
    permissions: {
      so: 'none',
      si: 'none',
      fulfillment: 'none',
      suppliers_master: 'edit',
      suppliers_raw_materials: 'edit',
      planning_recipe: 'none',
      planning_products: 'none',
      planning_summary: 'none',
      users: 'none',
    },
  },
  {
    id: 'management_full',
    label: 'Management (Teja / Mr. Dev)',
    description: 'Full access including confidential Recipe & Product Planning tabs',
    permissions: {
      so: 'view',
      si: 'view',
      fulfillment: 'view',
      suppliers_master: 'edit',
      suppliers_raw_materials: 'edit',
      planning_recipe: 'edit',
      planning_products: 'edit',
      planning_summary: 'edit',
      users: 'none',
    },
  },
  {
    id: 'sales_analytics_only',
    label: 'Sales Analytics Only (SO / SI / SO vs SI)',
    description: 'View-only access strictly to Sales Orders, Sales Invoices & SO vs SI',
    permissions: {
      so: 'view',
      si: 'view',
      fulfillment: 'view',
      suppliers_master: 'none',
      suppliers_raw_materials: 'none',
      planning_recipe: 'none',
      planning_products: 'none',
      planning_summary: 'none',
      users: 'none',
    },
  },
  {
    id: 'view_only',
    label: 'View Only',
    description: 'Read-only access to non-confidential pages',
    permissions: {
      so: 'view',
      si: 'view',
      fulfillment: 'view',
      suppliers_master: 'view',
      suppliers_raw_materials: 'view',
      planning_recipe: 'none',
      planning_products: 'none',
      planning_summary: 'view',
      users: 'none',
    },
  },
];

export const DEFAULT_NON_ADMIN_PERMISSIONS: Record<ModuleKey, AccessLevel> = {
  so: 'view',
  si: 'view',
  fulfillment: 'view',
  suppliers_master: 'view',
  suppliers_raw_materials: 'view',
  planning_recipe: 'none',
  planning_products: 'none',
  planning_summary: 'view',
  users: 'none',
};

export interface PurchaseUserRecord {
  id: string;
  name: string;
  email: string;
  role: SsoUserRole;
  role_label?: string | null;
  department: string;
  avatar_initials?: string | null;
  phone?: string | null;
  status: 'Active' | 'Inactive';
  permissions?: PermissionsMap | null;
  created_at?: string;
  updated_at?: string;
}

export const SUPERADMIN_EMAIL = 'wmgteja@gmail.com';

export function isAdminRole(role?: string | null): boolean {
  const clean = String(role || '').trim().toLowerCase();
  return clean === 'admin' || clean === 'superadmin';
}

export function isSuperAdminUser(
  user: Pick<PurchaseUserRecord, 'role' | 'email'> | null | undefined,
): boolean {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  return role === 'superadmin' || (role === 'admin' && email === SUPERADMIN_EMAIL);
}

export function hasCustomPermissions(
  user: Pick<PurchaseUserRecord, 'permissions'> | null | undefined,
): boolean {
  return Boolean(
    user?.permissions &&
      typeof user.permissions === 'object' &&
      Object.keys(user.permissions).length > 0,
  );
}

export function getEffectiveLevel(
  user: Partial<Pick<PurchaseUserRecord, 'role' | 'email' | 'permissions'>> | null | undefined,
  key: ModuleKey,
): AccessLevel {
  if (!user) return 'none';

  const def = MODULE_DEFINITIONS.find((m) => m.key === key);

  // Superadmin (Teja) always has full access to every module
  if (isSuperAdminUser(user as Pick<PurchaseUserRecord, 'role' | 'email'>)) {
    if (!def) return 'edit';
    return def.allowedLevels.includes('edit') ? 'edit' : 'view';
  }

  const perms = user.permissions;
  const hasExplicitPerms = hasCustomPermissions(user);

  // If explicit per-module permissions are saved (including for scoped Admins like Mr Mani),
  // strictly enforce them.
  if (hasExplicitPerms && perms) {
    if (key in perms) {
      const val = perms[key];
      if (val === 'none' || val === 'view' || val === 'edit') {
        if (def && !def.allowedLevels.includes(val)) {
          return val === 'edit' && def.allowedLevels.includes('view') ? 'view' : 'none';
        }
        return val;
      }
    }
    if (def?.adminOnly) return 'none';
    return 'none';
  }

  // Full Admin (no custom restrictions configured, e.g. Mr Dev)
  if (isAdminRole(user.role)) {
    if (!def) return 'edit';
    return def.allowedLevels.includes('edit') ? 'edit' : 'view';
  }

  if (def?.adminOnly) return 'none';
  return DEFAULT_NON_ADMIN_PERMISSIONS[key];
}

export function canViewModule(
  user: Partial<Pick<PurchaseUserRecord, 'role' | 'email' | 'permissions'>> | null | undefined,
  key: ModuleKey,
): boolean {
  const level = getEffectiveLevel(user, key);
  return level === 'view' || level === 'edit';
}

export function canEditModule(
  user: Partial<Pick<PurchaseUserRecord, 'role' | 'email' | 'permissions'>> | null | undefined,
  key: ModuleKey,
): boolean {
  return getEffectiveLevel(user, key) === 'edit';
}

export function buildEffectivePermissionsMap(
  user: Partial<Pick<PurchaseUserRecord, 'role' | 'email' | 'permissions'>> | null | undefined,
): Record<ModuleKey, AccessLevel> {
  const result = {} as Record<ModuleKey, AccessLevel>;
  for (const mod of MODULE_DEFINITIONS) {
    result[mod.key] = getEffectiveLevel(user, mod.key);
  }
  return result;
}

export function getFirstAllowedPath(
  user: Partial<Pick<PurchaseUserRecord, 'role' | 'email' | 'permissions'>> | null | undefined,
): string {
  if (canViewModule(user, 'so')) return '/so/dashboard';
  if (canViewModule(user, 'si')) return '/si/dashboard';
  if (canViewModule(user, 'fulfillment')) return '/fulfillment';
  if (canViewModule(user, 'suppliers_master')) return '/suppliers/master';
  if (canViewModule(user, 'suppliers_raw_materials')) return '/suppliers/raw-materials';
  if (canViewModule(user, 'users')) return '/users';
  return '/restricted';
}
