import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { redirectToMainApp, type SsoUser } from '../lib/sso';
import {
  canEditModule,
  canViewModule,
  getEffectiveLevel,
  isSuperAdminUser,
  type AccessLevel,
  type ModuleKey,
  type PurchaseUserRecord,
} from '../lib/permissions';
import { ensurePurchaseUser } from '../lib/purchaseApi';

interface AuthContextValue {
  ssoUser: SsoUser;
  user: PurchaseUserRecord;
  loadingUser: boolean;
  isAdmin: boolean;
  getLevel: (key: ModuleKey) => AccessLevel;
  canView: (key: ModuleKey) => boolean;
  canEdit: (key: ModuleKey) => boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function ssoToFallbackRecord(sso: SsoUser): PurchaseUserRecord {
  return {
    id: sso.id,
    name: sso.name,
    email: sso.email,
    role: sso.role,
    role_label: sso.roleLabel,
    department: sso.department,
    avatar_initials: sso.avatarInitials,
    phone: sso.phone,
    status: 'Active',
    permissions: {},
  };
}

export function AuthProvider({
  ssoUser,
  children,
}: {
  ssoUser: SsoUser;
  children: ReactNode;
}) {
  const [user, setUser] = useState<PurchaseUserRecord>(() => ssoToFallbackRecord(ssoUser));
  const [loadingUser, setLoadingUser] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const remote = await ensurePurchaseUser(ssoUser);
      if (remote) {
        if (remote.status === 'Inactive') {
          redirectToMainApp(true);
          return;
        }
        setUser(remote);
      } else {
        setUser(ssoToFallbackRecord(ssoUser));
      }
    } catch (err) {
      // Keep SSO fallback if users table hasn't been migrated yet or network is temporarily offline
      console.warn('[Purchase Auth] Could not fetch user permissions from Supabase:', err);
    } finally {
      setLoadingUser(false);
    }
  }, [ssoUser]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ssoUser,
      user,
      loadingUser,
      isAdmin: isSuperAdminUser(user) || canViewModule(user, 'users'),
      getLevel: (key: ModuleKey) => getEffectiveLevel(user, key),
      canView: (key: ModuleKey) => canViewModule(user, key),
      canEdit: (key: ModuleKey) => canEditModule(user, key),
      refreshUser,
    }),
    [ssoUser, user, loadingUser, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
