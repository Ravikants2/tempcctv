import { describe, expect, it } from 'vitest';
import type { TCCenterCCTVDetail, TCCenterMaster } from '../types';
import {
  getHddDashboardMetrics,
  getHddDashboardRows,
  getHddDashboardZoneStats,
  getHddRequirementBandCounts,
  type HddDashboardFilters,
} from './hddDashboard';

const filters: HddDashboardFilters = {
  zone: '',
  state: '',
  city: '',
  tcStatus: '',
  startDate: '',
  endDate: '',
};

function center(id: string, tcCode: string, zone: string, createdAt: string, options: Partial<TCCenterMaster> = {}): TCCenterMaster {
  return {
    id,
    zone,
    state: 'State',
    city: 'City',
    tcCode,
    tcType: 'iDZ',
    tcName: `Center ${tcCode}`,
    tcStatus: 'Active',
    createdBy: 'user',
    createdAt,
    updatedAt: createdAt,
    ...options,
  };
}

function detail(
  id: string,
  tcCode: string,
  revision: number,
  approvalStatus: TCCenterCCTVDetail['approvalStatus'],
  requirement: number,
  createdAt: string
): TCCenterCCTVDetail {
  return {
    id,
    tcCode,
    nodes: 1,
    cctvSetupType: 'Venue',
    cameraCount: 10,
    recordingHours: 1024,
    footageSizeGb: requirement * 10,
    revision,
    approvalStatus,
    createdBy: 'user',
    createdAt,
    updatedAt: createdAt,
  };
}

describe('HDD dashboard aggregation', () => {
  it('uses the latest revision and applies submission/center-created date filters', () => {
    const centers = [
      center('a', '1001', 'East 1', '2025-01-01'),
      center('b', '1002', 'East 1', '2026-02-06', { cctvEditEnabled: true }),
      center('c', '1003', 'West 1', '2026-02-01', { tcStatus: 'Inactive' }),
      center('d', '1004', 'West 1', '2026-03-01'),
    ];
    const details = [
      detail('a-v1', '1001', 1, 'approved', 90, '2026-02-02T00:00:00.000Z'),
      detail('a-v2', '1001', 2, 'pending', 175, '2026-02-05T00:00:00.000Z'),
      detail('c-v1', '1003', 1, 'returned', 50, '2026-02-08T00:00:00.000Z'),
      detail('d-v1', '1004', 1, 'approved', 200, '2026-03-02T00:00:00.000Z'),
    ];
    const rows = getHddDashboardRows(centers, details, {
      ...filters,
      startDate: '2026-02-01',
      endDate: '2026-02-10',
    });

    expect(rows.map(row => [row.center.tcCode, row.detail?.id])).toEqual([
      ['1001', 'a-v2'],
      ['1002', undefined],
      ['1003', 'c-v1'],
    ]);
    expect(getHddDashboardMetrics(rows)).toEqual({
      totalCenters: 3,
      received: 2,
      totalNodes: 2,
      totalCameras: 20,
      estimatedMbPerHour: 2250,
      pendingToReceive: 1,
      approved: 0,
      drafts: 0,
      pendingApproval: 1,
      pendingSurveillanceApproval: 0,
      sentBack: 1,
      reopened: 1,
      over150Mb: 1,
      over150MbPendingApproval: 1,
    });
    expect(getHddRequirementBandCounts(rows).map(band => band.count)).toEqual([1, 0, 0, 1]);
    expect(getHddDashboardZoneStats(rows)).toEqual([
      {
        zone: 'East 1',
        totalCenters: 2,
        received: 1,
        pendingToReceive: 1,
        approved: 0,
        drafts: 0,
        pendingApproval: 1,
        pendingSurveillanceApproval: 0,
        sentBack: 0,
        reopened: 1,
        over150Mb: 1,
        over150MbPendingApproval: 1,
      },
      {
        zone: 'West 1',
        totalCenters: 1,
        received: 1,
        pendingToReceive: 0,
        approved: 0,
        drafts: 0,
        pendingApproval: 0,
        pendingSurveillanceApproval: 0,
        sentBack: 1,
        reopened: 0,
        over150Mb: 0,
        over150MbPendingApproval: 0,
      },
    ]);
  });

  it('counts drafts separately from approval-pending records', () => {
    const rows = getHddDashboardRows(
      [center('draft-center', '1001', 'East 1', '2026-01-01')],
      [detail('draft-detail', '1001', 1, 'draft', 50, '2026-01-02T00:00:00.000Z')],
      filters
    );

    expect(getHddDashboardMetrics(rows)).toMatchObject({ received: 1, drafts: 1, pendingApproval: 0 });
    expect(getHddDashboardZoneStats(rows)[0]).toMatchObject({ drafts: 1, pendingApproval: 0 });
  });

  it('counts the Surveillance Team approval stage separately', () => {
    const rows = getHddDashboardRows(
      [center('surveillance-center', '1001', 'East 1', '2026-01-01')],
      [detail('surveillance-detail', '1001', 1, 'surveillance_pending', 50, '2026-01-02T00:00:00.000Z')],
      filters
    );

    expect(getHddDashboardMetrics(rows)).toMatchObject({
      pendingApproval: 0,
      pendingSurveillanceApproval: 1,
      approved: 0,
    });
    expect(getHddDashboardZoneStats(rows)[0]).toMatchObject({
      pendingApproval: 0,
      pendingSurveillanceApproval: 1,
    });
  });

  it('filters centers by zone, location, and TC Status', () => {
    const centers = [
      center('a', '1001', 'East 1', '2026-01-01'),
      center('b', '1002', 'West 1', '2026-01-01', { tcStatus: 'Inactive' }),
    ];

    expect(getHddDashboardRows(centers, [], {
      ...filters,
      zone: 'West 1',
      state: 'State',
      city: 'City',
      tcStatus: 'Inactive',
    }).map(row => row.center.tcCode)).toEqual(['1002']);
  });

  it('uses the requested inclusive band edges and strict greater-than-150 threshold', () => {
    const values = [0, 50, 50.1, 100, 100.1, 150, 150.01];
    const centers = values.map((_, index) =>
      center(String(index), String(6000 + index), 'East 1', '2026-01-01')
    );
    const details = values.map((value, index) =>
      detail(`detail-${index}`, String(6000 + index), 1, 'pending', value, '2026-01-01')
    );
    const rows = getHddDashboardRows(centers, details, filters);

    expect(getHddRequirementBandCounts(rows).map(band => band.count)).toEqual([2, 2, 2, 1]);
    expect(getHddDashboardMetrics(rows).over150MbPendingApproval).toBe(1);
  });
});
