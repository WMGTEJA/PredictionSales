export type SsoUserRole = 'superadmin' | 'account_manager' | 'manager' | 'admin' | 'staff';

export interface SsoUser {
  id: string;
  email: string;
  name: string;
  role: SsoUserRole;
  roleLabel: string;
  department: string;
  avatarInitials: string;
  phone: string;
  isSuperAdmin?: boolean;
  accessibleApps?: string[];
}

interface SsoPayload {
  id?: string;
  email?: string;
  name?: string;
  role?: string;
  role_label?: string;
  department?: string;
  avatar_initials?: string;
  phone?: string;
  is_superadmin?: boolean;
  accessible_apps?: string[];
  portal_url?: string;
  issued_at?: number;
}

export const STORAGE_KEY_SESSION = 'wm_portal_active_user_v1';
export const STORAGE_KEY_PORTAL_URL = 'wm_portal_mainapp_url_v1';
export const DEFAULT_MAIN_APP_URL = 'https://tejawmd.github.io/MainApp/';

const VALID_ROLES: SsoUserRole[] = ['superadmin', 'account_manager', 'manager', 'admin', 'staff'];
const MAX_TOKEN_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getMainAppUrl(): string {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY_PORTAL_URL);
    if (isValidHttpUrl(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_MAIN_APP_URL;
}

export function redirectToMainApp(restricted = false): void {
  const baseUrl = getMainAppUrl();
  if (!restricted) {
    window.location.replace(baseUrl);
    return;
  }
  const separator = baseUrl.includes('?') ? '&' : '?';
  window.location.replace(`${baseUrl}${separator}restricted=true`);
}

function buildUserFromPayload(payload: SsoPayload): SsoUser | null {
  if (!payload || typeof payload !== 'object') return null;

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const id = typeof payload.id === 'string' ? payload.id.trim() : '';
  const role = (typeof payload.role === 'string' ? payload.role.trim().toLowerCase() : '') as SsoUserRole;
  const isSuperAdmin =
    payload.is_superadmin === true ||
    role === 'superadmin' ||
    email === 'wmgteja@gmail.com';
  const accessibleApps = Array.isArray(payload.accessible_apps)
    ? payload.accessible_apps.map((a) => String(a).trim().toLowerCase())
    : undefined;

  if (!email || !id || !VALID_ROLES.includes(role)) {
    return null;
  }

  if (
    !isSuperAdmin &&
    accessibleApps &&
    !accessibleApps.includes('purchase') &&
    !accessibleApps.includes('prediction')
  ) {
    return null;
  }

  if (
    typeof payload.issued_at !== 'number' ||
    Number.isNaN(payload.issued_at) ||
    Math.abs(Date.now() - payload.issued_at) > MAX_TOKEN_AGE_MS
  ) {
    return null;
  }

  const fallbackName = email.split('@')[0] || 'User';
  const name = (typeof payload.name === 'string' && payload.name.trim()) || fallbackName;
  const defaultRoleLabel =
    role === 'admin'
      ? 'Admin'
      : role === 'manager'
        ? 'Manager'
        : role === 'account_manager'
          ? 'Account Manager'
          : 'Staff';

  return {
    id,
    name,
    email,
    role,
    roleLabel:
      (typeof payload.role_label === 'string' && payload.role_label.trim()) || defaultRoleLabel,
    department:
      (typeof payload.department === 'string' && payload.department.trim()) || 'All',
    avatarInitials:
      (typeof payload.avatar_initials === 'string' && payload.avatar_initials.trim()) ||
      name.substring(0, 2).toUpperCase(),
    phone: typeof payload.phone === 'string' ? payload.phone : '',
    isSuperAdmin,
    accessibleApps,
  };
}

/**
 * Validates an incoming `sso_token` query parameter from MainApp or restores
 * an existing SSO session from `sessionStorage`.
 */
export function resolveInitialSsoSession(): SsoUser | null {
  try {
    const url = new URL(window.location.href);
    const ssoToken = url.searchParams.get('sso_token');

    if (ssoToken) {
      let decodedPayload: SsoPayload | null = null;
      try {
        const jsonStr = decodeURIComponent(atob(ssoToken));
        decodedPayload = JSON.parse(jsonStr) as SsoPayload;
      } catch {
        decodedPayload = null;
      }

      // Clean sso_token from URL immediately
      url.searchParams.delete('sso_token');
      window.history.replaceState({}, '', url.toString());

      const ssoUser = decodedPayload ? buildUserFromPayload(decodedPayload) : null;
      if (!ssoUser) {
        sessionStorage.removeItem(STORAGE_KEY_SESSION);
        return null;
      }

      sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(ssoUser));
      if (decodedPayload && isValidHttpUrl(decodedPayload.portal_url)) {
        sessionStorage.setItem(STORAGE_KEY_PORTAL_URL, decodedPayload.portal_url);
      }
      return ssoUser;
    }

    const saved = sessionStorage.getItem(STORAGE_KEY_SESSION);
    if (!saved) {
      return null;
    }

    const parsed = JSON.parse(saved) as SsoUser;
    if (
      parsed &&
      typeof parsed.email === 'string' &&
      parsed.email.trim() &&
      typeof parsed.id === 'string' &&
      parsed.id.trim() &&
      VALID_ROLES.includes(parsed.role)
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage/URL parsing errors
  }

  return null;
}
