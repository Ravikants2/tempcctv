import type { ExamDateDetail, InstallationRecord, RequirementMaster } from '../types';
import { getPhysicalVenueKey } from './calculations';
import { normalizeExamDate } from './dates';

export interface VenueScheduleConflict {
  examDate: string;
  clientName: string;
  examName: string;
}

function projectKey(requirement: RequirementMaster): string {
  return [requirement.clientName, requirement.examName]
    .map(value => value.trim().toLocaleLowerCase())
    .join('\u0000');
}

function getRequirementDates(
  requirement: RequirementMaster,
  requirements: RequirementMaster[],
  installations: InstallationRecord[],
  examDates: ExamDateDetail[]
): Set<string> {
  const relatedRequirements = requirements.filter(candidate =>
    projectKey(candidate) === projectKey(requirement) &&
    candidate.tcCode.trim().toLocaleLowerCase() === requirement.tcCode.trim().toLocaleLowerCase()
  );
  const relatedRequirementIds = new Set(relatedRequirements.map(item => item.id));
  const recordIds = new Set(installations
    .filter(record => relatedRequirementIds.has(record.requirementId))
    .map(record => record.id));
  const dates = new Set<string>();

  relatedRequirements.forEach(item => {
    const date = normalizeExamDate(item.examDate || '');
    if (date) dates.add(date);
  });
  examDates.forEach(item => {
    if (!recordIds.has(item.installationRecordId)) return;
    const date = normalizeExamDate(item.examDate);
    if (date) dates.add(date);
  });

  return dates;
}

function dateRange(dates: Set<string>): [string, string] | undefined {
  const sortedDates = [...dates].sort();
  if (sortedDates.length === 0) return undefined;
  return [sortedDates[0], sortedDates[sortedDates.length - 1]];
}

function isWithinRange(date: string, range: [string, string]): boolean {
  return date >= range[0] && date <= range[1];
}

export function getVenueScheduleConflicts(
  requirementId: string,
  requirements: RequirementMaster[],
  installations: InstallationRecord[],
  examDates: ExamDateDetail[]
): VenueScheduleConflict[] {
  const requirement = requirements.find(item => item.id === requirementId);
  if (!requirement) return [];

  const scheduledDates = getRequirementDates(requirement, requirements, installations, examDates);
  const scheduledRange = dateRange(scheduledDates);
  if (!scheduledRange) return [];

  const venueKey = getPhysicalVenueKey(requirement);
  const currentProjectKey = projectKey(requirement);
  const conflicts = new Map<string, VenueScheduleConflict>();

  requirements.forEach(candidate => {
    if (
      getPhysicalVenueKey(candidate) !== venueKey ||
      projectKey(candidate) === currentProjectKey
    ) return;

    const candidateDates = getRequirementDates(candidate, requirements, installations, examDates);
    const candidateRange = dateRange(candidateDates);
    if (!candidateRange) return;

    const overlappingDates = new Set([
      ...[...scheduledDates].filter(date => isWithinRange(date, candidateRange)),
      ...[...candidateDates].filter(date => isWithinRange(date, scheduledRange)),
    ]);
    overlappingDates.forEach(examDate => {
      conflicts.set([examDate, projectKey(candidate)].join('\u0000'), {
        examDate,
        clientName: candidate.clientName,
        examName: candidate.examName,
      });
    });
  });

  return [...conflicts.values()].sort((left, right) =>
    left.examDate.localeCompare(right.examDate) ||
    left.clientName.localeCompare(right.clientName) ||
    left.examName.localeCompare(right.examName)
  );
}
