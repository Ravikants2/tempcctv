import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { exportBackup, importBackup } from '../../utils/storage';
import { PageExportActions } from './PageExportActions';
import { getAccessibleHddTabs } from '../../pages/requirements/hddPendriveTabs';
import { getPendingNotifications, type PendingNotification } from '../../utils/pendingNotifications';
import { Modal } from '../ui';
import { ThemeToggle } from '../ui/ThemeToggle';
import { PERMISSION_SECTIONS } from '../../utils/permissions';
import { clsx } from 'clsx';
import {
  LayoutDashboard, FileText, Users, ClipboardList, TrendingUp,
  Wrench, LogOut, Menu, X, ChevronDown,
  Download, Upload, Github, Loader2, CheckCircle2, AlertCircle,
  UserCog, BellRing, ClipboardCheck, Activity, Lightbulb, FileSpreadsheet, HardDrive,
  SlidersHorizontal,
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
  { to: '/master-temp-data',      label: 'Master Temp. Data', icon: ClipboardCheck, permission: 'page:records' },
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
  const [pendingNotifications, setPendingNotifications] = useState<PendingNotification[]>([]);
  const [popupNotifications, setPopupNotifications] = useState<PendingNotification[]>([]);
  const [notificationPopupOpen, setNotificationPopupOpen] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);
  const visibleNavItems = navItems.filter(item => can(item.permission));
  const visibleHddTabs = getAccessibleHddTabs(currentUser?.role, can);
  const roleLabel = currentUser?.role === 'custom'
    ? data.accessRoles.find(role => role.id === currentUser.customRoleId)?.name || 'Custom'
    : currentUser?.role.replace('_', ' ');
  const canAccessTempCctv = PERMISSION_SECTIONS
    .filter(section => section.id !== 'hdd-pendrive')
    .some(section => section.options.some(option => option.key.startsWith('page:') && can(option.key))) &&
    can('module:temp-cctv');
  const tempCctvHomePath = visibleNavItems.find(item => item.permission.startsWith('page:'))?.to || '/requirements';
  const currentPath = location.pathname.replace(/\/+$/, '');
  const isHddRequirementPage = currentPath.startsWith('/hdd-pendrive-requirement');
  const showTempCctvSubnav = canAccessTempCctv && !isHddRequirementPage &&
    currentPath !== '/users' && currentPath !== '/configurable-parameters';
  const pageHasDedicatedExcelExport = currentPath.startsWith('/hdd-pendrive-requirement') || [
    '/requirements',
    '/vendors',
    '/records',
    '/configurable-parameters',
    '/approvals',
    '/reports',
  ].some(path => currentPath.endsWith(path));
  const tempCctvPendingCount = pendingNotifications.filter(item => item.category === 'temp-cctv').length;
  const hddPendingCount = pendingNotifications.filter(item => item.category === 'hdd').length;

  useEffect(() => {
    if (!currentUser) return;
    const notifications = getPendingNotifications(data, currentUser.id);
    const popupNotificationsToShow: PendingNotification[] = [];
    notifications.forEach(notification => {
      const key = notification.key;
      const storageKey = `pending-notification:${currentUser.id}:${key}`;
      if (!sessionStorage.getItem(storageKey)) {
        sessionStorage.setItem(storageKey, '1');
        popupNotificationsToShow.push({ ...notification, key: storageKey });
      }
    });

    setPendingNotifications(notifications);
    setPopupNotifications(popupNotificationsToShow);
    if (popupNotificationsToShow.length) setNotificationPopupOpen(true);
  }, [currentUser, data]);

  const openPendingNotification = (notification: { key: string; path: string }) => {
    sessionStorage.setItem(notification.key, '1');
    setPopupNotifications(previous => previous.filter(item => item.key !== notification.key));
    setNotificationPopupOpen(false);
    navigate(notification.path);
  };

  const clearAllPendingNotifications = () => {
    popupNotifications.forEach(notification => sessionStorage.setItem(notification.key, '1'));
    setPopupNotifications([]);
    setNotificationPopupOpen(false);
  };

  const dismissPendingNotification = (key: string) => {
    sessionStorage.setItem(key, '1');
    setPopupNotifications(previous => previous.filter(item => item.key !== key));
  };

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
    if (syncStatus === 'loading') return <Loader2 size={15} className="animate-spin text-slate-400" />;
    if (syncStatus === 'saving')  return <Loader2 size={15} className="animate-spin text-amber-500" />;
    if (syncStatus === 'saved')   return <CheckCircle2 size={15} className="text-emerald-500" />;
    if (syncStatus === 'error')   return <span title={syncError}><AlertCircle size={14} className="text-red-300" /></span>;
    return <span title="Saved to the private GitHub repository"><Github size={15} className="text-slate-400" /></span>;
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f7fb] dark:bg-slate-950">
      {/* ── Header ── */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 text-slate-800 shadow-sm shadow-slate-900/[0.03] backdrop-blur-xl dark:border-slate-700 dark:bg-slate-950/95 dark:text-slate-100">
        <div className="mx-auto flex h-[68px] max-w-screen-2xl items-center justify-between gap-4 px-4">

          {/* Left: hamburger + title */}
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <button className="shrink-0 rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 md:hidden"
              onClick={() => setMobileOpen(v => !v)} aria-label="Toggle menu">
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-700 to-indigo-500 text-white shadow-md shadow-blue-900/20">
                <LayoutDashboard size={18} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-base">iON CCTV</span>
                <span className="hidden text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500 sm:block">Operations workspace</span>
              </span>
            </div>
          </div>

          <nav className="hidden min-w-0 flex-1 items-center gap-1.5 md:flex" aria-label="Main navigation">
            {canAccessTempCctv && (
              <NavLink
                to={tempCctvHomePath}
                className={() => clsx(
                  'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                  showTempCctvSubnav
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
              >
                <LayoutDashboard size={15} />Temp. CCTV
              </NavLink>
            )}
            {visibleHddTabs.length > 0 && (
              <NavLink
                to={`/hdd-pendrive-requirement/${visibleHddTabs[0].slug}`}
                className={({ isActive }) => clsx(
                  'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                  isActive || isHddRequirementPage
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
              >
                <HardDrive size={15} />HDD/Pen Drive Requirement
              </NavLink>
            )}
            {can('manage_users') && (
              <NavLink
                to="/configurable-parameters"
                end
                className={({ isActive }) => clsx(
                  'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                  isActive
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
              >
                <SlidersHorizontal size={15} />Configurable Parameters
              </NavLink>
            )}
            {can('manage_users') && (
              <NavLink
                to="/users"
                end
                className={({ isActive }) => clsx(
                  'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                  isActive
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
              >
                <UserCog size={15} />User Management
              </NavLink>
            )}
          </nav>

          {/* Right: sync + user menu */}
          <div className="flex shrink-0 items-center gap-3">
            <SyncIcon />
            <ThemeToggle />

            {/* User dropdown */}
            <div className="relative">
              <button onClick={() => setUserMenuOpen(v => !v)} aria-expanded={userMenuOpen} aria-haspopup="true"
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500">
                <span className="hidden max-w-[100px] truncate lg:inline">{currentUser?.name}</span>
                <span className="hidden max-w-[150px] truncate rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 xl:inline">
                  {roleLabel}
                </span>
                <ChevronDown size={11} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-slate-200 bg-white py-1 shadow-xl shadow-slate-900/10"
                  onBlur={() => setUserMenuOpen(false)}>
                  <div className="border-b border-slate-100 px-4 py-3">
                    <p className="text-sm font-bold text-slate-800">{currentUser?.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{roleLabel}</p>
                  </div>
                  {can('export_data') && (
                    <>
                      <button onClick={() => { exportBackup(data); setUserMenuOpen(false); }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
                        <Download size={13} /> Download Backup
                      </button>
                      {can('manage_access') && (
                        <label className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
                          <Upload size={13} /> Restore Backup
                          <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={handleRestore} />
                        </label>
                      )}
                    </>
                  )}
                  <div className="mt-1 border-t border-slate-100 pt-1">
                    <button onClick={handleLogout}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">
                      <LogOut size={13} /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {(showTempCctvSubnav || (isHddRequirementPage && visibleHddTabs.length > 0)) && (
          <div className="border-t border-slate-100 bg-slate-50/90 dark:border-slate-700 dark:bg-slate-900/90">
            <nav
              className="mx-auto flex max-w-screen-2xl items-center gap-1.5 overflow-x-auto px-4 py-2"
              aria-label={isHddRequirementPage ? 'HDD/Pen Drive Requirement sub navigation' : 'Temp. CCTV sub navigation'}
              role={isHddRequirementPage ? 'tablist' : undefined}
            >
              {isHddRequirementPage
                ? visibleHddTabs.map(tab => {
                    const tabPath = `/hdd-pendrive-requirement/${tab.slug}`;
                    const isActive = currentPath === tabPath || (currentPath === '/hdd-pendrive-requirement' && tab === visibleHddTabs[0]);
                    return (
                      <NavLink
                        key={tab.slug}
                        id={`hdd-requirement-tab-${tab.slug}`}
                        to={tabPath}
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="hdd-requirement-tab-panel"
                        className={clsx(
                          'flex shrink-0 items-center rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                          isActive
                            ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-blue-200 dark:ring-slate-600'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        )}
                      >
                        {tab.label}
                        {tab.slug === 'notifications' && hddPendingCount > 0 && (
                          <span className="ml-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                            {hddPendingCount}
                          </span>
                        )}
                      </NavLink>
                    );
                  })
                : (
                    <>
                      {visibleNavItems.filter(item => item.to !== '/users').map(item => (
                        <NavLink key={item.to} to={item.to} end
                          className={({ isActive }) => clsx(
                            'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                            isActive
                              ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-blue-200 dark:ring-slate-600'
                              : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                          )}>
                          <item.icon size={14} />{item.label}
                        </NavLink>
                      ))}
                      {can('page:notifications') && <NavLink
                        to="/notifications"
                        className={({ isActive }) => clsx(
                          'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                          isActive
                            ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-blue-200 dark:ring-slate-600'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        )}
                      >
                        <BellRing size={14} />Notifications
                        {tempCctvPendingCount > 0 && (
                          <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                            {tempCctvPendingCount}
                          </span>
                        )}
                      </NavLink>}
                    </>
                  )}
            </nav>
          </div>
        )}

        {/* Mobile nav */}
        {mobileOpen && (
          <nav className="flex flex-col gap-0.5 border-t border-slate-100 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900 md:hidden" aria-label="Mobile navigation">
            {canAccessTempCctv && <NavLink to={tempCctvHomePath} onClick={() => setMobileOpen(false)}
              className={() => clsx(
                'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                showTempCctvSubnav ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              )}>
              <LayoutDashboard size={15} />Temp. CCTV
            </NavLink>}
            {visibleHddTabs.length > 0 && <NavLink to={`/hdd-pendrive-requirement/${visibleHddTabs[0].slug}`} onClick={() => setMobileOpen(false)}
              className={() => clsx(
                'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                isHddRequirementPage ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              )}>
              <HardDrive size={15} />HDD/Pen Drive Requirement
            </NavLink>}
            {can('manage_users') && (
              <NavLink to="/configurable-parameters" onClick={() => setMobileOpen(false)}
                className={() => clsx(
                  'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                  currentPath === '/configurable-parameters'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                )}>
                <SlidersHorizontal size={15} />Configurable Parameters
              </NavLink>
            )}
            {can('manage_users') && (
              <NavLink to="/users" onClick={() => setMobileOpen(false)}
                className={() => clsx(
                  'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                  currentPath === '/users' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                )}>
                <UserCog size={15} />User Management
              </NavLink>
            )}
            {showTempCctvSubnav && (
              <>
                <p className="mt-1 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Temp. CCTV
                </p>
                {visibleNavItems.filter(item => item.to !== '/users').map(item => (
                  <NavLink key={item.to} to={item.to} onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => clsx(
                      'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                      isActive ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}>
                    <item.icon size={15} />{item.label}
                  </NavLink>
                ))}
                {can('page:notifications') && <NavLink
                  to="/notifications"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) => clsx(
                    'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                    isActive ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  )}
                >
                  <BellRing size={15} />Notifications
                  {tempCctvPendingCount > 0 && (
                    <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                      {tempCctvPendingCount}
                    </span>
                  )}
                </NavLink>}
              </>
            )}
            {isHddRequirementPage && (
              <>
                <p className="mt-1 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  HDD/Pen Drive Requirement
                </p>
                {visibleHddTabs.map(tab => (
                  <NavLink
                    key={tab.slug}
                    to={`/hdd-pendrive-requirement/${tab.slug}`}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => clsx(
                      'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
                      isActive ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    )}
                  >
                    {tab.label}
                    {tab.slug === 'notifications' && hddPendingCount > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                        {hddPendingCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </>
            )}
          </nav>
        )}

        {/* Local demo storage error banner */}
        {syncStatus === 'error' && (
          <div className="flex items-center gap-2 bg-rose-600 px-4 py-2 text-xs font-medium text-white">
            <AlertCircle size={12} />
            GitHub save error: {syncError} — the private repository may not have saved this change.
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-screen-2xl flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-8">
        <PageExportActions showExcel={!pageHasDedicatedExcelExport} />
        {children}
      </main>
      <Modal
        open={notificationPopupOpen && popupNotifications.length > 0}
        onClose={() => setNotificationPopupOpen(false)}
        title={`Pending activity notifications (${popupNotifications.length})`}
        size="lg"
      >
        <div className="space-y-3">
          {popupNotifications.map(notification => (
            <div key={notification.key} className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-900">
              <BellRing size={18} className="mt-0.5 shrink-0" />
              <button
                type="button"
                className="flex-1 text-left text-sm font-medium hover:underline"
                onClick={() => openPendingNotification(notification)}
              >
                {notification.message}
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                className="text-blue-700 opacity-60 hover:opacity-100"
                onClick={() => dismissPendingNotification(notification.key)}
              >
                ✕
              </button>
            </div>
          ))}
          <div className="flex justify-end">
            <button
              type="button"
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              onClick={clearAllPendingNotifications}
            >
              Clear all notifications
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
