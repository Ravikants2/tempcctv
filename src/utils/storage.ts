import { TC_CENTER_STATUSES, type AccessRole, type AppData, type User } from '../types';
import { normalizeLegacyTCType } from './tcCenterOptions';
import { addLegacyModulePermissions } from './permissions';

const API_ENDPOINT = import.meta.env.VITE_API_ENDPOINT?.replace(/\/+$/, '') || '';
const SESSION_KEY = 'ion_session';
const MAX_DATABASE_BYTES = 16_000_000;

function clearLegacyClientData(): void {
  localStorage.removeItem('ion_cctv_data');
  localStorage.removeItem('ion_cctv_sha');
  localStorage.removeItem('ion_github_data_token_remembered');
  sessionStorage.removeItem('ion_github_data_token');
  sessionStorage.removeItem('ion_cctv_user');
  sessionStorage.removeItem('ion_user');
}

export function getInitialData(): AppData {
  return {
    users: [],
    requirements: [],
    tcCenters: [],
    cctvDetails: [],
    vendors: [],
    installations: [],
    examDates: [],
    postExamObservations: [],
    quotations: [],
    quoteRevisions: [],
    approvalEvents: [],
    blanketApprovals: [],
    accessRoles: [],
    userGroups: [],
    auditLogs: [],
    observationSeverities: [
      { id: 'severity-high', name: 'High', color: 'red', createdAt: new Date(0).toISOString() },
      { id: 'severity-mid', name: 'Mid', color: 'amber', createdAt: new Date(0).toISOString() },
      { id: 'severity-low', name: 'Low', color: 'green', createdAt: new Date(0).toISOString() },
    ],
    observationTypes: [
      { id: 'observation-poor-camera', name: 'Poor Camera Quality', createdAt: new Date(0).toISOString() },
      { id: 'observation-recording-missing', name: 'Recording Missing', createdAt: new Date(0).toISOString() },
    ],
    approvalAlertCriteria: {
      approvalDaysBeforeExam: 7,
      quotationDaysBeforeExam: 7,
    },
    recordMandatoryFields: ['vendorName', 'localVendorCost'],
  };
}

