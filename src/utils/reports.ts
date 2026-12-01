import type { ExamDateDetail, InstallationRecord, RequirementMaster } from '../types';
import { getRequirementExamSchedule } from './calculations';
import { normalizeExamDate } from './dates';

export type ReportQuotationStatus = 'Received' | 'Pending';
export type ReportWorkOrderStatus = 'Released' | 'Pending release' | 'Not approved';
export type ReportInstallationStatus = 'Done' | 'Pending' | 'Not released';

export interface ReportVenue {
  zone: string;
  tcCode: string;
  tcName: string;
  city: string;
  startDate: string;
  endDate: string;
  quotationStatus: ReportQuotationStatus;
  quotationCost: number | null;
  workOrderStatus: ReportWorkOrderStatus;
  installationStatus: ReportInstallationStatus;
}

export interface ReportCounts {
  venueCount: number;
  quotationsReceived: number;
  quotationsPending: number;
  workOrdersReleased: number;
  workOrdersPendingRelease: number;
  installationsDone: number;
  installationsPending: number;
}

export interface ClientExamReport extends ReportCounts {
  clientName: string;
  examName: string;
  startDate: string;
  endDate: string;
  venues: ReportVenue[];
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

export function summarizeReportVenues(venues: ReportVenue[]): ReportCounts {
  return {
    venueCount: venues.length,
    quotationsReceived: venues.filter(venue => venue.quotationStatus === 'Received').length,
    quotationsPending: venues.filter(venue => venue.quotationStatus === 'Pending').length,
    workOrdersReleased: venues.filter(venue => venue.workOrderStatus === 'Released').length,
    workOrdersPendingRelease: venues.filter(venue => venue.workOrderStatus === 'Pending release').length,
    installationsDone: venues.filter(venue => venue.installationStatus === 'Done').length,
    installationsPending: venues.filter(venue => venue.installationStatus === 'Pending').length,
  };
}

export function filterReportVenuesByDateRange(
  venues: ReportVenue[],
  startDate: string,
  endDate: string
): ReportVenue[] {
  return venues.filter(venue => {
    if (startDate && (!venue.endDate || venue.endDate < startDate)) return false;
    if (endDate && (!venue.startDate || venue.startDate > endDate)) return false;
    return true;
  });
}

export function buildClientExamReport(
  requirements: RequirementMaster[],
  installations: InstallationRecord[],
  clientName: string,
  examName: string,
  examDates: ExamDateDetail[] = []
): ClientExamReport {
  const matchingRequirements = requirements.filter(requirement =>
    normalized(requirement.clientName) === normalized(clientName) &&
    normalized(requirement.examName) === normalized(examName)
  );
  const venueRequirements = new Map<string, RequirementMaster[]>();

  matchingRequirements.forEach(requirement => {
    const key = venueKey(requirement);
    const venueRecords = venueRequirements.get(key) || [];
    venueRecords.push(requirement);
    venueRequirements.set(key, venueRecords);
  });

  const recordsByRequirement = new Map<string, InstallationRecord[]>();
  installations.forEach(record => {
    const records = recordsByRequirement.get(record.requirementId) || [];
    records.push(record);
    recordsByRequirement.set(record.requirementId, records);
  });

  const venues = [...venueRequirements.values()].map((requirementRecords): ReportVenue => {
    const representative = requirementRecords[0];
    const requirementIds = new Set(requirementRecords.map(requirement => requirement.id));
    const relatedInstallations = requirementRecords.flatMap(requirement =>
      recordsByRequirement.get(requirement.id) || []
    );
    const approvedRecords = relatedInstallations.filter(record => record.approvalStatus === 'approved');
    const hasReleasedWorkOrder = approvedRecords.some(record => Boolean(record.workOrderDownloadedAt));
    const hasPendingWorkOrder = approvedRecords.some(record => !record.workOrderDownloadedAt);
    const hasCompletedInstallation = approvedRecords.some(record =>
      Boolean(record.workOrderDownloadedAt && record.tempCctvInstalledAt)
    );
    const latestQuotation = relatedInstallations.slice().sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt) || right.createdAt.localeCompare(left.createdAt)
    )[0];
    const schedule = getRequirementExamSchedule(
      representative.id,
      matchingRequirements.filter(requirement => requirementIds.has(requirement.id)),
      installations,
      examDates
    );
    const dates = schedule
      .map(item => normalizeExamDate(item.examDate))
      .filter((date): date is string => Boolean(date))
      .sort();

    return {
      zone: representative.zone || 'Unassigned',
      tcCode: representative.tcCode,
      tcName: representative.tcName,
      city: representative.city,
      startDate: dates[0] || '',
      endDate: dates[dates.length - 1] || '',
      quotationStatus: relatedInstallations.length > 0 ? 'Received' : 'Pending',
      quotationCost: latestQuotation?.localVendorCost ?? null,
      workOrderStatus: hasReleasedWorkOrder
        ? 'Released'
        : hasPendingWorkOrder
          ? 'Pending release'
          : 'Not approved',
      installationStatus: hasCompletedInstallation
        ? 'Done'
        : hasReleasedWorkOrder
          ? 'Pending'
          : 'Not released',
    };
  }).sort((left, right) =>
    left.zone.localeCompare(right.zone) || left.tcName.localeCompare(right.tcName) || left.tcCode.localeCompare(right.tcCode)
  );

  const counts = summarizeReportVenues(venues);
  const datedVenues = venues.filter(venue => venue.startDate && venue.endDate);
  const startDates = datedVenues.map(venue => venue.startDate).sort();
  const endDates = datedVenues.map(venue => venue.endDate).sort();

  return {
    clientName,
    examName,
    startDate: startDates[0] || '',
    endDate: endDates[endDates.length - 1] || '',
    venues,
    ...counts,
  };
}

