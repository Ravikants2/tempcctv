import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import ApprovalsPage from './ApprovalsPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const initialData: AppData = {
  users: [{
    id: 'approver-1', name: 'Surveillance Reviewer', email: 'surveillance@example.com',
    role: 'surveillance_head',
  }],
  requirements: [{
    id: 'requirement-1', zone: 'East 1', state: 'State', city: 'City',
    tcCode: 'TC-100', tcName: 'Test Venue', clientName: 'Client', examName: 'Exam',
    createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
  }],
  tcCenters: [],
  cctvDetails: [],
  vendors: [{
    id: 'vendor-1', zone: 'East 1', vendorName: 'Test Vendor',
    createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
  }],
  installations: [{
    id: 'installation-1', requirementId: 'requirement-1', installationType: 'Full Vendor',
    vendorId: 'vendor-1', cameraCount: 10, proxyProvided: false, internetProvided: false,
    storageProvided: false, localVendorCost: 12500, createdBy: 'user-1',
    createdAt: '2026-01-01', updatedBy: 'user-1', updatedAt: '2026-01-02',
    approvalStatus: 'pending', approvalStage: 'surveillance_head',
  }],
  examDates: [{
    id: 'date-1', installationRecordId: 'installation-1',
    examDate: '2026-02-01', scheduledCandidates: 500,
  }],
  postExamObservations: [],
  quotations: [],
  quoteRevisions: [
    {
      id: 'revision-1', installationRecordId: 'installation-1', createdAt: '2026-01-01',
      createdBy: 'user-1', vendorId: 'vendor-1', localVendorCost: 10000,
      installationType: 'Full Vendor', cameraCount: 10, totalCandidates: 500,
      examDates: [{ examDate: '2026-02-01', scheduledCandidates: 500 }],
    },
    {
      id: 'revision-2', installationRecordId: 'installation-1', createdAt: '2026-01-02',
      createdBy: 'user-1', vendorId: 'vendor-1', localVendorCost: 12500,
      installationType: 'Full Vendor', cameraCount: 10, totalCandidates: 500,
      examDates: [{ examDate: '2026-02-01', scheduledCandidates: 500 }],
    },
  ],
  approvalEvents: [],
  blanketApprovals: [],
  accessRoles: [],
  userGroups: [],
  auditLogs: [],
};

