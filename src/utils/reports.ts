import type { InstallationRecord, RequirementMaster } from '../types';

export interface ClientExamReport {
  clientName: string;
  examName: string;
  venueCount: number;
  quotationsReceived: number;
  quotationsPending: number;
  workOrdersReleased: number;
  workOrdersPendingRelease: number;
  installationsDone: number;
  installationsPending: number;
}

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function venueKey(requirement: RequirementMaster): string {
  return [
    normalized(requirement.clientName),
    normalized(requirement.examName),
    normalized(requirement.tcCode),
  ].join('\u0000');
}

export function buildClientExamReport(
  requirements: RequirementMaster[],
  installations: InstallationRecord[],
  clientName: string,
  examName: string
): ClientExamReport {
  const matchingRequirements = requirements.filter(requirement =>
    normalized(requirement.clientName) === normalized(clientName) &&
    normalized(requirement.examName) === normalized(examName)
  );
  const venueRequirements = new Map<string, Set<string>>();

  matchingRequirements.forEach(requirement => {
    const key = venueKey(requirement);
    const requirementIds = venueRequirements.get(key) || new Set<string>();
    requirementIds.add(requirement.id);
    venueRequirements.set(key, requirementIds);
  });

  const recordsByVenue = new Map<string, InstallationRecord[]>();
  const requirementVenue = new Map<string, string>();
  venueRequirements.forEach((requirementIds, key) => {
    requirementIds.forEach(id => requirementVenue.set(id, key));
  });

  installations.forEach(record => {
    const key = requirementVenue.get(record.requirementId);
    if (!key) return;
    const records = recordsByVenue.get(key) || [];
    records.push(record);
    recordsByVenue.set(key, records);
  });

  let quotationsReceived = 0;
  let workOrdersReleased = 0;
  let workOrdersPendingRelease = 0;
  let installationsDone = 0;
  let installationsPending = 0;

  recordsByVenue.forEach(records => {
    if (records.length > 0) quotationsReceived += 1;

    const approvedRecords = records.filter(record => record.approvalStatus === 'approved');
    const hasReleasedWorkOrder = approvedRecords.some(record => Boolean(record.workOrderDownloadedAt));
    const hasPendingWorkOrder = approvedRecords.some(record => !record.workOrderDownloadedAt);
    if (hasReleasedWorkOrder) workOrdersReleased += 1;
    else if (hasPendingWorkOrder) workOrdersPendingRelease += 1;

    const hasCompletedInstallation = approvedRecords.some(record =>
      Boolean(record.workOrderDownloadedAt && record.tempCctvInstalledAt)
    );
    if (hasCompletedInstallation) installationsDone += 1;
    else if (hasReleasedWorkOrder) installationsPending += 1;
  });

  const venueCount = venueRequirements.size;
  return {
    clientName,
    examName,
    venueCount,
    quotationsReceived,
    quotationsPending: venueCount - quotationsReceived,
    workOrdersReleased,
    workOrdersPendingRelease,
    installationsDone,
    installationsPending,
  };
}

export function clientExamReportCsv(report: ClientExamReport): string {
  const headers = [
    'Client',
    'Exam',
    'Venues with Temp. CCTV',
    'Quotations Received',
    'Quotations Pending',
    'Work Orders Released',
    'Work Orders Pending Release',
    'Installations Done',
    'Installations Pending',
  ];
  const values = [
    report.clientName,
    report.examName,
    report.venueCount,
    report.quotationsReceived,
    report.quotationsPending,
    report.workOrdersReleased,
    report.workOrdersPendingRelease,
    report.installationsDone,
    report.installationsPending,
  ];
  const escapeCsv = (value: string | number) => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers, values].map(row => row.map(escapeCsv).join(',')).join('\r\n');
}
