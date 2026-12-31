import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { getInitialData } from '../../utils/storage';
import { parseTCCenterCCTVFile, parseTCCenterFile } from '../../utils/excel';
import { Layout } from '../../components/layout/Layout';
import HddPendriveRequirementPage from './HddPendriveRequirementPage';
import CCTVConfigurationStandardPage from './CCTVConfigurationStandardPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../utils/excel', async importOriginal => {
  const actual = await importOriginal<typeof import('../../utils/excel')>();
  return { ...actual, parseTCCenterCCTVFile: vi.fn(), parseTCCenterFile: vi.fn() };
});
vi.mock('../../utils/cctvScreenshots', () => ({
  compressCCTVScreenshot: vi.fn(async (file: File) => ({
    name: file.name,
    mimeType: 'image/jpeg',
    dataUrl: 'data:image/jpeg;base64,compressed',
  })),
}));

describe('HddPendriveRequirementPage', () => {
  let mockData: AppData;
  let updatedData: AppData | undefined;
  let allowedPermissions: string[];
  let mockAuthContext: ReturnType<typeof useAuth>;

  beforeEach(() => {
    allowedPermissions = [
      'upload_requirements',
      'hdd:tc-centers:view', 'hdd:tc-centers:upload',
      'hdd:cctv-details:view', 'hdd:cctv-details:upload', 'hdd:cctv-details:edit',
      'hdd:approval:view', 'hdd:master-data:view',
    ];
    mockData = {
      ...getInitialData(),
      tcCenters: [{
        id: 'tc-center-existing',
        zone: 'North 1',
        state: 'Delhi',
        city: 'New Delhi',
        tcCode: 'TC-1001',
        tcType: 'iDZ',
        tcName: 'Old Center Name',
        tcStatus: 'Active',
        createdBy: 'admin',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      }],
    };
    updatedData = undefined;
    vi.mocked(parseTCCenterFile).mockResolvedValue([
      {
        zone: 'North 1',
        state: 'Delhi',
        city: 'New Delhi',
        tcCode: 'tc-1001',
        tcType: 'lisp',
        tcName: 'Updated Center Name',
        tcStatus: 'Inactive',
      },
      {
        zone: 'South 1',
        state: 'Karnataka',
        city: 'Bengaluru',
        tcCode: 'TC-2002',
        tcType: 'LTL',
        tcName: 'New Center',
        tcStatus: 'Not in Use',
      },
    ]);
    mockAuthContext = {
      currentUser: { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
      data: mockData,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: false,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData: vi.fn((updater: (previous: AppData) => AppData) => {
        updatedData = updater(mockData);
      }),
      addAuditLog: vi.fn(),
      can: permission => allowedPermissions.includes(permission),
      reloadFromGitHub: async () => undefined,
    };
    vi.mocked(useAuth).mockReturnValue(mockAuthContext);
  });

  const pageElement = (path: string) => (
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/camera-configuration-standard" element={<CCTVConfigurationStandardPage />} />
          <Route path="/hdd-pendrive-requirement/*" element={<HddPendriveRequirementPage />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
  const renderPage = (path: string) => render(pageElement(path));

  const confirmCCTVStandard = () => fireEvent.click(
    screen.getByRole('checkbox', { name: 'Confirm camera/NVR/DVR configured as per Standard' })
  );

  it('opens the dashboard when navigating to the parent tab', () => {
    renderPage('/hdd-pendrive-requirement');

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('places Configurable Parameters before User Management in main navigation', () => {
    allowedPermissions.push('manage_users', 'module:temp-cctv', 'page:records');
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/configurable-parameters']}>
          <Routes>
            <Route path="*" element={<Layout><div>Workspace</div></Layout>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    const mainNavigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    const links = mainNavigation.getAllByRole('link');
    const linkNames = links.map(link => link.textContent?.trim());
    const configurableParametersIndex = linkNames.indexOf('Configurable Parameters');
    const userManagementIndex = linkNames.indexOf('User Management');

    expect(configurableParametersIndex).toBeGreaterThanOrEqual(0);
    expect(configurableParametersIndex).toBeLessThan(userManagementIndex);
    expect(links[configurableParametersIndex]).toHaveAttribute('aria-current', 'page');
    expect(mainNavigation.queryByRole('link', { name: 'Approval Alert Criteria' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Temp. CCTV sub navigation' })).not.toBeInTheDocument();
  });

  it('shows the HDD Notifications tab and navigates to the pending activity', async () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-returned',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      footageSizeGb: 0.08203125,
      approvalStatus: 'returned',
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/notifications');

    expect(screen.getByRole('heading', { name: 'Notifications (1)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {
      name: /CCTV details for TC Center TC-1001 were sent back/,
    }));
    expect(screen.getByRole('heading', { name: 'CCTV Details' })).toBeInTheDocument();
  });

  it('summarizes HDD workflow statuses and drills into records with a back action', () => {
    mockData.tcCenters[0].cctvEditEnabled = true;
    mockData.tcCenters.push(
      {
        id: 'tc-center-pending',
        zone: 'North 1',
        state: 'Delhi',
        city: 'New Delhi',
        tcCode: 'TC-2002',
        tcType: 'TiDZ',
        tcName: 'Pending Center',
        tcStatus: 'Active',
        createdBy: 'admin',
        createdAt: '2026-01-02',
        updatedAt: '2026-01-02',
      },
      {
        id: 'tc-center-returned',
        zone: 'South 1',
        state: 'Karnataka',
        city: 'Bengaluru',
        tcCode: 'TC-3003',
        tcType: 'TiDZ',
        tcName: 'Returned Center',
        tcStatus: 'Inactive',
        createdBy: 'admin',
        createdAt: '2026-01-03',
        updatedAt: '2026-01-03',
      },
      {
        id: 'tc-center-no-data',
        zone: 'West 1',
        state: 'Gujarat',
        city: 'Ahmedabad',
        tcCode: 'TC-4004',
        tcType: 'TiDZ',
        tcName: 'No Data Center',
        tcStatus: 'Not in Use',
        createdBy: 'admin',
        createdAt: '2026-01-04',
        updatedAt: '2026-01-04',
      }
    );
    mockData.cctvDetails.push(
      {
        id: 'cctv-detail-approved',
        tcCode: 'TC-1001',
        nodes: 2,
        cctvSetupType: 'venue',
        cameraCount: 24,
        recordingHours: 1,
        footageSizeGb: 4.1015625,
        approvalStatus: 'approved',
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
      {
        id: 'cctv-detail-pending',
        tcCode: 'TC-2002',
        nodes: 1,
        cctvSetupType: 'Venue',
        cameraCount: 12,
        recordingHours: 1,
        footageSizeGb: 1.171875,
        approvalStatus: 'pending',
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-02',
        updatedAt: '2026-01-02',
      },
      {
        id: 'cctv-detail-returned',
        tcCode: 'TC-3003',
        nodes: 1,
        cctvSetupType: 'Vendor',
        cameraCount: 8,
        recordingHours: 1,
        footageSizeGb: 0.390625,
        approvalStatus: 'returned',
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-03',
        updatedAt: '2026-01-03',
      }
    );
    renderPage('/hdd-pendrive-requirement/dashboard');

    expect(screen.getByRole('button', { name: /CCTV Data Received 3/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pending to Receive 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pending Approval 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sent Back 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reopened to Edit 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Above 150 MB 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: />150 MB Pending Approval 0/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pending Approval 1/ }));
    expect(screen.getByRole('heading', { name: 'Pending Approval Details' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'TC-2002' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Dashboard' }));

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Above 150 MB 1/ }));
    expect(screen.getByRole('cell', { name: 'TC-1001' })).toBeInTheDocument();
  });

  it('paginates dashboard drill-down records', () => {
    mockData.tcCenters.push(...Array.from({ length: 10 }, (_, index) => ({
      id: `tc-center-dashboard-${index}`,
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: `TC-${5000 + index}`,
      tcType: 'TiDZ',
      tcName: `Dashboard Center ${index + 1}`,
      tcStatus: 'Active' as const,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })));
    renderPage('/hdd-pendrive-requirement/dashboard');

    fireEvent.click(screen.getByRole('button', { name: /TC Centers 11/ }));
    expect(screen.getByText('Showing 1–10 of 11')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Showing 11–11 of 11')).toBeInTheDocument();
  });

  it('shows the section selected by its sub-tab route', () => {
    renderPage('/hdd-pendrive-requirement/cctv-details');

    expect(screen.getByRole('heading', { name: 'CCTV Details' })).toBeInTheDocument();
  });

  it('lets Super Admins add a TC Center manually', () => {
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.click(screen.getByRole('button', { name: 'Add TC Center' }));
    const centerDialog = within(screen.getByRole('dialog'));
    const zoneSelect = centerDialog.getByRole('combobox', { name: 'Zone' });
    fireEvent.change(zoneSelect, { target: { value: 'North 1' } });
    const stateSelect = centerDialog.getByRole('combobox', { name: 'State' });
    expect(within(stateSelect).getByRole('option', { name: 'Delhi' })).toBeInTheDocument();
    expect(within(stateSelect).queryByRole('option', { name: 'Karnataka' })).not.toBeInTheDocument();
    fireEvent.change(stateSelect, { target: { value: 'Delhi' } });
    const citySelect = centerDialog.getByRole('combobox', { name: 'City' });
    expect(within(citySelect).getByRole('option', { name: 'New Delhi' })).toBeInTheDocument();
    fireEvent.change(citySelect, { target: { value: 'New Delhi' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'TC Code' }), { target: { value: 'TC-9001' } });
    const tcTypeSelect = centerDialog.getByRole('combobox', { name: 'TC Type' });
    expect(within(tcTypeSelect).getAllByRole('option').map(option => option.textContent)).toEqual([
      'Select TC Type', 'Data', 'iDZ', 'TiDZ', 'LISP', 'LTL',
    ]);
    fireEvent.change(tcTypeSelect, { target: { value: 'iDZ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'TC Name' }), { target: { value: 'Manual Center' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save TC Center' }));

    expect(updatedData?.tcCenters).toHaveLength(2);
    expect(updatedData?.tcCenters[1]).toMatchObject({
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-9001',
      tcType: 'iDZ',
      tcName: 'Manual Center',
      tcStatus: 'Active',
      cctvEditEnabled: false,
    });
  });

  it('lets Super Admins edit an existing TC Center online', () => {
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'TC Name' }), {
      target: { value: 'Renamed Center' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save TC Center' }));

    expect(updatedData?.tcCenters[0]).toMatchObject({
      id: 'tc-center-existing',
      tcName: 'Renamed Center',
      createdAt: '2026-01-01',
    });
  });

  it('lets a TC Center administrator enable one-time CCTV editing for an approved code', () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-approved',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Center set up',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'approved',
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
      surveillanceReviewedAt: '2026-01-02T00:00:00.000Z',
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.click(screen.getByRole('button', { name: 'Enable CCTV edit' }));

    expect(updatedData?.tcCenters[0].cctvEditEnabled).toBe(true);
  });

  it('shows the HDD dashboard only when it is explicitly permitted', async () => {
    allowedPermissions = [
      'module:hdd-pendrive', 'hdd:dashboard:view', 'hdd:cctv-details:view',
    ];
    mockAuthContext.currentUser = { id: 'user', name: 'User', email: 'user@example.com', role: 'user' };

    renderPage('/hdd-pendrive-requirement/tc-center-details');

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('cascades TC Center filter options by zone, state, city, and TC Type', () => {
    mockData.tcCenters.push({
      id: 'tc-center-filter-target',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: 'TC-2002',
      tcType: 'TiDZ',
      tcName: 'South Center',
      tcStatus: 'Inactive',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    renderPage('/hdd-pendrive-requirement/tc-center-details');
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));

    const zone = screen.getByRole('combobox', { name: 'Zone' });
    const state = screen.getByRole('combobox', { name: 'State' });
    const city = screen.getByRole('combobox', { name: 'City' });
    const tcType = screen.getByRole('combobox', { name: 'TC Type' });
    const tcStatus = screen.getByRole('combobox', { name: 'TC Status' });
    expect(city).toBeDisabled();
    expect(within(city).queryByRole('option', { name: 'New Delhi' })).not.toBeInTheDocument();
    fireEvent.change(zone, { target: { value: 'South 1' } });
    expect(within(state).getByRole('option', { name: 'Karnataka' })).toBeInTheDocument();
    expect(within(state).queryByRole('option', { name: 'Delhi' })).not.toBeInTheDocument();
    expect(city).toBeDisabled();
    fireEvent.change(state, { target: { value: 'Karnataka' } });
    expect(city).toBeEnabled();
    expect(within(city).getByRole('option', { name: 'Bengaluru' })).toBeInTheDocument();
    expect(within(city).queryByRole('option', { name: 'New Delhi' })).not.toBeInTheDocument();
    fireEvent.change(city, { target: { value: 'Bengaluru' } });
    fireEvent.change(tcType, { target: { value: 'TiDZ' } });
    expect(within(tcStatus).getByRole('option', { name: 'Inactive' })).toBeInTheDocument();
    expect(within(tcStatus).queryByRole('option', { name: 'Active' })).not.toBeInTheDocument();
    fireEvent.change(tcStatus, { target: { value: 'Inactive' } });

    expect(screen.getByText('South Center')).toBeInTheDocument();
    expect(screen.queryByText('Old Center Name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excel (1)' })).toBeInTheDocument();
  });

  it('shows active centers and CCTV details columns in the CCTV Details tab', () => {
    mockData.tcCenters.push({
      id: 'tc-center-inactive',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Mysuru',
      tcCode: 'TC-3003',
      tcType: 'iDZ',
      tcName: 'Inactive Center',
      tcStatus: 'Inactive',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    mockData.cctvDetails.push({
      id: 'cctv-detail-1',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Center set up',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'surveillance_pending',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    renderPage('/hdd-pendrive-requirement/cctv-details');

    expect(screen.getByRole('cell', { name: 'Old Center Name' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Inactive Center' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Pending Surveillance Team Approval' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'No. of Nodes' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(screen.getAllByText('Center set up')).toHaveLength(1);
    expect(screen.getByText('4 MB')).toBeInTheDocument();
    expect(screen.getByText('No. of Nodes', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('CCTV Setup Type', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Camera Count', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Footage Size', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Per Camera / Hour', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'CCTV Details table' })).toHaveClass('overflow-x-hidden');
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveClass('sticky', 'top-0');
  });

  it('shows user details and the full change trail in CCTV Details history', () => {
    const actorId = '72adc9d9-3f65-4b8e-8d1f-61d62b2999ee';
    const before = {
      id: 'cctv-detail-v2',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      footageSizeGb: 0.08203125,
      approvalStatus: 'pending' as const,
      revision: 2,
      createdBy: actorId,
      createdAt: '2026-01-02T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
    };
    const after = {
      ...before,
      approvalStatus: 'surveillance_pending' as const,
      reviewedBy: 'reviewer@example.com',
      reviewedAt: '2026-01-02T11:00:00.000Z',
      updatedAt: '2026-01-02T11:00:00.000Z',
    };
    mockData.users = [
      { id: actorId, name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
      { id: 'reviewer', name: 'Reviewer', email: 'reviewer@example.com', role: 'super_admin' },
    ];
    mockData.cctvDetails = [
      {
        ...before,
        id: 'cctv-detail-v1',
        approvalStatus: 'approved',
        cameraCount: 20,
        revision: 1,
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
      },
      after,
    ];
    mockData.auditLogs = [{
      id: 'audit-v2',
      userId: actorId,
      userEmail: 'admin@example.com',
      action: 'UPDATE',
      entityType: 'TCCenterCCTVDetail',
      entityId: after.id,
      beforeJson: JSON.stringify(before),
      afterJson: JSON.stringify(after),
      timestamp: '2026-01-02T11:00:00.000Z',
    }];
    mockAuthContext.currentUser = {
      id: 'custom-user',
      name: 'Custom User',
      email: 'user@example.com',
      role: 'custom',
    };
    allowedPermissions = ['module:hdd-pendrive', 'hdd:cctv-details:view'];
    const path = '/hdd-pendrive-requirement/cctv-details';
    const page = renderPage(path);

    expect(screen.queryByRole('button', { name: 'History (2)' })).not.toBeInTheDocument();

    allowedPermissions.push('hdd:history:view');
    page.rerender(pageElement(path));

    fireEvent.click(screen.getByRole('button', { name: 'History (2)' }));

    expect(screen.getByRole('heading', { name: 'CCTV Details history · TC-1001' })).toBeInTheDocument();
    expect(screen.getAllByText(/Admin \(admin@example\.com\)/)).toHaveLength(4);
    expect(screen.queryByText(new RegExp(actorId))).not.toBeInTheDocument();
    expect(screen.getByText((_, element) =>
      element?.tagName === 'P' &&
      element.textContent?.includes('Initial approver login ID: reviewer@example.com') === true
    )).toBeInTheDocument();
    expect(screen.getByText('Change tracking')).toBeInTheDocument();
    expect(screen.getByText('Changes from Version 1')).toBeInTheDocument();
    expect(screen.getByText((_, element) =>
      element?.tagName === 'LI' && element.textContent?.includes('Camera count')
    )).toHaveTextContent('Before: 20→After: 24');
    expect(screen.getByText((_, element) =>
      element?.tagName === 'LI' && element.textContent?.includes('Approval status:')
    )).toHaveTextContent('Pending Ops./Admin Approval → Pending Surveillance Team Approval');
  });

  it('shows consolidated Master Data for approved latest revisions and filters every column', () => {
    mockData.tcCenters.push({
      id: 'tc-center-master-pending',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: 'TC-2002',
      tcType: 'TiDZ',
      tcName: 'Pending Center',
      tcStatus: 'Active',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    mockData.cctvDetails.push(
      {
        id: 'cctv-detail-approved',
        tcCode: 'TC-1001',
        nodes: 2,
        cctvSetupType: 'Center set up',
        cameraCount: 24,
        recordingHours: 1,
        footageSizeGb: 0.08203125,
        approvalStatus: 'approved',
        recordings: [
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
        ],
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
      {
        id: 'cctv-detail-pending',
        tcCode: 'TC-2002',
        nodes: 1,
        cctvSetupType: 'Vendor',
        cameraCount: 8,
        recordingHours: 1,
        footageSizeGb: 0.015625,
        approvalStatus: 'pending',
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-02',
        updatedAt: '2026-01-02',
      }
    );
    renderPage('/hdd-pendrive-requirement/master-data');
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));

    const filterValues = {
      Zone: 'North 1',
      State: 'Delhi',
      City: 'New Delhi',
      'TC Code': 'TC-1001',
      'TC Type': 'iDZ',
      'TC Name': 'Old Center Name',
      'No. of Nodes': '2',
      '# Camera Count': '24',
      'Per Hr footage Size(GB)': '0.09',
    };
    Object.entries(filterValues).forEach(([label, value]) => {
      const filter = label === 'TC Code'
        ? screen.getByRole('textbox', { name: `Filter ${label}` })
        : screen.getByRole('combobox', { name: `Filter ${label}` });
      fireEvent.change(filter, { target: { value } });
    });

    expect(screen.getByRole('heading', { name: 'Master Data' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Per Hr footage Size(GB)' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'CCTV Setup Type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Footage Size (GB)' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Filter TC Code' })).toHaveValue('1001');
    expect(screen.getByRole('cell', { name: 'Old Center Name' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Pending Center' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excel (1)' })).toBeInTheDocument();
  });

  it('keeps the latest approved data in Master Data while a new revision is pending', () => {
    mockData.tcCenters[0].cctvEditEnabled = true;
    mockData.cctvDetails = [
      {
        id: 'cctv-detail-approved',
        tcCode: 'TC-1001',
        nodes: 2,
        cctvSetupType: 'Venue',
        cameraCount: 24,
        recordingHours: 1,
        footageSizeGb: 1,
        approvalStatus: 'approved',
        surveillanceReviewedAt: '2026-01-02T00:00:00.000Z',
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
      {
        id: 'cctv-detail-pending',
        tcCode: 'TC-1001',
        nodes: 3,
        cctvSetupType: 'Venue',
        cameraCount: 24,
        recordingHours: 1,
        footageSizeGb: 2,
        approvalStatus: 'pending',
        revision: 2,
        createdBy: 'admin',
        createdAt: '2026-01-02',
        updatedAt: '2026-01-02',
      },
    ];

    renderPage('/hdd-pendrive-requirement/master-data');

    expect(screen.getByRole('cell', { name: 'Old Center Name' })).toBeInTheDocument();
  });

  it('filters CCTV Details by every column, including manually entered TC Code', () => {
    mockData.cctvDetails.push({
      id: 'cctv-detail-1',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'pending',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    mockData.tcCenters.push({
      id: 'tc-center-filter-target',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: 'TC-2002',
      tcType: 'TiDZ',
      tcName: 'South Center',
      tcStatus: 'Active',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    mockData.cctvDetails.push({
      id: 'cctv-detail-2',
      tcCode: 'TC-2002',
      nodes: 1,
      cctvSetupType: 'Vendor',
      cameraCount: 8,
      recordingHours: 1,
      footageSizeGb: 0.015625,
      approvalStatus: 'pending',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    renderPage('/hdd-pendrive-requirement/cctv-details');

    const filterToggle = screen.getByRole('button', { name: 'Filter' });
    expect(filterToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument();
    fireEvent.click(filterToggle);
    expect(filterToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument();

    const filterValues = {
      Zone: 'North 1',
      State: 'Delhi',
      City: 'New Delhi',
      'TC Code': 'TC-1001',
      'TC Type': 'iDZ',
      'TC Name': 'Old Center Name',
      'No. of Nodes': '2',
      'CCTV Setup Type': 'Venue',
      '# Camera Count': '24',
      'Footage Size (GB)': '0.08203125',
      'Footage Size Per Camera Per Hr (MB)': '4',
    };
    Object.entries(filterValues).forEach(([label, value]) => {
      const filter = label === 'TC Code'
        ? screen.getByRole('textbox', { name: `Filter ${label}` })
        : screen.getByRole('combobox', { name: `Filter ${label}` });
      fireEvent.change(filter, { target: { value } });
    });

    expect(screen.getByRole('textbox', { name: 'Filter TC Code' })).toHaveValue('1001');
    expect(screen.getByRole('cell', { name: 'Old Center Name' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'South Center' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excel (1)' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument();
    expect(filterToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(filterToggle);
    expect(screen.getByRole('textbox', { name: 'Filter TC Code' })).toHaveValue('1001');
    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
    expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument();
  });

  it('shows ten CCTV Details per page and paginates the remaining records', () => {
    mockData.tcCenters.push(...Array.from({ length: 10 }, (_, index) => ({
      id: `tc-center-page-${index}`,
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: `TC-${2000 + index}`,
      tcType: 'TiDZ',
      tcName: `Pagination Center ${index + 1}`,
      tcStatus: 'Active' as const,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    })));
    renderPage('/hdd-pendrive-requirement/cctv-details');

    expect(screen.getByText('Showing 1–10 of 11')).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Pagination Center 10' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(screen.getByRole('cell', { name: 'Pagination Center 10' })).toBeInTheDocument();
    expect(screen.getByText('Showing 11–11 of 11')).toBeInTheDocument();
  });

  it('imports CCTV Details as a draft for an active TC Code', async () => {
    vi.mocked(parseTCCenterCCTVFile).mockResolvedValue([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'idz',
      tcName: 'Old Center Name',
      nodes: '2',
      cctvSetupType: 'venue',
      cameraCount: '24',
      screenshot1RecordingHours: '1',
      screenshot1FootageSizeGb: '0.08203125',
      screenshot2RecordingHours: '1',
      screenshot2FootageSizeGb: '0.08203125',
      screenshot3RecordingHours: '1',
      screenshot3FootageSizeGb: '0.08203125',
    }]);
    const file = new File(['data'], 'cctv-details.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/cctv-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('NEW')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Standard' })).toHaveAttribute('target', '_blank');
    confirmCCTVStandard();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Import' }));

    expect(updatedData?.cctvDetails).toMatchObject([{
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Center set up',
      cameraCount: 24,
      configuredAsPerStandard: true,
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
      footageSizeGb: 0.08203125,
      approvalStatus: 'draft',
    }]);
  });

  it('imports returned CCTV Details as drafts and keeps prior review metadata on history', async () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-1',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'returned',
      approvalRemarks: 'Update the camera count',
      reviewedBy: 'reviewer',
      reviewedAt: '2026-01-02T00:00:00.000Z',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-02',
    }];
    vi.mocked(parseTCCenterCCTVFile).mockResolvedValue([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'iDZ',
      tcName: 'Old Center Name',
      nodes: '3',
      cctvSetupType: 'Venue',
      cameraCount: '28',
      screenshot1RecordingHours: '1',
      screenshot1FootageSizeGb: '0.109375',
      screenshot2RecordingHours: '1',
      screenshot2FootageSizeGb: '0.109375',
      screenshot3RecordingHours: '1',
      screenshot3FootageSizeGb: '0.109375',
      resubmissionRemarks: 'Updated the camera count.',
    }]);
    const file = new File(['data'], 'cctv-details.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/cctv-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });
    expect(await screen.findByText('UPDATE')).toBeInTheDocument();
    confirmCCTVStandard();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Import' }));

    expect(updatedData?.cctvDetails[0]).toMatchObject({
      id: 'cctv-detail-1',
      approvalStatus: 'returned',
      approvalRemarks: 'Update the camera count',
    });
    expect(updatedData?.cctvDetails[1]).toMatchObject({
      approvalStatus: 'draft',
      revision: 2,
      previousRevisionId: 'cctv-detail-1',
      submissionRemarks: 'Updated the camera count.',
      nodes: 3,
      cameraCount: 28,
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.109375 },
        { recordingHours: 1, footageSizeGb: 0.109375 },
        { recordingHours: 1, footageSizeGb: 0.109375 },
      ],
      footageSizeGb: 0.109375,
    });
    expect(updatedData?.cctvDetails[1].approvalStatus).toBe('draft');
  });

  it('requires remarks when editing a sent-back record and preserves its prior revision', () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-returned',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'returned',
      approvalRemarks: 'Correct the camera count',
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/cctv-details');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: 'Max Footage Size Per Camera Per Hr (MB)' }))
      .toHaveValue('4');
    expect(screen.getByRole('textbox', { name: 'Max Footage Size Per Camera Per Hr (MB)' }))
      .toHaveAttribute('readonly');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'No. of Nodes' }), { target: { value: '3' } });
    confirmCCTVStandard();
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));
    expect(screen.getByText('Resubmission remarks are required for sent-back CCTV Details.')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Resubmission remarks' }), {
      target: { value: 'Updated the node count.' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 2 Hrs of Recording' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 2 Footage Size (GB)' }), { target: { value: '0.08203125' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 3 Hrs of Recording' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 3 Footage Size (GB)' }), { target: { value: '0.08203125' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));

    expect(updatedData?.cctvDetails).toHaveLength(2);
    expect(updatedData?.cctvDetails[0].approvalStatus).toBe('returned');
    expect(updatedData?.cctvDetails[1]).toMatchObject({
      approvalStatus: 'draft',
      revision: 2,
      submissionRemarks: 'Updated the node count.',
      nodes: 3,
      footageSizeGb: 0.08203125,
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
    });
  });

  it.each(['approved', 'pending', 'surveillance_pending'] as const)(
    'locks %s CCTV edits unless an administrator previously enabled the one-time edit',
    approvalStatus => {
      mockData.tcCenters[0].cctvEditEnabled = true;
      mockData.cctvDetails = [{
        id: 'cctv-detail-approved',
        tcCode: 'TC-1001',
        nodes: 2,
        cctvSetupType: 'Venue',
        cameraCount: 24,
        recordingHours: 1,
        footageSizeGb: 0.08203125,
        approvalStatus,
        recordings: [
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
        ],
        revision: 1,
        createdBy: 'admin',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      }];
      renderPage('/hdd-pendrive-requirement/cctv-details');

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.change(screen.getByRole('spinbutton', { name: 'No. of Nodes' }), { target: { value: '3' } });
      confirmCCTVStandard();
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 2 Hrs of Recording' }), { target: { value: '1' } });
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 2 Footage Size (GB)' }), { target: { value: '0.08203125' } });
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 3 Hrs of Recording' }), { target: { value: '1' } });
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 3 Footage Size (GB)' }), { target: { value: '0.08203125' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));

      expect(updatedData?.cctvDetails[0].approvalStatus).toBe(approvalStatus);
      expect(updatedData?.cctvDetails[1]).toMatchObject({
        approvalStatus: 'draft',
        revision: 2,
        previousRevisionId: 'cctv-detail-approved',
        nodes: 3,
        footageSizeGb: 0.08203125,
        recordings: [
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
          { recordingHours: 1, footageSizeGb: 0.08203125 },
        ],
      });
      expect(updatedData?.tcCenters[0].cctvEditEnabled).toBe(false);
    }
  );

  it.each([
    {
      decision: 'approved' as const,
      buttonName: 'Approve CCTV edit',
      expectedEnabled: true,
      expectedDecision: 'approved',
    },
    {
      decision: 'rejected' as const,
      buttonName: 'Reject CCTV edit',
      expectedEnabled: false,
      expectedDecision: 'rejected',
    },
  ])('requires remarks and $decision a pending CCTV edit request', ({
    buttonName,
    expectedEnabled,
    expectedDecision,
  }) => {
    mockData.tcCenters[0].cctvEditRequested = true;
    mockData.tcCenters[0].cctvEditRequestRemarks = 'Camera count must be corrected.';
    mockData.tcCenters[0].cctvEditRequestedBy = 'requester';
    mockData.tcCenters[0].cctvEditRequestedByEmail = 'requester@example.com';
    mockData.tcCenters[0].cctvEditRequestedAt = '2026-01-02T10:00:00.000Z';
    mockData.cctvDetails = [{
      id: 'cctv-detail-approved',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      footageSizeGb: 0.08203125,
      approvalStatus: 'approved',
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.click(screen.getByRole('button', { name: 'Enable CCTV edit' }));
    fireEvent.click(screen.getByRole('button', { name: buttonName }));

    expect(screen.getByText(
      expectedDecision === 'approved'
        ? 'Remarks are required when approving CCTV edit access.'
        : 'Remarks are required when rejecting CCTV edit access.'
    )).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Admin remarks' }), {
      target: { value: expectedDecision === 'approved'
        ? 'Approved for a one-time correction.'
        : 'Request rejected because the evidence is not sufficient.' },
    });
    fireEvent.click(screen.getByRole('button', { name: buttonName }));

    expect(updatedData?.tcCenters[0]).toMatchObject({
      cctvEditEnabled: expectedEnabled,
      cctvEditRequested: false,
      cctvEditRequestDecision: expectedDecision,
      cctvEditDecisionRemarks: expectedDecision === 'approved'
        ? 'Approved for a one-time correction.'
        : 'Request rejected because the evidence is not sufficient.',
      cctvEditDecidedBy: 'admin',
      cctvEditRequestHistory: [{
        requestedBy: 'requester',
        requestedByEmail: 'requester@example.com',
        requestedAt: '2026-01-02T10:00:00.000Z',
        requestRemarks: 'Camera count must be corrected.',
        decision: expectedDecision,
        decisionRemarks: expectedDecision === 'approved'
          ? 'Approved for a one-time correction.'
          : 'Request rejected because the evidence is not sufficient.',
        decidedBy: 'admin',
        decidedByEmail: 'admin@example.com',
      }],
    });
  });

  it('shows requester and admin login details in CCTV edit request history', () => {
    mockAuthContext.currentUser = {
      id: 'custom-user',
      name: 'Custom User',
      email: 'user@example.com',
      role: 'custom',
    };
    allowedPermissions = ['module:hdd-pendrive', 'hdd:tc-centers:view', 'hdd:history:view'];
    mockData.users = [
      { id: 'requester', name: 'Requester', email: 'requester@example.com', role: 'user' },
      { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
    ];
    mockData.tcCenters[0].cctvEditRequestHistory = [{
      requestedBy: 'requester',
      requestedByEmail: 'requester@example.com',
      requestedAt: '2026-01-02T10:00:00.000Z',
      requestRemarks: 'Camera count must be corrected.',
      decision: 'approved',
      decisionRemarks: 'Approved for a one-time correction.',
      decidedBy: 'admin',
      decidedByEmail: 'admin@example.com',
      decidedAt: '2026-01-02T11:00:00.000Z',
    }];
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.click(screen.getByRole('button', { name: 'CCTV edit history (1)' }));

    expect(screen.getByRole('heading', { name: 'CCTV edit request history · TC-1001' })).toBeInTheDocument();
    expect(screen.getByText(/Requester \(requester@example\.com\)/)).toBeInTheDocument();
    expect(screen.getByText(/Admin \(admin@example\.com\)/)).toBeInTheDocument();
    expect(screen.getByText('Camera count must be corrected.')).toBeInTheDocument();
    expect(screen.getByText('Approved for a one-time correction.')).toBeInTheDocument();
  });

  it('requires a change request before editing CCTV details already sent for approval', () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-pending',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      footageSizeGb: 0.08203125,
      approvalStatus: 'pending',
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/cctv-details');

    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Update CCTV details' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Remarks for Admin' }), {
      target: { value: 'Camera count must be corrected.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Update Request' }));

    expect(updatedData?.tcCenters[0]).toMatchObject({
      cctvEditRequested: true,
      cctvEditRequestRemarks: 'Camera count must be corrected.',
    });
  });

  it('requires remarks before requesting an approved CCTV details update', () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-approved',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 0.08203125,
      approvalStatus: 'approved',
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/cctv-details');

    fireEvent.click(screen.getByRole('button', { name: 'Update CCTV details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit Update Request' }));

    expect(screen.getByText('Valid remarks for Admin are required to request CCTV details changes.')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Remarks for Admin' }), {
      target: { value: 'Camera count must be corrected.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Update Request' }));

    expect(updatedData?.tcCenters[0]).toMatchObject({
      cctvEditRequested: true,
      cctvEditRequestRemarks: 'Camera count must be corrected.',
      cctvEditRequestedBy: 'admin',
    });
  });

  it.each(['approved', 'pending', 'surveillance_pending'] as const)(
    'highlights the Enable CCTV edit action for a %s update request',
    approvalStatus => {
    mockData.tcCenters[0].cctvEditRequested = true;
    mockData.tcCenters[0].cctvEditRequestRemarks = 'Camera count must be corrected.';
    mockData.cctvDetails = [{
      id: 'cctv-detail-approved',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Venue',
      cameraCount: 24,
      footageSizeGb: 0.08203125,
      approvalStatus,
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    expect(screen.getByRole('button', { name: 'Enable CCTV edit' })).toHaveClass('animate-pulse');
    }
  );

  it('notifies the requester on login when an admin enables CCTV editing', async () => {
    mockData.tcCenters[0].cctvEditEnabled = true;
    mockData.tcCenters[0].cctvEditEnabledAt = '2026-01-03T00:00:00.000Z';
    mockData.tcCenters[0].cctvEditRequestedBy = 'admin';
    sessionStorage.clear();

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<Layout><div>Workspace</div></Layout>} />
            <Route path="/hdd-pendrive-requirement/cctv-details" element={<div>Pending CCTV details</div>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    const notification = await screen.findByRole('button', {
      name:
      'CCTV editing has been enabled for TC Center TC-1001. You can now update the CCTV details.'
    });
    expect(screen.getByRole('dialog', { name: /Pending activity notifications/ })).toBeInTheDocument();
    fireEvent.click(notification);
    expect(screen.getByText('Pending CCTV details')).toBeInTheDocument();
  });

  it('clears all login notifications from the popup at once', async () => {
    mockData.tcCenters[0].cctvEditEnabled = true;
    mockData.tcCenters[0].cctvEditEnabledAt = '2026-01-03T00:00:00.000Z';
    mockData.tcCenters[0].cctvEditRequestedBy = 'admin';
    mockData.installations.push({
      id: 'installation-pending-work',
      requirementId: 'requirement-1',
      installationType: 'Full Vendor',
      vendorId: 'vendor-1',
      cameraCount: 24,
      proxyProvided: false,
      internetProvided: false,
      storageProvided: false,
      localVendorCost: 100,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedBy: 'admin',
      updatedAt: '2026-01-02',
      approvalStatus: 'approved',
    });
    sessionStorage.clear();

    render(
      <ThemeProvider>
        <MemoryRouter>
          <Layout><div>Workspace</div></Layout>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(await screen.findByRole('dialog', { name: /Pending activity notifications/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));

    expect(screen.queryByRole('dialog', { name: /Pending activity notifications/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {
      name: 'CCTV editing has been enabled for TC Center TC-1001. You can now update the CCTV details.',
    })).not.toBeInTheDocument();
  });

  it('shows a pending work notification and navigates to the work page', async () => {
    allowedPermissions.push('module:temp-cctv', 'page:records', 'page:notifications');
    mockData.installations.push({
      id: 'installation-pending-work',
      requirementId: 'requirement-1',
      installationType: 'Full Vendor',
      vendorId: 'vendor-1',
      cameraCount: 24,
      proxyProvided: false,
      internetProvided: false,
      storageProvided: false,
      localVendorCost: 100,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedBy: 'admin',
      updatedAt: '2026-01-02',
      approvalStatus: 'approved',
    });
    sessionStorage.clear();

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<Layout><div>Workspace</div></Layout>} />
            <Route path="/workorders" element={<div>Pending work</div>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(await screen.findByRole('link', { name: /Notifications 1/ })).toBeInTheDocument();
    const notification = await screen.findByRole('button', {
      name: 'An approved installation has a work order pending.',
    });
    fireEvent.click(notification);
    expect(screen.getByText('Pending work')).toBeInTheDocument();
  });

  it('sends CCTV Details for approval only after three screenshots are attached', async () => {
    renderPage('/hdd-pendrive-requirement/cctv-details');
    fireEvent.click(screen.getByRole('button', { name: 'Add Details' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'No. of Nodes' }), { target: { value: '2' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'CCTV Setup Type' }), { target: { value: 'Center set up' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: '# Camera Count' }), { target: { value: '24' } });
    ['1', '2', '3'].forEach(async (number, index) => {
      fireEvent.change(screen.getByRole('spinbutton', { name: `Screenshot ${number} Hrs of Recording` }), {
        target: { value: '1' },
      });
      fireEvent.change(screen.getByRole('spinbutton', { name: `Screenshot ${number} Footage Size (GB)` }), {
        target: { value: String((index + 1) * 0.08203125) },
      });
      const screenshotInput = document.querySelector<HTMLInputElement>(`input[aria-label="Upload screenshot ${number}"]`);
      fireEvent.change(screenshotInput!, {
        target: { files: [new File([number], `${number}.jpg`, { type: 'image/jpeg' })] },
      });
      await waitFor(() => expect(screen.getByRole('textbox', { name: `Screenshot ${number} Exam Name` })).toBeInTheDocument());
      fireEvent.change(screen.getByRole('textbox', { name: `Screenshot ${number} Exam Name` }), {
        target: { value: `Exam ${number}` },
      });
      fireEvent.change(screen.getByLabelText(`Screenshot ${number} Exam Date`), {
        target: { value: '2026-12-04' },
      });
    });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Send for Approval' })).toBeDisabled());
    expect(screen.getByRole('link', { name: 'Standard' })).toHaveAttribute('target', '_blank');
    confirmCCTVStandard();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send for Approval' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Send for Approval' }));

    expect(updatedData?.cctvDetails[0]).toMatchObject({
      approvalStatus: 'pending',
      configuredAsPerStandard: true,
      footageSizeGb: 0.24609375,
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125, screenshot: { name: '1.jpg' } },
        { recordingHours: 1, footageSizeGb: 0.1640625, screenshot: { name: '2.jpg' } },
        { recordingHours: 1, footageSizeGb: 0.24609375, screenshot: { name: '3.jpg' } },
      ],
    });
  });

  it('sends an existing draft for approval when screenshots are added without changing recording values', async () => {
    mockData.cctvDetails = [{
      id: 'cctv-detail-draft',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'Center set up',
      cameraCount: 24,
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
        { recordingHours: 1, footageSizeGb: 0.08203125 },
      ],
      footageSizeGb: 0.08203125,
      approvalStatus: 'draft',
      revision: 1,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];
    renderPage('/hdd-pendrive-requirement/cctv-details');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    confirmCCTVStandard();
    for (const number of ['1', '2', '3']) {
      const screenshotInput = document.querySelector<HTMLInputElement>(`input[aria-label="Upload screenshot ${number}"]`);
      fireEvent.change(screenshotInput!, {
        target: { files: [new File([number], `${number}.jpg`, { type: 'image/jpeg' })] },
      });
      await waitFor(() => expect(screen.getByRole('textbox', { name: `Screenshot ${number} Exam Name` })).toBeInTheDocument());
      fireEvent.change(screen.getByRole('textbox', { name: `Screenshot ${number} Exam Name` }), {
        target: { value: `Exam ${number}` },
      });
      fireEvent.change(screen.getByLabelText(`Screenshot ${number} Exam Date`), {
        target: { value: '2026-12-04' },
      });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Send for Approval' }));

    expect(updatedData?.cctvDetails[1]).toMatchObject({
      approvalStatus: 'pending',
      recordings: [
        { recordingHours: 1, footageSizeGb: 0.08203125, screenshot: { name: '1.jpg' } },
        { recordingHours: 1, footageSizeGb: 0.08203125, screenshot: { name: '2.jpg' } },
        { recordingHours: 1, footageSizeGb: 0.08203125, screenshot: { name: '3.jpg' } },
      ],
    });
  });

  it('shows the configuration standard parameters in a standalone page', () => {
    renderPage('/camera-configuration-standard');

    expect(screen.getByRole('heading', { name: 'CCTV Configuration Standard' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Main Stream (Recording)' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Sub Stream (iCamera Live Streaming)' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Resolution 1280 × 720 \(720P\) 640 × 360 \(360P\)/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /H\.265\+ ON —/ })).toBeInTheDocument();
  });

  it('allows a role with the TC Center view permission to open TC Center Details', () => {
    allowedPermissions = [
      'module:hdd-pendrive',
      'hdd:tc-centers:view',
      'hdd:cctv-details:view',
      'hdd:cctv-details:edit',
    ];
    vi.mocked(useAuth).mockReturnValue({
      ...mockData,
      currentUser: { id: 'user', name: 'User', email: 'user@example.com', role: 'user' },
      data: mockData,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: false,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData: vi.fn(),
      addAuditLog: vi.fn(),
      can: permission => allowedPermissions.includes(permission),
      reloadFromGitHub: async () => undefined,
    });
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    expect(screen.getByRole('heading', { name: 'TC Center details' })).toBeInTheDocument();
  });

  it('rejects CCTV uploads for inactive TC Codes', async () => {
    mockData.tcCenters.push({
      id: 'tc-center-inactive',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Mysuru',
      tcCode: 'TC-3003',
      tcType: 'iDZ',
      tcName: 'Inactive Center',
      tcStatus: 'Inactive',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    vi.mocked(parseTCCenterCCTVFile).mockResolvedValue([{
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Mysuru',
      tcCode: 'TC-3003',
      tcType: 'iDZ',
      tcName: 'Inactive Center',
      nodes: '1',
      cctvSetupType: 'Venue',
      cameraCount: '8',
      screenshot1RecordingHours: '1',
      screenshot1FootageSizeGb: '0.015625',
      screenshot2RecordingHours: '1',
      screenshot2FootageSizeGb: '0.015625',
      screenshot3RecordingHours: '1',
      screenshot3FootageSizeGb: '0.015625',
    }]);
    const file = new File(['data'], 'cctv-details.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/cctv-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('TC Code is not an active TC Center')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();
  });

  it('updates existing TC Codes and adds new centers from a bulk upload', async () => {
    const file = new File(['data'], 'tc-centers.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/tc-center-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('UPDATE')).toBeInTheDocument();
    expect(screen.getByText('NEW')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Import' }));

    expect(updatedData?.tcCenters).toHaveLength(2);
    expect(updatedData?.tcCenters[0]).toMatchObject({
      id: 'tc-center-existing',
      tcCode: 'tc-1001',
      tcType: 'LISP',
      tcName: 'Updated Center Name',
      tcStatus: 'Inactive',
      createdAt: '2026-01-01',
    });
    expect(updatedData?.tcCenters[1]).toMatchObject({
      zone: 'South 1',
      tcCode: 'TC-2002',
      tcType: 'LTL',
      tcName: 'New Center',
      tcStatus: 'Not in Use',
      createdBy: 'admin',
    });
  });

  it('rejects TC Status values outside the supported options', async () => {
    vi.mocked(parseTCCenterFile).mockResolvedValue([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-3003',
      tcType: 'iDZ',
      tcName: 'Center With Invalid Status',
      tcStatus: 'Paused',
    }]);
    const file = new File(['data'], 'tc-centers.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/tc-center-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('TC Status must be Active, Inactive, Not in Use')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();
  });

  it('rejects TC Type values outside the standardized options in Excel imports', async () => {
    vi.mocked(parseTCCenterFile).mockResolvedValue([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-3003',
      tcType: 'College',
      tcName: 'Center With Invalid Type',
      tcStatus: 'Active',
    }]);
    const file = new File(['data'], 'tc-centers.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/tc-center-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('TC Type must be Data, iDZ, TiDZ, LISP, LTL')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();
  });

  it('rejects unsupported CCTV Setup Type values in Excel imports', async () => {
    vi.mocked(parseTCCenterCCTVFile).mockResolvedValue([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'iDZ',
      tcName: 'Old Center Name',
      nodes: '2',
      cctvSetupType: 'IP CCTV',
      cameraCount: '24',
      screenshot1RecordingHours: '1',
      screenshot1FootageSizeGb: '0.08203125',
      screenshot2RecordingHours: '1',
      screenshot2FootageSizeGb: '0.08203125',
      screenshot3RecordingHours: '1',
      screenshot3FootageSizeGb: '0.08203125',
    }]);
    const file = new File(['data'], 'cctv-details.xlsx');
    const { container } = renderPage('/hdd-pendrive-requirement/cctv-details');
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');

    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findByText('CCTV Setup Type must be Center set up or Temp. Set up')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();
  });
});
