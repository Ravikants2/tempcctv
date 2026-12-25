import type {
  CCTVApprovalStatus,
  TCCenterCCTVDetail,
  TCCenterCCTVExcelRow,
  TCCenterCCTVRecordingEntry,
} from '../types';

export function getCCTVApprovalStatusLabel(status: CCTVApprovalStatus): string {
  const labels: Record<CCTVApprovalStatus, string> = {
    draft: 'Draft',
    pending: 'Pending Ops./Admin Approval',
    surveillance_pending: 'Pending Surveillance Team Approval',
    approved: 'Approved',
    returned: 'Sent Back',
  };
  return labels[status];
}

export interface CCTVRecordingSummary {
  recordingHours: number;
  footageSizeGb: number;
  footageSizePerCameraPerHourMb: number;
  screenshotIndex: number;
}

export function getCCTVRecordingEntries(detail: TCCenterCCTVDetail): TCCenterCCTVRecordingEntry[] {
  const legacyScreenshots = detail.screenshots || [];
  if (Array.isArray(detail.recordings)) {
    return Array.from({ length: 3 }, (_, index) => {
      const entry = detail.recordings?.[index] || {};
      return { ...entry, screenshot: entry.screenshot || legacyScreenshots[index] };
    });
  }
  return [
    {
      recordingHours: detail.recordingHours,
      footageSizeGb: detail.footageSizeGb,
      screenshot: legacyScreenshots[0],
    },
    { screenshot: legacyScreenshots[1] },
    { screenshot: legacyScreenshots[2] },
  ];
}

export function getMaximumCCTVRecording(
  entries: TCCenterCCTVRecordingEntry[],
  cameraCount: number
): CCTVRecordingSummary | undefined {
  let maximum: CCTVRecordingSummary | undefined;
  entries.forEach((entry, screenshotIndex) => {
    if (entry.recordingHours === undefined || entry.footageSizeGb === undefined) return;
    const requirement = calculateFootageSizePerCameraPerHourMb(
      entry.footageSizeGb,
      cameraCount,
      entry.recordingHours
    );
    if (requirement === undefined || (maximum && requirement <= maximum.footageSizePerCameraPerHourMb)) return;
    maximum = {
      recordingHours: entry.recordingHours,
      footageSizeGb: entry.footageSizeGb,
      footageSizePerCameraPerHourMb: requirement,
      screenshotIndex,
    };
  });
  return maximum;
}

export function getCCTVDetailSummary(detail: TCCenterCCTVDetail): CCTVRecordingSummary | undefined {
  return getMaximumCCTVRecording(getCCTVRecordingEntries(detail), detail.cameraCount);
}

export function hasCompleteCCTVEvidence(detail: TCCenterCCTVDetail): boolean {
  return getCCTVRecordingEntries(detail).every(entry =>
    Boolean(entry.screenshot) &&
    entry.recordingHours !== undefined &&
    entry.footageSizeGb !== undefined &&
    calculateFootageSizePerCameraPerHourMb(entry.footageSizeGb, detail.cameraCount, entry.recordingHours) !== undefined
  );
}

export function getLatestCCTVDetails(details: TCCenterCCTVDetail[]): TCCenterCCTVDetail[] {
  const latestByCode = new Map<string, TCCenterCCTVDetail>();
  details.forEach(detail => {
    const key = detail.tcCode.trim().toLocaleLowerCase();
    const current = latestByCode.get(key);
    if (!current ||
      (detail.revision || 1) > (current.revision || 1) ||
      ((detail.revision || 1) === (current.revision || 1) && detail.createdAt > current.createdAt)) {
      latestByCode.set(key, detail);
    }
  });
  return [...latestByCode.values()];
}

export function calculateFootageSizePerCameraPerHourMb(
  footageSizeGb: number,
  cameraCount: number,
  recordingHours: number
): number | undefined {
  if (
    !Number.isFinite(footageSizeGb) ||
    footageSizeGb < 0 ||
    !Number.isFinite(cameraCount) ||
    cameraCount <= 0 ||
    !Number.isFinite(recordingHours) ||
    recordingHours <= 0
  ) {
    return undefined;
  }
  return Math.ceil((footageSizeGb / cameraCount / recordingHours) * 1024);
}

export const CCTV_DETAIL_COLUMNS: Array<{ key: keyof TCCenterCCTVExcelRow; label: string }> = [
  { key: 'zone', label: 'Zone' },
  { key: 'state', label: 'State' },
  { key: 'city', label: 'City' },
  { key: 'tcCode', label: 'TC Code' },
  { key: 'tcType', label: 'TC Type' },
  { key: 'tcName', label: 'TC Name' },
  { key: 'nodes', label: 'No. of Nodes' },
  { key: 'cctvSetupType', label: 'CCTV Setup Type' },
  { key: 'cameraCount', label: '# Camera Count' },
  { key: 'footageSizeGb', label: 'Footage Size (GB)' },
  { key: 'footageSizePerCameraPerHourMb', label: 'Footage Size Per Camera Per Hr (MB)' },
];

