import React, { useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Alert, Badge } from '../../components/ui/index';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormFields';
import { SortableTable } from '../../components/ui/SortableTable';
import { TablePagination } from '../../components/ui/TablePagination';
import {
  downloadTCCenterCCTVTemplate,
  downloadTemplate,
  exportTCCenterCCTVDataToExcel,
  exportTCCentersToExcel,
  parseTCCenterCCTVFile,
  parseTCCenterFile,
  type TCCenterCCTVImportRow,
} from '../../utils/excel';
import {
  TC_CENTER_STATUSES,
  type TCCenterCCTVDetail,
  type TCCenterCCTVExcelRow,
  type TCCenterMaster,
  type TCCenterStatus,
} from '../../types';
import { Download, Upload } from 'lucide-react';
import { hddPendriveTabs } from './hddPendriveTabs';

const PAGE_SIZE = 10;
const EMPTY_CCTV_FILTER_VALUE = '__empty__';

const CCTV_DETAIL_COLUMNS: Array<{ key: keyof TCCenterCCTVExcelRow; label: string }> = [
  { key: 'zone', label: 'Zone' },
  { key: 'state', label: 'State' },
  { key: 'city', label: 'City' },
  { key: 'tcCode', label: 'TC Code' },
  { key: 'tcType', label: 'TC Type' },
  { key: 'tcName', label: 'TC Name' },
  { key: 'nodes', label: 'No. of Nodes' },
  { key: 'cctvSetupType', label: 'CCTV Setup Type' },
  { key: 'cameraCount', label: '# Camera Count' },
  { key: 'perCameraPerHourRequirementMb', label: 'Per Camera per hrs requirement (in MB)' },
];

interface TCCenterFilters {
  zone: string;
  state: string;
  city: string;
  tcType: string;
  tcStatus: string;
}

const FILTER_DEPENDENTS: Record<keyof TCCenterFilters, Array<keyof TCCenterFilters>> = {
  zone: ['state', 'city', 'tcType', 'tcStatus'],
  state: ['city', 'tcType', 'tcStatus'],
  city: ['tcType', 'tcStatus'],
  tcType: ['tcStatus'],
  tcStatus: [],
};

interface TCCenterPreview extends Omit<Partial<TCCenterMaster>, 'tcStatus'> {
  tcStatus?: string;
  status: 'NEW' | 'UPDATE' | 'ERROR';
  error?: string;
}

type ValidTCCenterPreview = TCCenterPreview & Required<Pick<
  TCCenterMaster,
  'zone' | 'state' | 'city' | 'tcCode' | 'tcType' | 'tcName' | 'tcStatus'
>>;

interface TCCenterCCTVPreview extends TCCenterCCTVImportRow {
  zone: string;
  state: string;
  city: string;
  tcCode: string;
  tcType: string;
  tcName: string;
  nodes: string;
  cctvSetupType: string;
  cameraCount: string;
  perCameraPerHourRequirementMb: string;
  status: 'NEW' | 'UPDATE' | 'ERROR';
  error?: string;
}

function isValidTCCenterStatus(value: string): value is TCCenterStatus {
  return TC_CENTER_STATUSES.some(status => status === value);
}

function isValidTCCenterPreview(row: TCCenterPreview): row is ValidTCCenterPreview {
  return row.status !== 'ERROR' &&
    [row.zone, row.state, row.city, row.tcCode, row.tcType, row.tcName]
      .every(value => typeof value === 'string' && value.trim().length > 0) &&
    typeof row.tcStatus === 'string' &&
    isValidTCCenterStatus(row.tcStatus);
}

function parseNonNegativeNumber(value: string, integer: boolean): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isInteger(parsed))) return undefined;
  return parsed;
}

