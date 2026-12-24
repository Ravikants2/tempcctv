import { describe, expect, it } from 'vitest';
import { getAccessibleHddTabs, hasHddPermission } from './hddPendriveTabs';

describe('HDD/Pen Drive tab permissions', () => {
  it('exposes the Surveillance Team Approver tab only with its view permission', () => {
    const tabs = getAccessibleHddTabs('custom', permission =>
      permission === 'hdd:surveillance-approval:view'
    );

    expect(tabs.map(tab => tab.slug)).toContain('surveillance-approval');
    expect(tabs.map(tab => tab.slug)).not.toContain('approval');
    expect(hasHddPermission(
      'custom',
      permission => permission === 'hdd:surveillance-approval:view',
      'hdd:surveillance-approval:decide'
    )).toBe(false);
  });

  it('grants Super Admins and Sub Admins access to the Surveillance Team stage', () => {
    const deny = () => false;

    for (const role of ['super_admin', 'sub_admin'] as const) {
      expect(getAccessibleHddTabs(role, deny).map(tab => tab.slug)).toContain('surveillance-approval');
      expect(hasHddPermission(role, deny, 'hdd:surveillance-approval:decide')).toBe(true);
    }
  });

  it('exposes Notifications whenever a user can access an HDD section', () => {
    const tabs = getAccessibleHddTabs('custom', permission =>
      permission === 'hdd:cctv-details:view'
    );

    expect(tabs.map(tab => tab.slug)).toContain('notifications');
  });
});