export function normalizeAppData(data: Partial<AppData>): AppData {
  const initial = getInitialData();
  const userGroups = Array.isArray(data.userGroups) ? data.userGroups.map(group => ({
    ...group,
    permissions: addLegacyModulePermissions(group.permissions),
  })) : [];
  const users = Array.isArray(data.users)
    ? data.users.map(user => ({
        ...user,
        groupIds: [...new Set([
          ...(Array.isArray(user.groupIds) ? user.groupIds : []),
          ...userGroups
            .filter(group => Array.isArray(group.userIds) && group.userIds.includes(user.id))
            .map(group => group.id),
        ])],
      }))
    : initial.users;
  const installations = (Array.isArray(data.installations) ? data.installations : []).map(record => ({
    ...record,
    approvalStatus: record.approvalStatus || 'pending' as const,
    approvalStage: record.approvalStage || (record.approvalStatus === 'approved' ? undefined : 'surveillance_head' as const),
  }));
  const tcCenters = (Array.isArray(data.tcCenters) ? data.tcCenters : []).map(center => ({
    ...center,
    tcType: normalizeLegacyTCType(center.tcType),
    tcStatus: TC_CENTER_STATUSES.find(status => status === center.tcStatus) || TC_CENTER_STATUSES[0],
    cctvEditEnabled: center.cctvEditEnabled === true,
  }));
  const cctvRevisionCounts = new Map<string, number>();
  const legacyRevisionNumbers = new Map<string, number>();
  [...(Array.isArray(data.cctvDetails) ? data.cctvDetails : [])]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .forEach(detail => {
      const code = detail.tcCode.trim().toLocaleLowerCase();
      const nextRevision = (legacyRevisionNumbers.get(code) || 0) + 1;
      legacyRevisionNumbers.set(code, nextRevision);
      if (!Number.isInteger(detail.revision) || (detail.revision || 0) < 1) {
        cctvRevisionCounts.set(detail.id, nextRevision);
      } else {
        legacyRevisionNumbers.set(code, Math.max(nextRevision, detail.revision || 0));
      }
    });
  const cctvDetails = (Array.isArray(data.cctvDetails) ? data.cctvDetails : []).map(detail => {
    const {
      screenshots: rawScreenshots,
      recordingHours: legacyRecordingHours,
      ...detailWithoutLegacyFields
    } = detail;
    const legacyScreenshots = Array.isArray(rawScreenshots) ? rawScreenshots : [];
    const recordings = Array.from({ length: 3 }, (_, index) => {
      const entry = Array.isArray(detail.recordings)
        ? detail.recordings[index] || {}
        : index === 0
          ? { recordingHours: legacyRecordingHours, footageSizeGb: detail.footageSizeGb }
          : {};
      return { ...entry, screenshot: entry.screenshot || legacyScreenshots[index] };
    });
    const approvalStatus = ['draft', 'pending', 'returned', 'approved', 'surveillance_pending'].includes(detail.approvalStatus)
      ? detail.approvalStatus
      : 'pending' as const;
    return {
      ...detailWithoutLegacyFields,
      recordings,
      revision: detail.revision && Number.isInteger(detail.revision) && detail.revision > 0
        ? detail.revision
        : cctvRevisionCounts.get(detail.id) || 1,
      approvalStatus: approvalStatus === 'approved' && !detail.surveillanceReviewedAt
        ? 'surveillance_pending' as const
        : approvalStatus,
    };
  });
  return {
    ...initial,
    ...data,
    users,
    requirements: Array.isArray(data.requirements) ? data.requirements : [],
    tcCenters,
    cctvDetails,
    vendors: Array.isArray(data.vendors) ? data.vendors : [],
    installations,
    examDates: Array.isArray(data.examDates) ? data.examDates : [],
    postExamObservations: Array.isArray(data.postExamObservations) ? data.postExamObservations : [],
    quotations: Array.isArray(data.quotations) ? data.quotations : [],
    quoteRevisions: Array.isArray(data.quoteRevisions) ? data.quoteRevisions : [],
    approvalEvents: Array.isArray(data.approvalEvents) ? data.approvalEvents : [],
    blanketApprovals: Array.isArray(data.blanketApprovals) ? data.blanketApprovals : [],
    accessRoles: Array.isArray(data.accessRoles) ? data.accessRoles.map(role => ({
      ...role,
      permissions: addLegacyModulePermissions(role.permissions),
    })) : [],
    userGroups,
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
    observationSeverities: Array.isArray(data.observationSeverities) && data.observationSeverities.length > 0
      ? data.observationSeverities
      : initial.observationSeverities,
    observationTypes: Array.isArray(data.observationTypes) && data.observationTypes.length > 0
      ? data.observationTypes
      : initial.observationTypes,
    approvalAlertCriteria: {
      approvalDaysBeforeExam: validAlertDays(
        data.approvalAlertCriteria?.approvalDaysBeforeExam ??
        data.approvalAlertCriteria?.daysBeforeExam,
        initial.approvalAlertCriteria?.approvalDaysBeforeExam ?? 7
      ),
      quotationDaysBeforeExam: validAlertDays(
        data.approvalAlertCriteria?.quotationDaysBeforeExam ??
        data.approvalAlertCriteria?.daysBeforeExam,
        initial.approvalAlertCriteria?.quotationDaysBeforeExam ?? 7
      ),
    },
    recordMandatoryFields: Array.isArray(data.recordMandatoryFields)
      ? [...new Set(data.recordMandatoryFields.filter(field =>
          ['vendorName', 'localVendorCost', 'examDate', 'scheduledCandidates', 'installationType',
            'cameraCount', 'proxyProvided', 'internetProvided', 'storageProvided', 'minimumCost'].includes(field)
        ))]
      : initial.recordMandatoryFields,
  };
}

function validAlertDays(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 365
    ? value
    : fallback;
}

export function isApiConfigured(): boolean {
  return Boolean(API_ENDPOINT);
}

function getSessionToken(): string {
  return sessionStorage.getItem(SESSION_KEY) || '';
}

function apiError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function isRetryableRequest(path: string, method: string): boolean {
  return method === 'GET' || path === '/api/auth/login';
}

