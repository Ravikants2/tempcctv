import { describe, expect, it } from 'vitest';
import type { InstallationRecord, RequirementMaster } from '../types';
import {
  buildClientExamReport,
  clientExamReportCsv,
  filterReportVenuesByDateRange,
} from './reports';

const requirement = (
  id: string,
  tcCode: string,
  clientName = 'NTA',
  examName = 'Exam 1',
  overrides: Partial<RequirementMaster> = {}
): RequirementMaster => ({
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
  ...overrides,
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

    expect(report).toMatchObject({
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
    expect(report.venues.map(venue => [venue.tcCode, venue.quotationStatus, venue.workOrderStatus, venue.installationStatus]))
      .toEqual([
        ['A', 'Received', 'Pending release', 'Not released'],
        ['B', 'Received', 'Released', 'Pending'],
        ['C', 'Received', 'Released', 'Done'],
      ]);
  });

  it('uses each venue schedule to derive the report date range and zone-wise venue details', () => {
    const report = buildClientExamReport(
      [
        requirement('req-1', 'A', 'NTA', 'Exam 1', { examDate: '2026-03-05', zone: 'North 1' }),
        requirement('req-1-second-date', 'a', ' nta ', 'exam 1', { examDate: '2026-03-07', zone: 'North 1' }),
        requirement('req-2', 'B', 'NTA', 'Exam 1', { examDate: '2026-03-06', zone: 'South 1' }),
      ],
      [],
      'NTA',
      'Exam 1'
    );

    expect(report.startDate).toBe('2026-03-05');
    expect(report.endDate).toBe('2026-03-07');
    expect(report.venues.map(venue => [venue.zone, venue.tcCode, venue.startDate, venue.endDate])).toEqual([
      ['North 1', 'A', '2026-03-05', '2026-03-07'],
      ['South 1', 'B', '2026-03-06', '2026-03-06'],
    ]);
  });

  it('filters venues when their scheduled date range overlaps the selected report dates', () => {
    const report = buildClientExamReport(
      [
        requirement('req-1', 'A', 'NTA', 'Exam 1', { examDate: '2026-03-05', zone: 'North 1' }),
        requirement('req-1-second-date', 'A', 'NTA', 'Exam 1', { examDate: '2026-03-07', zone: 'North 1' }),
        requirement('req-2', 'B', 'NTA', 'Exam 1', { examDate: '2026-03-10', zone: 'South 1' }),
      ],
      [],
      'NTA',
      'Exam 1'
    );

    expect(filterReportVenuesByDateRange(report.venues, '2026-03-06', '2026-03-08').map(venue => venue.tcCode))
      .toEqual(['A']);
  });

  it('counts venues without quotation records as pending and emits CSV-safe summary values', () => {
    const report = buildClientExamReport(
      [requirement('req-1', 'A,1', 'NTA, Ltd', 'Exam "A"'), requirement('req-2', 'B')],
      [],
      'NTA, Ltd',
      'Exam "A"'
    );

    expect(report.quotationsPending).toBe(1);
    const csv = clientExamReportCsv(report);
    expect(csv).toContain('"NTA, Ltd","Exam ""A"""');
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv.split('\r\n')[0].split(',')).toEqual([
      'Client', 'Exam', 'Exam Start Date', 'Exam End Date', 'Zone', 'TC Code', 'Venue',
      'City', 'Venue Start Date', 'Venue End Date', 'Quotation Status',
      'Latest Quotation Cost', 'Work Order Status', 'Installation Status',
    ]);
    expect(csv).not.toMatch(/Zone (Venues|Quotations|Work Orders|Installations)/);
  });
});
