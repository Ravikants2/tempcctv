import type { TCCenterCCTVDetail, TCCenterCCTVExcelRow } from '../types';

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
  { key: 'recordingHours', label: 'Hrs of Recording' },
  { key: 'footageSizeGb', label: 'Footage Size (GB)' },
  { key: 'footageSizePerCameraPerHourMb', label: 'Footage Size Per Camera Per Hr (MB)' },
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
  };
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
  filters: CCTVDetailsFilters
): TCCenterCCTVExcelRow[] {
  return rows.filter(row => CCTV_DETAIL_COLUMNS.every(({ key }) =>
    matchesSelectedValue(row, key, filters[key])
  ));
}

export function getCCTVDetailsFilterOptions(
  rows: TCCenterCCTVExcelRow[],
  filters: CCTVDetailsFilters,
  key: keyof TCCenterCCTVExcelRow
): Array<{ value: string; label: string }> {
  const columnIndex = CCTV_DETAIL_COLUMNS.findIndex(column => column.key === key);
  const relevantRows = rows.filter(row =>
    CCTV_DETAIL_COLUMNS.slice(0, columnIndex).every(column =>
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
  value: string
): CCTVDetailsFilters {
  const columnIndex = CCTV_DETAIL_COLUMNS.findIndex(column => column.key === key);
  const next = { ...filters, [key]: value };
  CCTV_DETAIL_COLUMNS.slice(columnIndex + 1).forEach(column => {
    next[column.key] = '';
  });
  return next;
}
