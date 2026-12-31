import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import * as excel from '../../utils/excel';
import type { BulkInstallationRow } from '../../utils/excel';
import { getInitialData } from '../../utils/storage';
import BulkUploadPage from './BulkUploadPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

describe('BulkUploadPage', () => {
  let data: AppData;
  let updatedData: AppData | undefined;
  let updateData: (updater: (previous: AppData) => AppData) => void;

  beforeEach(() => {
    data = {
      ...getInitialData(),
      requirements: [{
        id: 'requirement-1', zone: 'East 1', state: 'State', city: 'City',
        tcCode: 'TC-100', tcName: 'Test Venue', clientName: 'Client', examName: 'Exam',
        examDate: '2026-02-01', scheduledCandidates: 200,
        createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }, {
        id: 'requirement-3', zone: 'East 1', state: 'State', city: 'City',
        tcCode: 'TC-100', tcName: 'Test Venue', clientName: 'Client', examName: 'Exam',
        examDate: '2026-02-02', scheduledCandidates: 300,
        createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }, {
        id: 'requirement-2', zone: 'East 1', state: 'State', city: 'City',
        tcCode: 'TC-200', tcName: 'Other Venue', clientName: 'Other Client', examName: 'Other Exam',
        createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
      vendors: [{
        id: 'vendor-1', zone: 'East 1', vendorName: 'Test Vendor',
        createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      }],
    };
    updatedData = undefined;
    updateData = vi.fn((updater: (previous: AppData) => AppData) => {
      updatedData = updater(data);
    });
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { id: 'user-1', name: 'Operator', email: 'operator@example.com', role: 'custom' },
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

  it('downloads a template filtered by client and exam', () => {
    const downloadTemplate = vi.spyOn(excel, 'downloadInstallationTemplate').mockImplementation(() => undefined);
    render(<MemoryRouter><BulkUploadPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.change(screen.getByLabelText('Template client'), { target: { value: 'Client' } });
    fireEvent.change(screen.getByLabelText('Template exam'), { target: { value: 'Exam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Template (1)' }));

    expect(downloadTemplate).toHaveBeenCalledWith(
      [
        expect.objectContaining({ id: 'requirement-1' }),
        expect.objectContaining({ id: 'requirement-3' }),
      ],
      expect.any(Array),
      expect.any(Array)
    );
  });

  it('expands one TC template row into its date schedule and calculates per-candidate cost', async () => {
    const makeRow = (
      examDate: string,
      scheduledCandidates: number,
      localVendorCost: number,
      localVendorCostProvided: boolean,
      rowIndex: number
    ): BulkInstallationRow => ({
      clientName: 'Client',
      examName: 'Exam',
      tcCode: 'TC-100',
      examDate,
      scheduledCandidates,
      scheduledCandidatesProvided: true,
      installationType: 'Full Vendor',
      vendorName: 'Test Vendor',
      cameraCount: 10,
      cameraCountProvided: true,
      proxyProvided: false,
      proxyProvidedValue: 'No',
      internetProvided: false,
      internetProvidedValue: 'No',
      storageProvided: false,
      storageProvidedValue: '',
      storageType: '',
      storageQuantity: 0,
      storageSize: 0,
      storageUnit: '',
      storageItems: [],
      localVendorCost,
      localVendorCostProvided,
      minimumCost: 0,
      minimumCostProvided: false,
      remarks: '',
      _rowIndex: rowIndex,
    });
    vi.spyOn(excel, 'parseBulkInstallationFile').mockResolvedValue([
      makeRow('2026-02-01, 2026-02-02', 500, 1200, true, 2),
    ]);
    const file = new File(['bulk upload'], 'bulk-installation.xlsx');

    const { container } = render(<MemoryRouter><BulkUploadPage /></MemoryRouter>);
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, { target: { files: [file] } });

    expect(await screen.findAllByText('NEW')).toHaveLength(2);
    expect(screen.getAllByText(/₹\s*2\.40/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Valid Rows' }));

    await waitFor(() => expect(updatedData?.installations).toHaveLength(1));
    expect(updatedData?.installations[0].localVendorCost).toBe(1200);
    expect(updatedData?.examDates.map(date => date.scheduledCandidates)).toEqual([200, 300]);
    expect(updatedData?.quoteRevisions[0].totalCandidates).toBe(500);
  });

  it('imports a row with only vendor and local cost when optional columns are blank', async () => {
    vi.spyOn(excel, 'parseBulkInstallationFile').mockResolvedValue([{
      clientName: 'Other Client',
      examName: 'Other Exam',
      tcCode: 'TC-200',
      examDate: '',
      scheduledCandidates: 0,
      scheduledCandidatesProvided: false,
      installationType: '',
      vendorName: 'Test Vendor',
      cameraCount: 0,
      cameraCountProvided: false,
      proxyProvided: false,
      proxyProvidedValue: '',
      internetProvided: false,
      internetProvidedValue: '',
      storageProvided: false,
      storageProvidedValue: '',
      storageType: '',
      storageQuantity: 0,
      storageSize: 0,
      storageUnit: '',
      storageItems: [],
      localVendorCost: 1200,
      localVendorCostProvided: true,
      minimumCost: 0,
      minimumCostProvided: false,
      remarks: '',
      _rowIndex: 2,
    }]);
    const file = new File(['bulk upload'], 'bulk-installation.xlsx');
    const { container } = render(<MemoryRouter><BulkUploadPage /></MemoryRouter>);
    fireEvent.change(container.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [file] },
    });

    expect(await screen.findByText('NEW')).toBeInTheDocument();
    expect(screen.getByText('Errors:')).toHaveTextContent('0');
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Valid Rows' }));

    await waitFor(() => expect(updatedData?.installations).toHaveLength(1));
    expect(updatedData?.installations[0]).toMatchObject({
      vendorId: 'vendor-1',
      localVendorCost: 1200,
      installationType: 'Full Vendor',
    });
    expect(updatedData?.examDates).toEqual([]);
  });

  it('matches blank TC codes by venue and keeps costs separate across venues', async () => {
    data.requirements.push({
      id: 'requirement-4', zone: 'East 1', state: 'State', city: 'City',
      tcCode: 'TC-300', tcName: 'Another Venue', clientName: 'Client', examName: 'Exam',
      createdBy: 'user-1', createdAt: '2026-01-01', updatedAt: '2026-01-01',
    });
    const makeVenueRow = (
      tcName: string,
      examDate: string,
      localVendorCost: number,
      rowIndex: number
    ): BulkInstallationRow => ({
      clientName: 'Client',
      examName: 'Exam',
      tcCode: '',
      tcName,
      examDate,
      scheduledCandidates: 0,
      scheduledCandidatesProvided: false,
      installationType: '',
      vendorName: 'Test Vendor',
      cameraCount: 0,
      cameraCountProvided: false,
      proxyProvided: false,
      proxyProvidedValue: '',
      internetProvided: false,
      internetProvidedValue: '',
      storageProvided: false,
      storageProvidedValue: '',
      storageType: '',
      storageQuantity: 0,
      storageSize: 0,
      storageUnit: '',
      storageItems: [],
      localVendorCost,
      localVendorCostProvided: true,
      minimumCost: 0,
      minimumCostProvided: false,
      remarks: '',
      _rowIndex: rowIndex,
    });
    vi.spyOn(excel, 'parseBulkInstallationFile').mockResolvedValue([
      makeVenueRow('Test Venue', '2026-02-01, 2026-02-02', 1200, 2),
      makeVenueRow('Another Venue', '', 2200, 3),
    ]);
    const file = new File(['bulk upload'], 'bulk-installation.xlsx');
    const { container } = render(<MemoryRouter><BulkUploadPage /></MemoryRouter>);
    fireEvent.change(container.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [file] },
    });

    expect(await screen.findAllByText('NEW')).toHaveLength(3);
    expect(screen.getByText('Errors:')).toHaveTextContent('0');
    fireEvent.click(screen.getByRole('button', { name: 'Import 3 Valid Rows' }));

    await waitFor(() => expect(updatedData?.installations).toHaveLength(2));
    expect(updatedData?.installations.map(installation => installation.localVendorCost)).toEqual([1200, 2200]);
    expect(updatedData?.examDates.map(date => date.scheduledCandidates)).toEqual([200, 300]);
  });
});