export const MASTER_DATA_COLUMNS: Array<{ key: keyof TCCenterCCTVExcelRow; label: string }> = [
  ...CCTV_DETAIL_COLUMNS
    .filter(({ key }) => key !== 'cctvSetupType' && key !== 'footageSizeGb')
    .map(column =>
      column.key === 'footageSizePerCameraPerHourMb'
        ? { key: 'perHourFootageSizeGb' as const, label: 'Per Hr  footage Size(GB)' }
        : column
    ),
];

export const EMPTY_CCTV_FILTER_VALUE = '__empty__';

export type CCTVDetailsFilters = Record<keyof TCCenterCCTVExcelRow, string>;

export function createEmptyCCTVDetailsFilters(): CCTVDetailsFilters {
  return {
    zone: '',
    state: '',
    city: '',
    tcCode: '',
    tcType: '',
    tcName: '',
    nodes: '',
    cctvSetupType: '',
    cameraCount: '',
    recordingHours: '',
    footageSizeGb: '',
    footageSizePerCameraPerHourMb: '',
    perHourFootageSizeGb: '',
    screenshot1RecordingHours: '',
    screenshot1FootageSizeGb: '',
    screenshot2RecordingHours: '',
    screenshot2FootageSizeGb: '',
    screenshot3RecordingHours: '',
    screenshot3FootageSizeGb: '',
  };
}

export function calculatePerHourFootageSizeGb(
  cameraCount: string | number,
  footageSizePerCameraPerHourMb: string | number
): number | undefined {
  if (cameraCount === '' || footageSizePerCameraPerHourMb === '') return undefined;
  const cameras = Number(cameraCount);
  const mbPerCameraPerHour = Number(footageSizePerCameraPerHourMb);
  if (
    !Number.isFinite(cameras) ||
    !Number.isFinite(mbPerCameraPerHour) ||
    cameras < 0 ||
    mbPerCameraPerHour < 0
  ) return undefined;
  return Math.round((cameras * mbPerCameraPerHour / 1024) * 100) / 100;
}

function matchesSelectedValue(row: TCCenterCCTVExcelRow, key: keyof TCCenterCCTVExcelRow, selected: string): boolean {
  if (!selected) return true;
  const value = String(row[key]);
  if (key === 'tcCode' && selected !== EMPTY_CCTV_FILTER_VALUE) {
    const numericSearch = normalizeNumericTCCodeSearch(selected);
    return numericSearch.length > 0 && normalizeNumericTCCodeSearch(value).includes(numericSearch);
  }
  return selected === EMPTY_CCTV_FILTER_VALUE ? value === '' : value === selected;
}

export function normalizeNumericTCCodeSearch(value: string): string {
  return value.replace(/\D/g, '');
}

export function filterCCTVDetails(
  rows: TCCenterCCTVExcelRow[],
  filters: CCTVDetailsFilters,
  columns: Array<{ key: keyof TCCenterCCTVExcelRow }> = CCTV_DETAIL_COLUMNS
): TCCenterCCTVExcelRow[] {
  return rows.filter(row => columns.every(({ key }) =>
    matchesSelectedValue(row, key, filters[key])
  ));
}

export function getCCTVDetailsFilterOptions(
  rows: TCCenterCCTVExcelRow[],
  filters: CCTVDetailsFilters,
  key: keyof TCCenterCCTVExcelRow,
  columns: Array<{ key: keyof TCCenterCCTVExcelRow }> = CCTV_DETAIL_COLUMNS
): Array<{ value: string; label: string }> {
  const columnIndex = columns.findIndex(column => column.key === key);
  const relevantRows = rows.filter(row =>
    columns.slice(0, columnIndex).every(column =>
      matchesSelectedValue(row, column.key, filters[column.key])
    )
  );
  return [...new Set(relevantRows.map(row => String(row[key])))]
    .sort((left, right) => left.localeCompare(right))
    .map(value => ({
      value: value || EMPTY_CCTV_FILTER_VALUE,
      label: value || '(Blank)',
    }));
}

export function updateCCTVDetailsFilter(
  filters: CCTVDetailsFilters,
  key: keyof TCCenterCCTVExcelRow,
  value: string,
  columns: Array<{ key: keyof TCCenterCCTVExcelRow }> = CCTV_DETAIL_COLUMNS
): CCTVDetailsFilters {
  const columnIndex = columns.findIndex(column => column.key === key);
  const next = { ...filters, [key]: value };
  columns.slice(columnIndex + 1).forEach(column => {
    next[column.key] = '';
  });
  return next;
}
