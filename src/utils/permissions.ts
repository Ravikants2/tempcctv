export interface PermissionOption {
  key: string;
  label: string;
  description: string;
}

export interface PermissionSection {
  id: string;
  label: string;
  options: PermissionOption[];
}

export const WORKSPACE_MODULES = [
  {
    key: 'module:temp-cctv',
    label: 'Temp. CCTV',
    description: 'Access the Temp. CCTV workspace and its selected pages and actions.',
  },
  {
    key: 'module:hdd-pendrive',
    label: 'HDD/Pen Drive Requirement',
    description: 'Access the HDD/Pen Drive workspace and its selected tabs and actions.',
  },
] as const;

export const PERMISSION_SECTIONS: PermissionSection[] = [
  {
    id: 'dashboards',
    label: 'Dashboards',
    options: [
      { key: 'page:dashboard.executive', label: 'Executive Dashboard', description: 'KPIs and client/exam comparisons' },
      { key: 'page:dashboard.financial', label: 'Finance Dashboard', description: 'Installation cost and financial summaries' },
      { key: 'page:dashboard.operations', label: 'Operations Dashboard', description: 'Operational and exam schedule summaries' },
      { key: 'page:dashboard.vendor', label: 'Vendor Dashboard', description: 'Vendor performance and cost summaries' },
      { key: 'page:dashboard.venue', label: 'Venue Dashboard', description: 'Venue costs, cameras, and zone analysis' },
      { key: 'page:dashboard.insights', label: 'Venue and Vendor Insights', description: 'Compare venue costs, vendor costs, and post-exam observations' },
    ],
  },
  {
    id: 'requirements',
    label: 'Requirements',
    options: [
      { key: 'page:requirements', label: 'View requirements', description: 'Browse and filter venue requirements' },
      { key: 'requirements:manage', label: 'Add or edit requirements', description: 'Create venue records' },
      { key: 'requirements:import', label: 'Import requirements', description: 'Upload requirement files' },
      { key: 'requirements:delete', label: 'Delete requirements', description: 'Remove unused requirement records' },
    ],
  },
  {
    id: 'vendors',
    label: 'Vendors',
    options: [
      { key: 'page:vendors', label: 'View vendors', description: 'Browse and filter the vendor master' },
      { key: 'vendors:manage', label: 'Add or edit vendors', description: 'Create vendor records' },
      { key: 'vendors:import', label: 'Import vendors', description: 'Upload vendor files' },
      { key: 'vendors:delete', label: 'Delete vendors', description: 'Remove unused vendor records' },
    ],
  },
  {
    id: 'records',
    label: 'Records',
    options: [
      { key: 'page:records', label: 'View records', description: 'Browse installation records and quotations' },
      { key: 'page:workorders', label: 'View workorders', description: 'Browse approved installation workorders' },
      { key: 'page:installation-status', label: 'View temporary CCTV installation status', description: 'Track quotation and installation status' },
      { key: 'records:create', label: 'Create installation records', description: 'Submit a new quote for approval' },
      { key: 'records:edit', label: 'Edit returned records', description: 'Update a quote returned by an approver' },
      { key: 'records:bulk', label: 'Bulk upload records', description: 'Import installation records' },
    ],
  },
  {
    id: 'approvals',
    label: 'Approvals',
    options: [
      { key: 'page:approvals', label: 'View approval queue', description: 'Review quote and approval history' },
      { key: 'approvals:surveillance', label: 'Surveillance Head decisions', description: 'Approve or return first-stage quotes' },
      { key: 'approvals:enablement', label: 'Head of Enablement decisions', description: 'Approve or return final-stage quotes' },
    ],
  },
  {
    id: 'observations',
    label: 'Post-exam observations',
    options: [
      { key: 'page:post-exam-observations', label: 'View post-exam observations', description: 'Browse exam dates and add venue observations' },
      { key: 'observations:create', label: 'Add post-exam observations', description: 'Post comments for a venue and exam date' },
      { key: 'observations:manage_lists', label: 'Manage severity and observation lists', description: 'Add severity levels and predefined observation types' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    options: [
      { key: 'page:reports', label: 'Client and exam reports', description: 'View and download CSV summaries for assigned clients' },
    ],
  },
  {
    id: 'other',
    label: 'Other workspace areas',
    options: [
      { key: 'page:notifications', label: 'Temp. CCTV notifications', description: 'View Temp. CCTV approval notifications' },
      { key: 'workspace:backup', label: 'Download backup', description: 'Download accessible workspace data; restore is Super Admin-only' },
    ],
  },
  {
    id: 'hdd-pendrive',
    label: 'HDD/Pen Drive Requirement',
    options: [
      { key: 'hdd:dashboard:view', label: 'Dashboard', description: 'View the HDD/Pen Drive workspace dashboard' },
      { key: 'hdd:notifications:view', label: 'Notifications', description: 'View HDD/Pen Drive approval notifications' },
      { key: 'hdd:tc-centers:view', label: 'TC Center Details', description: 'View TC Center locations and statuses' },
      { key: 'hdd:tc-centers:upload', label: 'Upload TC Center Details', description: 'Import or update TC Center records' },
      { key: 'hdd:cctv-details:view', label: 'CCTV Details', description: 'View active TC Center CCTV requirements' },
      { key: 'hdd:cctv-details:upload', label: 'Upload CCTV Details', description: 'Import or resubmit CCTV details for active centers' },
      { key: 'hdd:cctv-details:edit', label: 'Add or edit CCTV Details', description: 'Create or edit CCTV detail revisions before approval' },
      { key: 'hdd:history:view', label: 'History', description: 'View CCTV detail revisions and edit request history' },
      { key: 'hdd:approval:view', label: 'Approval queue', description: 'View pending CCTV detail approvals; use zone-scoped ROM/ZOM custom roles' },
      { key: 'hdd:approval:decide', label: 'Approve or send back CCTV details', description: 'Make individual or bulk approval decisions' },
      { key: 'hdd:surveillance-approval:view', label: 'Surveillance Team approval queue', description: 'View CCTV details pending Surveillance Team review' },
      { key: 'hdd:surveillance-approval:decide', label: 'Approve or send back at Surveillance Team stage', description: 'Make individual or bulk Surveillance Team approval decisions' },
      { key: 'hdd:master-data:view', label: 'Master Data', description: 'View HDD/Pen Drive master data' },
      { key: 'hdd:master-data:manage', label: 'Manage Master Data', description: 'Add or update HDD/Pen Drive master data' },
    ],
  },
];

export const PERMISSION_OPTIONS = PERMISSION_SECTIONS.flatMap(section => section.options);
export const ALL_PERMISSION_KEYS = [
  ...WORKSPACE_MODULES.map(module => module.key),
  ...PERMISSION_OPTIONS.map(option => option.key),
];

export function permissionModule(permission: string): string | undefined {
  if (permission.startsWith('hdd:')) return 'module:hdd-pendrive';
  if (permission.startsWith('page:') || permission.startsWith('records:') ||
      permission.startsWith('requirements:') || permission.startsWith('vendors:') ||
      permission.startsWith('approvals:') || permission.startsWith('observations:')) {
    return 'module:temp-cctv';
  }
  return undefined;
}

export function addLegacyModulePermissions(permissions: string[]): string[] {
  const migrated = new Set(permissions);
  for (const module of WORKSPACE_MODULES) {
    if (permissions.some(permission => permissionModule(permission) === module.key)) {
      migrated.add(module.key);
    }
  }
  return [...migrated];
}

export const BUILT_IN_ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: [...ALL_PERMISSION_KEYS],
  sub_admin: ALL_PERMISSION_KEYS.filter(key =>
    !['page:users', 'requirements:delete', 'vendors:delete', 'observations:create'].includes(key)
  ),
  user: [
    'module:temp-cctv',
    'page:dashboard.executive', 'page:dashboard.financial', 'page:dashboard.operations',
    'page:dashboard.vendor', 'page:dashboard.venue', 'page:dashboard.insights', 'page:requirements',
    'page:vendors', 'page:records', 'page:workorders', 'page:installation-status',
    'page:notifications', 'records:create', 'records:edit', 'workspace:backup',
  ],
  viewer: [
    'module:temp-cctv',
    'page:dashboard.executive', 'page:dashboard.financial', 'page:dashboard.operations',
    'page:dashboard.venue', 'page:dashboard.insights', 'page:vendors', 'page:workorders', 'page:installation-status',
    'page:notifications',
  ],
  zonal_user: [
    'module:temp-cctv',
    'page:dashboard.insights', 'page:requirements', 'page:vendors', 'page:records', 'page:workorders', 'page:installation-status',
    'page:notifications',
    'records:create', 'records:edit',
  ],
  surveillance_head: ['module:temp-cctv', 'page:approvals', 'approvals:surveillance'],
  enablement_head: ['module:temp-cctv', 'page:approvals', 'approvals:enablement'],
  backend_user: ['module:temp-cctv', 'page:post-exam-observations', 'page:notifications', 'observations:create'],
};

export function userAssignedZones(role: { allZones: boolean; zones: string[] }, groups: Array<{ allZones: boolean; zones: string[] }>): {
  allZones: boolean;
  zones: string[];
} {
  const scopedGroups = groups.filter(group => !group.allZones);
  if (role.allZones && scopedGroups.length === 0) return { allZones: true, zones: [] };
  if (role.allZones) {
    return {
      allZones: false,
      zones: scopedGroups[0].zones.filter(zone => scopedGroups.every(group => group.zones.includes(zone))),
    };
  }
  if (scopedGroups.length === 0) return { allZones: false, zones: role.zones };
  return {
    allZones: false,
    zones: role.zones.filter(zone => scopedGroups.every(group => group.zones.includes(zone))),
  };
}
