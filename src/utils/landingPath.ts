import type { Role } from '../types';
import { getAccessibleHddTabs } from '../pages/requirements/hddPendriveTabs';

const pageRoutes: Array<[string, string]> = [
  ['/dashboard/executive', 'page:dashboard.executive'],
  ['/dashboard/insights', 'page:dashboard.insights'],
  ['/dashboard/financial', 'page:dashboard.financial'],
  ['/dashboard/operations', 'page:dashboard.operations'],
  ['/dashboard/vendor', 'page:dashboard.vendor'],
  ['/dashboard/venue', 'page:dashboard.venue'],
  ['/approvals', 'page:approvals'],
  ['/post-exam-observations', 'page:post-exam-observations'],
  ['/notifications', 'page:notifications'],
  ['/reports', 'page:reports'],
  ['/requirements', 'page:requirements'],
  ['/vendors', 'page:vendors'],
  ['/records', 'page:records'],
  ['/workorders', 'page:workorders'],
  ['/installation-status', 'page:installation-status'],
];

export function getLandingPath(role: Role, can: (permission: string) => boolean): string {
  const permittedPage = pageRoutes.find(([, permission]) => can(permission));
  if (permittedPage) return permittedPage[0];

  const hddTab = getAccessibleHddTabs(role, can)[0];
  if (hddTab) return `/hdd-pendrive-requirement/${hddTab.slug}`;
  if (can('records:create')) return '/installation/new';
  if (can('records:bulk')) return '/installation/bulk';
  return '/no-access';
}
