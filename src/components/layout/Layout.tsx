import React, { useState, useRef } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { exportBackup, importBackup } from '../../utils/storage';
import { PageExportActions } from './PageExportActions';
import { clsx } from 'clsx';
import {
  LayoutDashboard, FileText, Users, ClipboardList, TrendingUp,
  Wrench, LogOut, Menu, X, ChevronDown,
  Download, Upload, Github, Loader2, CheckCircle2, AlertCircle,
  UserCog, BellRing, ClipboardCheck, Activity, Lightbulb, FileSpreadsheet,
} from 'lucide-react';

const navItems = [
  { to: '/dashboard/executive',  label: 'Dashboard',         icon: LayoutDashboard, permission: 'page:dashboard.executive' },
  { to: '/dashboard/financial',  label: 'Finance',            icon: TrendingUp,      permission: 'page:dashboard.financial' },
  { to: '/dashboard/operations', label: 'Operations',         icon: Wrench,          permission: 'page:dashboard.operations' },
  { to: '/dashboard/vendor',     label: 'Vendor Dashboard',   icon: Users,           permission: 'page:dashboard.vendor' },
  { to: '/dashboard/venue',      label: 'Venue Dashboard',    icon: LayoutDashboard, permission: 'page:dashboard.venue' },
  { to: '/dashboard/insights',   label: 'Insights',            icon: Lightbulb,       permission: 'page:dashboard.insights' },
  { to: '/requirements',         label: 'Requirements',       icon: FileText,        permission: 'page:requirements' },
  { to: '/vendors',              label: 'Vendors',             icon: Users,           permission: 'page:vendors' },
  { to: '/records',              label: 'Records',             icon: ClipboardList,   permission: 'page:records' },
  { to: '/workorders',           label: 'Workorder',           icon: ClipboardCheck,  permission: 'page:workorders' },
  { to: '/installation-status',  label: 'Temp. CCTV intallation status', icon: Activity, permission: 'page:installation-status' },
  { to: '/post-exam-observations', label: 'Post exam Observation', icon: ClipboardList, permission: 'page:post-exam-observations' },
  { to: '/reports',              label: 'Reports',             icon: FileSpreadsheet, permission: 'page:reports' },
  { to: '/approvals',            label: 'Approvals',           icon: CheckCircle2,    permission: 'page:approvals' },
  { to: '/users',                label: 'User Management',     icon: UserCog,         permission: 'manage_users' },
  { to: '/approval-alert-criteria', label: 'Approval Alert Criteria', icon: BellRing, permission: 'manage_users' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { currentUser, logout, data, syncStatus, syncError, updateData, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen]   = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tempCctvMenuOpen, setTempCctvMenuOpen] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);
  const visibleNavItems = navItems.filter(item => can(item.permission));
  const hddRequirementItems = visibleNavItems.filter(item =>
    ['/requirements', '/records', '/workorders', '/installation-status', '/post-exam-observations', '/reports'].includes(item.to)
  );
  const dashboardItems = visibleNavItems.filter(item => item.to.startsWith('/dashboard'));
  const adminItems = visibleNavItems.filter(item =>
    ['/approvals', '/users', '/approval-alert-criteria'].includes(item.to)
  );
  const vendors = visibleNavItems.filter(item => item.to === '/vendors');
  const currentPath = location.pathname.replace(/\/+$/, '');
  const pageHasDedicatedExcelExport = [
    '/requirements',
    '/vendors',
    '/records',
    '/approvals',
    '/reports',
  ].some(path => currentPath.endsWith(path));
  const pageHasDedicatedCsvExport = currentPath.endsWith('/reports');

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate('/login');
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const restored = await importBackup(file);
      updateData(() => restored);
    } catch { alert('Invalid backup file.'); }
    e.target.value = '';
  };

  const SyncIcon = () => {
    if (syncStatus === 'loading') return <Loader2 size={14} className="text-white/70 animate-spin" />;
    if (syncStatus === 'saving')  return <Loader2 size={14} className="text-yellow-300 animate-spin" />;
    if (syncStatus === 'saved')   return <CheckCircle2 size={14} className="text-green-300" />;
    if (syncStatus === 'error')   return <span title={syncError}><AlertCircle size={14} className="text-red-300" /></span>;
    return <span title="Saved to the private GitHub repository"><Github size={14} className="text-white/60" /></span>;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* ── Header ── */}
      <header className="bg-slate-950 text-white sticky top-0 z-40 border-b border-white/10 shadow-xl shadow-slate-950/10">
        <div className="max-w-screen-2xl mx-auto px-4 h-[68px] flex items-center justify-between gap-4">

          {/* Left: hamburger + title */}
          <div className="flex items-center gap-2 min-w-0">
            <button className="md:hidden p-1 rounded focus:outline-none focus:ring-2 focus:ring-white shrink-0"
              onClick={() => setMobileOpen(v => !v)} aria-label="Toggle menu">
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg shadow-blue-950/40">
              <LayoutDashboard size={18} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight sm:text-base">Temp. CCTV</span>
              <span className="hidden text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400 sm:block">Operations workspace</span>
            </span>
          </div>

          {/* Right: sync + user menu */}
          <div className="flex items-center gap-2 shrink-0">
            <SyncIcon />

            {/* User dropdown */}
            <div className="relative">
              <button onClick={() => setUserMenuOpen(v => !v)} aria-expanded={userMenuOpen} aria-haspopup="true"
                className="flex items-center gap-1.5 text-xs text-white/80 hover:text-white focus:outline-none focus:ring-2 focus:ring-white rounded px-1.5 py-1">
                <span className="hidden sm:inline max-w-[80px] truncate">{currentUser?.name}</span>
                <span className="bg-white/20 px-1.5 py-0.5 rounded text-xs capitalize hidden sm:inline">
                  {currentUser?.role.replace('_', ' ')}
                </span>
                <ChevronDown size={11} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1 w-48 bg-white rounded-lg shadow-xl border py-1 z-50"
                  onBlur={() => setUserMenuOpen(false)}>
                  <div className="px-3 py-2 border-b">
                    <p className="text-xs font-semibold text-gray-800">{currentUser?.name}</p>
                    <p className="text-xs text-gray-500 capitalize">{currentUser?.role.replace('_', ' ')}</p>
                  </div>
                  {can('export_data') && (
                    <>
                      <button onClick={() => { exportBackup(data); setUserMenuOpen(false); }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50">
                        <Download size={13} /> Download Backup
                      </button>
                      {can('manage_access') && (
                        <label className="w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 cursor-pointer">
                          <Upload size={13} /> Restore Backup
                          <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={handleRestore} />
                        </label>
                      )}
                    </>
                  )}
                  <div className="border-t mt-1">
                    <button onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50">
                      <LogOut size={13} /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="hidden border-t border-white/10 bg-slate-900/80 md:block">
          <nav className="mx-auto flex max-w-screen-2xl items-center gap-1.5 px-4 py-2" aria-label="Main navigation">
            <div className="relative">
              <button
                type="button"
                onClick={() => setTempCctvMenuOpen(open => !open)}
                aria-expanded={tempCctvMenuOpen}
                aria-haspopup="true"
                className="flex items-center gap-2 rounded-lg border border-sky-300/40 bg-sky-400/15 px-3 py-2 text-xs font-semibold text-sky-100 shadow-sm"
              >
                Temp. CCTV
                <ChevronDown size={14} className={clsx('transition-transform', tempCctvMenuOpen && 'rotate-180')} />
              </button>

              {tempCctvMenuOpen && (
                <div
                  className="absolute left-0 top-full mt-2 w-[680px] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl"
                  onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node)) setTempCctvMenuOpen(false);
                  }}
                >
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { title: 'HDD/Pen Drive Requirement', items: hddRequirementItems },
                      { title: 'Dashboards', items: dashboardItems },
                      { title: 'Administration', items: [...vendors, ...adminItems] },
                    ].map(section => section.items.length > 0 && (
                      <div key={section.title} className="rounded-lg border border-slate-100 bg-slate-50 p-2">
                        <p className="mb-1 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                          {section.title}
                        </p>
                        {section.items.map(item => (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end
                            onClick={() => setTempCctvMenuOpen(false)}
                            className={({ isActive }) => clsx(
                              'flex items-center gap-2 rounded-md px-2 py-2 text-xs font-semibold',
                              isActive
                                ? 'bg-sky-100 text-sky-800'
                                : 'text-slate-700 hover:bg-white hover:text-slate-950'
                            )}
                          >
                            <item.icon size={14} />{item.label}
                          </NavLink>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Mobile nav */}
        {mobileOpen && (
          <nav className="md:hidden border-t border-white/20 px-3 py-2 flex flex-col gap-0.5" aria-label="Mobile navigation">
            <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-300">Temp. CCTV</p>
            {[
              { title: 'HDD/Pen Drive Requirement', items: hddRequirementItems },
              { title: 'Dashboards', items: dashboardItems },
              { title: 'Administration', items: [...vendors, ...adminItems] },
            ].map(section => section.items.length > 0 && (
              <div key={section.title} className="mb-1">
                <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  {section.title}
                </p>
                {section.items.map(item => (
                  <NavLink key={item.to} to={item.to} onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => clsx(
                      'flex items-center gap-2 px-3 py-2 rounded-lg text-sm',
                      isActive ? 'bg-white/20 text-white' : 'text-white/80 hover:bg-white/10'
                    )}>
                    <item.icon size={15} />{item.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        )}

        {/* Local demo storage error banner */}
        {syncStatus === 'error' && (
          <div className="bg-red-600 text-white text-xs px-4 py-1 flex items-center gap-2">
            <AlertCircle size={12} />
            GitHub save error: {syncError} — the private repository may not have saved this change.
          </div>
        )}
      </header>

      <main className="flex-1 max-w-screen-2xl mx-auto w-full px-4 py-7 sm:px-6 lg:px-8">
        <PageExportActions showExcel={!pageHasDedicatedExcelExport} showPdf={!pageHasDedicatedCsvExport} />
        {children}
      </main>
    </div>
  );
}
