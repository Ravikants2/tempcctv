import { AlertTriangle } from 'lucide-react';
import { Alert } from './ui/index';
import { formatExamDate } from '../utils/dates';
import type { VenueScheduleConflict } from '../utils/venueScheduleConflicts';

interface VenueScheduleConflictAlertProps {
  conflicts: VenueScheduleConflict[];
}

export function VenueScheduleConflictAlert({ conflicts }: VenueScheduleConflictAlertProps) {
  if (conflicts.length === 0) return null;

  return (
    <Alert type="error">
      <div className="flex items-start gap-2">
        <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Concurrent exams scheduled at this venue</p>
          <p className="mt-1">Review this possible CCTV availability conflict before proceeding with the quote.</p>
          <ul className="mt-2 list-inside list-disc space-y-1">
            {conflicts.map(conflict => (
              <li key={`${conflict.examDate}-${conflict.clientName}-${conflict.examName}`}>
                {formatExamDate(conflict.examDate)} · {conflict.clientName} · {conflict.examName}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Alert>
  );
}
