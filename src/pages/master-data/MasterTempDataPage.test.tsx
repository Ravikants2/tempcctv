import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData, InstallationRecord, RequirementMaster } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getInitialData } from '../../utils/storage';
import MasterTempDataPage from './MasterTempDataPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

describe('MasterTempDataPage', () => {
  let data: AppData;

  beforeEach(() => {
    data = getInitialData();
    const requirement = (tcCode: string): RequirementMaster => ({
      id: `requirement-${tcCode}`,
      zone: 'East 1',
      state: 'State',
      city: 'City',
      tcCode,
      tcName: `TC ${tcCode}`,
      clientName: 'Client',
      examName: 'Exam',
      createdBy: 'user-1',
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
      createdBy: 'user-1',
      createdAt: '2026-01-01',
      updatedBy: 'user-1',
      updatedAt: '2026-01-01',
      approvalStatus,
    });
    data.requirements = [requirement('TC-APPROVED'), requirement('TC-PENDING')];
    data.installations = [
      installation('approved', 'requirement-TC-APPROVED', 'approved'),
      installation('pending', 'requirement-TC-PENDING', 'pending'),
    ];
    data.examDates = [{
      id: 'date-1',
      installationRecordId: 'approved',
      examDate: '2026-01-10',
      scheduledCandidates: 100,
    }];
    data.approvalEvents = [{
      id: 'event-1',
      installationRecordId: 'approved',
      stage: 'enablement_head',
      action: 'approved',
      userId: 'user-1',
      remarks: 'Approved with remarks',
      quoteRevisionId: 'revision-1',
      createdAt: '2026-01-01T00:00:00.000Z',
    }];
    data.installations[0].remarks = 'Quote remarks';
    data.users = [{
      id: 'user-1',
      name: 'Zonal User',
      email: 'user@example.com',
      role: 'zonal_user',
      zone: 'East 1',
    }];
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
      updateData: vi.fn(),
      addAuditLog: vi.fn(),
      can: () => true,
      reloadFromGitHub: async () => undefined,
    });
  });

  it('shows approved TC details and excludes pending records', () => {
    render(<MemoryRouter><MasterTempDataPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Master Temp. Data' })).toBeInTheDocument();
    expect(screen.getByText('TC-APPROVED')).toBeInTheDocument();
    expect(screen.queryByText('TC-PENDING')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', {
      name: 'View 1 exam date for TC TC-APPROVED',
    }));

    expect(screen.getAllByText('Quote remarks')).toHaveLength(2);
    expect(screen.getByText('Approved with remarks')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Approval alert' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Post-exam observations' })).toBeInTheDocument();
  });
});