export function clientExamReportCsv(report: ClientExamReport, venues = report.venues): string {
  const headers = [
    'Client',
    'Exam',
    'Exam Start Date',
    'Exam End Date',
    'Zone',
    'Zone Venues',
    'Zone Quotations Received',
    'Zone Quotations Pending',
    'Zone Work Orders Released',
    'Zone Work Orders Pending Release',
    'Zone Installations Done',
    'Zone Installations Pending',
    'TC Code',
    'Venue',
    'City',
    'Venue Start Date',
    'Venue End Date',
    'Quotation Status',
    'Latest Quotation Cost',
    'Work Order Status',
    'Installation Status',
  ];
  const venuesByZone = new Map<string, ReportVenue[]>();
  venues.forEach(venue => {
    const zoneVenues = venuesByZone.get(venue.zone) || [];
    zoneVenues.push(venue);
    venuesByZone.set(venue.zone, zoneVenues);
  });
  const zoneCountsByName = new Map([...venuesByZone.entries()].map(([zone, zoneVenues]) =>
    [zone, summarizeReportVenues(zoneVenues)]
  ));
  const rows = venues.map(venue => {
    const zoneCounts = zoneCountsByName.get(venue.zone);
    if (!zoneCounts) throw new Error(`Missing summary for report zone "${venue.zone}".`);
    return [
      report.clientName,
      report.examName,
      report.startDate,
      report.endDate,
      venue.zone,
      zoneCounts.venueCount,
      zoneCounts.quotationsReceived,
      zoneCounts.quotationsPending,
      zoneCounts.workOrdersReleased,
      zoneCounts.workOrdersPendingRelease,
      zoneCounts.installationsDone,
      zoneCounts.installationsPending,
      venue.tcCode,
      venue.tcName,
      venue.city,
      venue.startDate,
      venue.endDate,
      venue.quotationStatus,
      venue.quotationCost ?? '',
      venue.workOrderStatus,
      venue.installationStatus,
    ];
  });
  const escapeCsv = (value: string | number) => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers, ...rows].map(row => row.map(escapeCsv).join(',')).join('\r\n');
}
