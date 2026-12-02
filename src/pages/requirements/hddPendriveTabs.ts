import type { Role } from '../../types';

export const hddPendriveTabs = [
  { slug: 'tc-center-details', label: 'TC Center details', permission: 'hdd:tc-centers:view' },
  { slug: 'cctv-details', label: 'CCTV Details', permission: 'hdd:cctv-details:view' },
  { slug: 'approval', label: 'Approval', permission: 'hdd:approval:view' },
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
  return isHddAdmin(role) || can(permission);
}

export function getAccessibleHddTabs(role: Role | undefined, can: (permission: string) => boolean) {
  return hddPendriveTabs.filter(tab =>
    (tab.slug !== 'tc-center-details' || isHddAdmin(role)) &&
    hasHddPermission(role, can, tab.permission)
  );
}