describe('ApprovalsPage', () => {
  let mockData = initialData;
  let updatedData: AppData | undefined;
  let updateData: (updater: (previous: AppData) => AppData) => void;

  beforeEach(() => {
    vi.unstubAllGlobals();
    mockData = initialData;
    updatedData = undefined;
    updateData = vi.fn((updater: (previous: AppData) => AppData) => {
      updatedData = updater(mockData);
    });
    mockAuthData(mockData);
  });

  function mockAuthData(data: AppData, role = initialData.users[0].role) {
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { ...initialData.users[0], role },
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
      can: (action: string) => action === 'view_approvals' || action === 'approve_surveillance',
      reloadFromGitHub: async () => undefined,
    });
  }

  it('requires remarks for abnormal cost approval and advances to Head of Enablement', () => {
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Cost alert details for TC Code TC-100/ }));
    expect(screen.getByText(/Current total quotation \(₹12,500\) exceeds the previous venue quotation \(₹10,000\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));
    expect(screen.getByText(/Remarks are mandatory when approving a quote above its previous total cost/)).toBeInTheDocument();
    expect(updateData).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'Approval remarks for TC Code TC-100' }), {
      target: { value: 'Reviewed the increase against the updated venue setup.' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Exception approval/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

    expect(updatedData?.installations[0].approvalStatus).toBe('pending');
    expect(updatedData?.installations[0].approvalStage).toBe('enablement_head');
    expect(updatedData?.approvalEvents[0]).toMatchObject({
      action: 'approved',
      remarks: 'Reviewed the increase against the updated venue setup.',
      stage: 'surveillance_head',
      exception: true,
    });
  });

  it('groups urgent pending alerts by exam date before client and exam', () => {
    const examDate = new Date();
    examDate.setDate(examDate.getDate() + 3);
    const formattedExamDate = [
      examDate.getFullYear(),
      String(examDate.getMonth() + 1).padStart(2, '0'),
      String(examDate.getDate()).padStart(2, '0'),
    ].join('-');
    mockData = {
      ...initialData,
      requirements: [{ ...initialData.requirements[0], examDate: formattedExamDate }],
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', {
      name: `Pending quotations on ${formattedExamDate}, 1 venue`,
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Client · Exam (1 venue)' }));

    expect(screen.getByRole('combobox', { name: 'Client Name' })).toHaveValue('Client');
    expect(screen.getByRole('combobox', { name: 'Exam Name' })).toHaveValue('Exam');
    expect(screen.getByRole('button', { name: 'Approve all eligible (1)' })).toBeInTheDocument();
  });

  it('bulk approves eligible venues and opens a drillable approval summary', () => {
    mockData = {
      ...initialData,
      installations: [{ ...initialData.installations[0], localVendorCost: 10000 }],
      quoteRevisions: initialData.quoteRevisions.map(revision => ({
        ...revision,
        localVendorCost: 10000,
      })),
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', {
      name: 'Pending quotations on 2026-02-01, 1 venue',
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Client · Exam (1 venue)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve all eligible (1)' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Bulk approval summary');
    expect(screen.getByRole('dialog')).toHaveTextContent('Client · Exam · 01 Feb 2026');
    expect(screen.getByRole('button', { name: /Total approved quote cost ₹10,000/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scheduled candidates 500/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Venues approved 1/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Venues approved 1/ }));
    fireEvent.click(screen.getByRole('button', { name: /Venue history/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Venue cost history');
  });

  it('requires a reason when sending a quote back to the zone', () => {
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Send back/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(updateData).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'Reason for sending back' }), {
      target: { value: 'Please confirm the camera count and update the quote.' },
    });
    const confirmSendBackButtons = screen.getAllByRole('button', { name: /^Send back$/ });
    fireEvent.click(confirmSendBackButtons[confirmSendBackButtons.length - 1]);

    expect(updatedData?.installations[0].approvalStatus).toBe('returned');
    expect(updatedData?.installations[0].approvalStage).toBe('surveillance_head');
    expect(updatedData?.approvalEvents[0]).toMatchObject({
      action: 'sent_back',
      remarks: 'Please confirm the camera count and update the quote.',
    });
  });

  it('creates a current quote snapshot and completes approval for a legacy record without revisions', () => {
    mockData = { ...initialData, quoteRevisions: [] };
    mockAuthData(mockData);
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

    const savedRevision = updatedData?.quoteRevisions.find(revision => revision.installationRecordId === 'installation-1');
    expect(savedRevision).toMatchObject({
      localVendorCost: 12500,
      vendorId: 'vendor-1',
      installationType: 'Full Vendor',
      totalCandidates: 500,
    });
    expect(updatedData?.approvalEvents[0].quoteRevisionId).toBe(savedRevision?.id);
    expect(updatedData?.installations[0].approvalStage).toBe('enablement_head');
  });

  it('does not request approval remarks or exception approval for a normal-cost quote', () => {
    const normalCostData: AppData = {
      ...initialData,
      installations: [{ ...initialData.installations[0], localVendorCost: 10000 }],
      quoteRevisions: initialData.quoteRevisions.map(revision => ({
        ...revision,
        localVendorCost: 10000,
      })),
    };
    mockData = normalCostData;
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    expect(screen.queryByRole('textbox', { name: /Approval remarks/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Exception approval/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

    expect(updatedData?.approvalEvents[0]).toMatchObject({
      action: 'approved',
      remarks: '',
      exception: undefined,
    });
  });

  it('shows post-exam comments on approval cards', () => {
    const data: AppData = {
      ...initialData,
      requirements: [...initialData.requirements, {
        ...initialData.requirements[0],
        id: 'requirement-2',
        clientName: 'Client B',
        examName: 'Exam B',
        tcName: 'Test Venue 2',
        zone: 'West 1',
        tcCode: 'TC-100',
      }],
      vendors: [...initialData.vendors, {
        id: 'vendor-2', zone: 'West 1', vendorName: 'Other Vendor',
        createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
      installations: [...initialData.installations, {
        ...initialData.installations[0],
        id: 'installation-2',
        requirementId: 'requirement-2',
        vendorId: 'vendor-2',
      }],
      examDates: [...initialData.examDates, {
        id: 'date-2', installationRecordId: 'installation-2',
        examDate: '2026-03-01', scheduledCandidates: 300,
      }],
      postExamObservations: [{
        id: 'observation-1',
        installationRecordId: 'installation-1',
        examDate: '2026-02-01',
        comment: 'Client A observation.',
        createdBy: 'user-1',
        createdAt: '2026-02-02T10:00:00.000Z',
      }, {
        id: 'observation-2',
        installationRecordId: 'installation-2',
        examDate: '2026-03-01',
        comment: 'Client B observation.',
        createdBy: 'user-1',
        createdAt: '2026-03-02T10:00:00.000Z',
      }],
    };
    mockData = data;
    mockAuthData(data);

    render(<ApprovalsPage />);

    const observationCounts = screen.getAllByRole('button', {
      name: 'View 2 post-exam observations for TC TC-100',
    });
    expect(observationCounts).toHaveLength(2);
    fireEvent.click(observationCounts[0]);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Client A observation.')).toBeInTheDocument();
    expect(dialog.getByText('Client B observation.')).toBeInTheDocument();
    expect(dialog.getByText('Client B · Exam B')).toBeInTheDocument();
    expect(dialog.getByText('Test Vendor')).toBeInTheDocument();
    expect(dialog.getByText('Other Vendor')).toBeInTheDocument();
  });

  it('keeps approval cards aligned when only some records need exception remarks', () => {
    const regularRequirement = {
      ...initialData.requirements[0],
      id: 'requirement-2',
      tcCode: 'TC-200',
      tcName: 'Regular Venue',
    };
    const regularRecord = {
      ...initialData.installations[0],
      id: 'installation-2',
      requirementId: regularRequirement.id,
      localVendorCost: 10000,
    };
    const regularRevisions = initialData.quoteRevisions.map(revision => ({
      ...revision,
      id: `${revision.id}-regular`,
      installationRecordId: regularRecord.id,
      localVendorCost: 10000,
    }));
    const mixedData: AppData = {
      ...initialData,
      requirements: [...initialData.requirements, regularRequirement],
      installations: [...initialData.installations, regularRecord],
      quoteRevisions: [...initialData.quoteRevisions, ...regularRevisions],
    };
    mockData = mixedData;
    mockAuthData(mixedData);

    render(<ApprovalsPage />);

    const cards = screen.getAllByRole('article', { name: /Approval details for TC Code/ });
    expect(cards).toHaveLength(2);
    expect(cards[0].className.match(/xl:grid-cols-\[[^\]]+\]/)?.[0])
      .toBe(cards[1].className.match(/xl:grid-cols-\[[^\]]+\]/)?.[0]);
  });

  it('approves one venue at a time and requires remarks for cost discrepancies', () => {
    render(<ApprovalsPage />);

    expect(screen.getByText('Test Venue')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

    expect(screen.getByText(/Remarks are mandatory when approving a quote above its previous total cost/)).toBeInTheDocument();
    expect(updateData).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'Approval remarks for TC Code TC-100' }), {
      target: { value: 'Reviewed the venue increase against the updated scope.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));
    expect(screen.getByText('Higher-cost quotes require explicit exception approval.')).toBeInTheDocument();
    expect(updateData).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Exception approval/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));

    expect(updatedData?.installations[0].approvalStage).toBe('enablement_head');
    expect(updatedData?.approvalEvents[0]).toMatchObject({
      action: 'approved',
      remarks: 'Reviewed the venue increase against the updated scope.',
      stage: 'surveillance_head',
      exception: true,
    });
  });

  it('shows TC Name after TC Code and normalizes Excel serial exam dates', () => {
    mockData = {
      ...initialData,
      examDates: [{ ...initialData.examDates[0], examDate: '46264' }],
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    const venueCard = screen.getAllByRole('button', { name: /TC Code TC-100/ })[0].closest('[data-approval-card]');
    expect(venueCard?.textContent?.indexOf('TC-100')).toBeLessThan(venueCard?.textContent?.indexOf('Test Venue') || 0);
    expect(within(venueCard as HTMLElement).getByText('30/08/2026')).toBeInTheDocument();
    expect(screen.queryByText(/46264/)).not.toBeInTheDocument();
  });

  it('shows responsive venue cards with exam dates, scheduled candidates, and installation quote', () => {
    mockData = {
      ...initialData,
      examDates: [
        ...initialData.examDates,
        { id: 'date-2', installationRecordId: 'installation-1', examDate: '2026-02-02', scheduledCandidates: 300 },
      ],
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    const venueCard = screen.getByRole('article', { name: 'Approval details for TC Code TC-100' });
    expect(within(venueCard).getByText('01/02/2026, 02/02/2026')).toBeInTheDocument();
    expect(venueCard).toHaveTextContent('₹12,500');
    expect(venueCard).toHaveTextContent('500');
    expect(venueCard).toHaveTextContent('Test Vendor');
    expect(document.querySelector('[data-approval-queue] table')).toBeNull();
  });

  it('opens date-wise scheduled candidates from the per-candidate cost', () => {
    mockData = {
      ...initialData,
      examDates: [
        ...initialData.examDates,
        { id: 'date-2', installationRecordId: 'installation-1', examDate: '2026-02-02', scheduledCandidates: 300 },
      ],
    };
    mockAuthData(mockData);
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Per candidate cost details for TC Code TC-100' }));

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'Date-wise candidate schedule · TC Code TC-100' })).toBeInTheDocument();
    expect(dialog.getByText('01/02/2026')).toBeInTheDocument();
    expect(dialog.getByText('02/02/2026')).toBeInTheDocument();
    expect(dialog.getByText('Total scheduled candidates').parentElement).toHaveTextContent('800');
  });

  it('opens venue history from the TC name and removes the duplicate detail section below approvals', () => {
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', {
      name: 'View venue history for Test Venue, TC Code TC-100',
    }));

    expect(screen.getByRole('heading', { name: 'Venue cost history · TC Code TC-100' })).toBeInTheDocument();
    expect(screen.queryByText('Exam-wise temporary CCTV use and cost')).not.toBeInTheDocument();
  });

  it('keeps the installation quote visible when exam-date details are missing', () => {
    mockData = { ...initialData, examDates: [] };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    const venueCard = screen.getByRole('article', { name: 'Approval details for TC Code TC-100' });
    expect(venueCard).toHaveTextContent('₹12,500');
    expect(within(venueCard).getByText('Not recorded')).toBeInTheDocument();
  });

  it('shows all temporary CCTV days and aggregates recorded cost across venue installations', () => {
    const pastInstallation = {
      ...initialData.installations[0],
      id: 'past-installation',
      localVendorCost: 8000,
      createdAt: '2025-12-01',
      updatedAt: '2025-12-02',
      approvalStatus: 'approved' as const,
      approvalStage: undefined,
    };
    mockData = {
      ...initialData,
      installations: [...initialData.installations, pastInstallation],
      examDates: [
        ...initialData.examDates,
        ...Array.from({ length: 5 }, (_, index) => ({
          id: `past-date-${index + 1}`,
          installationRecordId: pastInstallation.id,
          examDate: `2025-12-0${index + 1}`,
          scheduledCandidates: 100,
        })),
      ],
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'View history for TC Code TC-100' }));

    const details = within(screen.getByRole('dialog'));
    expect(details.getByText('Total recorded cost till now').parentElement).toHaveTextContent('₹20,500');
    expect(details.getByText('Cost per candidate till now').parentElement).toHaveTextContent('₹20.5');
    expect(details.getByText('Temporary CCTV days').parentElement).toHaveTextContent('6');
    expect(details.getByText('01/12/2025, 02/12/2025, 03/12/2025, 04/12/2025, 05/12/2025')).toBeInTheDocument();
  });

  it('paginates the approval queue', () => {
    const installations = Array.from({ length: 11 }, (_, index) => ({
      ...initialData.installations[0],
      id: `installation-${index + 1}`,
      updatedAt: `2026-01-${String(index + 1).padStart(2, '0')}`,
    }));
    mockData = { ...initialData, installations };
    mockAuthData(mockData);

    render(<ApprovalsPage />);

    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });

  it('confirms skipping flagged venues with missing remarks during bulk approval', () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const secondRequirement = {
      ...initialData.requirements[0],
      id: 'requirement-2',
      tcCode: 'TC-200',
      tcName: 'Second Venue',
      city: 'Other City',
    };
    const secondInstallation = {
      ...initialData.installations[0],
      id: 'installation-2',
      requirementId: secondRequirement.id,
      localVendorCost: 5000,
    };
    mockData = {
      ...initialData,
      requirements: [...initialData.requirements, secondRequirement],
      installations: [...initialData.installations, secondInstallation],
      examDates: [
        ...initialData.examDates,
        { id: 'date-2', installationRecordId: secondInstallation.id, examDate: '2026-02-01', scheduledCandidates: 5000 },
      ],
      quoteRevisions: initialData.quoteRevisions,
    };
    mockAuthData(mockData);

    render(<ApprovalsPage />);
    fireEvent.change(screen.getByLabelText('Client Name'), { target: { value: 'Client' } });
    fireEvent.change(screen.getByLabelText('Exam Name'), { target: { value: 'Exam' } });
    fireEvent.click(screen.getByLabelText('Select all matching TC venues'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve selected (2)' }));

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Higher-cost approval requires remarks and exception approval'));
    expect(updatedData?.installations.find(record => record.id === 'installation-1')?.approvalStage).toBe('surveillance_head');
    expect(updatedData?.installations.find(record => record.id === 'installation-2')?.approvalStage).toBe('enablement_head');
    expect(updatedData?.approvalEvents.map(event => event.installationRecordId)).toEqual(['installation-2']);
    expect(updatedData?.quoteRevisions.some(revision => revision.installationRecordId === 'installation-2')).toBe(true);
    expect(screen.getByText('1 venue approved; 1 skipped.')).toBeInTheDocument();
  });

  it('drills into approved and pending counts with approval owner details', () => {
    const approvedInstallation = {
      ...initialData.installations[0],
      id: 'approved-installation',
      approvalStatus: 'approved' as const,
      approvalStage: undefined,
    };
    mockData = {
      ...initialData,
      installations: [...initialData.installations, approvedInstallation],
      approvalEvents: [
        {
          id: 'surveillance-approved-event',
          installationRecordId: approvedInstallation.id,
          stage: 'surveillance_head',
          action: 'approved',
          userId: initialData.users[0].id,
          remarks: '',
          quoteRevisionId: 'revision-2',
          createdAt: '2026-01-02',
        },
        {
          id: 'enablement-approved-event',
          installationRecordId: approvedInstallation.id,
          stage: 'enablement_head',
          action: 'approved',
          userId: initialData.users[0].id,
          remarks: '',
          quoteRevisionId: 'revision-2',
          createdAt: '2026-01-03',
        },
      ],
    };
    mockAuthData(mockData);
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'View details for Waiting for approval' }));
    const waitingDialog = within(screen.getByRole('dialog'));
    fireEvent.click(waitingDialog.getByRole('button', { name: /Client/ }));
    fireEvent.click(waitingDialog.getByRole('button', { name: /Exam/ }));
    expect(waitingDialog.getAllByText('Surveillance Head').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    fireEvent.click(screen.getByRole('button', { name: 'View details for Approved at your level' }));
    const approvedDialog = within(screen.getByRole('dialog'));
    fireEvent.click(approvedDialog.getByRole('button', { name: /Client/ }));
    fireEvent.click(approvedDialog.getByRole('button', { name: /Exam/ }));
    expect(approvedDialog.getByText(/Surveillance Head · Surveillance Reviewer/)).toBeInTheDocument();
    expect(approvedDialog.queryByText('Head of Enablement')).not.toBeInTheDocument();
  });

  it('filters the approval queue by zone', () => {
    const secondRequirement = { ...initialData.requirements[0], id: 'requirement-2', zone: 'West 1', tcCode: 'TC-200' };
    const secondRecord = { ...initialData.installations[0], id: 'installation-2', requirementId: secondRequirement.id };
    mockData = {
      ...initialData,
      requirements: [...initialData.requirements, secondRequirement],
      installations: [...initialData.installations, secondRecord],
    };
    mockAuthData(mockData);
    render(<ApprovalsPage />);

    fireEvent.change(screen.getByLabelText('Zone'), { target: { value: 'West 1' } });
    expect(screen.getByRole('article', { name: 'Approval details for TC Code TC-200' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Approval details for TC Code TC-100' })).not.toBeInTheDocument();
  });

  it('shows approvals for the logged-in Head of Enablement level', () => {
    const approvedInstallation = {
      ...initialData.installations[0],
      id: 'approved-installation',
      approvalStatus: 'approved' as const,
      approvalStage: undefined,
    };
    mockData = {
      ...initialData,
      installations: [approvedInstallation],
      approvalEvents: [
        {
          id: 'surveillance-approved-event',
          installationRecordId: approvedInstallation.id,
          stage: 'surveillance_head',
          action: 'approved',
          userId: initialData.users[0].id,
          remarks: '',
          quoteRevisionId: 'revision-2',
          createdAt: '2026-01-02',
        },
        {
          id: 'enablement-approved-event',
          installationRecordId: approvedInstallation.id,
          stage: 'enablement_head',
          action: 'approved',
          userId: initialData.users[0].id,
          remarks: '',
          quoteRevisionId: 'revision-2',
          createdAt: '2026-01-03',
        },
      ],
    };
    mockAuthData(mockData, 'enablement_head');
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'View details for Approved at your level' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: /Client/ }));
    fireEvent.click(dialog.getByRole('button', { name: /Exam/ }));
    expect(dialog.getByText(/Head of Enablement · Surveillance Reviewer/)).toBeInTheDocument();
    expect(dialog.queryByText(/Surveillance Head · Surveillance Reviewer/)).not.toBeInTheDocument();
  });

  it('shows who sent back a venue and that it awaits its zone update', () => {
    const returnedInstallation = {
      ...initialData.installations[0],
      approvalStatus: 'returned' as const,
      approvalStage: 'surveillance_head' as const,
    };
    mockData = {
      ...initialData,
      installations: [returnedInstallation],
      approvalEvents: [{
        id: 'sent-back-event',
        installationRecordId: returnedInstallation.id,
        stage: 'surveillance_head',
        action: 'sent_back',
        userId: initialData.users[0].id,
        remarks: 'Please confirm the revised venue quotation.',
        quoteRevisionId: 'revision-2',
        createdAt: '2026-01-03',
      }],
    };
    mockAuthData(mockData);
    render(<ApprovalsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'View details for Returned to zone' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: /Client/ }));
    fireEvent.click(dialog.getByRole('button', { name: /Exam/ }));
    expect(dialog.getByText(/Sent back by Surveillance Reviewer/)).toBeInTheDocument();
    expect(dialog.getByText('Awaiting zone East 1 update')).toBeInTheDocument();
    expect(dialog.getByText('Please confirm the revised venue quotation.')).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: 'Back to exams' }));
    expect(dialog.getByRole('button', { name: /Exam/ })).toBeInTheDocument();
  });

  it('opens venue cost history in the expanded modal', () => {
    render(<ApprovalsPage />);
    fireEvent.click(screen.getByRole('button', { name: /View history/ }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.max-w-6xl')).toBeInTheDocument();
    expect(within(dialog).getByText('Exam and date-wise temporary CCTV use')).toBeInTheDocument();
  });
});
