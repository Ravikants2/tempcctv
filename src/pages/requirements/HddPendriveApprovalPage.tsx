import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, CornerUpLeft } from 'lucide-react';
import { Alert, Badge, Modal } from '../../components/ui/index';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/FormFields';
import { TablePagination } from '../../components/ui/TablePagination';
import { useAuth } from '../../context/AuthContext';
import { hasHddPermission } from './hddPendriveTabs';
import {
  calculateFootageSizePerCameraPerHourMb,
  getCCTVDetailSummary,
  getCCTVRecordingEntries,
  getMaximumCCTVRecording,
  hasCompleteCCTVEvidence,
} from '../../utils/cctvDetails';
import {
  CCTV_DETAIL_COLUMNS,
  createEmptyCCTVDetailsFilters,
  filterCCTVDetails,
  getCCTVApprovalStatusLabel,
  getLatestCCTVDetails,
  getCCTVDetailsFilterOptions,
  updateCCTVDetailsFilter,
} from '../../utils/cctvDetails';
import type {
  AppData,
  CCTVApprovalStatus,
  TCCenterCCTVDetail,
  TCCenterCCTVExcelRow,
  TCCenterCCTVRecordingEntry,
  TCCenterCCTVScreenshot,
} from '../../types';

const PAGE_SIZE = 10;

interface RecordingEntryDraft {
  recordingHours: string;
  footageSizeGb: string;
}

const approvalStatusVariants: Record<CCTVApprovalStatus, 'neutral' | 'warning' | 'success' | 'error'> = {
  draft: 'neutral',
  pending: 'warning',
  surveillance_pending: 'warning',
  approved: 'success',
  returned: 'error',
};

const auditFieldLabels: Record<string, string> = {
  nodes: 'Nodes',
  cctvSetupType: 'CCTV setup type',
  cameraCount: 'Camera count',
  configuredAsPerStandard: 'Configured as per standard',
  recordings: 'Recording entries',
  footageSizeGb: 'Maximum footage size',
  approvalStatus: 'Approval status',
  approvalRemarks: 'Reviewer remarks',
  submissionRemarks: 'Submission remarks',
  reviewedBy: 'Initial approver login ID',
  surveillanceReviewedBy: 'Surveillance approver login ID',
};

const ignoredAuditFields = new Set([
  'id',
  'tcCode',
  'revision',
  'previousRevisionId',
  'createdBy',
  'createdAt',
  'updatedAt',
  'reviewedAt',
  'surveillanceReviewedAt',
]);

type ApprovalSortKey = keyof TCCenterCCTVExcelRow | 'revision' | 'status' | 'remarks' | 'submittedAt';
type ApprovalPageStage = 'initial' | 'surveillance';

function formatAuditValue(
  field: string,
  value: unknown,
  usersById: Map<string, AppData['users'][number]>
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (field === 'approvalStatus') {
    return getCCTVApprovalStatusLabel(value as CCTVApprovalStatus) || String(value);
  }
  if (field === 'recordings' && Array.isArray(value)) {
    return value.map((entry, index) => {
      if (!entry || typeof entry !== 'object') return `Screenshot ${index + 1}: changed`;
      const recording = entry as TCCenterCCTVRecordingEntry;
      const screenshotName = recording.screenshot?.name;
      return `Screenshot ${index + 1}: ${recording.recordingHours ?? '—'}h / ${recording.footageSizeGb ?? '—'} GB${screenshotName ? ` / ${screenshotName}` : ''}`;
    }).join('; ');
  }
  if ((field === 'reviewedBy' || field === 'surveillanceReviewedBy') && typeof value === 'string') {
    const email = usersById.get(value)?.email;
    if (email) return email;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
      return 'Former user (email unavailable)';
    }
    return value;
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return 'changed';
}

