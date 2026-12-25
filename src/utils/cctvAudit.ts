import type { AppData, CCTVApprovalStatus, TCCenterCCTVRecordingEntry } from '../types';
import { getCCTVApprovalStatusLabel } from './cctvDetails';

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

export interface CCTVAuditChange {
  field: string;
  before: string;
  after: string;
}

function formatAuditValue(
  field: string,
  value: unknown,
  usersById: Map<string, AppData['users'][number]>
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (field === 'approvalStatus') {
    return getCCTVApprovalStatusLabel(value as CCTVApprovalStatus);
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

export function getCCTVActorLabel(
  usersById: Map<string, AppData['users'][number]>,
  userId: string,
  email?: string
): string {
  const user = usersById.get(userId);
  const actorEmail = email || user?.email;
  if (actorEmail && actorEmail === userId && actorEmail.includes('@')) return actorEmail;
  if (user?.name && actorEmail) return `${user.name} (${actorEmail})`;
  if (actorEmail) return actorEmail;
  if (user?.name) return user.name;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return 'Former user (email unavailable)';
  }
  return userId;
}

export function getCCTVDetailChanges(
  before: object,
  after: object,
  usersById: Map<string, AppData['users'][number]>
): CCTVAuditChange[] {
  const beforeRecord = before as Record<string, unknown>;
  const afterRecord = after as Record<string, unknown>;
  return [...new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)])]
    .filter(field => !ignoredAuditFields.has(field))
    .filter(field => JSON.stringify(beforeRecord[field]) !== JSON.stringify(afterRecord[field]))
    .map(field => ({
      field: auditFieldLabels[field] || field,
      before: formatAuditValue(field, beforeRecord[field], usersById),
      after: formatAuditValue(field, afterRecord[field], usersById),
    }));
}

export function getCCTVAuditChanges(
  entry: AppData['auditLogs'][number],
  usersById: Map<string, AppData['users'][number]>
): CCTVAuditChange[] {
  if (!entry.beforeJson || !entry.afterJson) return [];
  try {
    const before = JSON.parse(entry.beforeJson) as Record<string, unknown>;
    const after = JSON.parse(entry.afterJson) as Record<string, unknown>;
    return getCCTVDetailChanges(before, after, usersById);
  } catch {
    return [];
  }
}
