import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData, TCCenterCCTVDetail, TCCenterMaster } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getInitialData } from '../../utils/storage';
import HddPendriveApprovalPage from './HddPendriveApprovalPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const makeCenter = (index: number): TCCenterMaster => ({
  id: `center-${index}`,
  zone: index % 2 ? 'North 1' : 'South 1',
  state: index % 2 ? 'Delhi' : 'Karnataka',
  city: index % 2 ? 'New Delhi' : 'Bengaluru',
  tcCode: `TC-${index}`,
  tcType: 'iDZ',
  tcName: `Test Center ${index}`,
  tcStatus: 'Active',
  createdBy: 'uploader',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

const makeDetail = (index: number, approvalStatus: TCCenterCCTVDetail['approvalStatus'] = 'pending'): TCCenterCCTVDetail => ({
  id: `detail-${index}`,
  tcCode: `TC-${index}`,
  nodes: 1,
  cctvSetupType: 'Venue',
  cameraCount: 20,
  footageSizeGb: 20 * 3 / 1024,
  recordings: Array.from({ length: 3 }, (_, screenshotIndex) => ({
    recordingHours: 1,
    footageSizeGb: 20 * 3 / 1024,
    screenshot: {
      name: `screenshot-${screenshotIndex + 1}.jpg`,
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,evidence',
      examName: `Exam ${screenshotIndex + 1}`,
      examDate: '2026-01-01',
    },
  })),
  approvalStatus,
  createdBy: 'uploader',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

describe('HddPendriveApprovalPage', () => {
  let mockData: AppData;
  let updatedData: AppData | undefined;
  let addAuditLog: ReturnType<typeof vi.fn>;
  let historyPermissionGranted: boolean;
  let mockAuthContext: ReturnType<typeof useAuth>;

  beforeEach(() => {
    historyPermissionGranted = true;
    mockData = {
      ...getInitialData(),
      tcCenters: [makeCenter(1), makeCenter(2)],
      cctvDetails: [makeDetail(1), makeDetail(2)],
    };
    updatedData = undefined;
    addAuditLog = vi.fn();
    mockAuthContext = {
      currentUser: { id: 'reviewer', name: 'Reviewer', email: 'reviewer@example.com', role: 'super_admin' },
      data: mockData,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: false,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData: vi.fn(updater => {
        updatedData = updater(mockData);
        mockData = updatedData;
      }),
      addAuditLog,
      can: permission =>
        permission === 'module:hdd-pendrive' ||
        permission === 'hdd:approval:view' ||
        permission === 'hdd:approval:decide' ||
        (permission === 'hdd:history:view' && historyPermissionGranted),
      reloadFromGitHub: async () => undefined,
    };
    vi.mocked(useAuth).mockReturnValue(mockAuthContext);
  });

  it('requires remarks before sending a record back and audits the decision', () => {
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Send back' })[0]);
    const buttonsWithDialog = screen.getAllByRole('button', { name: 'Send back' });
    fireEvent.click(buttonsWithDialog[buttonsWithDialog.length - 1]);

    expect(screen.getByText('Remarks are required when sending records back.')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Remarks' }), {
      target: { value: 'Please correct the camera count.' },
    });
    const buttonsWithValidation = screen.getAllByRole('button', { name: 'Send back' });
    fireEvent.click(buttonsWithValidation[buttonsWithValidation.length - 1]);

    expect(updatedData?.cctvDetails[0]).toMatchObject({
      approvalStatus: 'returned',
      approvalRemarks: 'Please correct the camera count.',
      reviewedBy: 'reviewer@example.com',
    });
    expect(addAuditLog).toHaveBeenCalledWith(
      'UPDATE',
      'TCCenterCCTVDetail',
      'detail-1',
      expect.objectContaining({ approvalStatus: 'pending' }),
      expect.objectContaining({ approvalStatus: 'returned', approvalRemarks: 'Please correct the camera count.' })
    );
  });

  it('approves all selected pending records in bulk', () => {
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all pending rows on this page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve selected (2)' }));

    expect(updatedData?.cctvDetails.map(detail => detail.approvalStatus)).toEqual(['surveillance_pending', 'surveillance_pending']);
    expect(addAuditLog).toHaveBeenCalledTimes(2);
  });

  it('lets approvers open screenshots separately and correct recording entries before approval', () => {
    render(<HddPendriveApprovalPage />);

    const screenshotLink = screen.getAllByRole('link', { name: 'Open screenshot 1 in a new window' })[0];
    expect(screenshotLink).toHaveAttribute('target', '_blank');
    expect(screenshotLink).toHaveAttribute('href', 'data:image/jpeg;base64,evidence');

    fireEvent.click(screen.getAllByRole('button', { name: 'Review & approve' })[0]);
    expect(screen.getByText('Exam: Exam 1')).toBeInTheDocument();
    expect(screen.getAllByText('Exam date: 2026-01-01')).toHaveLength(3);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 1 Footage Size (GB)' }), {
      target: { value: '2' },
    });
    expect(screen.getByText('Corrected maximum: 2 GB · 103 MB per camera per hour')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Approve for Surveillance Team' }));

    expect(updatedData?.cctvDetails[0]).toMatchObject({
      approvalStatus: 'surveillance_pending',
      reviewedBy: 'reviewer@example.com',
      footageSizeGb: 2,
      recordings: [
        { recordingHours: 1, footageSizeGb: 2 },
        { recordingHours: 1, footageSizeGb: 20 * 3 / 1024 },
        { recordingHours: 1, footageSizeGb: 20 * 3 / 1024 },
      ],
    });
    expect(addAuditLog).toHaveBeenCalledWith(
      'UPDATE',
      'TCCenterCCTVDetail',
      'detail-1',
      expect.objectContaining({ approvalStatus: 'pending' }),
      expect.objectContaining({ approvalStatus: 'surveillance_pending', footageSizeGb: 2 })
    );
  });

  it('blocks corrected approval when a recording entry is invalid', () => {
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Review & approve' })[0]);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Screenshot 1 Hrs of Recording' }), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve for Surveillance Team' }));

    expect(updatedData).toBeUndefined();
    expect(screen.getByText('Enter positive recording hours and a non-negative footage size for each screenshot.')).toBeInTheDocument();
  });

  it('finalizes Surveillance Team approval into Master Data', () => {
    mockData.cctvDetails = [makeDetail(1, 'surveillance_pending')];
    render(<HddPendriveApprovalPage stage="surveillance" />);

    expect(screen.getByRole('heading', { name: 'Surveillance Team Approver' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'TC-1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review & approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finalize approval' }));

    expect(updatedData?.cctvDetails[0]).toMatchObject({
      approvalStatus: 'approved',
      surveillanceReviewedBy: 'reviewer@example.com',
    });
  });

  it('shows the Ops./Admin pending owner in the Surveillance Team Approver page', () => {
    mockData.cctvDetails = [makeDetail(1, 'pending')];
    render(<HddPendriveApprovalPage stage="surveillance" />);

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Approval status' }), {
      target: { value: '' },
    });

    expect(screen.getByRole('cell', { name: 'Pending Ops./Admin Approval' })).toBeInTheDocument();
  });

  it.each([
    { stage: 'initial' as const, pendingStatus: 'pending' as const },
    { stage: 'surveillance' as const, pendingStatus: 'surveillance_pending' as const },
  ])('makes CCTV revision history available in $stage review', ({ stage, pendingStatus }) => {
    mockData.cctvDetails = [
      { ...makeDetail(1, 'returned'), id: 'detail-1-v1', revision: 1 },
      { ...makeDetail(1, pendingStatus), id: 'detail-1-v2', revision: 2, createdAt: '2026-01-02' },
    ];
    render(<HddPendriveApprovalPage stage={stage} />);

    fireEvent.click(screen.getByRole('button', { name: 'History (2)' }));

    expect(screen.getByRole('heading', { name: 'CCTV Details history · TC-1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Version 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Version 2' })).toBeInTheDocument();
    expect(screen.getAllByText('Exam: Exam 1')).toHaveLength(2);
    expect(screen.getAllByText('Exam date: 2026-01-01')).toHaveLength(6);
  });

  it('hides CCTV revision history when the History permission is not granted', () => {
    mockAuthContext.currentUser = {
      id: 'reviewer',
      name: 'Reviewer',
      email: 'reviewer@example.com',
      role: 'custom',
    };
    historyPermissionGranted = false;
    mockData.cctvDetails = [
      { ...makeDetail(1, 'returned'), id: 'detail-1-v1', revision: 1 },
      { ...makeDetail(1, 'pending'), id: 'detail-1-v2', revision: 2, createdAt: '2026-01-02' },
    ];

    render(<HddPendriveApprovalPage />);

    expect(screen.queryByRole('button', { name: 'History (2)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'History' })).not.toBeInTheDocument();
  });

  it('shows actor email, login ID, timestamp, and changed fields in version history', () => {
    const detail = makeDetail(1);
    const before = { ...detail, approvalStatus: 'pending' as const };
    const after = {
      ...detail,
      approvalStatus: 'returned' as const,
      approvalRemarks: 'Please correct the evidence.',
      reviewedBy: 'reviewer',
      updatedAt: '2026-01-02T10:30:00.000Z',
    };
    mockData.users = [
      { id: 'uploader', name: 'Uploader', email: 'uploader@example.com', role: 'user' },
      { id: 'reviewer', name: 'Reviewer', email: 'reviewer@example.com', role: 'super_admin' },
    ];
    mockData.cctvDetails = [detail];
    mockData.auditLogs = [
      {
        id: 'audit-create',
        userId: 'uploader',
        userEmail: 'uploader@example.com',
        action: 'CREATE',
        entityType: 'TCCenterCCTVDetail',
        entityId: detail.id,
        afterJson: JSON.stringify(detail),
        timestamp: '2026-01-01T09:00:00.000Z',
      },
      {
        id: 'audit-return',
        userId: 'reviewer',
        userEmail: 'reviewer@example.com',
        action: 'UPDATE',
        entityType: 'TCCenterCCTVDetail',
        entityId: detail.id,
        beforeJson: JSON.stringify(before),
        afterJson: JSON.stringify(after),
        timestamp: '2026-01-02T10:30:00.000Z',
      },
    ];
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getByRole('button', { name: 'History (1)' }));

    expect(screen.getAllByText(/Uploader \(uploader@example\.com\)/)).toHaveLength(2);
    expect(screen.getAllByText(/Reviewer \(reviewer@example\.com\)/)).toHaveLength(2);
    const timestamp = new Date('2026-01-02T10:30:00.000Z').toLocaleString();
    expect(screen.getAllByText((_, element) =>
      element?.tagName === 'P' && element.textContent?.includes(timestamp) === true
    )).toHaveLength(2);
    expect(screen.getByText((_, element) =>
      element?.tagName === 'LI' && element.textContent?.includes('Approval status:')
    )).toHaveTextContent('Pending Ops./Admin Approval → Sent Back');
    expect(screen.getByText((_, element) =>
      element?.tagName === 'LI' && element.textContent?.includes('Reviewer remarks:')
    )).toHaveTextContent('— → Please correct the evidence.');
    expect(screen.getByText((_, element) =>
      element?.tagName === 'LI' && element.textContent?.includes('Initial approver login ID:')
    )).toHaveTextContent('— → reviewer@example.com');
  });

  it('keeps drafts out of the approval queue and blocks approval without three screenshots', () => {
    mockData.cctvDetails = [
      {
        ...makeDetail(1),
        approvalStatus: 'draft',
        recordings: Array.from({ length: 3 }, () => ({ recordingHours: 1, footageSizeGb: 1 })),
      },
      {
        ...makeDetail(2),
        recordings: Array.from({ length: 3 }, () => ({ recordingHours: 1, footageSizeGb: 1 })),
      },
    ];
    render(<HddPendriveApprovalPage />);

    expect(screen.queryByRole('cell', { name: 'TC-1' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'TC-2' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all pending rows on this page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve selected (1)' }));

    expect(updatedData).toBeUndefined();
    expect(mockData.cctvDetails[1].approvalStatus).toBe('pending');
    expect(screen.getByText('CCTV Details can only be approved after all three entries have valid values and a screenshot.')).toBeInTheDocument();
  });

  it('auto-selects every pending TC Code when a zone is selected', () => {
    mockData.tcCenters = Array.from({ length: 11 }, (_, index) => makeCenter(index + 1));
    mockData.cctvDetails = Array.from({ length: 11 }, (_, index) => makeDetail(index + 1));
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Zone' }), { target: { value: 'South 1' } });

    expect(screen.getByRole('button', { name: 'Approve selected (5)' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'Select all pending rows on this page' })).toBeChecked();
  });

  it('sorts approval rows by selected CCTV columns', () => {
    mockData.cctvDetails[0].cameraCount = 50;
    mockData.cctvDetails[1].cameraCount = 10;
    render(<HddPendriveApprovalPage />);

    fireEvent.click(screen.getByRole('button', { name: '# Camera Count' }));

    const bodyRows = screen.getAllByRole('row').slice(1);
    expect(within(bodyRows[0]).getByRole('cell', { name: 'TC-2' })).toBeInTheDocument();
    expect(within(bodyRows[1]).getByRole('cell', { name: 'TC-1' })).toBeInTheDocument();
  });

  it('uses cascading location filters and ten-row pagination', () => {
    mockData.tcCenters = Array.from({ length: 11 }, (_, index) => makeCenter(index + 1));
    mockData.cctvDetails = Array.from({ length: 11 }, (_, index) => makeDetail(index + 1));
    render(<HddPendriveApprovalPage />);

    expect(screen.getByText('Showing 1–10 of 11')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    const stateFilter = screen.getByRole('combobox', { name: 'State' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Zone' }), { target: { value: 'South 1' } });
    expect(stateFilter).toHaveValue('');
    expect(within(stateFilter).getByRole('option', { name: 'Karnataka' })).toBeInTheDocument();
    expect(within(stateFilter).queryByRole('option', { name: 'Delhi' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Zone' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Showing 11–11 of 11')).toBeInTheDocument();
  });
});
