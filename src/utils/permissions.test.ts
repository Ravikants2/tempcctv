import { describe, expect, it } from 'vitest';
import type { User } from '../types';
import { addLegacyModulePermissions, BUILT_IN_ROLE_PERMISSIONS, permissionModule, userAssignedZones } from './permissions';
import { normalizeAppData } from './storage';

describe('userAssignedZones', () => {
  it('limits all-zone roles to the intersection of assigned group zones', () => {
    expect(userAssignedZones(
      { allZones: true, zones: [] },
      [
        { allZones: false, zones: ['East 1', 'East 2'] },
        { allZones: false, zones: ['East 1', 'North 1'] },
      ]
    )).toEqual({ allZones: false, zones: ['East 1'] });
  });

  it('preserves an all-zone role when its groups do not restrict zones', () => {
    expect(userAssignedZones(
      { allZones: true, zones: [] },
      [{ allZones: true, zones: [] }]
    )).toEqual({ allZones: true, zones: [] });
  });
});

describe('built-in least-privilege policies', () => {
  it('does not grant standard users approval, master-import, or deletion permissions', () => {
    expect(BUILT_IN_ROLE_PERMISSIONS.user).not.toContain('page:approvals');
    expect(BUILT_IN_ROLE_PERMISSIONS.user).not.toContain('requirements:import');
    expect(BUILT_IN_ROLE_PERMISSIONS.user).not.toContain('vendors:delete');
    expect(BUILT_IN_ROLE_PERMISSIONS.user).not.toContain('page:reports');
    expect(BUILT_IN_ROLE_PERMISSIONS.user).toContain('page:dashboard.insights');
    expect(BUILT_IN_ROLE_PERMISSIONS.sub_admin).toContain('page:reports');
  });

  it('limits zonal users to the requirement, vendor, and record modules', () => {
    expect(BUILT_IN_ROLE_PERMISSIONS.zonal_user).toEqual([
      'module:temp-cctv',
      'page:dashboard.insights',
      'page:requirements', 'page:vendors', 'page:records', 'page:workorders',
      'page:installation-status', 'page:notifications', 'records:create', 'records:edit',
    ]);
  });

  it('lets viewers see Insights', () => {
    expect(BUILT_IN_ROLE_PERMISSIONS.viewer).toContain('page:dashboard.insights');
  });

  it('limits backend users to posting post-exam observations', () => {
    expect(BUILT_IN_ROLE_PERMISSIONS.backend_user).toEqual([
      'module:temp-cctv',
      'page:post-exam-observations',
      'page:notifications', 'observations:create',
    ]);
    expect(BUILT_IN_ROLE_PERMISSIONS.backend_user).not.toContain('page:records');
    expect(BUILT_IN_ROLE_PERMISSIONS.sub_admin).toContain('page:post-exam-observations');
    expect(BUILT_IN_ROLE_PERMISSIONS.sub_admin).toContain('observations:manage_lists');
    expect(BUILT_IN_ROLE_PERMISSIONS.sub_admin).not.toContain('observations:create');
  });

  it('maps permissions to their workspace and adds module access to legacy grants', () => {
    expect(permissionModule('page:requirements')).toBe('module:temp-cctv');
    expect(permissionModule('hdd:approval:view')).toBe('module:hdd-pendrive');
    expect(addLegacyModulePermissions(['page:requirements', 'hdd:approval:view']))
      .toEqual(['page:requirements', 'hdd:approval:view', 'module:temp-cctv', 'module:hdd-pendrive']);
    expect(BUILT_IN_ROLE_PERMISSIONS.user).toContain('module:temp-cctv');
  });
});

describe('normalizeAppData', () => {
  it('defaults approval alert criteria to seven days and rejects invalid values', () => {
    expect(normalizeAppData({}).postExamObservations).toEqual([]);
    expect(normalizeAppData({}).approvalAlertCriteria).toEqual({
      approvalDaysBeforeExam: 7,
      quotationDaysBeforeExam: 7,
    });
    expect(normalizeAppData({ approvalAlertCriteria: { daysBeforeExam: 0 } }).approvalAlertCriteria)
      .toEqual({ approvalDaysBeforeExam: 7, quotationDaysBeforeExam: 7 });
    expect(normalizeAppData({ approvalAlertCriteria: { daysBeforeExam: 10 } }).approvalAlertCriteria)
      .toEqual({ approvalDaysBeforeExam: 10, quotationDaysBeforeExam: 10 });
    expect(normalizeAppData({
      approvalAlertCriteria: { approvalDaysBeforeExam: 3, quotationDaysBeforeExam: 12 },
    }).approvalAlertCriteria).toEqual({ approvalDaysBeforeExam: 3, quotationDaysBeforeExam: 12 });
  });

  it('routes legacy installations without approval metadata to first-stage review', () => {
    const user: User = {
      id: 'user-1', name: 'User', email: 'user@example.com', role: 'user',
    };
    const normalized = normalizeAppData({
      users: [user],
      installations: [{
        id: 'legacy-1', requirementId: 'requirement-1', installationType: 'Full Vendor',
        vendorId: 'vendor-1', cameraCount: 1, proxyProvided: false, internetProvided: false,
        storageProvided: false, localVendorCost: 100, createdBy: 'user-1', createdAt: '2026-01-01',
        updatedBy: 'user-1', updatedAt: '2026-01-01',
      }],
    });

    expect(normalized.installations[0].approvalStatus).toBe('pending');
    expect(normalized.installations[0].approvalStage).toBe('surveillance_head');
    expect(normalized.accessRoles).toEqual([]);
    expect(normalized.userGroups).toEqual([]);
  });

  it('preserves explicit final approvals and restores group memberships from group data', () => {
    const normalized = normalizeAppData({
      users: [{
        id: 'user-1', name: 'User', email: 'user@example.com', role: 'user',
        reportClientNames: ['NTA'],
      }],
      installations: [{
        id: 'approved-1', requirementId: 'requirement-1', installationType: 'Full Vendor',
        vendorId: 'vendor-1', cameraCount: 1, proxyProvided: false, internetProvided: false,
        storageProvided: false, localVendorCost: 100, createdBy: 'user-1', createdAt: '2026-01-01',
        updatedBy: 'user-1', updatedAt: '2026-01-01', approvalStatus: 'approved',
      }],
      userGroups: [{
        id: 'group-1', name: 'East', permissions: [], allZones: false, zones: ['East 1'],
        userIds: ['user-1'], createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
    });

    expect(normalized.installations[0].approvalStatus).toBe('approved');
    expect(normalized.installations[0].approvalStage).toBeUndefined();
    expect(normalized.users[0].groupIds).toEqual(['group-1']);
    expect(normalized.users[0].reportClientNames).toEqual(['NTA']);
  });

  it('preserves legacy custom-role and group access under module-level permissions', () => {
    const normalized = normalizeAppData({
      accessRoles: [{
        id: 'legacy-role', name: 'Legacy', permissions: ['page:requirements'],
        allZones: true, zones: [], createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
      userGroups: [{
        id: 'legacy-group', name: 'Legacy group', permissions: ['hdd:cctv-details:view'],
        allZones: true, zones: [], userIds: [], createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
    });

    expect(normalized.accessRoles[0].permissions).toContain('module:temp-cctv');
    expect(normalized.userGroups[0].permissions).toContain('module:hdd-pendrive');
  });
});