function isRetryableStatus(status: number): boolean {
  return status === 500 || status === 502 || status === 503 || status === 504
    || (status >= 520 && status <= 526);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => globalThis.setTimeout(resolve, milliseconds));
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  includeSession = true
): Promise<T> {
  if (!API_ENDPOINT) throw new Error('The secure Worker API endpoint is not configured.');
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  const token = includeSession ? getSessionToken() : '';
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const method = (options.method || 'GET').toUpperCase();
  const canRetry = isRetryableRequest(path, method);
  let response: Response | undefined;
  for (let attempt = 0; attempt < (canRetry ? 3 : 1); attempt += 1) {
    try {
      response = await fetch(`${API_ENDPOINT}${path}`, { ...options, headers });
    } catch (error) {
      if (!canRetry || attempt === 2 || !(error instanceof TypeError)) throw error;
      await wait(250 * (attempt + 1));
      continue;
    }

    if (!canRetry || !isRetryableStatus(response.status) || attempt === 2) break;
    await wait(250 * (attempt + 1));
  }
  if (!response) throw new Error('The secure service did not return a response.');
  const result = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) {
    if (response.status === 401 && includeSession) sessionStorage.removeItem(SESSION_KEY);
    throw apiError(result.error || `Secure service request failed (${response.status}).`, response.status);
  }
  return result;
}

export async function restoreSession(): Promise<{ user: User; data: AppData } | null> {
  clearLegacyClientData();
  if (!getSessionToken()) return null;
  try {
    const result = await apiRequest<{ user: User; data: Partial<AppData> }>('/api/auth/session');
    return { user: result.user, data: normalizeAppData(result.data) };
  } catch (error) {
    if ((error as Error & { status?: number }).status === 401) return null;
    throw error;
  }
}

export async function loginUser(email: string, password: string): Promise<{ user: User; data: AppData }> {
  const result = await apiRequest<{ token: string; user: User; data: Partial<AppData> }>(
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    false
  );
  sessionStorage.setItem(SESSION_KEY, result.token);
  return { user: result.user, data: normalizeAppData(result.data) };
}

export async function logoutUser(): Promise<void> {
  try {
    if (getSessionToken()) {
      await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
    }
  } finally {
    sessionStorage.removeItem(SESSION_KEY);
    clearLegacyClientData();
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith('pending-notification:')) sessionStorage.removeItem(key);
    }
  }
}

export async function createManagedUser(user: User, password: string, accessRole?: AccessRole): Promise<User> {
  const result = await apiRequest<{ user: User }>('/api/users', {
    method: 'POST',
    body: JSON.stringify({ user, password, accessRole }),
  });
  return result.user;
}

export async function changeManagedUserPassword(userId: string, password: string): Promise<void> {
  const result = await apiRequest<{ token?: string }>(`/api/users/${encodeURIComponent(userId)}/password`, {
    method: 'PUT',
    body: JSON.stringify({ password }),
  });
  if (result.token) sessionStorage.setItem(SESSION_KEY, result.token);
}

export async function recordExportAudit(entityType: string, entityId: string): Promise<AppData> {
  const result = await apiRequest<{ data: Partial<AppData> }>('/api/audit', {
    method: 'POST',
    body: JSON.stringify({ action: 'EXPORT', entityType, entityId }),
  });
  return normalizeAppData(result.data);
}

/** Load authenticated application data through the server-side Worker API. */
export async function loadData(): Promise<AppData> {
  const data = await apiRequest<Partial<AppData>>('/api/data');
  return normalizeAppData(data);
}

/** Save application changes through the authenticated Worker API. */
export async function saveData(data: AppData, onError?: (error: Error) => void): Promise<AppData> {
  try {
    const databaseBytes = new TextEncoder().encode(JSON.stringify(data, null, 2)).byteLength;
    if (databaseBytes > MAX_DATABASE_BYTES) {
      throw apiError('The database exceeds the 16 MB limit. Remove or reduce quotation files or CCTV screenshots, then retry.', 413);
    }
    const result = await apiRequest<{ data: Partial<AppData> }>('/api/data', {
      method: 'PUT',
      body: JSON.stringify({ data }),
    });
    return normalizeAppData(result.data);
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    onError?.(failure);
    throw failure;
  }
}

/** Download full backup as JSON file */
export function exportBackup(data: AppData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ion-cctv-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Restore from a backup JSON file */
export function importBackup(file: File): Promise<AppData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => {
      try {
        resolve(normalizeAppData(JSON.parse(event.target?.result as string) as Partial<AppData>));
      } catch {
        reject(new Error('Invalid backup file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}