export default function HddPendriveRequirementPage() {
  const { pathname } = useLocation();
  const { data, updateData, addAuditLog, currentUser, can } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cctvFileInputRef = useRef<HTMLInputElement>(null);
  const [activeSearch, setActiveSearch] = useState('');
  const [cctvColumnFilters, setCctvColumnFilters] = useState<Record<keyof TCCenterCCTVExcelRow, string>>({
    zone: '',
    state: '',
    city: '',
    tcCode: '',
    tcType: '',
    tcName: '',
    nodes: '',
    cctvSetupType: '',
    cameraCount: '',
    perCameraPerHourRequirementMb: '',
  });
  const [cctvPage, setCctvPage] = useState(1);
  const [filters, setFilters] = useState<TCCenterFilters>({
    zone: '',
    state: '',
    city: '',
    tcType: '',
    tcStatus: '',
  });
  const [preview, setPreview] = useState<TCCenterPreview[] | null>(null);
  const [cctvPreview, setCctvPreview] = useState<TCCenterCCTVPreview[] | null>(null);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [page, setPage] = useState(1);
  const activeTab = hddPendriveTabs.find(tab => pathname.endsWith(`/${tab.slug}`));

  if (!activeTab) {
    return <Navigate to={`/hdd-pendrive-requirement/${hddPendriveTabs[0].slug}`} replace />;
  }

  const getFilterOptions = (values: string[]) =>
    [...new Set(values)].sort((left, right) => left.localeCompare(right)).map(value => ({ value, label: value }));
  const centersInSelectedZone = data.tcCenters.filter(center => !filters.zone || center.zone === filters.zone);
  const centersInSelectedState = centersInSelectedZone.filter(center => !filters.state || center.state === filters.state);
  const centersInSelectedCity = centersInSelectedState.filter(center => !filters.city || center.city === filters.city);
  const centersInSelectedType = centersInSelectedCity.filter(center => !filters.tcType || center.tcType === filters.tcType);
  const filterOptions = {
    zone: getFilterOptions(data.tcCenters.map(center => center.zone)),
    state: getFilterOptions(centersInSelectedZone.map(center => center.state)),
    city: getFilterOptions(centersInSelectedState.map(center => center.city)),
    tcType: getFilterOptions(centersInSelectedCity.map(center => center.tcType)),
    tcStatus: getFilterOptions(centersInSelectedType.map(center => center.tcStatus)),
  };
  const visibleCenters = data.tcCenters.filter(center =>
    (!filters.zone || center.zone === filters.zone) &&
    (!filters.state || center.state === filters.state) &&
    (!filters.city || center.city === filters.city) &&
    (!filters.tcType || center.tcType === filters.tcType) &&
    (!filters.tcStatus || center.tcStatus === filters.tcStatus) &&
    [
      center.zone, center.state, center.city, center.tcCode, center.tcType, center.tcName, center.tcStatus,
    ].some(value => value.toLocaleLowerCase().includes(activeSearch.toLocaleLowerCase()))
  );
  const hasActiveFilters = Boolean(activeSearch || Object.values(filters).some(Boolean));
  const pageCount = Math.max(1, Math.ceil(visibleCenters.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = visibleCenters.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const updateFilter = (key: keyof TCCenterFilters, value: string) => {
    setFilters(previous => {
      if (previous[key] === value) return previous;
      const next = { ...previous, [key]: value };
      FILTER_DEPENDENTS[key].forEach(dependent => {
        next[dependent] = '';
      });
      return next;
    });
    setPage(1);
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPreview(null);
    try {
      const rows = await parseTCCenterFile(file);
      if (rows.length === 0) {
        setAlert({ type: 'error', msg: 'The selected file contains no TC Center rows.' });
        return;
      }

      const importedCodes = new Set<string>();
      const previewRows = rows.map(row => {
        const normalized = {
          zone: row.zone?.trim() || '',
          state: row.state?.trim() || '',
          city: row.city?.trim() || '',
          tcCode: row.tcCode?.trim() || '',
          tcType: row.tcType?.trim() || '',
          tcName: row.tcName?.trim() || '',
          tcStatus: row.tcStatus?.trim() || '',
        };
        const codeKey = normalized.tcCode.toLocaleLowerCase();
        const isDuplicateInFile = Boolean(codeKey && importedCodes.has(codeKey));
        if (codeKey) importedCodes.add(codeKey);
        if (isDuplicateInFile) {
          return { ...normalized, status: 'ERROR' as const, error: 'TC Code appears more than once in the upload file' };
        }
        if (Object.values(normalized).some(value => !value)) {
          return { ...normalized, status: 'ERROR' as const, error: 'All TC Center fields, including TC Status, are required' };
        }
        const canonicalStatus = TC_CENTER_STATUSES.find(status =>
          status.toLocaleLowerCase() === normalized.tcStatus.toLocaleLowerCase()
        );
        if (!canonicalStatus) {
          return {
            ...normalized,
            status: 'ERROR' as const,
            error: `TC Status must be ${TC_CENTER_STATUSES.join(', ')}`,
          };
        }

        const existing = data.tcCenters.find(center => center.tcCode.trim().toLocaleLowerCase() === codeKey);
        return {
          ...normalized,
          tcStatus: canonicalStatus,
          id: existing?.id,
          status: existing ? 'UPDATE' as const : 'NEW' as const,
        };
      });
      setPreview(previewRows);
    } catch {
      setAlert({ type: 'error', msg: 'Failed to read the file. Please use the TC Center template.' });
    } finally {
      event.target.value = '';
    }
  };

  const activeCenters = data.tcCenters.filter(center => center.tcStatus === 'Active');
  const cctvRows: TCCenterCCTVExcelRow[] = activeCenters.map(center => {
    const detail = data.cctvDetails.find(item =>
      item.tcCode.trim().toLocaleLowerCase() === center.tcCode.trim().toLocaleLowerCase()
    );
    return {
      zone: center.zone,
      state: center.state,
      city: center.city,
      tcCode: center.tcCode,
      tcType: center.tcType,
      tcName: center.tcName,
      nodes: detail?.nodes ?? '',
      cctvSetupType: detail?.cctvSetupType ?? '',
      cameraCount: detail?.cameraCount ?? '',
      perCameraPerHourRequirementMb: detail?.perCameraPerHourRequirementMb ?? '',
    };
  });
  const updateCCTVColumnFilter = (key: keyof TCCenterCCTVExcelRow, value: string) => {
    const columnIndex = CCTV_DETAIL_COLUMNS.findIndex(column => column.key === key);
    setCctvColumnFilters(previous => {
      if (previous[key] === value) return previous;
      const next = { ...previous, [key]: value };
      CCTV_DETAIL_COLUMNS.slice(columnIndex + 1).forEach(column => {
        next[column.key] = '';
      });
      return next;
    });
    setCctvPage(1);
  };
  const rowMatchesFilter = (row: TCCenterCCTVExcelRow, key: keyof TCCenterCCTVExcelRow) => {
    const selected = cctvColumnFilters[key];
    if (!selected) return true;
    const value = String(row[key]);
    return selected === EMPTY_CCTV_FILTER_VALUE ? value === '' : value === selected;
  };
  const filteredCctvRows = cctvRows.filter(row =>
    CCTV_DETAIL_COLUMNS.every(({ key }) => rowMatchesFilter(row, key))
  );
  const getCCTVColumnOptions = (key: keyof TCCenterCCTVExcelRow) => {
    const columnIndex = CCTV_DETAIL_COLUMNS.findIndex(column => column.key === key);
    const relevantRows = cctvRows.filter(row =>
      CCTV_DETAIL_COLUMNS.slice(0, columnIndex).every(column => rowMatchesFilter(row, column.key))
    );
    const values = [...new Set(relevantRows.map(row => String(row[key])))];
    return values
      .sort((left, right) => left.localeCompare(right))
      .map(value => ({
        value: value || EMPTY_CCTV_FILTER_VALUE,
        label: value || '(Blank)',
      }));
  };
  const cctvPageCount = Math.max(1, Math.ceil(filteredCctvRows.length / PAGE_SIZE));
  const currentCCTVPage = Math.min(cctvPage, cctvPageCount);
  const cctvPageRows = filteredCctvRows.slice(
    (currentCCTVPage - 1) * PAGE_SIZE,
    currentCCTVPage * PAGE_SIZE
  );

  const handleCCTVFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCctvPreview(null);
    try {
      const rows = await parseTCCenterCCTVFile(file);
      if (rows.length === 0) {
        setAlert({ type: 'error', msg: 'The selected file contains no CCTV Details rows.' });
        return;
      }

      const importedCodes = new Set<string>();
      const previewRows = rows.map(row => {
        const normalized = {
          zone: row.zone?.trim() || '',
          state: row.state?.trim() || '',
          city: row.city?.trim() || '',
          tcCode: row.tcCode?.trim() || '',
          tcType: row.tcType?.trim() || '',
          tcName: row.tcName?.trim() || '',
          nodes: row.nodes?.trim() || '',
          cctvSetupType: row.cctvSetupType?.trim() || '',
          cameraCount: row.cameraCount?.trim() || '',
          perCameraPerHourRequirementMb: row.perCameraPerHourRequirementMb?.trim() || '',
        };
        const codeKey = normalized.tcCode.toLocaleLowerCase();
        const duplicate = Boolean(codeKey && importedCodes.has(codeKey));
        if (codeKey) importedCodes.add(codeKey);
        const errorRow = (error: string): TCCenterCCTVPreview => ({
          ...normalized,
          status: 'ERROR',
          error,
        });
        if (duplicate) return errorRow('TC Code appears more than once in the upload file');
        if (Object.values(normalized).some(value => !value)) {
          return errorRow('All TC identity and CCTV Details fields are required');
        }

        const center = activeCenters.find(item =>
          item.tcCode.trim().toLocaleLowerCase() === codeKey
        );
        if (!center) return errorRow('TC Code is not an active TC Center');
        const identityMatches = [
          [normalized.zone, center.zone],
          [normalized.state, center.state],
          [normalized.city, center.city],
          [normalized.tcType, center.tcType],
          [normalized.tcName, center.tcName],
        ].every(([uploaded, master]) =>
          uploaded.trim().toLocaleLowerCase() === master.trim().toLocaleLowerCase()
        );
        if (!identityMatches) {
          return errorRow('TC identity details must match the active TC Center master');
        }
        const nodes = parseNonNegativeNumber(normalized.nodes, true);
        const cameraCount = parseNonNegativeNumber(normalized.cameraCount, true);
        const perCameraRequirement = parseNonNegativeNumber(normalized.perCameraPerHourRequirementMb, false);
        if (nodes === undefined || cameraCount === undefined || perCameraRequirement === undefined) {
          return errorRow('Nodes and camera count must be whole numbers; per-camera requirement must be a non-negative number');
        }

        const existing = data.cctvDetails.find(item =>
          item.tcCode.trim().toLocaleLowerCase() === codeKey
        );
        return { ...normalized, status: existing ? 'UPDATE' as const : 'NEW' as const };
      });
      setCctvPreview(previewRows);
    } catch {
      setAlert({ type: 'error', msg: 'Failed to read the file. Please use the CCTV Details template.' });
    } finally {
      event.target.value = '';
    }
  };

  const confirmCCTVImport = () => {
    if (!cctvPreview) return;
    if (!currentUser) {
      setAlert({ type: 'error', msg: 'Your session has expired. Sign in again before importing CCTV Details.' });
      return;
    }
    const importedDetails: TCCenterCCTVDetail[] = cctvPreview
      .filter(row => row.status !== 'ERROR')
      .map(row => {
        const existing = data.cctvDetails.find(item =>
          item.tcCode.trim().toLocaleLowerCase() === row.tcCode.toLocaleLowerCase()
        );
        const now = new Date().toISOString();
        return {
          id: existing?.id || uuidv4(),
          tcCode: row.tcCode,
          nodes: Number(row.nodes),
          cctvSetupType: row.cctvSetupType,
          cameraCount: Number(row.cameraCount),
          perCameraPerHourRequirementMb: Number(row.perCameraPerHourRequirementMb),
          createdBy: existing?.createdBy || currentUser.id,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
      });

    updateData(previous => {
      const importedById = new Map(importedDetails.map(detail => [detail.id, detail]));
      const cctvDetails = previous.cctvDetails.map(detail => importedById.get(detail.id) || detail);
      const existingIds = new Set(previous.cctvDetails.map(detail => detail.id));
      cctvDetails.push(...importedDetails.filter(detail => !existingIds.has(detail.id)));
      return { ...previous, cctvDetails };
    });
    importedDetails.forEach(detail => {
      const before = data.cctvDetails.find(existing => existing.id === detail.id);
      addAuditLog('IMPORT', 'TCCenterCCTVDetail', detail.id, before, detail);
    });
    setAlert({ type: 'success', msg: `Imported ${importedDetails.length} CCTV Details records.` });
    setCctvPreview(null);
  };

  const confirmImport = () => {
    if (!preview) return;
    if (!currentUser) {
      setAlert({ type: 'error', msg: 'Your session has expired. Sign in again before importing TC Centers.' });
      return;
    }
    const validRows = preview.filter(isValidTCCenterPreview);
    const importedCenters = validRows.map(row => {
      const existing = row.id ? data.tcCenters.find(center => center.id === row.id) : undefined;
      const now = new Date().toISOString();
      return {
        id: existing?.id || uuidv4(),
        zone: row.zone,
        state: row.state,
        city: row.city,
        tcCode: row.tcCode,
        tcType: row.tcType,
        tcName: row.tcName,
        tcStatus: row.tcStatus,
        createdBy: existing?.createdBy || currentUser.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
    });

    updateData(previous => {
      const importedById = new Map(importedCenters.map(center => [center.id, center]));
      const tcCenters = previous.tcCenters.map(center => importedById.get(center.id) || center);
      const existingIds = new Set(previous.tcCenters.map(center => center.id));
      tcCenters.push(...importedCenters.filter(center => !existingIds.has(center.id)));
      return { ...previous, tcCenters };
    });
    importedCenters.forEach(center => {
      const before = data.tcCenters.find(existing => existing.id === center.id);
      addAuditLog('IMPORT', 'TCCenterMaster', center.id, before, center);
    });
    setAlert({ type: 'success', msg: `Imported ${importedCenters.length} TC Centers.` });
    setPreview(null);
  };

  return (
    <div>
      {activeTab.slug === 'tc-center-details' ? (
        <section
          id="hdd-requirement-tab-panel"
          role="tabpanel"
          aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">TC Center details</h1>
              <p className="mt-1 text-sm text-slate-500">Manage TC Center locations, codes, and status.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => downloadTemplate('tc-center')}>
                <Download size={14} /> Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => exportTCCentersToExcel(visibleCenters)}>
                <Download size={14} /> Excel ({visibleCenters.length})
              </Button>
              {can('upload_requirements') && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={14} /> Upload
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </>
              )}
            </div>
          </div>

          {alert && <div className="mb-4"><Alert type={alert.type} onClose={() => setAlert(null)}>{alert.msg}</Alert></div>}

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Input
              aria-label="Search TC Centers"
              placeholder="Search TC Centers..."
              value={activeSearch}
              onChange={event => {
                setActiveSearch(event.target.value);
                setPage(1);
              }}
              className="w-full"
            />
            <Select
              aria-label="Zone"
              value={filters.zone}
              onChange={event => updateFilter('zone', event.target.value)}
              options={filterOptions.zone}
              placeholder="All Zones"
            />
            <Select
              aria-label="State"
              value={filters.state}
              onChange={event => updateFilter('state', event.target.value)}
              options={filterOptions.state}
              placeholder="All States"
            />
            <Select
              aria-label="City"
              value={filters.city}
              onChange={event => updateFilter('city', event.target.value)}
              options={filterOptions.city}
              placeholder="All Cities"
            />
            <Select
              aria-label="TC Type"
              value={filters.tcType}
              onChange={event => updateFilter('tcType', event.target.value)}
              options={filterOptions.tcType}
              placeholder="All TC Types"
            />
            <Select
              aria-label="TC Status"
              value={filters.tcStatus}
              onChange={event => updateFilter('tcStatus', event.target.value)}
              options={filterOptions.tcStatus}
              placeholder="All TC Statuses"
            />
          </div>

          {preview && (
            <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-2 font-semibold text-slate-900">Import Preview</h2>
              <div className="mb-3 flex flex-wrap gap-4 text-sm">
                <span>Total: {preview.length}</span>
                <span className="text-green-700">New: {preview.filter(row => row.status === 'NEW').length}</span>
                <span className="text-blue-700">Update: {preview.filter(row => row.status === 'UPDATE').length}</span>
                <span className="text-red-700">Errors: {preview.filter(row => row.status === 'ERROR').length}</span>
              </div>
              <div className="max-h-64 overflow-x-auto">
                <SortableTable className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50">
                      {['Status', 'Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status', 'Error'].map(heading => (
                        <th key={heading} className="px-2 py-1 text-left font-medium text-gray-600">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row, index) => (
                      <tr key={`${row.tcCode}-${index}`} className="border-t">
                        <td className="px-2 py-1">
                          <Badge variant={row.status === 'NEW' ? 'success' : row.status === 'UPDATE' ? 'info' : 'error'}>{row.status}</Badge>
                        </td>
                        <td className="px-2 py-1">{row.zone}</td>
                        <td className="px-2 py-1">{row.state}</td>
                        <td className="px-2 py-1">{row.city}</td>
                        <td className="px-2 py-1 font-mono">{row.tcCode}</td>
                        <td className="px-2 py-1">{row.tcType}</td>
                        <td className="px-2 py-1">{row.tcName}</td>
                        <td className="px-2 py-1">{row.tcStatus}</td>
                        <td className="px-2 py-1 text-red-600">{row.error}</td>
                      </tr>
                    ))}
                  </tbody>
                </SortableTable>
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={confirmImport} disabled={preview.every(row => row.status === 'ERROR')}>
                  Confirm Import
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setPreview(null)}>Cancel</Button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <SortableTable className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50">
                    {['Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status'].map(heading => (
                      <th key={heading} className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleCenters.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                        {hasActiveFilters ? 'No TC Centers match the selected filters.' : 'No TC Center details available yet.'}
                      </td>
                    </tr>
                  ) : pageRows.map(center => (
                    <tr key={center.id} className="border-t hover:bg-gray-50">
                      <td className="px-4 py-3">{center.zone}</td>
                      <td className="px-4 py-3">{center.state}</td>
                      <td className="px-4 py-3">{center.city}</td>
                      <td className="px-4 py-3 font-mono text-xs">{center.tcCode}</td>
                      <td className="px-4 py-3">{center.tcType}</td>
                      <td className="px-4 py-3">{center.tcName}</td>
                      <td className="px-4 py-3">
                        <Badge variant={center.tcStatus === 'Active' ? 'success' : center.tcStatus === 'Inactive' ? 'warning' : 'neutral'}>
                          {center.tcStatus}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </SortableTable>
            </div>
            <TablePagination page={currentPage} pageSize={PAGE_SIZE} totalItems={visibleCenters.length} onPageChange={setPage} />
          </div>
        </section>
      ) : activeTab.slug === 'cctv-details' ? (
        <section
          id="hdd-requirement-tab-panel"
          role="tabpanel"
          aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">CCTV Details</h1>
              <p className="mt-1 text-sm text-slate-500">Showing active TC Centers only.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => downloadTCCenterCCTVTemplate(cctvRows)}>
                <Download size={14} /> Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => exportTCCenterCCTVDataToExcel(filteredCctvRows)}>
                <Download size={14} /> Excel ({filteredCctvRows.length})
              </Button>
              {can('upload_requirements') && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => cctvFileInputRef.current?.click()}>
                    <Upload size={14} /> Upload
                  </Button>
                  <input
                    ref={cctvFileInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={handleCCTVFileUpload}
                  />
                </>
              )}
            </div>
          </div>

          {alert && <div className="mb-4"><Alert type={alert.type} onClose={() => setAlert(null)}>{alert.msg}</Alert></div>}

          {cctvPreview && (
            <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-2 font-semibold text-slate-900">Import Preview</h2>
              <div className="mb-3 flex flex-wrap gap-4 text-sm">
                <span>Total: {cctvPreview.length}</span>
                <span className="text-green-700">New: {cctvPreview.filter(row => row.status === 'NEW').length}</span>
                <span className="text-blue-700">Update: {cctvPreview.filter(row => row.status === 'UPDATE').length}</span>
                <span className="text-red-700">Errors: {cctvPreview.filter(row => row.status === 'ERROR').length}</span>
              </div>
              <div className="max-h-64 overflow-x-auto">
                <SortableTable className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50">
                      {['Status', 'TC Code', 'No. of Nodes', 'CCTV Setup Type', '# Camera Count', 'Per Camera per hrs requirement (in MB)', 'Error'].map(heading => (
                        <th key={heading} className="px-2 py-1 text-left font-medium text-gray-600">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cctvPreview.map((row, index) => (
                      <tr key={`${row.tcCode}-${index}`} className="border-t">
                        <td className="px-2 py-1">
                          <Badge variant={row.status === 'NEW' ? 'success' : row.status === 'UPDATE' ? 'info' : 'error'}>{row.status}</Badge>
                        </td>
                        <td className="px-2 py-1 font-mono">{row.tcCode}</td>
                        <td className="px-2 py-1">{row.nodes}</td>
                        <td className="px-2 py-1">{row.cctvSetupType}</td>
                        <td className="px-2 py-1">{row.cameraCount}</td>
                        <td className="px-2 py-1">{row.perCameraPerHourRequirementMb}</td>
                        <td className="px-2 py-1 text-red-600">{row.error}</td>
                      </tr>
                    ))}
                  </tbody>
                </SortableTable>
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={confirmCCTVImport} disabled={cctvPreview.every(row => row.status === 'ERROR')}>
                  Confirm Import
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setCctvPreview(null)}>Cancel</Button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <SortableTable className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50">
                    {CCTV_DETAIL_COLUMNS.map(({ key, label }) => (
                      <th key={key} className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                        {label}
                      </th>
                    ))}
                  </tr>
                  <tr className="border-b bg-white">
                    {CCTV_DETAIL_COLUMNS.map(({ key, label }) => (
                      <th key={key} className="px-2 py-2">
                        <Select
                          aria-label={`Filter ${label}`}
                          value={cctvColumnFilters[key]}
                          onChange={event => updateCCTVColumnFilter(key, event.target.value)}
                          options={getCCTVColumnOptions(key)}
                          placeholder={`All ${label}`}
                          className="min-w-[7rem] px-2 py-1 text-xs"
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredCctvRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-gray-400">
                        {cctvRows.length === 0 ? 'No active TC Centers available.' : 'No CCTV Details match the filters.'}
                      </td>
                    </tr>
                  ) : cctvPageRows.map(row => (
                    <tr key={row.tcCode} className="border-t hover:bg-gray-50">
                      <td className="px-4 py-3">{row.zone}</td>
                      <td className="px-4 py-3">{row.state}</td>
                      <td className="px-4 py-3">{row.city}</td>
                      <td className="px-4 py-3 font-mono text-xs">{row.tcCode}</td>
                      <td className="px-4 py-3">{row.tcType}</td>
                      <td className="px-4 py-3">{row.tcName}</td>
                      <td className="px-4 py-3">{row.nodes === '' ? '—' : row.nodes}</td>
                      <td className="px-4 py-3">{row.cctvSetupType || '—'}</td>
                      <td className="px-4 py-3">{row.cameraCount === '' ? '—' : row.cameraCount}</td>
                      <td className="px-4 py-3">{row.perCameraPerHourRequirementMb === '' ? '—' : row.perCameraPerHourRequirementMb}</td>
                    </tr>
                  ))}
                </tbody>
              </SortableTable>
            </div>
            <TablePagination
              page={currentCCTVPage}
              pageSize={PAGE_SIZE}
              totalItems={filteredCctvRows.length}
              onPageChange={setCctvPage}
            />
          </div>
        </section>
      ) : (
        <section
          id="hdd-requirement-tab-panel"
          role="tabpanel"
          aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
          className="min-h-48 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h1 className="text-xl font-semibold text-slate-900">{activeTab.label}</h1>
        </section>
      )}
    </div>
  );
}
