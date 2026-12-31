import { describe, expect, it } from 'vitest';
import { getLandingPath } from './landingPath';

describe('getLandingPath', () => {
  it('lands users on any dashboard page they are allowed to view', () => {
    expect(getLandingPath('custom', permission => permission === 'page:dashboard.vendor'))
      .toBe('/dashboard/vendor');
    expect(getLandingPath('custom', permission => permission === 'page:dashboard.financial'))
      .toBe('/dashboard/financial');
  });

  it('uses the first permitted HDD tab when no Temp. CCTV page is available', () => {
    const granted = new Set(['module:hdd-pendrive', 'hdd:approval:view']);
    expect(getLandingPath('custom', permission => granted.has(permission)))
      .toBe('/hdd-pendrive-requirement/approval');
  });

  it('lands users with only record creation access on the create form', () => {
    expect(getLandingPath('custom', permission => permission === 'records:create'))
      .toBe('/installation/new');
  });

  it('uses the no-access route instead of sending users to a denied page', () => {
    expect(getLandingPath('custom', () => false)).toBe('/no-access');
  });
});
