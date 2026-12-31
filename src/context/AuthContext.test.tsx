import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import type { AppData, TCCenterCCTVDetail, TCCenterMaster, User } from '../types';
import { getInitialData } from '../utils/storage';

const storageMocks = vi.hoisted(() => ({
  loginUser: vi.fn(),
  logoutUser: vi.fn(async () => {
    sessionStorage.removeItem('ion_session');
  }),
  restoreSession: vi.fn(),
}));

vi.mock('../utils/storage', async importOriginal => {
  const actual = await importOriginal<typeof import('../utils/storage')>();
  return {
    ...actual,
    loginUser: storageMocks.loginUser,
    logoutUser: storageMocks.logoutUser,
    restoreSession: storageMocks.restoreSession,
  };
});

function LoginProbe() {
  const { login } = useAuth();
  return <button onClick={() => void login('user@example.com', 'password').catch(() => undefined)}>
    Sign in
  </button>;
}

function HddDataProbe() {
  const { data } = useAuth();
  return (
    <output data-testid="hdd-data">
      {data.tcCenters.map(center => center.tcCode).join(',')}|
      {data.cctvDetails.map(detail => detail.tcCode).join(',')}
    </output>
  );
}

function PermissionProbe() {
  const { can } = useAuth();
  return (
    <output data-testid="permissions">
      {String(can('module:temp-cctv'))}|{String(can('page:requirements'))}
    </output>
  );
}

function CctvAuditProbe() {
  const { addAuditLog, data } = useAuth();
  return (
    <>
      <button
        onClick={() => addAuditLog('CREATE', 'TCCenterCCTVDetail', 'detail-1', undefined, {
          id: 'detail-1',
          recordings: [{
            screenshot: {
              name: 'evidence.jpg',
              mimeType: 'image/jpeg',
              dataUrl: 'data:image/jpeg;base64,private-image',
            },
          }],
        })}
      >
        Add CCTV audit entry
      </button>
      <output data-testid="cctv-audit">{data.auditLogs.map(entry => entry.afterJson || '').join('|')}</output>
      <output data-testid="cctv-audit-actor">{data.auditLogs.map(entry => entry.userEmail || '').join('|')}</output>
    </>
  );
}

describe('AuthProvider login failures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem('ion_session', 'existing-session');
    storageMocks.restoreSession.mockRejectedValue(new Error('Failed to fetch'));
    storageMocks.loginUser.mockRejectedValue(new Error('Failed to fetch'));
  });

  it('preserves the existing session after a transient sign-in failure', async () => {
    render(
      <AuthProvider>
        <LoginProbe />
      </AuthProvider>
    );

    await waitFor(() => expect(storageMocks.restoreSession).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(storageMocks.loginUser).toHaveBeenCalled());
    expect(storageMocks.logoutUser).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('ion_session')).toBe('existing-session');
  });
});

describe('HDD zone data access', () => {
  const centers: TCCenterMaster[] = ['North 1', 'South 1'].map((zone, index) => ({
    id: `center-${index}`,
    zone,
    state: index ? 'Karnataka' : 'Delhi',
    city: index ? 'Bengaluru' : 'New Delhi',
    tcCode: `TC-${index + 1}`,
    tcType: 'iDZ',
    tcName: `Test Center ${index + 1}`,
    tcStatus: 'Active',
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  }));
  const details: TCCenterCCTVDetail[] = centers.map(center => ({
    id: `detail-${center.id}`,
    tcCode: center.tcCode,
    nodes: 1,
    cctvSetupType: 'IP CCTV',
    cameraCount: 20,
    recordingHours: 1,
    footageSizeGb: 20 * 3 / 1024,
    approvalStatus: 'pending',
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  }));

  it('keeps all HDD TC data visible to Sub Admin despite group zone restrictions', async () => {
    const user: User = { id: 'sub-admin', name: 'Sub Admin', email: 'sub@example.com', role: 'sub_admin', groupIds: ['north'] };
    const data: AppData = {
      ...getInitialData(),
      users: [user],
      tcCenters: centers,
      cctvDetails: details,
      userGroups: [{
        id: 'north',
        name: 'North zone',
        permissions: [],
        allZones: false,
        zones: ['North 1'],
        userIds: [user.id],
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      }],
    };
    storageMocks.restoreSession.mockResolvedValue({ user, data });

    render(<AuthProvider><HddDataProbe /></AuthProvider>);

    await waitFor(() => expect(screen.getByTestId('hdd-data')).toHaveTextContent('TC-1,TC-2|TC-1,TC-2'));
  });

  describe('CCTV audit data', () => {
    it('stores screenshot metadata in audit entries without duplicating image data', async () => {
      const user: User = { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' };
      storageMocks.restoreSession.mockResolvedValue({ user, data: getInitialData() });
      render(<AuthProvider><CctvAuditProbe /></AuthProvider>);

      await waitFor(() => expect(screen.getByRole('button', { name: 'Add CCTV audit entry' })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'Add CCTV audit entry' }));

      await waitFor(() => expect(screen.getByTestId('cctv-audit')).toHaveTextContent('evidence.jpg'));
      const auditJson = screen.getByTestId('cctv-audit').textContent || '';
      expect(auditJson).toContain('"mimeType":"image/jpeg"');
      expect(auditJson).not.toContain('private-image');
      expect(screen.getByTestId('cctv-audit-actor')).toHaveTextContent('admin@example.com');
    });
  });

  it('limits custom HDD users to their assigned zones', async () => {
    const user: User = {
      id: 'rom',
      name: 'ROM',
      email: 'rom@example.com',
      role: 'custom',
      customRoleId: 'rom-north',
    };
    const data: AppData = {
      ...getInitialData(),
      users: [user],
      tcCenters: centers,
      cctvDetails: details,
      accessRoles: [{
        id: 'rom-north',
        name: 'ROM North',
        permissions: ['hdd:cctv-details:view', 'hdd:approval:view', 'hdd:approval:decide'],
        allZones: false,
        zones: ['North 1'],
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      }],
    };
    storageMocks.restoreSession.mockResolvedValue({ user, data });

    render(<AuthProvider><HddDataProbe /></AuthProvider>);

    await waitFor(() => expect(screen.getByTestId('hdd-data')).toHaveTextContent('TC-1|TC-1'));
  });

  it('requires both the module and page grant from the role and every assigned group', async () => {
    const user: User = {
      id: 'custom-user', name: 'Custom', email: 'custom@example.com',
      role: 'custom', customRoleId: 'custom-role', groupIds: ['group-1'],
    };
    const data: AppData = {
      ...getInitialData(),
      users: [user],
      accessRoles: [{
        id: 'custom-role', name: 'Custom role',
        permissions: ['module:temp-cctv', 'page:requirements'],
        allZones: true, zones: [], createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
      userGroups: [{
        id: 'group-1', name: 'Group', permissions: ['page:requirements'],
        allZones: true, zones: [], userIds: [user.id], createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
    };
    storageMocks.restoreSession.mockResolvedValue({ user, data });

    const { unmount } = render(<AuthProvider><PermissionProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('false|false'));
    unmount();

    const groupWithModule: AppData = {
      ...data,
      userGroups: [{
        ...data.userGroups[0],
        permissions: ['module:temp-cctv', 'page:requirements'],
      }],
    };
    storageMocks.restoreSession.mockResolvedValue({ user, data: groupWithModule });
    render(<AuthProvider><PermissionProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('true|true'));
  });
});
