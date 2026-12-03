import type { CCTVApprovalStatus, TCCenterCCTVDetail, TCCenterMaster } from '../types';
import { getCCTVDetailSummary, getLatestCCTVDetails } from './cctvDetails';

export interface HddDashboardFilters {
  zone: string;
  state: string;
  city: string;
  tcStatus: string;
  startDate: string;
  endDate: string;
}

export interface HddDashboardRow {
  center: TCCenterMaster;
  detail?: TCCenterCCTVDetail;
  dataDate: string;
}

export interface HddDashboardMetrics {
  totalCenters: number;
  received: number;
  totalNodes: number;
  totalCameras: number;
  estimatedMbPerHour: number;
  pendingToReceive: number;
  approved: number;
  drafts: number;
  pendingApproval: number;
  pendingSurveillanceApproval: number;
  sentBack: number;
  reopened: number;
  over150Mb: number;
  over150MbPendingApproval: number;
}

export interface HddDashboardZoneStats {
  zone: string;
  totalCenters: number;
  received: number;
  pendingToReceive: number;
  approved: number;
  drafts: number;
  pendingApproval: number;
  pendingSurveillanceApproval: number;
  sentBack: number;
  reopened: number;
  over150Mb: number;
  over150MbPendingApproval: number;
}

export const HDD_REQUIREMENT_BANDS = [
  { key: 'up-to-50', label: '0–50 MB', min: 0, max: 50 },
  { key: 'over-50-to-100', label: '>50–100 MB', min: 50, max: 100 },
  { key: 'over-100-to-150', label: '>100–150 MB', min: 100, max: 150 },
  { key: 'over-150', label: '>150 MB', min: 150, max: Infinity },
] as const;

function getRequirementMb(detail?: TCCenterCCTVDetail): number | undefined {
  if (!detail) return undefined;
  return getCCTVDetailSummary(detail)?.footageSizePerCameraPerHourMb;
}

export function getHddDashboardRows(
  centers: TCCenterMaster[],
  details: TCCenterCCTVDetail[],
  filters: HddDashboardFilters
): HddDashboardRow[] {
  const latestDetails = new Map(getLatestCCTVDetails(details).map(detail => [
    detail.tcCode.trim().toLocaleLowerCase(),
    detail,
  ]));

  return centers
    .filter(center =>
      (!filters.zone || center.zone === filters.zone) &&
      (!filters.state || center.state === filters.state) &&
      (!filters.city || center.city === filters.city) &&
      (!filters.tcStatus || center.tcStatus === filters.tcStatus)
    )
    .map(center => {
      const detail = latestDetails.get(center.tcCode.trim().toLocaleLowerCase());
      const dateValue = detail?.createdAt || center.createdAt;
      const dataDate = dateValue.slice(0, 10);
      return { center, detail, dataDate };
    })
    .filter(row =>
      (!filters.startDate || (row.dataDate && row.dataDate >= filters.startDate)) &&
      (!filters.endDate || (row.dataDate && row.dataDate <= filters.endDate))
    )
    .sort((left, right) =>
      left.center.zone.localeCompare(right.center.zone) ||
      left.center.tcCode.localeCompare(right.center.tcCode, undefined, { numeric: true, sensitivity: 'base' })
    );
}

export function getHddDashboardMetrics(rows: HddDashboardRow[]): HddDashboardMetrics {
  const withData = rows.filter(row => row.detail);
  const over150Mb = withData.filter(row => (getRequirementMb(row.detail) ?? 0) > 150);
  return {
    totalCenters: rows.length,
    received: withData.length,
    totalNodes: withData.reduce((total, row) => total + (row.detail?.nodes ?? 0), 0),
    totalCameras: withData.reduce((total, row) => total + (row.detail?.cameraCount ?? 0), 0),
    estimatedMbPerHour: withData.reduce((total, row) =>
      total + (row.detail?.cameraCount ?? 0) * (getRequirementMb(row.detail) ?? 0), 0
    ),
    pendingToReceive: rows.length - withData.length,
    approved: withData.filter(row => row.detail?.approvalStatus === 'approved').length,
    drafts: withData.filter(row => row.detail?.approvalStatus === 'draft').length,
    pendingApproval: withData.filter(row => row.detail?.approvalStatus === 'pending').length,
    pendingSurveillanceApproval: withData.filter(row => row.detail?.approvalStatus === 'surveillance_pending').length,
    sentBack: withData.filter(row => row.detail?.approvalStatus === 'returned').length,
    reopened: rows.filter(row => row.center.cctvEditEnabled).length,
    over150Mb: over150Mb.length,
    over150MbPendingApproval: over150Mb.filter(row => row.detail?.approvalStatus === 'pending').length,
  };
}

export function getHddRequirementBandCounts(rows: HddDashboardRow[]): Array<{ key: string; label: string; count: number }> {
  return HDD_REQUIREMENT_BANDS.map(band => ({
    key: band.key,
    label: band.label,
    count: rows.filter(row => {
      const requirement = getRequirementMb(row.detail);
      if (requirement === undefined || requirement < 0) return false;
      return requirement > band.min && requirement <= band.max ||
        (band.min === 0 && requirement === 0);
    }).length,
  }));
}

export function getHddDashboardZoneStats(rows: HddDashboardRow[]): HddDashboardZoneStats[] {
  const byZone = new Map<string, HddDashboardRow[]>();
  rows.forEach(row => {
    const zoneRows = byZone.get(row.center.zone) || [];
    zoneRows.push(row);
    byZone.set(row.center.zone, zoneRows);
  });
  return [...byZone.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([zone, zoneRows]) => ({
      zone,
      totalCenters: zoneRows.length,
      received: zoneRows.filter(row => row.detail).length,
      pendingToReceive: zoneRows.filter(row => !row.detail).length,
      approved: zoneRows.filter(row => row.detail?.approvalStatus === 'approved').length,
      drafts: zoneRows.filter(row => row.detail?.approvalStatus === 'draft').length,
      pendingApproval: zoneRows.filter(row => row.detail?.approvalStatus === 'pending').length,
      pendingSurveillanceApproval: zoneRows.filter(row => row.detail?.approvalStatus === 'surveillance_pending').length,
      sentBack: zoneRows.filter(row => row.detail?.approvalStatus === 'returned').length,
      reopened: zoneRows.filter(row => row.center.cctvEditEnabled).length,
      over150Mb: zoneRows.filter(row => {
        const requirement = getRequirementMb(row.detail);
        return requirement !== undefined && requirement > 150;
      }).length,
      over150MbPendingApproval: zoneRows.filter(row =>
        Boolean(row.detail &&
          (getRequirementMb(row.detail) ?? 0) > 150 &&
          row.detail.approvalStatus === 'pending')
      ).length,
    }));
}

export function getHddDashboardStatusLabel(status?: CCTVApprovalStatus): string {
  if (status === 'draft') return 'Draft';
  if (status === 'approved') return 'Approved';
  if (status === 'returned') return 'Sent Back';
  if (status === 'surveillance_pending') return 'Pending Surveillance Approval';
  if (status === 'pending') return 'Pending Approval';
  return 'Pending Data';
}
