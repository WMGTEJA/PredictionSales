import { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  buildEffectivePermissionsMap,
  isAdminRole,
  MODULE_DEFINITIONS,
  PERMISSION_PRESETS,
  type AccessLevel,
  type ModuleKey,
  type PermissionsMap,
  type PurchaseUserRecord,
} from '../lib/permissions';
import { listPurchaseUsers, saveUserPermissions } from '../lib/purchaseApi';

const GROUPS: Array<'Sales Analytics' | 'Supplier & Halal' | 'Planning'> = [
  'Sales Analytics',
  'Supplier & Halal',
  'Planning',
];

function getRoleBadgeClass(role: string): string {
  switch (role) {
    case 'admin':
      return 'bg-[#91171d]/12 text-[#91171d] border-[#91171d]/30';
    case 'manager':
      return 'bg-[#c79754]/20 text-[#7c5319] border-[#c79754]/40';
    case 'account_manager':
      return 'bg-sky-100 text-sky-800 border-sky-300';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-300';
  }
}

function getLevelPillClass(level: AccessLevel): string {
  switch (level) {
    case 'edit':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'view':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    default:
      return 'bg-stone-100 text-stone-500 border-stone-200';
  }
}

export default function UserManagement() {
  const { user: currentUser, refreshUser } = useAuth();
  const [users, setUsers] = useState<PurchaseUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');

  // Permission modal state
  const [editingUser, setEditingUser] = useState<PurchaseUserRecord | null>(null);
  const [draftPerms, setDraftPerms] = useState<Record<ModuleKey, AccessLevel>>(
    () => buildEffectivePermissionsMap(null),
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listPurchaseUsers();
      setUsers(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load users from Supabase. Ensure supabase_purchase_schema.sql has been applied.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.id.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q) ||
        (u.role_label || u.role).toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = users.filter((u) => u.status === 'Active').length;
    const admins = users.filter((u) => isAdminRole(u.role)).length;
    const customized = users.filter(
      (u) => !isAdminRole(u.role) && u.permissions && Object.keys(u.permissions).length > 0,
    ).length;
    return { total: users.length, active, admins, customized };
  }, [users]);

  const openManageAccess = (u: PurchaseUserRecord) => {
    setEditingUser(u);
    setDraftPerms(buildEffectivePermissionsMap(u));
    setFeedback(null);
  };

  const handleSetModuleLevel = (key: ModuleKey, level: AccessLevel) => {
    setDraftPerms((prev) => ({
      ...prev,
      [key]: level,
    }));
  };

  const handleApplyPreset = (presetPerms: Record<ModuleKey, AccessLevel>) => {
    setDraftPerms({ ...presetPerms });
  };

  const handleSavePermissions = async () => {
    if (!editingUser) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload: PermissionsMap = {};
      for (const mod of MODULE_DEFINITIONS) {
        if (mod.adminOnly) continue;
        payload[mod.key] = draftPerms[mod.key] ?? 'none';
      }

      const updated = await saveUserPermissions(editingUser.id, payload);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (updated.id === currentUser.id) {
        await refreshUser();
      }
      setFeedback({
        type: 'success',
        text: `Updated Purchase access permissions for ${editingUser.name}.`,
      });
      setEditingUser(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save permissions.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 sm:gap-4">
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#91171d] to-[#be3937] text-[#f5d275] shadow-sm">
            <ShieldCheck className="size-4" />
          </div>
          <h1 className="text-lg sm:text-xl font-black tracking-tight text-[#37150f]">
            User Management
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="bubbly-btn inline-flex items-center gap-1.5 rounded-full border border-[#c79754]/40 bg-[#37150f] px-3.5 py-1.5 text-xs font-extrabold text-[#f5d275] shadow-sm hover:bg-[#4e1f17] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={clsx('size-3.5', loading && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={clsx(
            'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-bold shadow-sm',
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900',
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="size-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-bold text-red-900">
          <AlertTriangle className="size-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-xl sm:rounded-2xl border border-[#c79754]/25 bg-white/90 p-2.5 sm:p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#37150f]/60">
              Synced Users
            </span>
            <Users className="size-4 text-[#91171d]" />
          </div>
          <p className="mt-1 text-lg sm:text-2xl font-black text-[#37150f]">{stats.total}</p>
        </div>
        <div className="rounded-xl sm:rounded-2xl border border-emerald-200 bg-white/90 p-2.5 sm:p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800/75">
              Active
            </span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-lg sm:text-2xl font-black text-emerald-800">{stats.active}</p>
        </div>
        <div className="rounded-xl sm:rounded-2xl border border-[#91171d]/20 bg-white/90 p-2.5 sm:p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#91171d]/80">
              Admins
            </span>
            <ShieldCheck className="size-4 text-[#91171d]" />
          </div>
          <p className="mt-1 text-lg sm:text-2xl font-black text-[#91171d]">{stats.admins}</p>
        </div>
        <div className="rounded-xl sm:rounded-2xl border border-[#c79754]/30 bg-white/90 p-2.5 sm:p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c5319]/80">
              Custom
            </span>
            <SlidersHorizontal className="size-4 text-[#c79754]" />
          </div>
          <p className="mt-1 text-lg sm:text-2xl font-black text-[#7c5319]">{stats.customized}</p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex shrink-0 flex-col gap-2.5 rounded-2xl border border-[#c79754]/25 bg-white/95 p-3 sm:p-3.5 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#37150f]/45" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID, email, role, or department…"
            className="w-full rounded-xl border border-[#c79754]/30 bg-[#faf8f0] py-2 pl-10 pr-4 text-sm font-medium text-[#37150f] placeholder:text-[#37150f]/45 focus:border-[#91171d] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="flex-1 sm:flex-initial rounded-xl border border-[#c79754]/30 bg-[#faf8f0] px-3.5 py-2 text-sm font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            <option value="admin">Admin</option>
            <option value="manager">Manager</option>
            <option value="account_manager">Account Manager</option>
            <option value="staff">Staff</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
            className="flex-1 sm:flex-initial rounded-xl border border-[#c79754]/30 bg-[#faf8f0] px-3.5 py-2 text-sm font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* Users Table (fills remaining viewport & scrolls internally) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[#c79754]/30 bg-white/95 shadow-md shadow-[#37150f]/5">
        <div className="table-scroll min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#c79754]/25 bg-[#37150f] text-xs font-extrabold uppercase tracking-wider text-[#f5d275]">
                <th className="px-4 py-4">Member</th>
                <th className="px-4 py-4">Role & Dept</th>
                <th className="px-4 py-4">Supplier & Halal</th>
                <th className="px-4 py-4">Planning</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c79754]/15">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center font-bold text-[#37150f]/55">
                    Loading users from Supabase…
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center font-bold text-[#37150f]/55">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const eff = buildEffectivePermissionsMap(u);
                  const admin = isAdminRole(u.role);

                  return (
                    <tr key={u.id} className="transition-colors hover:bg-[#faf8f0]/90">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#37150f] text-xs font-black text-[#f5d275]">
                            {u.avatar_initials || u.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-[#37150f]">
                                {u.name}
                              </span>
                              <span className="rounded bg-[#c79754]/20 px-2 py-0.5 font-mono text-xs font-bold text-[#37150f]/80">
                                {u.id}
                              </span>
                            </div>
                            <p className="font-mono text-xs text-[#37150f]/60">{u.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={clsx(
                              'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold',
                              getRoleBadgeClass(u.role),
                            )}
                          >
                            {u.role_label || u.role}
                          </span>
                          <span className="rounded-lg bg-[#faf8f0] px-2 py-0.5 text-xs font-bold text-[#37150f]/75">
                            {u.department}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              getLevelPillClass(eff.suppliers_master),
                            )}
                          >
                            Suppliers: {eff.suppliers_master.toUpperCase()}
                          </span>
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              getLevelPillClass(eff.suppliers_raw_materials),
                            )}
                          >
                            Raw Mat: {eff.suppliers_raw_materials.toUpperCase()}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              getLevelPillClass(eff.planning_recipe),
                            )}
                          >
                            Recipe: {eff.planning_recipe.toUpperCase()}
                          </span>
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              getLevelPillClass(eff.planning_summary),
                            )}
                          >
                            Summary: {eff.planning_summary.toUpperCase()}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={clsx(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold',
                            u.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-stone-200 text-stone-600',
                          )}
                        >
                          <span
                            className={clsx(
                              'size-2 rounded-full',
                              u.status === 'Active' ? 'bg-emerald-500' : 'bg-stone-400',
                            )}
                          />
                          {u.status}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openManageAccess(u)}
                          className={clsx(
                            'bubbly-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer',
                            admin
                              ? 'border border-[#c79754]/40 bg-[#faf8f0] text-[#37150f] hover:bg-[#f5d275]/30'
                              : 'bg-[#91171d] text-[#f5d275] hover:bg-[#be3937]',
                          )}
                        >
                          <SlidersHorizontal className="size-3.5" />
                          <span>{admin ? 'View Access' : 'Manage Access'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Permissions Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Manage permissions for ${editingUser.name}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#c79754]/40 bg-[#faf8f0] shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#c79754]/25 bg-[#37150f] px-6 py-4 text-[#f5d275]">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-[#91171d] font-black text-sm text-[#f5d275]">
                  {editingUser.avatar_initials || editingUser.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-base font-black">{editingUser.name}</h2>
                  <p className="text-[11px] text-[#f5d275]/75">
                    {editingUser.email} · {editingUser.role_label || editingUser.role} ({editingUser.department})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-xl p-1.5 text-[#f5d275]/70 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {isAdminRole(editingUser.role) ? (
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
                  <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-extrabold">Admin Account — Full Access Enabled</p>
                    <p className="mt-1 opacity-85">
                      Admin users automatically have full View & Edit access across every page, tab, and User Management. To restrict this user, change their role in MainApp → Team & Access.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Quick Role Presets */}
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/60">
                      <Sparkles className="size-3.5 text-[#91171d]" />
                      <span>Quick Presets</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {PERMISSION_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyPreset(preset.permissions)}
                          title={preset.description}
                          className="bubbly-btn rounded-full border border-[#c79754]/40 bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#37150f] shadow-xs hover:border-[#91171d] hover:bg-[#91171d]/5 hover:text-[#91171d] cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Grouped Permission Matrix */}
                  <div className="space-y-4">
                    {GROUPS.map((group) => {
                      const mods = MODULE_DEFINITIONS.filter((m) => m.group === group);
                      return (
                        <div
                          key={group}
                          className="overflow-hidden rounded-2xl border border-[#c79754]/25 bg-white shadow-xs"
                        >
                          <div className="border-b border-[#c79754]/20 bg-[#f5d275]/20 px-4 py-2 text-[11px] font-black uppercase tracking-wider text-[#37150f]">
                            {group}
                          </div>
                          <div className="divide-y divide-[#c79754]/15">
                            {mods.map((mod) => {
                              const currentLevel = draftPerms[mod.key] ?? 'none';
                              return (
                                <div
                                  key={mod.key}
                                  className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-extrabold text-[#37150f]">
                                        {mod.label}
                                      </span>
                                      {mod.restrictedHint && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[#91171d]/10 px-2 py-0.5 text-[10px] font-bold text-[#91171d]">
                                          <Lock className="size-2.5" />
                                          {mod.restrictedHint}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-[#37150f]/60">
                                      {mod.description}
                                    </p>
                                  </div>

                                  {/* Segmented Level Selector */}
                                  <div className="inline-flex shrink-0 items-center rounded-xl border border-[#c79754]/30 bg-[#faf8f0] p-1">
                                    {(['none', 'view', 'edit'] as AccessLevel[]).map((lvl) => {
                                      const allowed = mod.allowedLevels.includes(lvl);
                                      const active = currentLevel === lvl;
                                      return (
                                        <button
                                          key={lvl}
                                          type="button"
                                          disabled={!allowed}
                                          onClick={() => handleSetModuleLevel(mod.key, lvl)}
                                          className={clsx(
                                            'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-all',
                                            !allowed && 'cursor-not-allowed opacity-30',
                                            allowed && 'cursor-pointer',
                                            active &&
                                              lvl === 'none' &&
                                              'bg-stone-700 text-white shadow-xs',
                                            active &&
                                              lvl === 'view' &&
                                              'bg-amber-500 text-white shadow-xs',
                                            active &&
                                              lvl === 'edit' &&
                                              'bg-emerald-600 text-white shadow-xs',
                                            !active &&
                                              allowed &&
                                              'text-[#37150f]/70 hover:bg-white hover:text-[#37150f]',
                                          )}
                                        >
                                          {lvl === 'none' && <EyeOff className="size-3" />}
                                          {lvl === 'view' && <Eye className="size-3" />}
                                          {lvl === 'edit' && <Pencil className="size-3" />}
                                          <span className="capitalize">
                                            {lvl === 'none' ? 'Hidden' : lvl}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-[#c79754]/25 bg-white px-6 py-3.5">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-full border border-[#c79754]/40 px-4 py-2 text-xs font-extrabold text-[#37150f] hover:bg-[#faf8f0] cursor-pointer"
              >
                {isAdminRole(editingUser.role) ? 'Close' : 'Cancel'}
              </button>
              {!isAdminRole(editingUser.role) && (
                <button
                  type="button"
                  onClick={() => void handleSavePermissions()}
                  disabled={saving}
                  className="bubbly-btn inline-flex items-center gap-2 rounded-full bg-[#91171d] px-5 py-2 text-xs font-extrabold text-[#f5d275] shadow-md hover:bg-[#be3937] cursor-pointer disabled:opacity-60"
                >
                  <Save className="size-3.5" />
                  <span>{saving ? 'Saving…' : 'Save Permissions'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
