import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData, InstallationRecord, RequirementMaster } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getInitialData } from '../../utils/storage';
import RecordsPage from './RecordsPage';
import ConfigurableParametersPage from '../configuration/ConfigurableParametersPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

describe('Installation Records and configurable parameters', () => {
  let data: AppData;
  let savedData: AppData | undefined;
  const updateData = vi.fn((updater: (previous: AppData) => AppData) => {
    savedData = updater(data);
  });

  beforeEach(() => {
    data = getInitialData();
    savedData = undefined;
    updateData.mockClear();
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
      data,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: true,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData,
      addAuditLog: vi.fn(),
      can: () => true,
      reloadFromGitHub: async () => undefined,
    });
  });

  it('lets an admin configure mandatory bulk fields from Configurable Parameters', () => {
    render(<MemoryRouter><ConfigurableParametersPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Configurable Parameters' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vendor Name')).toBeChecked();
    expect(screen.getByLabelText('Local Vendor Cost (₹, Excl. Tax)')).toBeChecked();
    expect(screen.getByLabelText('Exam Date')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('Local Vendor Cost (₹, Excl. Tax)'));
    fireEvent.click(screen.getByLabelText('Exam Date'));
    fireEvent.click(screen.getByRole('button', { name: 'Save mandatory fields' }));

    expect(savedData?.recordMandatoryFields).toEqual(['vendorName', 'examDate']);
  });

  it('lets an admin configure approval alert criteria from Configurable Parameters', () => {
    render(<MemoryRouter><ConfigurableParametersPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Approval Alert Criteria' })).toBeInTheDocument();
    expect(screen.getByLabelText('Alert quote providers before an exam (days)')).toHaveValue(7);
    expect(screen.getByLabelText('Alert approvers before an exam (days)')).toHaveValue(7);

    fireEvent.change(screen.getByLabelText('Alert quote providers before an exam (days)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save criteria' }));

    expect(savedData?.approvalAlertCriteria).toEqual({
      approvalDaysBeforeExam: 7,
      quotationDaysBeforeExam: 10,
    });
  });

  it('rejects invalid approval alert windows from Configurable Parameters', () => {
    render(<MemoryRouter><ConfigurableParametersPage /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Alert approvers before an exam (days)'), { target: { value: '366' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save criteria' }));

    expect(savedData).toBeUndefined();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter whole numbers from 1 to 365 days for both alert windows.');
  });

  it('does not show approved installations in the records table', () => {
    const requirement = (tcCode: string): RequirementMaster => ({
      id: `requirement-${tcCode}`,
      zone: 'East 1',
      state: 'State',
      city: 'City',
      tcCode,
      tcName: `TC ${tcCode}`,
      clientName: 'Client',
      examName: 'Exam',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    });
    const installation = (id: string, requirementId: string, approvalStatus: InstallationRecord['approvalStatus']): InstallationRecord => ({
      id,
      requirementId,
      installationType: 'Full Vendor',
      vendorId: 'vendor-1',
      cameraCount: 4,
      proxyProvided: true,
      internetProvided: true,
      storageProvided: false,
      localVendorCost: 10000,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedBy: 'admin',
      updatedAt: '2026-01-01',
      approvalStatus,
    });
    data.requirements = [requirement('TC-PENDING'), requirement('TC-APPROVED')];
    data.installations = [
      installation('pending', 'requirement-TC-PENDING', 'pending'),
      installation('approved', 'requirement-TC-APPROVED', 'approved'),
    ];

    render(<MemoryRouter><RecordsPage /></MemoryRouter>);

    expect(screen.queryByRole('tab', { name: 'Configuration parameter' })).not.toBeInTheDocument();
    expect(screen.getByText('TC-PENDING')).toBeInTheDocument();
    expect(screen.queryByText('TC-APPROVED')).not.toBeInTheDocument();
  });
});
