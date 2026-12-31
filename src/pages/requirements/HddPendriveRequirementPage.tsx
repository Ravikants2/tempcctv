import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { v4 as uuidv4 } from 'uuid';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Alert, Badge, Modal } from '../../components/ui/index';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/FormFields';
import { SortableTable } from '../../components/ui/SortableTable';
import { TablePagination } from '../../components/ui/TablePagination';
import {
  downloadTCCenterCCTVTemplate,
  downloadTemplate,
  exportTCCenterCCTVDataToExcel,
  exportTCCenterMasterDataToExcel,
  exportTCCentersToExcel,
  parseTCCenterCCTVFile,
  parseTCCenterFile,
  type TCCenterCCTVImportRow,
} from '../../utils/excel';
import {
  TC_CENTER_STATUSES,
  ZONES,
  type AppData,
  type TCCenterCCTVDetail,
  type TCCenterCCTVExcelRow,
  type TCCenterMaster,
  type TCCenterCCTVRecordingEntry,
  type TCCenterStatus,
  type TCCenterCCTVScreenshot,
} from '../../types';
import {
  CCTV_DETAIL_COLUMNS,
  MASTER_DATA_COLUMNS,
  calculatePerHourFootageSizeGb,
  calculateFootageSizePerCameraPerHourMb,
  createEmptyCCTVDetailsFilters,
  filterCCTVDetails,
  getCCTVApprovalStatusLabel,
  getCCTVDetailSummary,
  getCCTVRecordingEntries,
  getMaximumCCTVRecording,
  getLatestCCTVDetails,
  getCCTVDetailsFilterOptions,
  normalizeNumericTCCodeSearch,
  updateCCTVDetailsFilter,
} from '../../utils/cctvDetails';
import { getCCTVActorLabel, getCCTVAuditChanges, getCCTVDetailChanges } from '../../utils/cctvAudit';
import {
  canonicalizeOption,
  CCTV_SETUP_TYPE_OPTIONS,
  TC_TYPE_OPTIONS,
} from '../../utils/tcCenterOptions';
import { ChevronDown, Download, Menu, Upload, X } from 'lucide-react';
import { compressCCTVScreenshot } from '../../utils/cctvScreenshots';
import { CCTVStandardConfirmation } from './CCTVConfigurationStandardPage';
import HddPendriveDashboard from './HddPendriveDashboard';
import HddPendriveApprovalPage from './HddPendriveApprovalPage';
import NotificationPage from '../notifications/NotificationPage';
import { getAccessibleHddTabs, hasHddPermission, hddPendriveTabs } from './hddPendriveTabs';

const PAGE_SIZE = 10;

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
  screenshot1RecordingHours: string;
  screenshot1FootageSizeGb: string;
  screenshot2RecordingHours: string;
  screenshot2FootageSizeGb: string;
  screenshot3RecordingHours: string;
  screenshot3FootageSizeGb: string;
  resubmissionRemarks: string;
  status: 'NEW' | 'UPDATE' | 'ERROR';
  error?: string;
}

interface TCCenterFormDraft {
  id?: string;
  zone: string;
  state: string;
  city: string;
  tcCode: string;
  tcType: string;
  tcName: string;
  tcStatus: TCCenterStatus;
}

interface CCTVEditorRecording {
  recordingHours: string;
  footageSizeGb: string;
  screenshot?: TCCenterCCTVScreenshot;
}

interface CCTVEditorDraft {
  centerCode: string;
  nodes: string;
  cctvSetupType: string;
  cameraCount: string;
  configuredAsPerStandard: boolean;
  recordings: CCTVEditorRecording[];
  resubmissionRemarks: string;
}

interface CCTVEditRequestDraft {
  centerCode: string;
  remarks: string;
}

interface CCTVEditDecisionDraft {
  centerCode: string;
  remarks: string;
}

function isValidTCCenterStatus(value: string): value is TCCenterStatus {
  return TC_CENTER_STATUSES.some(status => status === value);
}

function isCCTVEditRequestRequired(detail?: TCCenterCCTVDetail): boolean {
  return Boolean(detail && ['pending', 'surveillance_pending', 'approved'].includes(detail.approvalStatus));
}

