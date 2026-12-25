export type ApprovalStage = 'surveillance_head' | 'enablement_head';
export type ApprovalStatus = 'pending' | 'returned' | 'approved';
export type CCTVApprovalStatus = ApprovalStatus | 'draft' | 'surveillance_pending';
export type Role = 'super_admin' | 'sub_admin' | 'user' | 'viewer' | 'zonal_user' | 'backend_user' | ApprovalStage | 'custom';

export const ZONES = [
  'East 1', 'East 2', 'North 1', 'North 2', 'North 3', 'North 4',
  'South 1', 'South 2', 'West 1', 'West 2',
] as const;

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  zone?: string;
  reportClientNames?: string[];
  customRoleId?: string;
  groupIds?: string[];
  lastLoginAt?: string;
}

export interface AccessRole {
  id: string;
  name: string;
  permissions: string[];
  allZones: boolean;
  zones: string[];
  createdAt: string;
  updatedAt: string;
}

export interface UserGroup {
  id: string;
  name: string;
  permissions: string[];
  allZones: boolean;
  zones: string[];
  userIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RequirementMaster {
  id: string;
  zone: string;
  state: string;
  city: string;
  tcCode: string;
  tcName: string;
  clientName: string;
  examName: string;
  examDate?: string;
  scheduledCandidates?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const TC_CENTER_STATUSES = ['Active', 'Inactive', 'Not in Use'] as const;
export type TCCenterStatus = typeof TC_CENTER_STATUSES[number];

export interface CCTVEditRequestHistoryEntry {
  requestedBy: string;
  requestedByEmail?: string;
  requestedAt: string;
  requestRemarks: string;
  decision?: 'approved' | 'rejected';
  decisionRemarks?: string;
  decidedBy?: string;
  decidedByEmail?: string;
  decidedAt?: string;
}

export interface TCCenterMaster {
  id: string;
  zone: string;
  state: string;
  city: string;
  tcCode: string;
  tcType: string;
  tcName: string;
  tcStatus: TCCenterStatus;
  cctvEditEnabled?: boolean;
  cctvEditEnabledAt?: string;
  cctvEditRequested?: boolean;
  cctvEditRequestRemarks?: string;
  cctvEditRequestedBy?: string;
  cctvEditRequestedByEmail?: string;
  cctvEditRequestedAt?: string;
  cctvEditRequestDecision?: 'approved' | 'rejected';
  cctvEditDecisionRemarks?: string;
  cctvEditDecidedBy?: string;
  cctvEditDecidedByEmail?: string;
  cctvEditDecidedAt?: string;
  cctvEditRequestHistory?: CCTVEditRequestHistoryEntry[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TCCenterCCTVDetail {
  id: string;
  tcCode: string;
  nodes: number;
  cctvSetupType: string;
  cameraCount: number;
  configuredAsPerStandard?: boolean;
  recordings?: TCCenterCCTVRecordingEntry[];
  recordingHours?: number;
  footageSizeGb: number;
  screenshots?: TCCenterCCTVScreenshot[];
  revision?: number;
  previousRevisionId?: string;
  approvalStatus: CCTVApprovalStatus;
  approvalRemarks?: string;
  submissionRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  surveillanceReviewedBy?: string;
  surveillanceReviewedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TCCenterCCTVRecordingEntry {
  recordingHours?: number;
  footageSizeGb?: number;
  screenshot?: TCCenterCCTVScreenshot;
}

export interface TCCenterCCTVScreenshot {
  name: string;
  mimeType: string;
  dataUrl: string;
  examName?: string;
  examDate?: string;
}

export interface TCCenterCCTVExcelRow {
  zone: string;
  state: string;
  city: string;
  tcCode: string;
  tcType: string;
  tcName: string;
  nodes: string | number;
  cctvSetupType: string;
  cameraCount: string | number;
  recordingHours?: string | number;
  footageSizeGb: string | number;
  footageSizePerCameraPerHourMb: string | number;
  perHourFootageSizeGb?: string | number;
  screenshot1RecordingHours?: string | number;
  screenshot1FootageSizeGb?: string | number;
  screenshot2RecordingHours?: string | number;
  screenshot2FootageSizeGb?: string | number;
  screenshot3RecordingHours?: string | number;
  screenshot3FootageSizeGb?: string | number;
}

export interface VendorMaster {
  id: string;
  vendorCode?: string;
  zone: string;
  vendorName: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type InstallationType = 'Full Vendor' | 'Partial Vendor';
export type StorageType = 'Pen Drive' | 'External HDD';
export type StorageUnit = 'GB' | 'TB';

export interface StorageItem {
  type: StorageType;
  quantity: number;
  size: number;
  unit: StorageUnit;
}

export interface InstallationRecord {
  id: string;
  requirementId: string;
  installationType: InstallationType;
  vendorId: string;
  cameraCount: number;
  proxyProvided: boolean;
  internetProvided: boolean;
  storageProvided: boolean;
  storageType?: StorageType;
  storageQuantity?: number;
  storageSize?: number;
  storageUnit?: StorageUnit;
  storageItems?: StorageItem[];
  localVendorCost: number;
  minimumCost?: number;
  remarks?: string;
  quotationFileId?: string;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  approvalStatus?: ApprovalStatus;
  approvalStage?: ApprovalStage;
  workOrderDownloadedAt?: string;
  workOrderDownloadedBy?: string;
  tempCctvInstalledAt?: string;
  tempCctvInstalledBy?: string;
  tempCctvInstallationDeclaredAt?: string;
  tempCctvInstallationDeclaration?: string;
}

export interface QuoteRevision {
  id: string;
  installationRecordId: string;
  createdAt: string;
  createdBy: string;
  remarks?: string;
  vendorId: string;
  localVendorCost: number;
  minimumCost?: number;
  quotationFileId?: string;
  installationType: InstallationType;
  cameraCount: number;
  totalCandidates: number;
  examDates: Array<{ examDate: string; scheduledCandidates: number }>;
}

export interface ApprovalEvent {
  id: string;
  installationRecordId: string;
  stage: ApprovalStage;
  action: 'approved' | 'sent_back';
  userId: string;
  remarks: string;
  exception?: boolean;
  quoteRevisionId: string;
  createdAt: string;
}

export interface BlanketApproval {
  id: string;
  clientName: string;
  examName: string;
  stage: ApprovalStage;
  userId: string;
  remarks: string;
  installationRecordIds: string[];
  createdAt: string;
}

export interface ApprovalAlertCriteria {
  approvalDaysBeforeExam: number;
  quotationDaysBeforeExam: number;
  daysBeforeExam?: number;
}

export type RecordMandatoryField =
  | 'vendorName'
  | 'localVendorCost'
  | 'examDate'
  | 'scheduledCandidates'
  | 'installationType'
  | 'cameraCount'
  | 'proxyProvided'
  | 'internetProvided'
  | 'storageProvided'
  | 'minimumCost';

export interface ExamDateDetail {
  id: string;
  installationRecordId: string;
  examDate: string;
  scheduledCandidates: number;
}

export interface PostExamObservation {
  id: string;
  installationRecordId: string;
  examDate: string;
  comment: string;
  createdBy: string;
  createdAt: string;
  severityId?: string;
  observationTypeId?: string;
}

export interface ObservationSeverity {
  id: string;
  name: string;
  color: 'red' | 'amber' | 'green';
  createdAt: string;
}

export interface ObservationType {
  id: string;
  name: string;
  createdAt: string;
}

export interface QuotationFile {
  id: string;
  installationRecordId: string;
  originalFileName: string;
  dataUrl: string;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT' | 'EXPORT' | 'LOGIN' | 'LOGOUT';

export interface AuditLog {
  id: string;
  userId: string;
  userEmail?: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  beforeJson?: string;
  afterJson?: string;
  timestamp: string;
}

export interface AppData {
  users: User[];
  requirements: RequirementMaster[];
  tcCenters: TCCenterMaster[];
  cctvDetails: TCCenterCCTVDetail[];
  vendors: VendorMaster[];
  installations: InstallationRecord[];
  examDates: ExamDateDetail[];
  postExamObservations: PostExamObservation[];
  quotations: QuotationFile[];
  quoteRevisions: QuoteRevision[];
  approvalEvents: ApprovalEvent[];
  blanketApprovals: BlanketApproval[];
  accessRoles: AccessRole[];
  userGroups: UserGroup[];
  auditLogs: AuditLog[];
  approvalAlertCriteria?: Partial<ApprovalAlertCriteria>;
  recordMandatoryFields?: RecordMandatoryField[];
  observationSeverities?: ObservationSeverity[];
  observationTypes?: ObservationType[];
}

export interface DashboardFilters {
  startDate: string;
  endDate: string;
  client: string;
  exam: string;
  zone: string;
  tcCode?: string;
}
