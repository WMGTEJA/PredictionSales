import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import {
  Building2,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  Layers,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useSalesData } from '../hooks/useSalesData';
import { useAuth } from '../hooks/useAuth';
import {
  DEFAULT_DATA_SELECTION,
  formatPeriodShort,
  getSourceDbLabel,
  type QtyFieldChoice,
  type SITableChoice,
  type SOTableChoice,
  type SourceDbFilter,
} from '../lib/supabase';
import { getMainAppUrl } from '../lib/sso';

const SIDEBAR_OPEN_KEY = 'wmd-purchase:sidebar-open-v2';

function getPageTitle(pathname: string): string {
  if (pathname.startsWith('/so/prediction')) return 'SO Predictions';
  if (pathname.startsWith('/so')) return 'Sales Orders';
  if (pathname.startsWith('/si/prediction')) return 'SI Predictions';
  if (pathname.startsWith('/si')) return 'Sales Invoices';
  if (pathname.startsWith('/fulfillment')) return 'SO vs SI';
  if (pathname.startsWith('/suppliers/raw-materials')) return 'Raw Materials';
  if (pathname.startsWith('/suppliers')) return 'Master Suppliers';
  if (pathname.startsWith('/users')) return 'User Management';
  return 'WMD Purchase';
}

export default function Layout({ children }: { children: ReactNode }) {
  const {
    syncing,
    syncNow,
    lastSyncedAt,
    error,
    selection,
    setSelection,
    availablePeriods,
    availableStockGroups,
  } = useSalesData();
  const { user, canView, isAdmin } = useAuth();
  const location = useLocation();

  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const [logoSrc, setLogoSrc] = useState<string>(`${baseUrl}logo.jpeg`);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const mainAppUrl = getMainAppUrl();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const toggleDesktopSidebar = () => {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_OPEN_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const isSoSection = location.pathname.startsWith('/so');
  const isSiSection = location.pathname.startsWith('/si');
  const isFulfillment = location.pathname.startsWith('/fulfillment');
  const isSalesAnalyticsSection = isSoSection || isSiSection || isFulfillment;
  const activeDbLabel = isSoSection
    ? getSourceDbLabel(selection.soSourceDb)
    : isSiSection
      ? getSourceDbLabel(selection.siSourceDb)
      : selection.soSourceDb === selection.siSourceDb
        ? getSourceDbLabel(selection.soSourceDb)
        : `SO: ${getSourceDbLabel(selection.soSourceDb)} / SI: ${getSourceDbLabel(selection.siSourceDb)}`;
  const isLockedViewportPage =
    location.pathname.startsWith('/suppliers') || location.pathname.startsWith('/users');

  const canSeeSo = canView('so');
  const canSeeSi = canView('si');
  const canSeeFulfillment = canView('fulfillment');
  const canSeeSuppliersMaster = canView('suppliers_master');
  const canSeeRawMaterials = canView('suppliers_raw_materials');
  const canSeeAnySales = canSeeSo || canSeeSi || canSeeFulfillment;
  const canSeeAnySuppliers = canSeeSuppliersMaster || canSeeRawMaterials;

  const toggleSoTable = (t: SOTableChoice) => {
    setSelection((prev) => {
      const exists = prev.soTables.includes(t);
      const next = exists ? prev.soTables.filter((x) => x !== t) : [...prev.soTables, t];
      return { ...prev, soTables: next.length > 0 ? next : ['SO'] };
    });
  };

  const toggleSiTable = (t: SITableChoice) => {
    setSelection((prev) => {
      const exists = prev.siTables.includes(t);
      const next = exists ? prev.siTables.filter((x) => x !== t) : [...prev.siTables, t];
      return { ...prev, siTables: next.length > 0 ? next : ['IV'] };
    });
  };

  const navLinkClass = (active: boolean) =>
    clsx(
      'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-all',
      active
        ? 'bg-gradient-to-r from-[#91171d] to-[#be3937] text-[#f5d275] shadow-md shadow-[#91171d]/30'
        : 'text-[#f5d275]/80 hover:bg-white/10 hover:text-[#f5d275]',
    );

  const renderSidebarInner = () => (
    <div className="flex h-full w-64 flex-col">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#c79754]/20 px-4">
        <a
          href={mainAppUrl}
          target="_top"
          title="Back to WMD Hub"
          className="flex items-center gap-3 min-w-0"
        >
          <span className="wmd-hub-logo-btn w-10 h-10 shrink-0">
            <img
              src={logoSrc}
              alt="WMD"
              onError={() => {
                const fallbackSvg = `${baseUrl}logo.svg`;
                if (logoSrc !== fallbackSvg) setLogoSrc(fallbackSvg);
              }}
              className="w-full h-full object-contain rounded-lg"
            />
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-black tracking-wide text-[#f5d275]">
              WMD Purchase
            </p>
            <p className="truncate text-xs font-semibold text-[#c79754]">Hub Portal</p>
          </div>
        </a>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex lg:hidden size-9 items-center justify-center rounded-xl text-[#c79754] hover:bg-white/10 hover:text-[#f5d275] cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Sidebar navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {canSeeAnySales && (
          <div className="space-y-1.5">
            <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[#c79754]/75">
              Sales
            </p>
            {canSeeSo && (
              <NavLink to="/so/dashboard" className={() => navLinkClass(isSoSection)}>
                <Layers className="size-5 shrink-0" />
                <span className="truncate">Sales Orders</span>
              </NavLink>
            )}
            {canSeeSi && (
              <NavLink to="/si/dashboard" className={() => navLinkClass(isSiSection)}>
                <FileSpreadsheet className="size-5 shrink-0" />
                <span className="truncate">Sales Invoices</span>
              </NavLink>
            )}
            {canSeeFulfillment && (
              <NavLink to="/fulfillment" className={() => navLinkClass(isFulfillment)}>
                <Scale className="size-5 shrink-0" />
                <span className="truncate">SO vs SI</span>
              </NavLink>
            )}
          </div>
        )}

        {canSeeAnySuppliers && (
          <div className="space-y-1.5">
            <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[#c79754]/75">
              Supplier & Halal
            </p>
            {canSeeSuppliersMaster && (
              <NavLink
                to="/suppliers/master"
                className={({ isActive }) => navLinkClass(isActive)}
              >
                <Building2 className="size-5 shrink-0" />
                <span className="truncate">Master Suppliers</span>
              </NavLink>
            )}
            {canSeeRawMaterials && (
              <NavLink
                to="/suppliers/raw-materials"
                className={({ isActive }) => navLinkClass(isActive)}
              >
                <Package className="size-5 shrink-0" />
                <span className="truncate">Raw Materials</span>
              </NavLink>
            )}
          </div>
        )}

        {isAdmin && (
          <div className="space-y-1.5">
            <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[#c79754]/75">
              Admin
            </p>
            <NavLink to="/users" className={({ isActive }) => navLinkClass(isActive)}>
              <ShieldCheck className="size-5 shrink-0" />
              <span className="truncate">Users</span>
            </NavLink>
          </div>
        )}
      </nav>

      {/* Sidebar Footer: User Profile */}
      <div className="shrink-0 border-t border-[#c79754]/20 p-3.5">
        <div
          className="flex items-center gap-3 rounded-xl bg-[#240d09]/85 p-2.5"
          title={`${user.name} (${user.role_label || user.role})`}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#91171d] text-xs font-black text-[#f5d275]">
            {user.avatar_initials || user.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#f5d275]">{user.name}</p>
            <p className="truncate text-xs font-semibold text-[#c79754]">
              {user.role_label || user.role}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={clsx(
        'app-shell antialiased selection:bg-[#91171d] selection:text-[#f5d275]',
        isLockedViewportPage && 'h-dvh overflow-hidden',
      )}
    >
      {/* Fixed Desktop Sidebar — stays pinned smoothly while the page scrolls */}
      <aside
        className={clsx(
          'hidden lg:block fixed inset-y-0 left-0 z-30 w-64 border-r border-[#c79754]/25 bg-[#37150f] shadow-xl transition-transform duration-200 ease-out',
          desktopSidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {renderSidebarInner()}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#240d09]/65 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[85vw] border-r border-[#c79754]/25 bg-[#37150f] shadow-2xl">
            {renderSidebarInner()}
          </aside>
        </div>
      )}

      {/* Main Column — offsets smoothly for Desktop Sidebar */}
      <div
        className={clsx(
          'flex min-w-0 flex-1 flex-col transition-[padding] duration-200 ease-out',
          isLockedViewportPage ? 'h-full min-h-0 overflow-hidden' : 'min-h-screen',
          desktopSidebarOpen ? 'lg:pl-64' : 'lg:pl-0',
        )}
      >
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 border-b border-[#c79754]/25 bg-[#37150f]/95 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            {/* Left: Sidebar Toggle + Page Title + SO/SI switch */}
            <div className="flex items-center gap-3 min-w-0">
              {/* Mobile Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="flex lg:hidden size-10 shrink-0 items-center justify-center rounded-xl border border-[#c79754]/30 bg-[#240d09] text-[#f5d275] hover:border-[#f5d275]/60 cursor-pointer"
                aria-label="Toggle sidebar"
              >
                {mobileMenuOpen ? (
                  <PanelLeftClose className="size-5" />
                ) : (
                  <PanelLeftOpen className="size-5" />
                )}
              </button>

              {/* Desktop Toggle */}
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                className="hidden lg:flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#c79754]/30 bg-[#240d09] text-[#f5d275] hover:border-[#f5d275]/60 cursor-pointer"
                aria-label={desktopSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                title={desktopSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
              >
                {desktopSidebarOpen ? (
                  <PanelLeftClose className="size-5" />
                ) : (
                  <PanelLeftOpen className="size-5" />
                )}
              </button>

              <span className="truncate text-base sm:text-lg font-black tracking-tight text-[#f5d275]">
                {getPageTitle(location.pathname)}
              </span>

              {(isSoSection || isSiSection) && (
                <div className="hidden sm:flex items-center gap-1 rounded-full border border-[#c79754]/25 bg-[#240d09] p-1 ml-2">
                  <NavLink
                    to={isSoSection ? '/so/dashboard' : '/si/dashboard'}
                    className={({ isActive }) =>
                      clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all',
                        isActive
                          ? 'bg-[#f5d275] text-[#37150f]'
                          : 'text-[#f5d275]/80 hover:text-white',
                      )
                    }
                  >
                    <LayoutDashboard className="size-4" />
                    <span>Dashboard</span>
                  </NavLink>
                  <NavLink
                    to={isSoSection ? '/so/prediction' : '/si/prediction'}
                    className={({ isActive }) =>
                      clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all',
                        isActive
                          ? 'bg-[#91171d] text-[#f5d275]'
                          : 'text-[#f5d275]/80 hover:text-white',
                      )
                    }
                  >
                    <Sparkles className="size-4" />
                    <span>Predictions</span>
                  </NavLink>
                </div>
              )}
            </div>

            {/* Right: Sales Data/Sync Controls (Sales only) + Hub Logo when sidebar is closed */}
            <div className="flex items-center gap-2.5 shrink-0">
              {isSalesAnalyticsSection && (
                <>
                  <button
                    type="button"
                    onClick={() => setFiltersOpen((v) => !v)}
                    className={clsx(
                      'bubbly-btn inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer',
                      filtersOpen
                        ? 'border-[#f5d275] bg-[#f5d275] text-[#37150f]'
                        : 'border-[#c79754]/30 bg-[#240d09] text-[#f5d275]',
                    )}
                    title="Data source & filters"
                  >
                    <SlidersHorizontal className="size-4" />
                    <span className="hidden sm:inline">
                      {activeDbLabel} · {selection.qtyField.toUpperCase()}
                    </span>
                    <span className="sm:hidden">Data</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => syncNow()}
                    disabled={syncing}
                    className="bubbly-btn inline-flex items-center gap-2 rounded-full bg-[#91171d] hover:bg-[#be3937] px-4 py-2 text-xs sm:text-sm font-bold text-[#f5d275] shadow-sm cursor-pointer disabled:opacity-60"
                    title={formattedSyncTime ? `Last synced ${formattedSyncTime}` : 'Sync live data'}
                  >
                    <RefreshCw className={clsx('size-4', syncing && 'animate-spin')} />
                    <span className="hidden md:inline">
                      {syncing ? 'Syncing…' : formattedSyncTime ? formattedSyncTime : 'Sync'}
                    </span>
                    <span className="md:hidden">{syncing ? '…' : 'Sync'}</span>
                  </button>
                </>
              )}

              <a
                href={mainAppUrl}
                target="_top"
                title="Back to WMD Hub"
                aria-label="Back to WMD Hub"
                className={clsx(
                  'wmd-hub-logo-btn w-9 h-9 shrink-0',
                  desktopSidebarOpen && 'lg:hidden',
                )}
              >
                <img
                  src={logoSrc}
                  alt="WMD"
                  onError={() => {
                    const fallbackSvg = `${baseUrl}logo.svg`;
                    if (logoSrc !== fallbackSvg) setLogoSrc(fallbackSvg);
                  }}
                  className="w-full h-full object-contain rounded-lg"
                />
              </a>
            </div>
          </div>

          {/* Mobile SO/SI Dashboard/Predictions Sub-Bar */}
          {(isSoSection || isSiSection) && (
            <div className="flex sm:hidden items-center gap-2 border-t border-[#c79754]/20 bg-[#2d110c] px-4 py-2">
              <NavLink
                to={isSoSection ? '/so/dashboard' : '/si/dashboard'}
                className={({ isActive }) =>
                  clsx(
                    'flex-1 text-center inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold',
                    isActive ? 'bg-[#f5d275] text-[#37150f]' : 'text-[#f5d275]/80',
                  )
                }
              >
                <LayoutDashboard className="size-4" />
                <span>Dashboard</span>
              </NavLink>
              <NavLink
                to={isSoSection ? '/so/prediction' : '/si/prediction'}
                className={({ isActive }) =>
                  clsx(
                    'flex-1 text-center inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold',
                    isActive ? 'bg-[#91171d] text-[#f5d275]' : 'text-[#f5d275]/80',
                  )
                }
              >
                <Sparkles className="size-4" />
                <span>Predictions</span>
              </NavLink>
            </div>
          )}

          {/* Collapsible Sales Data Source Filter Drawer */}
          {isSalesAnalyticsSection && filtersOpen && (
            <div className="w-full border-t border-[#c79754]/25 bg-[#240d09] px-4 sm:px-6 py-3.5 text-sm text-[#f5d275]">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Database className="size-4 text-[#c79754]" />
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c79754]">
                    <span>SO</span>
                    <select
                      value={selection.soSourceDb}
                      onChange={(e) =>
                        setSelection((p) => ({ ...p, soSourceDb: e.target.value as SourceDbFilter }))
                      }
                      aria-label="SO database"
                      className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-2.5 py-1.5 text-xs font-bold text-[#f5d275]"
                    >
                      <option value="ACC-0002">WMG</option>
                      <option value="ACC-0006">WMD</option>
                      <option value="ALL">WMG + WMD</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c79754]">
                    <span>SI</span>
                    <select
                      value={selection.siSourceDb}
                      onChange={(e) =>
                        setSelection((p) => ({ ...p, siSourceDb: e.target.value as SourceDbFilter }))
                      }
                      aria-label="SI database"
                      className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-2.5 py-1.5 text-xs font-bold text-[#f5d275]"
                    >
                      <option value="ALL">WMG + WMD</option>
                      <option value="ACC-0002">WMG</option>
                      <option value="ACC-0006">WMD</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={selection.fromPeriod}
                    onChange={(e) => setSelection((p) => ({ ...p, fromPeriod: e.target.value }))}
                    className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-3 py-1.5 text-xs font-bold text-[#f5d275]"
                  >
                    <option value="">From: Earliest</option>
                    {availablePeriods.map((p) => (
                      <option key={p} value={p}>
                        {formatPeriodShort(p)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selection.toPeriod}
                    onChange={(e) => setSelection((p) => ({ ...p, toPeriod: e.target.value }))}
                    className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-3 py-1.5 text-xs font-bold text-[#f5d275]"
                  >
                    <option value="">To: Latest</option>
                    {availablePeriods.map((p) => (
                      <option key={p} value={p}>
                        {formatPeriodShort(p)}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={selection.qtyField}
                  onChange={(e) =>
                    setSelection((p) => ({ ...p, qtyField: e.target.value as QtyFieldChoice }))
                  }
                  className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-3 py-1.5 text-xs font-bold text-[#f5d275]"
                >
                  <option value="sqty">SQTY</option>
                  <option value="qty">QTY</option>
                </select>

                <select
                  value={selection.stockGroup}
                  onChange={(e) => setSelection((p) => ({ ...p, stockGroup: e.target.value }))}
                  className="rounded-lg border border-[#c79754]/30 bg-[#37150f] px-3 py-1.5 text-xs font-bold text-[#f5d275]"
                >
                  <option value="ALL">All Groups</option>
                  {availableStockGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2.5 text-xs">
                  {(['SO', 'DO'] as SOTableChoice[]).map((t) => (
                    <label key={t} className="inline-flex items-center gap-1 cursor-pointer font-bold">
                      <input
                        type="checkbox"
                        checked={selection.soTables.includes(t)}
                        onChange={() => toggleSoTable(t)}
                        className="accent-[#91171d]"
                      />
                      <span>SL_{t}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center gap-2.5 text-xs">
                  {(
                    [
                      ['IV', 'SL_IV'],
                      ['CS', '+CS'],
                      ['CN', '-CN'],
                      ['DN', '+DN'],
                    ] as Array<[SITableChoice, string]>
                  ).map(([t, lbl]) => (
                    <label key={t} className="inline-flex items-center gap-1 cursor-pointer font-bold">
                      <input
                        type="checkbox"
                        checked={selection.siTables.includes(t)}
                        onChange={() => toggleSiTable(t)}
                        className="accent-[#91171d]"
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setSelection(DEFAULT_DATA_SELECTION)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#c79754]/30 px-3 py-1.5 text-xs font-bold text-[#c79754] hover:text-[#f5d275] cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Main Content Area */}
        <main
          className={clsx(
            'app-main-content flex-1 px-3 sm:px-6 lg:px-8',
            isLockedViewportPage
              ? 'flex min-h-0 flex-col overflow-hidden py-3 sm:py-5'
              : 'py-5 sm:py-7',
          )}
        >
          <div className={clsx('w-full', isLockedViewportPage && 'flex min-h-0 flex-1 flex-col')}>
            {isSalesAnalyticsSection && error && (
              <div className="mb-4 flex items-center justify-between rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm font-bold text-amber-900">
                <span>{error}</span>
                <button
                  onClick={() => syncNow()}
                  className="underline cursor-pointer ml-3 font-extrabold"
                >
                  Retry
                </button>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
