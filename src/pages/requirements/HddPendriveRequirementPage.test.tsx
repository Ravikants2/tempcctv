import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getInitialData } from '../../utils/storage';
import { parseTCCenterFile } from '../../utils/excel';
import HddPendriveRequirementPage from './HddPendriveRequirementPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../utils/excel', async importOriginal => {
  const actual = await importOriginal<typeof import('../../utils/excel')>();
  return { ...actual, parseTCCenterFile: vi.fn() };
});

describe('HddPendriveRequirementPage', () => {
  let mockData: AppData;
  let updatedData: AppData | undefined;

  beforeEach(() => {
    mockData = {
      ...getInitialData(),
      tcCenters: [{
        id: 'tc-center-existing',
        zone: 'North 1',
        state: 'Delhi',
        city: 'New Delhi',
        tcCode: 'TC-1001',
        tcType: 'College',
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
        tcType: 'University',
        tcName: 'Updated Center Name',
        tcStatus: 'Inactive',
      },
      {
        zone: 'South 1',
        state: 'Karnataka',
        city: 'Bengaluru',
        tcCode: 'TC-2002',
        tcType: 'School',
        tcName: 'New Center',
        tcStatus: 'Not in Use',
      },
    ]);
    vi.mocked(useAuth).mockReturnValue({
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
      can: permission => permission === 'upload_requirements',
      reloadFromGitHub: async () => undefined,
    });
  });

  const renderPage = (path: string) => render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/hdd-pendrive-requirement/*" element={<HddPendriveRequirementPage />} />
      </Routes>
    </MemoryRouter>
  );

  it('opens the first section when navigating to the parent tab', () => {
    renderPage('/hdd-pendrive-requirement');

    expect(screen.getByRole('heading', { name: 'TC Center details' })).toBeInTheDocument();
  });

  it('shows the section selected by its sub-tab route', () => {
    renderPage('/hdd-pendrive-requirement/cctv-details');

    expect(screen.getByRole('heading', { name: 'CCTV Details' })).toBeInTheDocument();
  });

  it('filters TC Centers by zone, state, city, TC Type, and TC Status', () => {
    mockData.tcCenters.push({
      id: 'tc-center-filter-target',
      zone: 'South 1',
      state: 'Karnataka',
      city: 'Bengaluru',
      tcCode: 'TC-2002',
      tcType: 'School',
      tcName: 'South Center',
      tcStatus: 'Inactive',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    renderPage('/hdd-pendrive-requirement/tc-center-details');

    fireEvent.change(screen.getByRole('combobox', { name: 'Zone' }), { target: { value: 'South 1' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'State' }), { target: { value: 'Karnataka' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'City' }), { target: { value: 'Bengaluru' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'TC Type' }), { target: { value: 'School' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'TC Status' }), { target: { value: 'Inactive' } });

    expect(screen.getByText('South Center')).toBeInTheDocument();
    expect(screen.queryByText('Old Center Name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excel (1)' })).toBeInTheDocument();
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
      tcType: 'University',
      tcName: 'Updated Center Name',
      tcStatus: 'Inactive',
      createdAt: '2026-01-01',
    });
    expect(updatedData?.tcCenters[1]).toMatchObject({
      zone: 'South 1',
      tcCode: 'TC-2002',
      tcType: 'School',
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
      tcType: 'College',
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
});
