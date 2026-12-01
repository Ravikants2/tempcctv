import { describe, expect, it } from 'vitest';
import type { InstallationRecord, RequirementMaster } from '../types';
import { buildClientExamReport, clientExamReportCsv } from './reports';

const requirement = (id: string, tcCode: string, clientName = 'NTA', examName = 'Exam 1'): RequirementMaster => ({
  id,
  zone: 'North 1',
  state: 'Delhi',
  city: 'Delhi',
  tcCode,
  tcName: `Venue ${tcCode}`,
  clientName,
  examName,
  createdBy: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const installation = (
  id: string,
  requirementId: string,
  overrides: Partial<InstallationRecord> = {}
): InstallationRecord => ({
  id,
  requirementId,
  installationType: 'Full Vendor',
  vendorId: 'vendor-1',
  cameraCount: 2,
  proxyProvided: false,
  internetProvided: false,
  storageProvided: false,
  localVendorCost: 5000,
  createdBy: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'admin',
  updatedAt: '2026-01-01T00:00:00.000Z',
  approvalStatus: 'pending',
  ...overrides,
});

describe('buildClientExamReport', () => {
  it('counts unique venues by quote, approved work-order, and installation stage', () => {
    const report = buildClientExamReport(
      [
        requirement('req-1', 'A'),
        requirement('req-1-duplicate', 'a', ' nta ', 'exam 1'),
        requirement('req-2', 'B'),
        requirement('req-3', 'C'),
        requirement('other-client', 'D', 'Other'),
      ],
      [
        installation('quote-pending', 'req-1'),
        installation('approved-not-released', 'req-1-duplicate', { approvalStatus: 'approved' }),
        installation('released', 'req-2', {
          approvalStatus: 'approved',
          workOrderDownloadedAt: '2026-02-01T00:00:00.000Z',
        }),
        installation('installed', 'req-3', {
          approvalStatus: 'approved',
          workOrderDownloadedAt: '2026-02-01T00:00:00.000Z',
          tempCctvInstalledAt: '2026-02-02',
        }),
        installation('not-approved', 'req-3', { approvalStatus: 'pending' }),
      ],
      'NTA',
      'Exam 1'
    );

    expect(report).toEqual({
      clientName: 'NTA',
      examName: 'Exam 1',
      venueCount: 3,
      quotationsReceived: 3,
      quotationsPending: 0,
      workOrdersReleased: 2,
      workOrdersPendingRelease: 1,
      installationsDone: 1,
      installationsPending: 1,
    });
  });

  it('counts venues without quotation records as pending and emits CSV-safe summary values', () => {
    const report = buildClientExamReport(
      [requirement('req-1', 'A,1', 'NTA, Ltd', 'Exam "A"'), requirement('req-2', 'B')],
      [],
      'NTA, Ltd',
      'Exam "A"'
    );

    expect(report.quotationsPending).toBe(1);
    expect(clientExamReportCsv(report)).toContain('"NTA, Ltd","Exam ""A"""');
    expect(clientExamReportCsv(report).split('\r\n')).toHaveLength(2);
  });
});