function getAuditChanges(
  entry: AppData['auditLogs'][number],
  usersById: Map<string, AppData['users'][number]>
): Array<{ field: string; before: string; after: string }> {
  if (!entry.beforeJson || !entry.afterJson) return [];
  try {
    const before = JSON.parse(entry.beforeJson) as Record<string, unknown>;
    const after = JSON.parse(entry.afterJson) as Record<string, unknown>;
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter(field => !ignoredAuditFields.has(field))
      .filter(field => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      .map(field => ({
        field: auditFieldLabels[field] || field,
        before: formatAuditValue(field, before[field], usersById),
        after: formatAuditValue(field, after[field], usersById),
      }));
  } catch {
    return [];
  }
}

export default function HddPendriveApprovalPage({ stage = 'initial' }: { stage?: ApprovalPageStage }) {
  const { data, updateData, addAuditLog, currentUser, can } = useAuth();
  const isSurveillanceStage = stage === 'surveillance';
  const pendingStatus: CCTVApprovalStatus = isSurveillanceStage ? 'surveillance_pending' : 'pending';
  const approvalPermission = isSurveillanceStage
    ? 'hdd:surveillance-approval:decide'
    : 'hdd:approval:decide';
  const [filters, setFilters] = useState(createEmptyCCTVDetailsFilters);
  const [statusFilter, setStatusFilter] = useState<CCTVApprovalStatus | ''>(pendingStatus);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [returnTargetIds, setReturnTargetIds] = useState<string[]>([]);
  const [returnRemarks, setReturnRemarks] = useState('');
  const [returnError, setReturnError] = useState('');
  const [approvalDetail, setApprovalDetail] = useState<TCCenterCCTVDetail | null>(null);
  const [approvalRecordings, setApprovalRecordings] = useState<RecordingEntryDraft[]>([]);
  const [approvalError, setApprovalError] = useState('');
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [cctvScreenshotViewer, setCctvScreenshotViewer] = useState<{ screenshot: TCCenterCCTVScreenshot; title: string } | null>(null);
  const [cctvScreenshotZoom, setCctvScreenshotZoom] = useState(1);
  const [historyCenterCode, setHistoryCenterCode] = useState('');
  const [sort, setSort] = useState<{ key: ApprovalSortKey; direction: 'asc' | 'desc' }>({
    key: 'submittedAt',
    direction: 'desc',
  });

  const centerByCode = new Map(data.tcCenters.map(center => [center.tcCode.trim().toLocaleLowerCase(), center]));
  const rows = getLatestCCTVDetails(data.cctvDetails)
    .filter(detail => detail.approvalStatus !== 'draft' && (!statusFilter || detail.approvalStatus === statusFilter))
    .map(detail => {
      const center = centerByCode.get(detail.tcCode.trim().toLocaleLowerCase());
      const summary = getCCTVDetailSummary(detail);
      const recordings = getCCTVRecordingEntries(detail);
      return {
        id: detail.id,
        detail,
        row: {
          zone: center?.zone || '',
          state: center?.state || '',
          city: center?.city || '',
          tcCode: detail.tcCode,
          tcType: center?.tcType || '',
          tcName: center?.tcName || '',
          nodes: detail.nodes,
          cctvSetupType: detail.cctvSetupType,
          cameraCount: detail.cameraCount,
          recordingHours: '',
          footageSizeGb: summary?.footageSizeGb ?? '',
          footageSizePerCameraPerHourMb: summary?.footageSizePerCameraPerHourMb ?? '',
          perHourFootageSizeGb: '',
          screenshot1RecordingHours: recordings[0].recordingHours ?? '',
          screenshot1FootageSizeGb: recordings[0].footageSizeGb ?? '',
          screenshot2RecordingHours: recordings[1].recordingHours ?? '',
          screenshot2FootageSizeGb: recordings[1].footageSizeGb ?? '',
          screenshot3RecordingHours: recordings[2].recordingHours ?? '',
          screenshot3FootageSizeGb: recordings[2].footageSizeGb ?? '',
        } satisfies TCCenterCCTVExcelRow,
      };
    });
  const historyRows = historyCenterCode
    ? data.cctvDetails
        .filter(detail => detail.tcCode.trim().toLocaleLowerCase() === historyCenterCode.trim().toLocaleLowerCase())
        .sort((left, right) => (right.revision || 1) - (left.revision || 1))
    : [];
  const usersById = new Map(data.users.map(user => [user.id, user]));
  const auditEntriesByDetailId = new Map<string, AppData['auditLogs'][number][]>();
  data.auditLogs.forEach(entry => {
    if (entry.entityType !== 'TCCenterCCTVDetail') return;
    const entries = auditEntriesByDetailId.get(entry.entityId) || [];
    entries.push(entry);
    auditEntriesByDetailId.set(entry.entityId, entries);
  });
  const getActorLabel = (userId: string, email?: string) => {
    const user = usersById.get(userId);
    const name = user?.name;
    const actorEmail = email || user?.email;
    if (name && actorEmail) return `${name} (${actorEmail} · ${userId})`;
    if (actorEmail) return `${actorEmail} · ${userId}`;
    return name ? `${name} (${userId})` : userId;
  };
  const filteredRows = new Set(filterCCTVDetails(rows.map(item => item.row), filters));
  const matchingRows = rows
    .filter(({ row }) => filteredRows.has(row))
    .sort((left, right) => {
      const getValue = (item: typeof left): string | number => {
        if (sort.key === 'revision') return item.detail.revision || 1;
        if (sort.key === 'status') return getCCTVApprovalStatusLabel(item.detail.approvalStatus);
        if (sort.key === 'remarks') return item.detail.approvalRemarks || item.detail.submissionRemarks || '';
        if (sort.key === 'submittedAt') return item.detail.createdAt;
        return item.row[sort.key];
      };
      const leftValue = getValue(left);
      const rightValue = getValue(right);
      const comparison = typeof leftValue === 'number' && typeof rightValue === 'number'
        ? leftValue - rightValue
        : String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true, sensitivity: 'base' });
      return sort.direction === 'asc' ? comparison : -comparison;
    });
  const pageCount = Math.max(1, Math.ceil(matchingRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = matchingRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const canDecide = hasHddPermission(currentUser?.role, can, approvalPermission);
  const hasSelectionColumn = canDecide && statusFilter === pendingStatus;
  const pendingPageRows = pageRows.filter(item => item.detail.approvalStatus === pendingStatus);
  const selectedPendingIds = selectedIds.filter(id =>
    matchingRows.some(item => item.id === id && item.detail.approvalStatus === pendingStatus)
  );

  const changeFilter = (key: keyof TCCenterCCTVExcelRow, value: string) => {
    const nextFilters = updateCCTVDetailsFilter(filters, key, value);
    setFilters(nextFilters);
    setSelectedIds(key === 'zone' && value && statusFilter === pendingStatus
      ? rows
          .filter(item => item.detail.approvalStatus === pendingStatus && item.row.zone === value)
          .map(item => item.id)
      : []);
    setPage(1);
  };

  const changeSort = (key: ApprovalSortKey) => {
    setSort(previous => ({
      key,
      direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortableHeader = (label: string, key: ApprovalSortKey) => (
    <th
      key={key}
      scope="col"
      aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className="whitespace-nowrap px-3 py-3"
    >
      <button type="button" className="inline-flex items-center gap-1" onClick={() => changeSort(key)}>
        {label}
        {sort.key !== key ? <ArrowUpDown size={13} /> : sort.direction === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
      </button>
    </th>
  );

  const updateStatusFilter = (value: string) => {
    setStatusFilter(value as CCTVApprovalStatus | '');
    setSelectedIds([]);
    setPage(1);
  };

  const makeDecision = (ids: string[], decision: 'approved' | 'returned', remarks = '') => {
    const now = new Date().toISOString();
    const nextStatus: CCTVApprovalStatus = decision === 'returned'
      ? 'returned'
      : isSurveillanceStage ? 'approved' : 'surveillance_pending';
    const reviewerFields = isSurveillanceStage
      ? { surveillanceReviewedBy: currentUser?.email, surveillanceReviewedAt: now }
      : { reviewedBy: currentUser?.email, reviewedAt: now };
    const beforeById = new Map(data.cctvDetails.map(detail => [detail.id, detail]));
    const decisionIds = ids.filter(id => {
      const detail = beforeById.get(id);
      return detail?.approvalStatus === pendingStatus &&
        (decision !== 'approved' || hasCompleteCCTVEvidence(detail));
    });
    if (decisionIds.length === 0) {
      setAlert({
        type: 'error',
        message: decision === 'approved'
          ? 'CCTV Details can only be approved after all three entries have valid values and a screenshot.'
          : `No CCTV Details records are pending ${isSurveillanceStage ? 'Surveillance Team' : 'Approval'} review.`,
      });
      return;
    }
    updateData(previous => ({
      ...previous,
      cctvDetails: previous.cctvDetails.map(detail =>
        decisionIds.includes(detail.id) && detail.approvalStatus === pendingStatus
          ? {
              ...detail,
              approvalStatus: nextStatus,
              approvalRemarks: decision === 'returned' ? remarks.trim() : '',
              ...reviewerFields,
              updatedAt: now,
            }
          : detail
      ),
    }));
    decisionIds.forEach(id => {
      const before = beforeById.get(id);
      if (!before || before.approvalStatus !== pendingStatus) return;
      addAuditLog('UPDATE', 'TCCenterCCTVDetail', id, before, {
        ...before,
        approvalStatus: nextStatus,
        approvalRemarks: decision === 'returned' ? remarks.trim() : '',
        ...reviewerFields,
        updatedAt: now,
      });
    });
    setSelectedIds([]);
    const skipped = ids.length - decisionIds.length;
    setAlert(skipped > 0
      ? {
          type: 'error',
          message: `${decisionIds.length} record${decisionIds.length === 1 ? '' : 's'} processed. ${skipped} record${skipped === 1 ? '' : 's'} not approved because all three entries need values and a screenshot.`,
        }
      : {
          type: 'success',
          message: `${decisionIds.length} CCTV Details record${decisionIds.length === 1 ? '' : 's'} ${decision === 'approved'
            ? isSurveillanceStage ? 'approved and added to Master Data' : 'approved for Surveillance Team review'
            : 'sent back'}.`,
        });
  };

  const approve = (ids: string[]) => makeDecision(ids, 'approved');

  const openApprovalReview = (detail: TCCenterCCTVDetail) => {
    setApprovalDetail(detail);
    setApprovalRecordings(getCCTVRecordingEntries(detail).map(entry => ({
      recordingHours: entry.recordingHours === undefined ? '' : String(entry.recordingHours),
      footageSizeGb: entry.footageSizeGb === undefined ? '' : String(entry.footageSizeGb),
    })));
    setApprovalError('');
  };

  const approveReviewedSubmission = () => {
    if (!approvalDetail) return;
    const currentDetail = data.cctvDetails.find(detail => detail.id === approvalDetail.id);
    if (!currentDetail || currentDetail.approvalStatus !== pendingStatus) {
      setApprovalError(`This CCTV submission is no longer pending ${isSurveillanceStage ? 'Surveillance Team' : 'Approval'} review. Refresh the page and review the current submission.`);
      return;
    }

    const currentEntries = getCCTVRecordingEntries(currentDetail);
    const recordings: TCCenterCCTVRecordingEntry[] = approvalRecordings.map((entry, index) => {
      const recordingHours = entry.recordingHours.trim() ? Number(entry.recordingHours) : NaN;
      const footageSizeGb = entry.footageSizeGb.trim() ? Number(entry.footageSizeGb) : NaN;
      return {
        ...currentEntries[index],
        recordingHours: Number.isFinite(recordingHours) && recordingHours > 0 ? recordingHours : undefined,
        footageSizeGb: Number.isFinite(footageSizeGb) && footageSizeGb >= 0 ? footageSizeGb : undefined,
      };
    });

    if (recordings.length !== 3 || recordings.some(entry =>
      entry.recordingHours === undefined || entry.footageSizeGb === undefined
    )) {
      setApprovalError('Enter positive recording hours and a non-negative footage size for each screenshot.');
      return;
    }

    const correctedDetail = {
      ...currentDetail,
      recordings,
    };
    if (!hasCompleteCCTVEvidence(correctedDetail)) {
      setApprovalError('All three screenshots and their valid recording values are required before approval.');
      return;
    }
    const summary = getMaximumCCTVRecording(recordings, currentDetail.cameraCount);
    if (!summary) {
      setApprovalError('Could not calculate the maximum footage requirement. Check the three recording entries.');
      return;
    }

    const now = new Date().toISOString();
    const nextStatus: CCTVApprovalStatus = isSurveillanceStage ? 'approved' : 'surveillance_pending';
    const reviewerFields = isSurveillanceStage
      ? { surveillanceReviewedBy: currentUser?.email, surveillanceReviewedAt: now }
      : { reviewedBy: currentUser?.email, reviewedAt: now };
    const decidedDetail: TCCenterCCTVDetail = {
      ...correctedDetail,
      footageSizeGb: summary.footageSizeGb,
      approvalStatus: nextStatus,
      approvalRemarks: '',
      ...reviewerFields,
      updatedAt: now,
    };
    updateData(previous => ({
      ...previous,
      cctvDetails: previous.cctvDetails.map(detail =>
        detail.id === decidedDetail.id && detail.approvalStatus === pendingStatus
          ? decidedDetail
          : detail
      ),
    }));
    addAuditLog('UPDATE', 'TCCenterCCTVDetail', decidedDetail.id, currentDetail, decidedDetail);
    setApprovalDetail(null);
    setApprovalError('');
    setAlert({
      type: 'success',
      message: isSurveillanceStage
        ? `CCTV Details for ${decidedDetail.tcCode} corrected, approved, and added to Master Data.`
        : `CCTV Details for ${decidedDetail.tcCode} corrected and sent to Surveillance Team for review.`,
    });
  };

  const openReturnDialog = (ids: string[]) => {
    setReturnTargetIds(ids);
    setReturnRemarks('');
    setReturnError('');
  };

  const submitReturn = () => {
    if (!returnRemarks.trim()) {
      setReturnError('Remarks are required when sending records back.');
      return;
    }
    makeDecision(returnTargetIds, 'returned', returnRemarks);
    setReturnTargetIds([]);
    setReturnRemarks('');
    setReturnError('');
  };

  const allPendingSelected = pendingPageRows.length > 0 &&
    pendingPageRows.every(item => selectedPendingIds.includes(item.id));
  const approvalSummary = approvalDetail
    ? getMaximumCCTVRecording(approvalRecordings.map(entry => ({
        recordingHours: entry.recordingHours.trim() ? Number(entry.recordingHours) : NaN,
        footageSizeGb: entry.footageSizeGb.trim() ? Number(entry.footageSizeGb) : NaN,
      })), approvalDetail.cameraCount)
    : undefined;

  return (
    <section
      id="hdd-requirement-tab-panel"
      role="tabpanel"
      aria-labelledby={`hdd-requirement-tab-${isSurveillanceStage ? 'surveillance-approval' : 'approval'}`}
    >
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{isSurveillanceStage ? 'Surveillance Team Approver' : 'Approval'}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isSurveillanceStage
            ? 'Review CCTV Details approved at the first stage, then add them to Master Data or send them back with remarks.'
            : 'Review uploaded CCTV Details and approve them for Surveillance Team review or send them back with remarks.'}
        </p>
      </div>

      {alert && (
        <div className="mb-4">
          <Alert type={alert.type} onClose={() => setAlert(null)}>{alert.message}</Alert>
        </div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Approval status"
          value={statusFilter}
          onChange={event => updateStatusFilter(event.target.value)}
          options={[
            {
              value: pendingStatus,
              label: isSurveillanceStage
                ? getCCTVApprovalStatusLabel('surveillance_pending')
                : getCCTVApprovalStatusLabel('pending'),
            },
            ...(!isSurveillanceStage
              ? [{ value: 'surveillance_pending', label: getCCTVApprovalStatusLabel('surveillance_pending') }]
              : []),
            { value: 'approved', label: 'Approved' },
            { value: 'returned', label: 'Sent back' },
          ]}
          placeholder="All statuses"
        />
        {CCTV_DETAIL_COLUMNS.slice(0, 4).map(({ key, label }) => (
          <Select
            key={key}
            label={label}
            value={filters[key]}
            onChange={event => changeFilter(key, event.target.value)}
            options={getCCTVDetailsFilterOptions(rows.map(item => item.row), filters, key)}
            placeholder={`All ${label}`}
          />
        ))}
        {CCTV_DETAIL_COLUMNS.slice(4).map(({ key, label }) => (
          <Select
            key={key}
            label={label}
            value={filters[key]}
            onChange={event => changeFilter(key, event.target.value)}
            options={getCCTVDetailsFilterOptions(rows.map(item => item.row), filters, key)}
            placeholder={`All ${label}`}
          />
        ))}
      </div>

      {canDecide && statusFilter === pendingStatus && pendingPageRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedPendingIds.length}
            onClick={() => approve(selectedPendingIds)}
          >
            <CheckCircle2 size={14} />Approve selected ({selectedPendingIds.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedPendingIds.length}
            onClick={() => openReturnDialog(selectedPendingIds)}
          >
            <CornerUpLeft size={14} />Send back selected
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {hasSelectionColumn && (
                <th scope="col" className="px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Select all ${isSurveillanceStage ? 'pending Surveillance Team' : 'pending'} rows on this page`}
                    checked={allPendingSelected}
                    onChange={event => setSelectedIds(previous => event.target.checked
                      ? [...new Set([...previous, ...pendingPageRows.map(item => item.id)])]
                      : previous.filter(id => !pendingPageRows.some(item => item.id === id)))}
                  />
                </th>
              )}
              {CCTV_DETAIL_COLUMNS.map(column => sortableHeader(column.label, column.key))}
              <th scope="col" className="px-3 py-3">Evidence</th>
              <th scope="col" className="px-3 py-3">History</th>
              {sortableHeader('Version', 'revision')}
              {sortableHeader('Status', 'status')}
              {sortableHeader('Remarks', 'remarks')}
              {sortableHeader('Submitted', 'submittedAt')}
              {canDecide && <th scope="col" className="px-3 py-3">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pageRows.map(({ id, detail, row }) => (
              <tr key={id} className="text-slate-700">
                {hasSelectionColumn && (
                  <td className="px-3 py-3">
                    {detail.approvalStatus === pendingStatus && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${detail.tcCode}`}
                        checked={selectedPendingIds.includes(id)}
                        onChange={event => setSelectedIds(previous => event.target.checked
                          ? [...new Set([...previous, id])]
                          : previous.filter(selectedId => selectedId !== id))}
                      />
                    )}
                  </td>
                )}
                {CCTV_DETAIL_COLUMNS.map(({ key }) => <td key={key} className="whitespace-nowrap px-3 py-3">{row[key]}</td>)}
                <td className="px-3 py-3">
                  <div className="flex gap-1">
                    {getCCTVRecordingEntries(detail).map((entry, index) => entry.screenshot && (
                      <a
                        type="button"
                        key={`${entry.screenshot.name}-${index}`}
                        aria-label={`Open screenshot ${index + 1} in a new window`}
                        title={`Open ${entry.screenshot.name} in a new window`}
                        href={entry.screenshot.dataUrl}
                        target="_blank"
                        onClick={event => {
                          event.preventDefault();
                          setCctvScreenshotZoom(1);
                          setCctvScreenshotViewer({ screenshot: entry.screenshot!, title: `${detail.tcCode} · Screenshot ${index + 1}` });
                        }}
                      >
                        <img
                          src={entry.screenshot.dataUrl}
                          alt={`${detail.tcCode} screenshot ${index + 1}`}
                          className="h-12 w-16 rounded border border-slate-200 object-contain"
                        />
                      </a>
                    ))}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Button variant="ghost" size="sm" onClick={() => setHistoryCenterCode(detail.tcCode)}>
                    History ({data.cctvDetails.filter(item =>
                      item.tcCode.trim().toLocaleLowerCase() === detail.tcCode.trim().toLocaleLowerCase()
                    ).length})
                  </Button>
                </td>
                <td className="whitespace-nowrap px-3 py-3">{detail.revision || 1}</td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge variant={approvalStatusVariants[detail.approvalStatus]}>{getCCTVApprovalStatusLabel(detail.approvalStatus)}</Badge>
                </td>
                <td className="max-w-xs px-3 py-3">{detail.approvalRemarks || detail.submissionRemarks || '—'}</td>
                <td className="whitespace-nowrap px-3 py-3">{new Date(detail.createdAt).toLocaleString()}</td>
                {canDecide && (
                  <td className="whitespace-nowrap px-3 py-3">
                    {detail.approvalStatus === pendingStatus && (
                      <div className="flex gap-2">
                        {hasCompleteCCTVEvidence(detail)
                          ? <Button variant="primary" size="sm" onClick={() => openApprovalReview(detail)}>Review &amp; approve</Button>
                          : <span className="self-center text-xs text-amber-700">Complete all three entries and screenshots</span>}
                        <Button variant="outline" size="sm" onClick={() => openReturnDialog([id])}>Send back</Button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {pageRows.length === 0 && (
              <tr>
                <td colSpan={CCTV_DETAIL_COLUMNS.length + 6 + Number(hasSelectionColumn) + Number(canDecide)} className="px-4 py-10 text-center text-sm text-slate-500">
                  No CCTV Details match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <TablePagination page={currentPage} pageSize={PAGE_SIZE} totalItems={matchingRows.length} onPageChange={setPage} />
      </div>

      <Modal
        open={Boolean(approvalDetail)}
        onClose={() => setApprovalDetail(null)}
        title={approvalDetail ? `Review CCTV Details · ${approvalDetail.tcCode}` : 'Review CCTV Details'}
        size="lg"
      >
        {approvalDetail && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Review the submitted evidence and adjust recording hours or footage size if needed. The corrected values will be saved with this submission when you approve it.
            </p>
            {approvalError && <Alert type="error">{approvalError}</Alert>}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {getCCTVRecordingEntries(approvalDetail).map((entry, index) => {
                const draft = approvalRecordings[index] || { recordingHours: '', footageSizeGb: '' };
                const rate = calculateFootageSizePerCameraPerHourMb(
                  Number(draft.footageSizeGb),
                  approvalDetail.cameraCount,
                  Number(draft.recordingHours)
                );
                return (
                  <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3">
                    <h2 className="font-medium text-slate-800">Screenshot {index + 1}</h2>
                    {entry.screenshot && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          aria-label={`Open screenshot ${index + 1} in a new window`}
                          className="block w-full"
                          onClick={() => {
                            setCctvScreenshotZoom(1);
                            setCctvScreenshotViewer({ screenshot: entry.screenshot!, title: `${approvalDetail.tcCode} · Screenshot ${index + 1}` });
                          }}
                        >
                          <img
                            src={entry.screenshot.dataUrl}
                            alt={`${approvalDetail.tcCode} screenshot ${index + 1}`}
                            title={entry.screenshot.name}
                            className="h-36 w-full rounded border border-slate-200 object-contain"
                          />
                        </button>
                        <p className="text-xs text-slate-600">Exam: {entry.screenshot.examName || 'Not provided'}</p>
                        <p className="text-xs text-slate-600">Exam date: {entry.screenshot.examDate || 'Not provided'}</p>
                      </div>
                    )}
                    <Input
                      label={`Screenshot ${index + 1} Hrs of Recording`}
                      type="number"
                      min="0.01"
                      step="any"
                      value={draft.recordingHours}
                      onChange={event => {
                        setApprovalError('');
                        setApprovalRecordings(previous => previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, recordingHours: event.target.value } : item
                        ));
                      }}
                    />
                    <Input
                      label={`Screenshot ${index + 1} Footage Size (GB)`}
                      type="number"
                      min="0"
                      step="any"
                      value={draft.footageSizeGb}
                      onChange={event => {
                        setApprovalError('');
                        setApprovalRecordings(previous => previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, footageSizeGb: event.target.value } : item
                        ));
                      }}
                    />
                    <p className="text-xs text-slate-600">Calculated: {rate ?? '—'} MB per camera per hour</p>
                  </div>
                );
              })}
            </div>
            <p className="text-sm font-medium text-slate-800">
              Corrected maximum: {approvalSummary?.footageSizeGb ?? '—'} GB · {approvalSummary?.footageSizePerCameraPerHourMb ?? '—'} MB per camera per hour
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApprovalDetail(null)}>Cancel</Button>
              <Button variant="primary" onClick={approveReviewedSubmission}>
                {isSurveillanceStage ? 'Finalize approval' : 'Approve for Surveillance Team'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(historyCenterCode)}
        onClose={() => setHistoryCenterCode('')}
        title={`CCTV Details history · ${historyCenterCode}`}
        size="2xl"
      >
        <div className="max-h-[70vh] space-y-3 overflow-y-auto">
          {historyRows.map(detail => {
            const summary = getCCTVDetailSummary(detail);
            const auditEntries = (auditEntriesByDetailId.get(detail.id) || [])
              .sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp));
            const latestAuditEntry = auditEntries[auditEntries.length - 1];
            return (
              <article key={detail.id} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-slate-800">Version {detail.revision || 1}</h2>
                  <Badge variant={approvalStatusVariants[detail.approvalStatus]}>
                    {getCCTVApprovalStatusLabel(detail.approvalStatus)}
                  </Badge>
                </div>
                <p className="text-sm text-slate-700">
                  {detail.nodes} nodes · {detail.cctvSetupType} · {detail.cameraCount} cameras · max {summary?.footageSizeGb ?? '—'} GB footage · {summary?.footageSizePerCameraPerHourMb ?? '—'} MB per camera per hour
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Submitted: {new Date(detail.createdAt).toLocaleString()} · by {getActorLabel(detail.createdBy)}
                </p>
                {latestAuditEntry && (
                  <p className="mt-1 text-xs text-slate-500">
                    Last updated: {new Date(latestAuditEntry.timestamp).toLocaleString()} · by{' '}
                    {getActorLabel(latestAuditEntry.userId, latestAuditEntry.userEmail)}
                  </p>
                )}
                {detail.submissionRemarks && <p className="mt-2 text-sm"><strong>Submission remarks:</strong> {detail.submissionRemarks}</p>}
                {detail.approvalRemarks && <p className="mt-1 text-sm"><strong>Reviewer remarks:</strong> {detail.approvalRemarks}</p>}
                {auditEntries.length > 0 && (
                  <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Change tracking</p>
                    <div className="mt-2 space-y-2">
                      {auditEntries.map(entry => {
                        const changes = getAuditChanges(entry, usersById);
                        return (
                          <article key={entry.id} className="rounded border border-slate-200 bg-white p-2 text-xs">
                            <p className="font-medium text-slate-700">
                              {entry.action === 'CREATE' ? 'Created CCTV Details version' : 'Updated CCTV Details'}
                            </p>
                            <p className="mt-1 text-slate-500">
                              {new Date(entry.timestamp).toLocaleString()} · by{' '}
                              {getActorLabel(entry.userId, entry.userEmail)}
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
                      {entry.screenshot && (
                        <>
                          <button
                            type="button"
                            className="mt-2 block w-full"
                            aria-label={`Open history screenshot ${index + 1} for version ${detail.revision || 1}`}
                            onClick={() => {
                              setCctvScreenshotZoom(1);
                              setCctvScreenshotViewer({
                                screenshot: entry.screenshot!,
                                title: `${detail.tcCode} · Version ${detail.revision || 1} · Screenshot ${index + 1}`,
                              });
                            }}
                          >
                            <img
                              src={entry.screenshot.dataUrl}
                              alt={`${detail.tcCode} screenshot ${index + 1}`}
                              className="h-20 w-full rounded border border-slate-200 object-contain"
                            />
                          </button>
                          <p className="mt-1 text-xs text-slate-600">Exam: {entry.screenshot.examName || 'Not provided'}</p>
                          <p className="text-xs text-slate-600">Exam date: {entry.screenshot.examDate || 'Not provided'}</p>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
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
                Exam: {cctvScreenshotViewer.screenshot.examName || 'Not provided'}
                {' · '}Date: {cctvScreenshotViewer.screenshot.examDate || 'Not provided'}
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
        open={returnTargetIds.length > 0}
        onClose={() => setReturnTargetIds([])}
        title={returnTargetIds.length > 1 ? `Send back ${returnTargetIds.length} records` : 'Send back CCTV Details'}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Provide mandatory remarks explaining what needs to be corrected.</p>
          <Textarea
            label="Remarks"
            value={returnRemarks}
            onChange={event => setReturnRemarks(event.target.value)}
            error={returnError}
            rows={4}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReturnTargetIds([])}>Cancel</Button>
            <Button variant="danger" onClick={submitReturn}>Send back</Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
