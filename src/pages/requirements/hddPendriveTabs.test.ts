import { describe, expect, it } from 'vitest';
import { getAccessibleHddTabs, hasHddPermission } from './hddPendriveTabs';

describe('HDD/Pen Drive tab permissions', () => {
  it('exposes the Surveillance Team Approver tab only with its view permission', () => {
    const tabs = getAccessibleHddTabs('custom', permission =>
      permission === 'module:hdd-pendrive' || permission === 'hdd:surveillance-approval:view'
    );

    expect(tabs.map(tab => tab.slug)).toContain('surveillance-approval');
    expect(tabs.map(tab => tab.slug)).not.toContain('approval');
    expect(hasHddPermission(
      'custom',
      permission => permission === 'module:hdd-pendrive' || permission === 'hdd:surveillance-approval:view',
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

  it('requires module access and individual permissions for HDD tabs', () => {
    const tabs = getAccessibleHddTabs('custom', permission =>
      permission === 'hdd:cctv-details:view'
    );

    expect(tabs).toHaveLength(0);

    const moduleOnlyTabs = getAccessibleHddTabs('custom', permission =>
      permission === 'module:hdd-pendrive'
    );
    expect(moduleOnlyTabs).toHaveLength(0);

    const cctvTabs = getAccessibleHddTabs('custom', permission =>
      permission === 'module:hdd-pendrive' ||
      permission === 'hdd:cctv-details:view' ||
      permission === 'hdd:notifications:view'
    );
    expect(cctvTabs.map(tab => tab.slug)).toEqual(['notifications', 'cctv-details']);
  });

  it('lets a role with the TC Center view permission see that tab', () => {
    const tabs = getAccessibleHddTabs('custom', permission =>
      permission === 'module:hdd-pendrive' || permission === 'hdd:tc-centers:view'
    );

    expect(tabs.map(tab => tab.slug)).toEqual(['tc-center-details']);
  });
});