function isCCTVEditLocked(detail: TCCenterCCTVDetail | undefined, center: TCCenterMaster | undefined): boolean {
  return isCCTVEditRequestRequired(detail) && !center?.cctvEditEnabled;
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

function getCCTVExcelRecordingValues(detail?: TCCenterCCTVDetail): Pick<
  TCCenterCCTVExcelRow,
  | 'screenshot1RecordingHours'
  | 'screenshot1FootageSizeGb'
  | 'screenshot2RecordingHours'
  | 'screenshot2FootageSizeGb'
  | 'screenshot3RecordingHours'
  | 'screenshot3FootageSizeGb'
> {
  const entries = detail ? getCCTVRecordingEntries(detail) : [];
  return {
    screenshot1RecordingHours: entries[0]?.recordingHours ?? '',
    screenshot1FootageSizeGb: entries[0]?.footageSizeGb ?? '',
    screenshot2RecordingHours: entries[1]?.recordingHours ?? '',
    screenshot2FootageSizeGb: entries[1]?.footageSizeGb ?? '',
    screenshot3RecordingHours: entries[2]?.recordingHours ?? '',
    screenshot3FootageSizeGb: entries[2]?.footageSizeGb ?? '',
  };
}

function getCCTVPreviewRecordings(row: TCCenterCCTVPreview): TCCenterCCTVRecordingEntry[] {
  return [
    { recordingHours: Number(row.screenshot1RecordingHours), footageSizeGb: Number(row.screenshot1FootageSizeGb) },
    { recordingHours: Number(row.screenshot2RecordingHours), footageSizeGb: Number(row.screenshot2FootageSizeGb) },
    { recordingHours: Number(row.screenshot3RecordingHours), footageSizeGb: Number(row.screenshot3FootageSizeGb) },
  ];
}

function getCCTVEditorSummary(draft: CCTVEditorDraft) {
  return getMaximumCCTVRecording(draft.recordings.map(entry => ({
    recordingHours: Number(entry.recordingHours),
    footageSizeGb: Number(entry.footageSizeGb),
  })), Number(draft.cameraCount));
}

export default function HddPendriveRequirementPage() {
  const { pathname } = useLocation();
  const { data, updateData, addAuditLog, currentUser, can } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cctvFileInputRef = useRef<HTMLInputElement>(null);
  const cctvScreenshotInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [activeSearch, setActiveSearch] = useState('');
  const [cctvColumnFilters, setCctvColumnFilters] = useState(createEmptyCCTVDetailsFilters);
  const [isCctvColumnFiltersOpen, setIsCctvColumnFiltersOpen] = useState(false);
  const cctvColumnFiltersToggleRef = useRef<HTMLButtonElement>(null);
  const cctvColumnFiltersCloseRef = useRef<HTMLButtonElement>(null);
  const cctvColumnFiltersPanelRef = useRef<HTMLElement>(null);
  const [expandedCCTVCodes, setExpandedCCTVCodes] = useState<string[]>([]);
  const [cctvPage, setCctvPage] = useState(1);
  const [masterDataFilters, setMasterDataFilters] = useState(createEmptyCCTVDetailsFilters);
  const [masterDataPage, setMasterDataPage] = useState(1);
  const [filters, setFilters] = useState<TCCenterFilters>({
    zone: '',
    state: '',
    city: '',
    tcType: '',
    tcStatus: '',
  });
  const [preview, setPreview] = useState<TCCenterPreview[] | null>(null);
  const [cctvPreview, setCctvPreview] = useState<TCCenterCCTVPreview[] | null>(null);
  const [cctvStandardConfirmed, setCctvStandardConfirmed] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [centerDraft, setCenterDraft] = useState<TCCenterFormDraft | null>(null);
  const [centerFormError, setCenterFormError] = useState('');
  const [cctvEditor, setCctvEditor] = useState<CCTVEditorDraft | null>(null);
  const [cctvEditorError, setCctvEditorError] = useState('');
  const [cctvEditRequest, setCctvEditRequest] = useState<CCTVEditRequestDraft | null>(null);
  const [cctvEditRequestError, setCctvEditRequestError] = useState('');
  const [cctvEditDecision, setCctvEditDecision] = useState<CCTVEditDecisionDraft | null>(null);
  const [cctvEditDecisionError, setCctvEditDecisionError] = useState('');
  const [cctvEditHistoryCenterCode, setCctvEditHistoryCenterCode] = useState('');
  const [isProcessingScreenshots, setIsProcessingScreenshots] = useState(false);
  const [cctvScreenshotViewer, setCctvScreenshotViewer] = useState<{ screenshot: TCCenterCCTVScreenshot; title: string } | null>(null);
  const [cctvScreenshotZoom, setCctvScreenshotZoom] = useState(1);
  const [historyCenterCode, setHistoryCenterCode] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (!isCctvColumnFiltersOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCctvColumnFiltersOpen(false);
        cctvColumnFiltersToggleRef.current?.focus();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusableElements = cctvColumnFiltersPanelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
      );
      if (!focusableElements?.length) return;
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    cctvColumnFiltersCloseRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isCctvColumnFiltersOpen]);
  const activeTab = hddPendriveTabs.find(tab => pathname.endsWith(`/${tab.slug}`));
  const canHdd = (permission: string) => hasHddPermission(currentUser?.role, can, permission);
  const accessibleTabs = getAccessibleHddTabs(currentUser?.role, can);
  const canManageTCCenters = currentUser?.role === 'super_admin' || currentUser?.role === 'sub_admin';
  const canViewTCCenterActions = canManageTCCenters || canHdd('hdd:history:view');

  if (!accessibleTabs.length) {
    return <Alert type="error">You do not have access to any HDD/Pen Drive Requirement section.</Alert>;
  }
  if (!activeTab || !accessibleTabs.some(tab => tab.slug === activeTab.slug)) {
    return <Navigate to={`/hdd-pendrive-requirement/${accessibleTabs[0].slug}`} replace />;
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
    city: filters.zone && filters.state
      ? getFilterOptions(centersInSelectedState.map(center => center.city))
      : [],
    tcType: getFilterOptions(centersInSelectedCity.map(center => center.tcType)),
    tcStatus: getFilterOptions(centersInSelectedType.map(center => center.tcStatus)),
  };
  const centerStateOptions = centerDraft
    ? getFilterOptions(data.tcCenters
        .filter(center => center.zone === centerDraft.zone)
        .map(center => center.state.trim())
        .filter(Boolean))
    : [];
  const centerCityOptions = centerDraft
    ? getFilterOptions(data.tcCenters
        .filter(center =>
          center.zone === centerDraft.zone &&
          center.state.trim().toLocaleLowerCase() === centerDraft.state.trim().toLocaleLowerCase()
        )
        .map(center => center.city.trim())
        .filter(Boolean))
    : [];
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
        const canonicalType = canonicalizeOption(normalized.tcType, TC_TYPE_OPTIONS);
        if (!canonicalType) {
          return {
            ...normalized,
            status: 'ERROR' as const,
            error: `TC Type must be ${TC_TYPE_OPTIONS.join(', ')}`,
          };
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
          tcType: canonicalType,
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
  const latestCCTVDetails = getLatestCCTVDetails(data.cctvDetails);
  const latestApprovedCCTVDetails = getLatestCCTVDetails(
    data.cctvDetails.filter(detail => detail.approvalStatus === 'approved')
  );
  const latestDetailByCode = new Map(latestCCTVDetails.map(detail => [
    detail.tcCode.trim().toLocaleLowerCase(),
    detail,
  ]));
  const usersById = new Map(data.users.map(user => [user.id, user]));
  const auditEntriesByDetailId = new Map<string, AppData['auditLogs'][number][]>();
  data.auditLogs.forEach(entry => {
    if (entry.entityType !== 'TCCenterCCTVDetail') return;
    const entries = auditEntriesByDetailId.get(entry.entityId) || [];
    entries.push(entry);
    auditEntriesByDetailId.set(entry.entityId, entries);
  });
  const cctvRows: Array<TCCenterCCTVExcelRow & { resubmissionRemarks?: string }> = activeCenters.map(center => {
    const detail = latestDetailByCode.get(center.tcCode.trim().toLocaleLowerCase());
    const summary = detail ? getCCTVDetailSummary(detail) : undefined;
    return {
      zone: center.zone,
      state: center.state,
      city: center.city,
      tcCode: center.tcCode,
      tcType: canonicalizeOption(center.tcType, TC_TYPE_OPTIONS) || 'Data',
      tcName: center.tcName,
      nodes: detail?.nodes ?? '',
      cctvSetupType: canonicalizeOption(detail?.cctvSetupType ?? '', CCTV_SETUP_TYPE_OPTIONS) || '',
      cameraCount: detail?.cameraCount ?? '',
      footageSizeGb: summary?.footageSizeGb ?? '',
      footageSizePerCameraPerHourMb: summary?.footageSizePerCameraPerHourMb ?? '',
      ...getCCTVExcelRecordingValues(detail),
      resubmissionRemarks: detail?.submissionRemarks || '',
    };
  });
  const updateCCTVColumnFilter = (key: keyof TCCenterCCTVExcelRow, value: string) => {
    setCctvColumnFilters(previous => updateCCTVDetailsFilter(previous, key, value));
    setCctvPage(1);
  };
  const toggleCCTVDetails = (tcCode: string) => {
    setExpandedCCTVCodes(previous =>
      previous.includes(tcCode)
        ? previous.filter(code => code !== tcCode)
        : [...previous, tcCode]
    );
  };
  const getCCTVColumnOptions = (key: keyof TCCenterCCTVExcelRow) => {
    return getCCTVDetailsFilterOptions(cctvRows, cctvColumnFilters, key);
  };
  const filteredCctvRows = filterCCTVDetails(cctvRows, cctvColumnFilters);
  const activeCCTVColumnFilterCount = Object.values(cctvColumnFilters).filter(Boolean).length;
  const centerByCode = new Map(data.tcCenters.map(center => [center.tcCode.trim().toLocaleLowerCase(), center]));
  const masterDataRows: TCCenterCCTVExcelRow[] = latestApprovedCCTVDetails.flatMap(detail => {
    const center = centerByCode.get(detail.tcCode.trim().toLocaleLowerCase());
    if (!center) return [];
    const summary = getCCTVDetailSummary(detail);
    return [{
      zone: center.zone,
      state: center.state,
      city: center.city,
      tcCode: center.tcCode.trim(),
      tcType: center.tcType,
      tcName: center.tcName,
      nodes: detail.nodes,
      cctvSetupType: canonicalizeOption(detail.cctvSetupType, CCTV_SETUP_TYPE_OPTIONS) || detail.cctvSetupType,
      cameraCount: detail.cameraCount,
      footageSizeGb: summary?.footageSizeGb ?? '',
      footageSizePerCameraPerHourMb: summary?.footageSizePerCameraPerHourMb ?? '',
      perHourFootageSizeGb: calculatePerHourFootageSizeGb(
        detail.cameraCount,
        summary?.footageSizePerCameraPerHourMb ?? ''
      ) ?? '',
      ...getCCTVExcelRecordingValues(detail),
    }];
  });
  const updateMasterDataFilter = (key: keyof TCCenterCCTVExcelRow, value: string) => {
    const normalizedValue = key === 'tcCode' ? normalizeNumericTCCodeSearch(value) : value;
    setMasterDataFilters(previous => updateCCTVDetailsFilter(previous, key, normalizedValue, MASTER_DATA_COLUMNS));
    setMasterDataPage(1);
  };
  const filteredMasterDataRows = filterCCTVDetails(masterDataRows, masterDataFilters, MASTER_DATA_COLUMNS);
  const masterDataPageCount = Math.max(1, Math.ceil(filteredMasterDataRows.length / PAGE_SIZE));
  const currentMasterDataPage = Math.min(masterDataPage, masterDataPageCount);
  const masterDataPageRows = filteredMasterDataRows.slice(
    (currentMasterDataPage - 1) * PAGE_SIZE,
    currentMasterDataPage * PAGE_SIZE
  );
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
    setCctvStandardConfirmed(false);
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
          cctvSetupType: canonicalizeOption(row.cctvSetupType?.trim() || '', CCTV_SETUP_TYPE_OPTIONS) ||
            row.cctvSetupType?.trim() || '',
          cameraCount: row.cameraCount?.trim() || '',
          screenshot1RecordingHours: row.screenshot1RecordingHours?.trim() || '',
          screenshot1FootageSizeGb: row.screenshot1FootageSizeGb?.trim() || '',
          screenshot2RecordingHours: row.screenshot2RecordingHours?.trim() || '',
          screenshot2FootageSizeGb: row.screenshot2FootageSizeGb?.trim() || '',
          screenshot3RecordingHours: row.screenshot3RecordingHours?.trim() || '',
          screenshot3FootageSizeGb: row.screenshot3FootageSizeGb?.trim() || '',
          resubmissionRemarks: row.resubmissionRemarks?.trim() || '',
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
        if ([
          normalized.zone, normalized.state, normalized.city, normalized.tcCode, normalized.tcType,
          normalized.tcName, normalized.nodes, normalized.cctvSetupType, normalized.cameraCount,
          normalized.screenshot1RecordingHours, normalized.screenshot1FootageSizeGb,
          normalized.screenshot2RecordingHours, normalized.screenshot2FootageSizeGb,
          normalized.screenshot3RecordingHours, normalized.screenshot3FootageSizeGb,
        ].some(value => !value)) {
          return errorRow('All TC identity and CCTV Details fields are required');
        }
        if (!canonicalizeOption(normalized.cctvSetupType, CCTV_SETUP_TYPE_OPTIONS)) {
          return errorRow(`CCTV Setup Type must be ${CCTV_SETUP_TYPE_OPTIONS.join(' or ')}`);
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
        const recordings: TCCenterCCTVRecordingEntry[] = [
          {
            recordingHours: parseNonNegativeNumber(normalized.screenshot1RecordingHours, false),
            footageSizeGb: parseNonNegativeNumber(normalized.screenshot1FootageSizeGb, false),
          },
          {
            recordingHours: parseNonNegativeNumber(normalized.screenshot2RecordingHours, false),
            footageSizeGb: parseNonNegativeNumber(normalized.screenshot2FootageSizeGb, false),
          },
          {
            recordingHours: parseNonNegativeNumber(normalized.screenshot3RecordingHours, false),
            footageSizeGb: parseNonNegativeNumber(normalized.screenshot3FootageSizeGb, false),
          },
        ];
        if (
          nodes === undefined ||
          cameraCount === undefined ||
          cameraCount === 0 ||
          recordings.some(entry => entry.recordingHours === undefined || entry.recordingHours === 0 ||
            entry.footageSizeGb === undefined)
        ) {
          return errorRow('Nodes and camera count must be whole numbers; each screenshot recording time must be positive and each footage size must be non-negative');
        }

        const existing = latestDetailByCode.get(codeKey);
        if (existing && !canHdd('hdd:cctv-details:edit')) {
          return errorRow('You do not have permission to edit existing CCTV Details');
        }
        if (existing?.approvalStatus === 'returned' && !normalized.resubmissionRemarks) {
          return errorRow('Resubmission remarks are required for sent-back CCTV Details');
        }
        if (isCCTVEditLocked(existing, center)) {
          return errorRow('Submitted CCTV Details are locked; a Super Admin or Sub Admin must enable editing');
        }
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
    if (!cctvStandardConfirmed) {
      setAlert({ type: 'error', msg: 'Confirm that the camera/NVR/DVR is configured as per the Standard before importing.' });
      return;
    }
    if (!currentUser) {
      setAlert({ type: 'error', msg: 'Your session has expired. Sign in again before importing CCTV Details.' });
      return;
    }
    const importedDetails: TCCenterCCTVDetail[] = [];
    for (const row of cctvPreview.filter(item => item.status !== 'ERROR')) {
      const codeKey = row.tcCode.trim().toLocaleLowerCase();
      const existing = latestDetailByCode.get(codeKey);
      const now = new Date().toISOString();
      const recordings = getCCTVPreviewRecordings(row);
      const summary = getMaximumCCTVRecording(recordings, Number(row.cameraCount));
      if (!summary) {
        setAlert({ type: 'error', msg: `CCTV data for ${row.tcCode} is incomplete. Upload the complete template and try again.` });
        return;
      }
      importedDetails.push({
          id: uuidv4(),
          tcCode: row.tcCode,
          nodes: Number(row.nodes),
          cctvSetupType: row.cctvSetupType,
          cameraCount: Number(row.cameraCount),
          configuredAsPerStandard: true,
          recordings,
          footageSizeGb: summary.footageSizeGb,
          revision: (existing?.revision || 1) + 1,
          previousRevisionId: existing?.id,
          approvalStatus: 'draft',
          approvalRemarks: '',
          submissionRemarks: row.resubmissionRemarks,
          reviewedBy: undefined,
          reviewedAt: undefined,
          createdBy: currentUser.id,
          createdAt: now,
          updatedAt: now,
      });
    }
    const relockedCenters = data.tcCenters.filter(center =>
      center.cctvEditEnabled &&
      importedDetails.some(detail => {
        const previous = latestDetailByCode.get(detail.tcCode.trim().toLocaleLowerCase());
        return previous && isCCTVEditRequestRequired(previous) &&
          previous.tcCode.trim().toLocaleLowerCase() === center.tcCode.trim().toLocaleLowerCase();
      })
    );
    const now = new Date().toISOString();

    updateData(previous => {
      const relockedCenterIds = new Set(relockedCenters.map(center => center.id));
      return {
        ...previous,
        cctvDetails: [...previous.cctvDetails, ...importedDetails],
        tcCenters: previous.tcCenters.map(center => relockedCenterIds.has(center.id)
          ? { ...center, cctvEditEnabled: false, updatedAt: now }
          : center),
      };
    });
    importedDetails.forEach(detail => {
      const before = latestDetailByCode.get(detail.tcCode.trim().toLocaleLowerCase());
      addAuditLog('IMPORT', 'TCCenterCCTVDetail', detail.id, before, detail);
    });
    relockedCenters.forEach(center => {
      addAuditLog('UPDATE', 'TCCenterMaster', center.id, center, {
        ...center,
        cctvEditEnabled: false,
        updatedAt: now,
      });
    });
    setAlert({
      type: 'success',
      msg: `Imported ${importedDetails.length} CCTV Details records as drafts. Upload one screenshot for each recording entry to send them for approval.`,
    });
    setCctvPreview(null);
    setCctvStandardConfirmed(false);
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
        cctvEditEnabled: existing?.cctvEditEnabled === true,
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

  const openCenterEditor = (center?: TCCenterMaster) => {
    if (!canManageTCCenters) return;
    setCenterFormError('');
    setCenterDraft(center ? {
      id: center.id,
      zone: center.zone,
      state: center.state,
      city: center.city,
      tcCode: center.tcCode,
      tcType: center.tcType,
      tcName: center.tcName,
      tcStatus: center.tcStatus,
    } : {
      zone: '',
      state: '',
      city: '',
      tcCode: '',
      tcType: '',
      tcName: '',
      tcStatus: 'Active',
    });
  };

  const saveCenter = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageTCCenters || !currentUser || !centerDraft) return;
    const normalized = {
      ...centerDraft,
      zone: centerDraft.zone.trim(),
      state: centerDraft.state.trim(),
      city: centerDraft.city.trim(),
      tcCode: centerDraft.tcCode.trim(),
      tcType: centerDraft.tcType.trim(),
      tcName: centerDraft.tcName.trim(),
    };
    const tcType = canonicalizeOption(normalized.tcType, TC_TYPE_OPTIONS);
    if (Object.values(normalized).some(value => typeof value === 'string' && !value)) {
      setCenterFormError('Complete all TC Center fields.');
      return;
    }
    if (!tcType) {
      setCenterFormError(`TC Type must be ${TC_TYPE_OPTIONS.join(', ')}.`);
      return;
    }
    const codeKey = normalized.tcCode.toLocaleLowerCase();
    const existing = centerDraft.id
      ? data.tcCenters.find(center => center.id === centerDraft.id)
      : undefined;
    if (data.tcCenters.some(center =>
      center.id !== centerDraft.id && center.tcCode.trim().toLocaleLowerCase() === codeKey
    )) {
      setCenterFormError('A TC Center with this TC Code already exists.');
      return;
    }
    const now = new Date().toISOString();
    const savedCenter: TCCenterMaster = {
      id: existing?.id || uuidv4(),
      zone: normalized.zone,
      state: normalized.state,
      city: normalized.city,
      tcCode: normalized.tcCode,
      tcType,
      tcName: normalized.tcName,
      tcStatus: normalized.tcStatus,
      cctvEditEnabled: existing?.cctvEditEnabled === true,
      createdBy: existing?.createdBy || currentUser.id,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const oldCodeKey = existing?.tcCode.trim().toLocaleLowerCase();
    const codeChanged = Boolean(existing && oldCodeKey !== codeKey);
    const affectedDetails = codeChanged
      ? data.cctvDetails.filter(detail => detail.tcCode.trim().toLocaleLowerCase() === oldCodeKey)
      : [];
    updateData(previous => ({
      ...previous,
      tcCenters: existing
        ? previous.tcCenters.map(center => center.id === existing.id ? savedCenter : center)
        : [...previous.tcCenters, savedCenter],
      cctvDetails: codeChanged
        ? previous.cctvDetails.map(detail =>
            detail.tcCode.trim().toLocaleLowerCase() === oldCodeKey
              ? { ...detail, tcCode: savedCenter.tcCode, updatedAt: now }
              : detail
          )
        : previous.cctvDetails,
    }));
    addAuditLog(existing ? 'UPDATE' : 'CREATE', 'TCCenterMaster', savedCenter.id, existing, savedCenter);
    affectedDetails.forEach(detail => addAuditLog('UPDATE', 'TCCenterCCTVDetail', detail.id, detail, {
      ...detail,
      tcCode: savedCenter.tcCode,
      updatedAt: now,
    }));
    setCenterDraft(null);
    setAlert({ type: 'success', msg: `${existing ? 'Updated' : 'Added'} TC Center ${savedCenter.tcCode}.` });
  };

  const setCCTVEditEnabled = (center: TCCenterMaster) => {
    if (!canManageTCCenters) return;
    const now = new Date().toISOString();
    const updatedCenter = {
      ...center,
      cctvEditEnabled: !center.cctvEditEnabled,
      cctvEditEnabledAt: !center.cctvEditEnabled ? now : undefined,
      updatedAt: now,
    };

    updateData(previous => ({
      ...previous,
      tcCenters: previous.tcCenters.map(item => item.id === center.id ? updatedCenter : item),
    }));
    addAuditLog('UPDATE', 'TCCenterMaster', center.id, center, updatedCenter);
    setAlert({
      type: 'success',
      msg: updatedCenter.cctvEditEnabled
        ? `One-time CCTV edit enabled for ${center.tcCode}.`
        : `CCTV editing locked for ${center.tcCode}.`,
    });
  };

  const decideCCTVEditRequest = (decision: 'approved' | 'rejected') => {
    if (!cctvEditDecision) return;
    const remarks = cctvEditDecision.remarks.trim();
    if (!remarks) {
      setCctvEditDecisionError(
        decision === 'approved'
          ? 'Remarks are required when approving CCTV edit access.'
          : 'Remarks are required when rejecting CCTV edit access.'
      );
      return;
    }
    const center = data.tcCenters.find(item =>
      item.tcCode.trim().toLocaleLowerCase() === cctvEditDecision.centerCode.trim().toLocaleLowerCase()
    );
    if (!center || !center.cctvEditRequested) {
      setCctvEditDecisionError('The pending CCTV edit request could not be found.');
      return;
    }
    const now = new Date().toISOString();
    const approved = decision === 'approved';
    const historyEntry = {
      requestedBy: center.cctvEditRequestedBy || 'system',
      requestedByEmail: center.cctvEditRequestedByEmail,
      requestedAt: center.cctvEditRequestedAt || center.updatedAt,
      requestRemarks: center.cctvEditRequestRemarks || '',
    };
    const existingHistory = center.cctvEditRequestHistory || [];
    const historyIndex = existingHistory.findIndex(entry =>
      entry.requestedAt === historyEntry.requestedAt
    );
    const updatedHistory = historyIndex >= 0
      ? existingHistory.map((entry, index) =>
          index === historyIndex
            ? {
                ...entry,
                decision,
                decisionRemarks: remarks,
                decidedBy: currentUser?.id || 'system',
                decidedByEmail: currentUser?.email,
                decidedAt: now,
              }
            : entry
        )
      : [
          ...existingHistory,
          {
            ...historyEntry,
            decision,
            decisionRemarks: remarks,
            decidedBy: currentUser?.id || 'system',
            decidedByEmail: currentUser?.email,
            decidedAt: now,
          },
        ];
    const updatedCenter: TCCenterMaster = {
      ...center,
      cctvEditEnabled: approved,
      cctvEditEnabledAt: approved ? now : undefined,
      cctvEditRequested: false,
      cctvEditRequestRemarks: undefined,
      cctvEditRequestedBy: approved ? center.cctvEditRequestedBy : undefined,
      cctvEditRequestedByEmail: approved ? center.cctvEditRequestedByEmail : undefined,
      cctvEditRequestedAt: undefined,
      cctvEditRequestDecision: decision,
      cctvEditDecisionRemarks: remarks,
      cctvEditDecidedBy: currentUser?.id || 'system',
      cctvEditDecidedByEmail: currentUser?.email,
      cctvEditDecidedAt: now,
      cctvEditRequestHistory: updatedHistory,
      updatedAt: now,
    };
    updateData(previous => ({
      ...previous,
      tcCenters: previous.tcCenters.map(item => item.id === center.id ? updatedCenter : item),
    }));
    addAuditLog('UPDATE', 'TCCenterMaster', center.id, center, updatedCenter);
    setCctvEditDecision(null);
    setAlert({
      type: 'success',
      msg: approved
        ? `CCTV edit request approved for ${center.tcCode}.`
        : `CCTV edit request rejected for ${center.tcCode}.`,
    });
  };

  const openCCTVEditRequest = (center: TCCenterMaster) => {
    setCctvEditRequestError('');
    setCctvEditRequest({
      centerCode: center.tcCode,
      remarks: center.cctvEditRequestRemarks || '',
    });
  };

  const submitCCTVEditRequest = () => {
    if (!cctvEditRequest || !currentUser) return;
    const remarks = cctvEditRequest.remarks.trim();
    if (!remarks) {
      setCctvEditRequestError('Valid remarks for Admin are required to request CCTV details changes.');
      return;
    }
    const center = data.tcCenters.find(item =>
      item.tcCode.trim().toLocaleLowerCase() === cctvEditRequest.centerCode.trim().toLocaleLowerCase()
    );
    if (!center) {
      setCctvEditRequestError('The TC Center could not be found.');
      return;
    }
    const now = new Date().toISOString();
    const updatedCenter: TCCenterMaster = {
      ...center,
      cctvEditRequested: true,
      cctvEditRequestRemarks: remarks,
      cctvEditRequestedBy: currentUser.id,
      cctvEditRequestedByEmail: currentUser.email,
      cctvEditRequestedAt: now,
      cctvEditRequestHistory: [
        ...(center.cctvEditRequestHistory || []),
        {
          requestedBy: currentUser.id,
          requestedByEmail: currentUser.email,
          requestedAt: now,
          requestRemarks: remarks,
        },
      ],
      updatedAt: now,
    };
    updateData(previous => ({
      ...previous,
      tcCenters: previous.tcCenters.map(item => item.id === center.id ? updatedCenter : item),
    }));
    addAuditLog('UPDATE', 'TCCenterMaster', center.id, center, updatedCenter);
    setCctvEditRequest(null);
    setAlert({ type: 'success', msg: `CCTV details update request submitted for ${center.tcCode}.` });
  };

  const openCCTVEditor = (center: TCCenterMaster) => {
    if (!canHdd('hdd:cctv-details:edit')) return;
    const detail = latestDetailByCode.get(center.tcCode.trim().toLocaleLowerCase());
    if (isCCTVEditLocked(detail, center)) {
      setCctvEditorError('Submitted CCTV Details are locked; raise an update request for Admin approval.');
      setCctvEditor({
        centerCode: center.tcCode,
        nodes: detail ? String(detail.nodes) : '',
        cctvSetupType: detail?.cctvSetupType || '',
        cameraCount: detail ? String(detail.cameraCount) : '',
        configuredAsPerStandard: detail?.configuredAsPerStandard || false,
        recordings: detail
          ? getCCTVRecordingEntries(detail).map(entry => ({
              recordingHours: entry.recordingHours === undefined ? '' : String(entry.recordingHours),
              footageSizeGb: entry.footageSizeGb === undefined ? '' : String(entry.footageSizeGb),
              screenshot: entry.screenshot,
            }))
          : Array.from({ length: 3 }, () => ({ recordingHours: '', footageSizeGb: '' })),
        resubmissionRemarks: detail?.approvalStatus === 'draft' ? detail.submissionRemarks || '' : '',
      });
      return;
    }
    const recordings: TCCenterCCTVRecordingEntry[] = detail
      ? getCCTVRecordingEntries(detail)
      : Array.from({ length: 3 }, () => ({}));
    setCctvEditorError('');
    setCctvEditor({
      centerCode: center.tcCode,
      nodes: detail ? String(detail.nodes) : '',
      cctvSetupType: canonicalizeOption(detail?.cctvSetupType || '', CCTV_SETUP_TYPE_OPTIONS) || '',
      cameraCount: detail ? String(detail.cameraCount) : '',
      configuredAsPerStandard: false,
      recordings: recordings.map(entry => ({
        recordingHours: entry.recordingHours === undefined ? '' : String(entry.recordingHours),
        footageSizeGb: entry.footageSizeGb === undefined ? '' : String(entry.footageSizeGb),
        screenshot: detail && ['draft', 'returned', 'surveillance_pending', 'pending'].includes(detail.approvalStatus)
          ? entry.screenshot
          : undefined,
      })),
      resubmissionRemarks: detail?.approvalStatus === 'draft' ? detail.submissionRemarks || '' : '',
    });
  };

  const handleCCTVScreenshotSelection = async (event: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !cctvEditor) return;

    setCctvEditorError('');
    setIsProcessingScreenshots(true);
    try {
      const screenshot = await compressCCTVScreenshot(file);
      setCctvEditor(previous => previous
        ? {
            ...previous,
            recordings: previous.recordings.map((entry, entryIndex) =>
              entryIndex === index ? { ...entry, screenshot } : entry
            ),
          }
        : previous);
    } catch (error) {
      setCctvEditorError(error instanceof Error ? error.message : 'Failed to process CCTV screenshots.');
    } finally {
      setIsProcessingScreenshots(false);
    }
  };

  const removeCCTVScreenshot = (index: number) => {
    setCctvEditor(previous => previous
      ? {
          ...previous,
          recordings: previous.recordings.map((entry, entryIndex) =>
            entryIndex === index ? { ...entry, screenshot: undefined } : entry
          ),
        }
      : previous);
  };

  const saveCCTVEditor = () => {
    if (!cctvEditor) return;
    if (!currentUser || !canHdd('hdd:cctv-details:edit')) {
      setCctvEditorError('You do not have permission to edit CCTV Details.');
      return;
    }
    if (!cctvEditor.configuredAsPerStandard) {
      setCctvEditorError('Confirm that the camera/NVR/DVR is configured as per the Standard.');
      return;
    }
    const center = data.tcCenters.find(item =>
      item.tcCode.trim().toLocaleLowerCase() === cctvEditor.centerCode.trim().toLocaleLowerCase()
    );
    if (!center || center.tcStatus !== 'Active') {
      setCctvEditorError('CCTV Details can only be edited for an active TC Center.');
      return;
    }
    const existing = latestDetailByCode.get(center.tcCode.trim().toLocaleLowerCase());
    if (isCCTVEditLocked(existing, center)) {
      setCctvEditorError('Submitted CCTV Details are locked; raise an update request for Admin approval.');
      return;
    }
    const remarks = cctvEditor.resubmissionRemarks.trim();
    if (existing?.approvalStatus === 'returned' && !remarks) {
      setCctvEditorError('Resubmission remarks are required for sent-back CCTV Details.');
      return;
    }
    const nodes = parseNonNegativeNumber(cctvEditor.nodes, true);
    const cameraCount = parseNonNegativeNumber(cctvEditor.cameraCount, true);
    const recordings: TCCenterCCTVRecordingEntry[] = cctvEditor.recordings.map(entry => ({
      recordingHours: parseNonNegativeNumber(entry.recordingHours, false),
      footageSizeGb: parseNonNegativeNumber(entry.footageSizeGb, false),
      screenshot: entry.screenshot,
    }));
    const cctvSetupType = canonicalizeOption(cctvEditor.cctvSetupType, CCTV_SETUP_TYPE_OPTIONS);
    if (
      nodes === undefined ||
      cameraCount === undefined ||
      cameraCount === 0 ||
      recordings.some(entry => entry.recordingHours === undefined || entry.recordingHours === 0 ||
        entry.footageSizeGb === undefined) ||
      !cctvSetupType
    ) {
      setCctvEditorError('Enter a setup type, whole-number nodes and camera count, and positive recording hours and non-negative footage size for each screenshot.');
      return;
    }
    const summary = getMaximumCCTVRecording(recordings, cameraCount);
    if (!summary) {
      setCctvEditorError('Could not calculate the maximum footage requirement. Check the three screenshot entries.');
      return;
    }
    const existingEntries = existing ? getCCTVRecordingEntries(existing) : [];
    const cameraCountChanged = !existing || cameraCount !== existing.cameraCount;
    const recordingHoursChanged = !existing || recordings.some((entry, index) =>
      entry.recordingHours !== existingEntries[index]?.recordingHours
    );
    const footageSizeChanged = !existing || recordings.some((entry, index) =>
      entry.footageSizeGb !== existingEntries[index]?.footageSizeGb
    );
    const screenshotsRequired = cameraCountChanged || recordingHoursChanged || footageSizeChanged;
    if (
      (screenshotsRequired && recordings.some(entry => !entry.screenshot)) ||
      recordings.some(entry => entry.screenshot &&
        (!entry.screenshot.examName?.trim() || !entry.screenshot.examDate?.trim()))
    ) {
      setCctvEditorError('When camera count, recording hours, or footage size changes, attach all three screenshots. Enter Exam name and Exam date for every attached screenshot.');
      return;
    }
    const now = new Date().toISOString();
    const revision: TCCenterCCTVDetail = {
      id: uuidv4(),
      tcCode: center.tcCode,
      nodes,
      cctvSetupType,
      cameraCount,
      configuredAsPerStandard: true,
      recordings,
      footageSizeGb: summary.footageSizeGb,
      revision: (existing?.revision || 1) + 1,
      previousRevisionId: existing?.id,
      approvalStatus: recordings.every(entry => Boolean(entry.screenshot)) ? 'pending' : 'draft',
      approvalRemarks: '',
      submissionRemarks: remarks,
      createdBy: currentUser.id,
      createdAt: now,
      updatedAt: now,
    };
    const relockCenter = isCCTVEditRequestRequired(existing) && center.cctvEditEnabled
      ? {
          ...center,
          cctvEditEnabled: false,
          cctvEditEnabledAt: undefined,
          cctvEditRequested: false,
          cctvEditRequestRemarks: undefined,
          cctvEditRequestedBy: undefined,
          cctvEditRequestedAt: undefined,
          updatedAt: now,
        }
      : undefined;
    updateData(previous => ({
      ...previous,
      cctvDetails: [...previous.cctvDetails, revision],
      tcCenters: relockCenter
        ? previous.tcCenters.map(item => item.id === center.id ? relockCenter : item)
        : previous.tcCenters,
    }));
    addAuditLog(existing ? 'UPDATE' : 'CREATE', 'TCCenterCCTVDetail', revision.id, existing, revision);
    if (relockCenter) {
      addAuditLog('UPDATE', 'TCCenterMaster', center.id, center, relockCenter);
    }
    setCctvEditor(null);
    setAlert({
      type: 'success',
      msg: revision.approvalStatus === 'pending'
        ? `CCTV Details for ${center.tcCode} sent for approval.`
        : `CCTV Details for ${center.tcCode} saved as a draft. Add a screenshot for each recording entry to send it for approval.`,
    });
  };

  const historyRows = historyCenterCode
    ? data.cctvDetails
        .filter(detail => detail.tcCode.trim().toLocaleLowerCase() === historyCenterCode.trim().toLocaleLowerCase())
        .sort((left, right) => (right.revision || 1) - (left.revision || 1))
    : [];
  const cctvEditHistoryCenter = cctvEditHistoryCenterCode
    ? data.tcCenters.find(center =>
        center.tcCode.trim().toLocaleLowerCase() === cctvEditHistoryCenterCode.trim().toLocaleLowerCase()
      )
    : undefined;
  const cctvEditHistoryRows = cctvEditHistoryCenter?.cctvEditRequestHistory
    ? [...cctvEditHistoryCenter.cctvEditRequestHistory].sort((left, right) =>
        Date.parse(right.requestedAt) - Date.parse(left.requestedAt)
      )
    : [];

  return (
    <div>
      {activeTab.slug === 'dashboard' ? (
        <HddPendriveDashboard />
      ) : activeTab.slug === 'tc-center-details' ? (
        <section
          id="hdd-requirement-tab-panel"
          role="tabpanel"
          aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">TC Center details</h1>
              <p className="mt-1 text-sm text-slate-500">Manage TC Center locations, codes, status, and approved CCTV edit access.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManageTCCenters && (
                <Button size="sm" onClick={() => openCenterEditor()}>
                  Add TC Center
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => downloadTemplate('tc-center')}>
                <Download size={14} /> Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => exportTCCentersToExcel(visibleCenters)}>
                <Download size={14} /> Excel ({visibleCenters.length})
              </Button>
              {canHdd('hdd:tc-centers:upload') && (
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
              disabled={!filters.zone || !filters.state}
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
                    {canViewTCCenterActions && (
                      <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                        {canManageTCCenters ? 'Actions' : 'History'}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visibleCenters.length === 0 ? (
                    <tr>
                      <td colSpan={canViewTCCenterActions ? 8 : 7} className="px-4 py-8 text-center text-gray-400">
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
                      {canViewTCCenterActions && (
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {canManageTCCenters && (
                              <Button variant="outline" size="sm" onClick={() => openCenterEditor(center)}>Edit</Button>
                            )}
                            {canHdd('hdd:history:view') && (center.cctvEditRequestHistory?.length || 0) > 0 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setCctvEditHistoryCenterCode(center.tcCode)}
                              >
                                CCTV edit history ({center.cctvEditRequestHistory?.length})
                              </Button>
                            )}
                            {canManageTCCenters && isCCTVEditLocked(
                              latestDetailByCode.get(center.tcCode.trim().toLocaleLowerCase()),
                              center
                            ) && (
                              <Button
                                variant="secondary"
                                size="sm"
                                className={center.cctvEditRequested ? 'animate-pulse bg-amber-100 ring-2 ring-amber-400' : undefined}
                                title={center.cctvEditRequestRemarks || undefined}
                                onClick={() => {
                                  if (center.cctvEditRequested) {
                                    setCctvEditDecisionError('');
                                    setCctvEditDecision({ centerCode: center.tcCode, remarks: '' });
                                  } else {
                                    setCCTVEditEnabled(center);
                                  }
                                }}
                              >
                                Enable CCTV edit
                              </Button>
                            )}
                            {canManageTCCenters && center.cctvEditEnabled && (
                              <>
                                <Badge variant="warning">One-time edit enabled</Badge>
                                <Button variant="outline" size="sm" onClick={() => setCCTVEditEnabled(center)}>Lock CCTV edit</Button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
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
              <p className="mt-1 text-sm text-slate-500">Records are saved as drafts until three screenshots are attached. Sent-back revisions require remarks; approved records need a one-time admin unlock before editing.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => downloadTCCenterCCTVTemplate(cctvRows)}>
                <Download size={14} /> Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => exportTCCenterCCTVDataToExcel(filteredCctvRows)}>
                <Download size={14} /> Excel ({filteredCctvRows.length})
              </Button>
              {canHdd('hdd:cctv-details:upload') && (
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
              <button
                ref={cctvColumnFiltersToggleRef}
                type="button"
                aria-controls="cctv-column-filters-panel"
                aria-expanded={isCctvColumnFiltersOpen}
                aria-haspopup="dialog"
                onClick={() => setIsCctvColumnFiltersOpen(open => !open)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Menu size={15} aria-hidden="true" />
                Column filters
                {activeCCTVColumnFilterCount > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-50 px-1 text-[10px] font-bold text-blue-700 dark:bg-blue-900 dark:text-blue-200">
                    {activeCCTVColumnFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {isCctvColumnFiltersOpen && createPortal(
            <div className="fixed inset-0 z-[80]">
              <button
                type="button"
                aria-label="Dismiss column filters"
                onClick={() => {
                  setIsCctvColumnFiltersOpen(false);
                  cctvColumnFiltersToggleRef.current?.focus();
                }}
                className="absolute inset-0 h-full w-full bg-slate-950/40 backdrop-blur-[1px]"
              />
              <aside
                ref={cctvColumnFiltersPanelRef}
                id="cctv-column-filters-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="cctv-column-filters-title"
                className="absolute inset-y-0 right-0 z-10 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-700">
                  <div>
                    <h2 id="cctv-column-filters-title" className="text-lg font-bold text-slate-900">Column filters</h2>
                    <p className="mt-1 text-xs text-slate-500">Filter CCTV details by column.</p>
                  </div>
                  <button
                    ref={cctvColumnFiltersCloseRef}
                    type="button"
                    aria-label="Close column filters"
                    onClick={() => {
                      setIsCctvColumnFiltersOpen(false);
                      cctvColumnFiltersToggleRef.current?.focus();
                    }}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {CCTV_DETAIL_COLUMNS.map(({ key, label }) => (
                      <div key={key}>
                        {key === 'tcCode' ? (
                          <Input
                            id={`cctv-filter-${key}`}
                            label={label}
                            aria-label={`Filter ${label}`}
                            value={cctvColumnFilters[key]}
                            onChange={event => updateCCTVColumnFilter(key, normalizeNumericTCCodeSearch(event.target.value))}
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder="Numbers only"
                            className="w-full px-2 py-1 text-xs"
                          />
                        ) : (
                          <Select
                            id={`cctv-filter-${key}`}
                            label={label}
                            aria-label={`Filter ${label}`}
                            value={cctvColumnFilters[key]}
                            onChange={event => updateCCTVColumnFilter(key, event.target.value)}
                            options={getCCTVColumnOptions(key)}
                            placeholder={`All ${label}`}
                            className="w-full px-2 py-1 text-xs"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>,
            document.body
          )}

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
                      {[
                        'Status', 'TC Code', 'No. of Nodes', 'CCTV Setup Type', '# Camera Count',
                        'Screenshot 1 Hrs', 'Screenshot 1 GB', 'Screenshot 2 Hrs', 'Screenshot 2 GB',
                        'Screenshot 3 Hrs', 'Screenshot 3 GB', 'Max Footage Size (GB)',
                        'Max Per Camera Per Hr (MB)', 'Resubmission Remarks', 'Error',
                      ].map(heading => (
                        <th key={heading} className="px-2 py-1 text-left font-medium text-gray-600">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cctvPreview.map((row, index) => {
                      const summary = getMaximumCCTVRecording(
                        getCCTVPreviewRecordings(row),
                        Number(row.cameraCount)
                      );
                      return (
                      <tr key={`${row.tcCode}-${index}`} className="border-t">
                        <td className="px-2 py-1">
                          <Badge variant={row.status === 'NEW' ? 'success' : row.status === 'UPDATE' ? 'info' : 'error'}>{row.status}</Badge>
                        </td>
                        <td className="px-2 py-1 font-mono">{row.tcCode}</td>
                        <td className="px-2 py-1">{row.nodes}</td>
                        <td className="px-2 py-1">{row.cctvSetupType}</td>
                        <td className="px-2 py-1">{row.cameraCount}</td>
                        <td className="px-2 py-1">{row.screenshot1RecordingHours}</td>
                        <td className="px-2 py-1">{row.screenshot1FootageSizeGb}</td>
                        <td className="px-2 py-1">{row.screenshot2RecordingHours}</td>
                        <td className="px-2 py-1">{row.screenshot2FootageSizeGb}</td>
                        <td className="px-2 py-1">{row.screenshot3RecordingHours}</td>
                        <td className="px-2 py-1">{row.screenshot3FootageSizeGb}</td>
                        <td className="px-2 py-1">{summary?.footageSizeGb ?? '—'}</td>
                        <td className="px-2 py-1">{summary?.footageSizePerCameraPerHourMb ?? '—'}</td>
                        <td className="px-2 py-1">{row.resubmissionRemarks}</td>
                        <td className="px-2 py-1 text-red-600">{row.error}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </SortableTable>
              </div>
              <CCTVStandardConfirmation
                id="bulk-cctv-standard-confirmation"
                checked={cctvStandardConfirmed}
                onChange={setCctvStandardConfirmed}
              />
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={confirmCCTVImport} disabled={!cctvStandardConfirmed || cctvPreview.every(row => row.status === 'ERROR')}>
                  Confirm Import
                </Button>
                <Button variant="secondary" size="sm" onClick={() => {
                  setCctvPreview(null);
                  setCctvStandardConfirmed(false);
                }}>Cancel</Button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div
              role="region"
              aria-label="CCTV Details table"
              tabIndex={0}
              className="max-h-[calc(100vh-18rem)] min-h-64 overflow-y-auto overflow-x-hidden overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <SortableTable className="cctv-details-table w-full text-sm">
                <colgroup>
                  {Array.from({ length: 8 }, (_, index) => <col key={index} />)}
                </colgroup>
                <thead>
                  <tr className="border-b bg-gray-50">
                    {['Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'Approval Status', 'Actions'].map(label => (
                      <th key={label} className="sticky top-0 z-20 bg-gray-50 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredCctvRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                        {cctvRows.length === 0 ? 'No active TC Centers available.' : 'No CCTV Details match the filters.'}
                      </td>
                    </tr>
                  ) : cctvPageRows.map(row => {
                    const codeKey = row.tcCode.trim().toLocaleLowerCase();
                    const center = activeCenters.find(item => item.tcCode.trim().toLocaleLowerCase() === codeKey);
                    const detail = latestDetailByCode.get(codeKey);
                    const revisions = data.cctvDetails.filter(item =>
                      item.tcCode.trim().toLocaleLowerCase() === codeKey
                    );
                    const editingLocked = isCCTVEditLocked(detail, center);
                    const expanded = expandedCCTVCodes.includes(row.tcCode);
                    return (
                    <React.Fragment key={row.tcCode}>
                    <tr data-sort-group={row.tcCode} className="group border-t hover:bg-gray-50">
                      <td className="px-4 py-3">{row.zone}</td>
                      <td className="px-4 py-3">{row.state}</td>
                      <td className="px-4 py-3">{row.city}</td>
                      <td className="px-4 py-3 font-mono text-xs">{row.tcCode}</td>
                      <td className="px-4 py-3">{row.tcType}</td>
                      <td className="px-4 py-3">{row.tcName}</td>
                      <td className="border-l border-slate-200 bg-white px-4 py-3 group-hover:bg-gray-50">
                        {!detail ? <Badge variant="neutral">Not submitted</Badge> :
                          detail.approvalStatus === 'approved' ? <Badge variant="success">Approved</Badge> :
                            detail.approvalStatus === 'returned' ? <Badge variant="error">Sent Back</Badge> :
                              detail.approvalStatus === 'draft'
                                ? <Badge variant="neutral">Draft ({getCCTVRecordingEntries(detail).filter(entry => entry.screenshot).length}/3 screenshots)</Badge>
                                : <Badge variant="warning">{getCCTVApprovalStatusLabel(detail.approvalStatus)}</Badge>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-expanded={expanded}
                            aria-controls={`cctv-details-${row.tcCode}`}
                            onClick={() => toggleCCTVDetails(row.tcCode)}
                          >
                            <ChevronDown size={14} className={expanded ? 'rotate-180 transition-transform' : 'transition-transform'} />
                            {expanded ? 'Hide details' : 'View details'}
                          </Button>
                          {canHdd('hdd:cctv-details:edit') && (
                            editingLocked
                              ? <Button variant="outline" size="sm" onClick={() => center && openCCTVEditRequest(center)}>
                                  Update CCTV details
                                </Button>
                              : <Button variant="outline" size="sm" onClick={() => center && openCCTVEditor(center)}>
                                  {detail ? 'Edit' : 'Add Details'}
                                </Button>
                          )}
                          {canHdd('hdd:history:view') && revisions.length > 1 && (
                            <Button variant="ghost" size="sm" onClick={() => setHistoryCenterCode(row.tcCode)}>
                              History ({revisions.length})
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr data-sort-group={row.tcCode} id={`cctv-details-${row.tcCode}`} className="border-t bg-slate-50">
                        <td colSpan={8} className="px-4 py-4">
                          {!detail ? (
                            <p className="text-sm text-slate-500">No CCTV Details have been submitted for this TC Center.</p>
                          ) : (
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                              <div><p className="text-xs font-semibold uppercase text-slate-500">No. of Nodes</p><p className="mt-1 text-sm font-medium text-slate-800">{detail.nodes}</p></div>
                              <div><p className="text-xs font-semibold uppercase text-slate-500">CCTV Setup Type</p><p className="mt-1 text-sm font-medium text-slate-800">{detail.cctvSetupType}</p></div>
                              <div><p className="text-xs font-semibold uppercase text-slate-500">Camera Count</p><p className="mt-1 text-sm font-medium text-slate-800">{detail.cameraCount}</p></div>
                              <div><p className="text-xs font-semibold uppercase text-slate-500">Footage Size</p><p className="mt-1 text-sm font-medium text-slate-800">{row.footageSizeGb} GB</p></div>
                              <div><p className="text-xs font-semibold uppercase text-slate-500">Per Camera / Hour</p><p className="mt-1 text-sm font-medium text-slate-800">{row.footageSizePerCameraPerHourMb} MB</p></div>
                              <div><p className="text-xs font-semibold uppercase text-slate-500">Version</p><p className="mt-1 text-sm font-medium text-slate-800">{detail.revision || 1}</p></div>
                              <div className="sm:col-span-2"><p className="text-xs font-semibold uppercase text-slate-500">Remarks</p><p className="mt-1 text-sm text-slate-800">{detail.approvalRemarks || detail.submissionRemarks || '—'}</p></div>
                              <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2">
                                <span className="text-xs text-slate-500">Configured as per standard: {detail.configuredAsPerStandard === true ? 'Yes' : 'No'}</span>
                                {canHdd('hdd:history:view') && revisions.length > 1 && (
                                  <Button variant="ghost" size="sm" onClick={() => setHistoryCenterCode(row.tcCode)}>
                                    History ({revisions.length})
                                  </Button>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                    );
                  })}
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
      ) : activeTab.slug === 'approval' ? (
        <HddPendriveApprovalPage />
      ) : activeTab.slug === 'surveillance-approval' ? (
        <HddPendriveApprovalPage stage="surveillance" />
      ) : activeTab.slug === 'notifications' ? (
        <NotificationPage category="hdd" />
      ) : activeTab.slug === 'master-data' ? (
        <section
          id="hdd-requirement-tab-panel"
          role="tabpanel"
          aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Master Data</h1>
              <p className="mt-1 text-sm text-slate-500">Consolidated CCTV requirement data from the latest approved revision for each TC Code.</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportTCCenterMasterDataToExcel(filteredMasterDataRows)}
            >
              <Download size={14} /> Excel ({filteredMasterDataRows.length})
            </Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <SortableTable className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50">
                    {MASTER_DATA_COLUMNS.map(({ key, label }) => (
                      <th key={key} className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                        {label}
                      </th>
                    ))}
                  </tr>
                  <tr className="border-b bg-white">
                    {MASTER_DATA_COLUMNS.map(({ key, label }) => (
                      <th key={key} className="px-2 py-2">
                        {key === 'tcCode' ? (
                          <Input
                            aria-label={`Filter ${label}`}
                            value={masterDataFilters[key]}
                            onChange={event => updateMasterDataFilter(key, event.target.value)}
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder="Numbers only"
                            className="min-w-[7rem] px-2 py-1 text-xs"
                          />
                        ) : (
                          <Select
                            aria-label={`Filter ${label}`}
                            value={masterDataFilters[key]}
                            onChange={event => updateMasterDataFilter(key, event.target.value)}
                            options={getCCTVDetailsFilterOptions(masterDataRows, masterDataFilters, key, MASTER_DATA_COLUMNS)}
                            placeholder={`All ${label}`}
                            className="min-w-[7rem] px-2 py-1 text-xs"
                          />
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {masterDataPageRows.length === 0 ? (
                    <tr>
                      <td colSpan={MASTER_DATA_COLUMNS.length} className="px-4 py-8 text-center text-gray-400">
                        {masterDataRows.length === 0
                          ? 'No approved CCTV data available.'
                          : 'No approved CCTV data matches the filters.'}
                      </td>
                    </tr>
                  ) : masterDataPageRows.map((row, index) => (
                    <tr key={`${row.tcCode}-${index}`} className="border-t hover:bg-gray-50">
                      {MASTER_DATA_COLUMNS.map(({ key }) => (
                        <td key={key} className="whitespace-nowrap px-4 py-3">{row[key] === '' ? '—' : row[key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </SortableTable>
            </div>
            <TablePagination
              page={currentMasterDataPage}
              pageSize={PAGE_SIZE}
              totalItems={filteredMasterDataRows.length}
              onPageChange={setMasterDataPage}
            />
          </div>
        </section>
      ) : null}

      <Modal
        open={Boolean(centerDraft)}
        onClose={() => setCenterDraft(null)}
        title={centerDraft?.id ? 'Edit TC Center' : 'Add TC Center'}
      >
        {centerDraft && (
          <form onSubmit={saveCenter} className="space-y-4">
            {centerFormError && <Alert type="error">{centerFormError}</Alert>}
            <Select
              label="Zone"
              value={centerDraft.zone}
              onChange={event => setCenterDraft(previous => previous
                ? { ...previous, zone: event.target.value, state: '', city: '' }
                : previous)}
              options={ZONES.map(zone => ({ value: zone, label: zone }))}
              placeholder="Select zone"
              required
            />
            <Select
              label="State"
              value={centerDraft.state}
              onChange={event => setCenterDraft(previous => previous
                ? { ...previous, state: event.target.value, city: '' }
                : previous)}
              options={centerStateOptions}
              placeholder="Select state"
              required
            />
            <Select
              label="City"
              value={centerDraft.city}
              onChange={event => setCenterDraft(previous => previous ? { ...previous, city: event.target.value } : previous)}
              options={centerCityOptions}
              placeholder="Select city"
              required
              disabled={!centerDraft.state}
            />
            <Input label="TC Code" value={centerDraft.tcCode}
              onChange={event => setCenterDraft(previous => previous ? { ...previous, tcCode: event.target.value } : previous)} required />
            <Select
              label="TC Type"
              value={centerDraft.tcType}
              onChange={event => setCenterDraft(previous => previous ? { ...previous, tcType: event.target.value } : previous)}
              options={TC_TYPE_OPTIONS.map(option => ({ value: option, label: option }))}
              placeholder="Select TC Type"
              required
            />
            <Input label="TC Name" value={centerDraft.tcName}
              onChange={event => setCenterDraft(previous => previous ? { ...previous, tcName: event.target.value } : previous)} required />
            <Select
              label="TC Status"
              value={centerDraft.tcStatus}
              onChange={event => setCenterDraft(previous => previous
                ? { ...previous, tcStatus: event.target.value as TCCenterStatus }
                : previous)}
              options={TC_CENTER_STATUSES.map(status => ({ value: status, label: status }))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCenterDraft(null)}>Cancel</Button>
              <Button type="submit">Save TC Center</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(cctvEditDecision)}
        onClose={() => setCctvEditDecision(null)}
        title="Review CCTV edit request"
      >
        {cctvEditDecision && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Approve one-time CCTV editing or reject this request. Remarks are required for either decision.
            </p>
            {cctvEditDecisionError && <Alert type="error">{cctvEditDecisionError}</Alert>}
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Requester remarks</p>
              <p className="mt-1 text-xs text-slate-600">
                Requested by:{' '}
                {getCCTVActorLabel(
                  usersById,
                  data.tcCenters.find(center =>
                    center.tcCode.trim().toLocaleLowerCase() === cctvEditDecision.centerCode.trim().toLocaleLowerCase()
                  )?.cctvEditRequestedBy || 'system',
                  data.tcCenters.find(center =>
                    center.tcCode.trim().toLocaleLowerCase() === cctvEditDecision.centerCode.trim().toLocaleLowerCase()
                  )?.cctvEditRequestedByEmail
                )}
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {data.tcCenters.find(center =>
                  center.tcCode.trim().toLocaleLowerCase() === cctvEditDecision.centerCode.trim().toLocaleLowerCase()
                )?.cctvEditRequestRemarks || '—'}
              </p>
            </div>
            <Textarea
              label="Admin remarks"
              value={cctvEditDecision.remarks}
              onChange={event => setCctvEditDecision(previous =>
                previous ? { ...previous, remarks: event.target.value } : previous
              )}
              required
              rows={3}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setCctvEditDecision(null)}>Cancel</Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (!cctvEditDecision.remarks.trim()) {
                    setCctvEditDecisionError('Remarks are required when rejecting CCTV edit access.');
                    return;
                  }
                  decideCCTVEditRequest('rejected');
                }}
              >
                Reject CCTV edit
              </Button>
              <Button
                onClick={() => {
                  if (!cctvEditDecision.remarks.trim()) {
                    setCctvEditDecisionError('Remarks are required when approving CCTV edit access.');
                    return;
                  }
                  decideCCTVEditRequest('approved');
                }}
              >
                Approve CCTV edit
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(cctvEditHistoryCenterCode) && canHdd('hdd:history:view')}
        onClose={() => setCctvEditHistoryCenterCode('')}
        title={`CCTV edit request history · ${cctvEditHistoryCenterCode}`}
        size="lg"
      >
        <div className="max-h-[70vh] space-y-3 overflow-y-auto">
          {cctvEditHistoryRows.map((entry, index) => (
            <article key={`${entry.requestedAt}-${index}`} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-800">Request {cctvEditHistoryRows.length - index}</h3>
                <Badge variant={entry.decision === 'approved' ? 'success' : entry.decision === 'rejected' ? 'error' : 'warning'}>
                  {entry.decision === 'approved'
                    ? 'Approved'
                    : entry.decision === 'rejected'
                      ? 'Rejected'
                      : 'Pending Admin decision'}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Requested: {new Date(entry.requestedAt).toLocaleString()} · by{' '}
                {getCCTVActorLabel(usersById, entry.requestedBy, entry.requestedByEmail)}
              </p>
              <p className="mt-2 text-sm text-slate-700"><strong>Requester remarks:</strong> {entry.requestRemarks}</p>
              {entry.decision && (
                <>
                  <p className="mt-2 text-xs text-slate-500">
                    Decision: {new Date(entry.decidedAt || entry.requestedAt).toLocaleString()} · by{' '}
                    {getCCTVActorLabel(usersById, entry.decidedBy || 'system', entry.decidedByEmail)}
                  </p>
                  <p className="mt-1 text-sm text-slate-700"><strong>Admin remarks:</strong> {entry.decisionRemarks || '—'}</p>
                </>
              )}
            </article>
          ))}
          {cctvEditHistoryRows.length === 0 && (
            <p className="text-sm text-slate-500">No CCTV edit request history is available.</p>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(cctvEditRequest)}
        onClose={() => setCctvEditRequest(null)}
        title="Request CCTV details update"
      >
        {cctvEditRequest && (
          <div className="space-y-4">
            {cctvEditRequestError && <Alert type="error">{cctvEditRequestError}</Alert>}
            <p className="text-sm text-slate-600">Enter valid remarks for Admin to allow changes to approved CCTV details.</p>
            <Textarea
              label="Remarks for Admin"
              value={cctvEditRequest.remarks}
              onChange={event => setCctvEditRequest(previous => previous
                ? { ...previous, remarks: event.target.value }
                : previous)}
              required
              rows={4}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCctvEditRequest(null)}>Cancel</Button>
              <Button onClick={submitCCTVEditRequest}>Submit Update Request</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(cctvEditor)}
        onClose={() => setCctvEditor(null)}
        title={cctvEditor ? `CCTV Details · ${cctvEditor.centerCode}` : 'CCTV Details'}
      >
        {cctvEditor && (
          <div className="space-y-4">
            {cctvEditorError && <Alert type="error">{cctvEditorError}</Alert>}
            {latestDetailByCode.get(cctvEditor.centerCode.trim().toLocaleLowerCase())?.approvalStatus === 'returned' && (
              <p className="text-sm text-amber-800">This record was sent back. Add mandatory remarks explaining the resubmission.</p>
            )}
            {latestDetailByCode.get(cctvEditor.centerCode.trim().toLocaleLowerCase())?.approvalStatus === 'approved' && (
              <p className="text-sm text-amber-800">The one-time edit permission will be locked again when these changes are submitted.</p>
            )}
            <Input label="No. of Nodes" type="number" min="0" step="1" value={cctvEditor.nodes}
              onChange={event => setCctvEditor(previous => previous ? { ...previous, nodes: event.target.value } : previous)} />
            <Select
              label="CCTV Setup Type"
              value={cctvEditor.cctvSetupType}
              onChange={event => setCctvEditor(previous => previous ? { ...previous, cctvSetupType: event.target.value } : previous)}
              options={CCTV_SETUP_TYPE_OPTIONS.map(option => ({ value: option, label: option }))}
              placeholder="Select Center set up or Temp. Set up"
              required
            />
            <Input label="# Camera Count" type="number" min="0" step="1" value={cctvEditor.cameraCount}
              onChange={event => setCctvEditor(previous => previous ? { ...previous, cameraCount: event.target.value } : previous)} />
            <CCTVStandardConfirmation
              id="single-cctv-standard-confirmation"
              checked={cctvEditor.configuredAsPerStandard}
              onChange={checked => setCctvEditor(previous => previous
                ? { ...previous, configuredAsPerStandard: checked }
                : previous)}
            />
            <Input
              label="Max Footage Size (GB)"
              value={getCCTVEditorSummary(cctvEditor)?.footageSizeGb ?? ''}
              readOnly
            />
            <Input
              label="Max Footage Size Per Camera Per Hr (MB)"
              value={getCCTVEditorSummary(cctvEditor)?.footageSizePerCameraPerHourMb ?? ''}
              readOnly
            />
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">
                Screenshot evidence ({cctvEditor.recordings.filter(entry => entry.screenshot).length}/3)
              </p>
              <p className="text-xs text-slate-500">
                Enter recording hours and footage size for each screenshot. The highest calculated MB/hour and its footage size are shown above.
              </p>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {cctvEditor.recordings.map((entry, index) => {
                  const screenshotNumber = index + 1;
                  const rate = calculateFootageSizePerCameraPerHourMb(
                    Number(entry.footageSizeGb),
                    Number(cctvEditor.cameraCount),
                    Number(entry.recordingHours)
                  );
                  return (
                    <div key={screenshotNumber} className="space-y-2 rounded-lg border border-slate-200 p-3">
                      <p className="font-medium text-slate-800">Screenshot {screenshotNumber}</p>
                      <Input
                        label={`Screenshot ${screenshotNumber} Hrs of Recording`}
                        type="number"
                        min="0.01"
                        step="any"
                        value={entry.recordingHours}
                        onChange={event => setCctvEditor(previous => previous
                          ? {
                              ...previous,
                              recordings: previous.recordings.map((recording, recordingIndex) =>
                                recordingIndex === index
                                  ? { ...recording, recordingHours: event.target.value }
                                  : recording
                              ),
                            }
                          : previous)}
                      />
                      <Input
                        label={`Screenshot ${screenshotNumber} Footage Size (GB)`}
                        type="number"
                        min="0"
                        step="any"
                        value={entry.footageSizeGb}
                        onChange={event => setCctvEditor(previous => previous
                          ? {
                              ...previous,
                              recordings: previous.recordings.map((recording, recordingIndex) =>
                                recordingIndex === index
                                  ? { ...recording, footageSizeGb: event.target.value }
                                  : recording
                              ),
                            }
                          : previous)}
                      />
                      <p className="text-sm text-slate-600">Calculated: {rate ?? '—'} MB per camera per hour</p>
                      <input
                        ref={input => { cctvScreenshotInputRefs.current[index] = input; }}
                        type="file"
                        accept="image/jpeg,image/png"
                        aria-label={`Upload screenshot ${screenshotNumber}`}
                        className="hidden"
                        onChange={event => handleCCTVScreenshotSelection(event, index)}
                      />
                      {entry.screenshot ? (
                        <div className="space-y-2">
                          <button
                            type="button"
                            className="block w-full"
                            onClick={() => {
                              setCctvScreenshotZoom(1);
                              setCctvScreenshotViewer({
                                screenshot: entry.screenshot!,
                                title: `${cctvEditor.centerCode} · Screenshot ${screenshotNumber}`,
                              });
                            }}
                          >
                            <img
                              src={entry.screenshot.dataUrl}
                              alt={`${cctvEditor.centerCode} screenshot ${screenshotNumber}`}
                              className="h-24 w-full rounded object-contain"
                            />
                          </button>
                          <p className="truncate text-xs text-slate-600">{entry.screenshot.name}</p>
                          <Input
                            label={`Screenshot ${screenshotNumber} Exam Name`}
                            value={entry.screenshot.examName || ''}
                            onChange={event => setCctvEditor(previous => previous
                              ? {
                                  ...previous,
                                  recordings: previous.recordings.map((recording, recordingIndex) =>
                                    recordingIndex === index && recording.screenshot
                                      ? {
                                          ...recording,
                                          screenshot: { ...recording.screenshot, examName: event.target.value },
                                        }
                                      : recording
                                  ),
                                }
                              : previous)}
                            required
                          />
                          <Input
                            label={`Screenshot ${screenshotNumber} Exam Date`}
                            type="date"
                            value={entry.screenshot.examDate || ''}
                            onChange={event => setCctvEditor(previous => previous
                              ? {
                                  ...previous,
                                  recordings: previous.recordings.map((recording, recordingIndex) =>
                                    recordingIndex === index && recording.screenshot
                                      ? {
                                          ...recording,
                                          screenshot: { ...recording.screenshot, examDate: event.target.value },
                                        }
                                      : recording
                                  ),
                                }
                              : previous)}
                            required
                          />
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isProcessingScreenshots}
                              onClick={() => cctvScreenshotInputRefs.current[index]?.click()}
                            >
                              Replace
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove screenshot ${screenshotNumber}`}
                              onClick={() => removeCCTVScreenshot(index)}
                            >
                              Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isProcessingScreenshots}
                          onClick={() => cctvScreenshotInputRefs.current[index]?.click()}
                        >
                          <Upload size={14} />{isProcessingScreenshots ? 'Processing...' : `Upload screenshot ${screenshotNumber}`}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <Textarea
              label="Resubmission remarks"
              value={cctvEditor.resubmissionRemarks}
              onChange={event => setCctvEditor(previous => previous
                ? { ...previous, resubmissionRemarks: event.target.value }
                : previous)}
              required={latestDetailByCode.get(cctvEditor.centerCode.trim().toLocaleLowerCase())?.approvalStatus === 'returned'}
              rows={3}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCctvEditor(null)}>Cancel</Button>
              <Button disabled={isProcessingScreenshots || !cctvEditor.configuredAsPerStandard} onClick={saveCCTVEditor}>
                {cctvEditor.recordings.every(entry => entry.screenshot) ? 'Send for Approval' : 'Save Draft'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(cctvScreenshotViewer)}
        onClose={() => setCctvScreenshotViewer(null)}
        title={cctvScreenshotViewer?.title || 'CCTV Screenshot'}
        size="2xl"
      >
        {cctvScreenshotViewer && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-700">
                {cctvScreenshotViewer.screenshot.examName
                  ? `Exam: ${cctvScreenshotViewer.screenshot.examName}`
                  : 'Exam name not provided'}
                {cctvScreenshotViewer.screenshot.examDate
                  ? ` · Date: ${cctvScreenshotViewer.screenshot.examDate}`
                  : ' · Date not provided'}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setCctvScreenshotZoom(value => Math.max(0.5, value - 0.25))}>Zoom out</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setCctvScreenshotZoom(value => Math.min(4, value + 0.25))}>Zoom in</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setCctvScreenshotZoom(1)}>Reset</Button>
              </div>
            </div>
            <div className="max-h-[70vh] overflow-auto rounded border border-slate-200 bg-slate-50">
              <img
                src={cctvScreenshotViewer.screenshot.dataUrl}
                alt={cctvScreenshotViewer.title}
                className="mx-auto h-auto max-w-none origin-top"
                style={{ width: `${cctvScreenshotZoom * 100}%` }}
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(historyCenterCode) && canHdd('hdd:history:view')}
        onClose={() => setHistoryCenterCode('')}
        title={`CCTV Details history · ${historyCenterCode}`}
        size="lg"
      >
        <div className="space-y-3">
          {historyRows.map(detail => {
            const summary = getCCTVDetailSummary(detail);
            const auditEntries = (auditEntriesByDetailId.get(detail.id) || [])
              .sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp));
            const latestAuditEntry = auditEntries[auditEntries.length - 1];
            const previousDetail = historyRows.find(item => item.id === detail.previousRevisionId)
              || historyRows.find(item => (item.revision || 1) === (detail.revision || 1) - 1);
            const versionChanges = previousDetail
              ? getCCTVDetailChanges(previousDetail, detail, usersById)
              : [];
            return (
            <article key={detail.id} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-800">Version {detail.revision || 1}</h3>
                <Badge variant={detail.approvalStatus === 'approved' ? 'success' : detail.approvalStatus === 'returned' ? 'error' : detail.approvalStatus === 'draft' ? 'neutral' : 'warning'}>
                  {detail.approvalStatus === 'draft'
                    ? `Draft (${getCCTVRecordingEntries(detail).filter(entry => entry.screenshot).length}/3 screenshots)`
                    : getCCTVApprovalStatusLabel(detail.approvalStatus)}
                </Badge>
              </div>
              <p className="text-sm text-slate-700">
                {detail.nodes} nodes · {detail.cctvSetupType} · {detail.cameraCount} cameras · max {summary?.footageSizeGb ?? '—'} GB footage · {summary?.footageSizePerCameraPerHourMb ?? '—'} MB per camera per hour
              </p>
              <p className="mt-1 text-sm text-slate-700">
                Configured as per standard: {detail.configuredAsPerStandard === true ? 'Yes' : 'No'}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Created: {new Date(detail.createdAt).toLocaleString()} · by{' '}
                {getCCTVActorLabel(usersById, detail.createdBy)}
              </p>
              {latestAuditEntry && (
                <p className="mt-1 text-xs text-slate-500">
                  Last updated: {new Date(latestAuditEntry.timestamp).toLocaleString()} · by{' '}
                  {getCCTVActorLabel(usersById, latestAuditEntry.userId, latestAuditEntry.userEmail)}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                Initial approver login ID: {detail.reviewedBy
                  ? getCCTVActorLabel(usersById, detail.reviewedBy, detail.reviewedBy)
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Surveillance approver login ID: {detail.surveillanceReviewedBy
                  ? getCCTVActorLabel(usersById, detail.surveillanceReviewedBy, detail.surveillanceReviewedBy)
                  : '—'}
              </p>
              {detail.submissionRemarks && <p className="mt-2 text-sm"><strong>Resubmission remarks:</strong> {detail.submissionRemarks}</p>}
              {detail.approvalRemarks && <p className="mt-1 text-sm"><strong>Reviewer remarks:</strong> {detail.approvalRemarks}</p>}
              {previousDetail && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Changes from Version {previousDetail.revision || 1}
                  </p>
                  {versionChanges.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {versionChanges.map(change => (
                        <li key={change.field} className="rounded border border-amber-100 bg-white p-2 text-xs">
                          <span className="block font-semibold text-slate-800">{change.field}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="rounded bg-red-50 px-2 py-1 text-red-700">
                              Before: {change.before}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">→</span>
                            <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-700">
                              After: {change.after}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-600">No field changes from the previous version.</p>
                  )}
                </div>
              )}
              {auditEntries.length > 0 && (
                <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Change tracking</p>
                  <div className="mt-2 space-y-2">
                    {auditEntries.map(entry => {
                      const changes = getCCTVAuditChanges(entry, usersById);
                      return (
                        <article key={entry.id} className="rounded border border-slate-200 bg-white p-2 text-xs">
                          <p className="font-medium text-slate-700">
                            {entry.action === 'CREATE' ? 'Created CCTV Details version' : 'Updated CCTV Details'}
                          </p>
                          <p className="mt-1 text-slate-500">
                            {new Date(entry.timestamp).toLocaleString()} · by{' '}
                            {getCCTVActorLabel(usersById, entry.userId, entry.userEmail)}
                          </p>
                          {changes.length > 0 && (
                            <ul className="mt-2 space-y-1 text-slate-700">
                              {changes.map(change => (
                                <li key={change.field}>
                                  <strong>{change.field}:</strong> {change.before} → {change.after}
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {getCCTVRecordingEntries(detail).map((entry, index) => (
                  <div key={index} className="rounded border border-slate-200 p-2 text-sm">
                    <p className="font-medium">Screenshot {index + 1}</p>
                    <p>Recording hours: {entry.recordingHours ?? '—'}</p>
                    <p>Footage size: {entry.footageSizeGb ?? '—'} GB</p>
                    <p>Calculated rate: {entry.recordingHours !== undefined && entry.footageSizeGb !== undefined
                      ? calculateFootageSizePerCameraPerHourMb(
                        entry.footageSizeGb,
                        detail.cameraCount,
                        entry.recordingHours
                      ) ?? '—'
                      : '—'} MB per camera per hour</p>
                    {entry.screenshot && (
                      <button
                        type="button"
                        className="mt-2 block w-full"
                        onClick={() => {
                          setCctvScreenshotZoom(1);
                          setCctvScreenshotViewer({
                            screenshot: entry.screenshot!,
                            title: `${detail.tcCode} · Screenshot ${index + 1}`,
                          });
                        }}
                      >
                        <img
                          src={entry.screenshot.dataUrl}
                          alt={`${detail.tcCode} screenshot ${index + 1}`}
                          title={`${entry.screenshot.name}${entry.screenshot.examName ? ` · ${entry.screenshot.examName}` : ''}${entry.screenshot.examDate ? ` · ${entry.screenshot.examDate}` : ''}`}
                          className="h-20 w-full rounded border border-slate-200 object-contain"
                        />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Submitted {new Date(detail.createdAt).toLocaleString()}
                {detail.reviewedAt ? ` · Reviewed ${new Date(detail.reviewedAt).toLocaleString()}` : ''}
              </p>
            </article>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
