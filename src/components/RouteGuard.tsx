import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../hooks/useAuth';
import { getFirstAllowedPath, type ModuleKey } from '../lib/permissions';

export default function RouteGuard({
  moduleKey,
  children,
}: {
  moduleKey: ModuleKey;
  children: ReactNode;
}) {
  const { user, loadingUser, canView } = useAuth();

  if (loadingUser) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="flex items-center gap-2.5 rounded-full border border-[#c79754]/30 bg-[#37150f] px-4 py-2 text-xs font-bold text-[#f5d275] shadow-sm">
          <span className="size-2.5 animate-pulse rounded-full bg-[#f5d275]" />
          <span>Checking access…</span>
        </div>
      </div>
    );
  }

  if (canView(moduleKey)) {
    return <>{children}</>;
  }

  const fallbackPath = getFirstAllowedPath(user);

  return (
    <div className="mx-auto max-w-xl py-12">
      <div className="rounded-3xl border border-[#c79754]/30 bg-white/95 p-7 shadow-lg shadow-[#37150f]/5">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-[#91171d]/10 text-[#91171d]">
            <ShieldAlert className="size-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#37150f]">Access Restricted</h2>
            <p className="text-xs font-semibold text-[#37150f]/60">
              You do not have permission to view this page.
            </p>
          </div>
        </div>
        <p className="mb-5 text-sm text-[#37150f]/80">
          Please contact your Admin to enable access for this section in{' '}
          <span className="font-bold text-[#91171d]">User Management</span>.
        </p>
        {fallbackPath !== '/restricted' && (
          <Link
            to={fallbackPath}
            className="bubbly-btn inline-flex items-center gap-2 rounded-full bg-[#91171d] px-5 py-2 text-xs font-extrabold text-[#f5d275] shadow-sm hover:bg-[#be3937]"
          >
            Go to an available page
          </Link>
        )}
      </div>
    </div>
  );
}
