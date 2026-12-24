import type { Role } from '../../types';

export const hddPendriveTabs = [
  { slug: 'dashboard', label: 'Dashboard', permission: 'hdd:dashboard:view' },
  { slug: 'tc-center-details', label: 'TC Center details', permission: 'hdd:tc-centers:view' },
  { slug: 'cctv-details', label: 'CCTV Details', permission: 'hdd:cctv-details:view' },
  { slug: 'approval', label: 'Approval', permission: 'hdd:approval:view' },
  { slug: 'surveillance-approval', label: 'Surveillance Team Approver', permission: 'hdd:surveillance-approval:view' },
  { slug: 'master-data', label: 'Master Data', permission: 'hdd:master-data:view' },
  { slug: 'notifications', label: 'Notifications', permission: 'hdd:dashboard:view' },
] as const;

export function isHddAdmin(role: Role | undefined): boolean {
  return role === 'super_admin' || role === 'sub_admin';
}

export function hasHddPermission(
  role: Role | undefined,
  can: (permission: string) => boolean,
  permission: string
): boolean {
  return isHddAdmin(role) || can(permission);
}

export function getAccessibleHddTabs(role: Role | undefined, can: (permission: string) => boolean) {
  const canAccessAnyHddSection = isHddAdmin(role) || hddPendriveTabs.some(tab =>
    tab.slug !== 'dashboard' && hasHddPermission(role, can, tab.permission)
  );
  return hddPendriveTabs.filter(tab =>
    tab.slug === 'dashboard' || tab.slug === 'notifications'
      ? canAccessAnyHddSection
      : (tab.slug !== 'tc-center-details' || isHddAdmin(role)) &&
        hasHddPermission(role, can, tab.permission)
  );
}
