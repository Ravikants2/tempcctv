import type { Role } from '../../types';

export const hddPendriveTabs = [
  { slug: 'dashboard', label: 'Dashboard', permission: 'hdd:dashboard:view' },
  { slug: 'notifications', label: 'Notifications', permission: 'hdd:notifications:view' },
  { slug: 'tc-center-details', label: 'TC Center details', permission: 'hdd:tc-centers:view' },
  { slug: 'cctv-details', label: 'CCTV Details', permission: 'hdd:cctv-details:view' },
  { slug: 'approval', label: 'Approval', permission: 'hdd:approval:view' },
  { slug: 'surveillance-approval', label: 'Surveillance Team Approver', permission: 'hdd:surveillance-approval:view' },
  { slug: 'master-data', label: 'Master Data', permission: 'hdd:master-data:view' },
] as const;

export function isHddAdmin(role: Role | undefined): boolean {
  return role === 'super_admin' || role === 'sub_admin';
}

export function hasHddPermission(
  role: Role | undefined,
  can: (permission: string) => boolean,
  permission: string
): boolean {
  return isHddAdmin(role) || (can('module:hdd-pendrive') && can(permission));
}

export function getAccessibleHddTabs(role: Role | undefined, can: (permission: string) => boolean) {
  return hddPendriveTabs.filter(tab => hasHddPermission(role, can, tab.permission));
}
