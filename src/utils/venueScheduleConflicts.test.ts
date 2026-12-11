import { describe, expect, it } from 'vitest';
import type { ExamDateDetail, InstallationRecord, RequirementMaster } from '../types';
import { getVenueScheduleConflicts } from './venueScheduleConflicts';

const requirement = (overrides: Partial<RequirementMaster> = {}): RequirementMaster => ({
  id: 'requirement-1',
  zone: 'East 1',
  state: 'State',
  city: 'City',
  tcCode: 'TC-100',
  tcName: 'Test Venue',
  clientName: 'NTA',
  examName: 'Exam A',
  createdBy: 'user-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...overrides,
});

const installation = (id: string, requirementId: string): InstallationRecord => ({
  id,
  requirementId,
  installationType: 'Full Vendor',
  vendorId: 'vendor-1',
  cameraCount: 10,
  proxyProvided: false,
  internetProvided: false,
  storageProvided: false,
  localVendorCost: 10000,
  createdBy: 'user-1',
  createdAt: '2026-01-01',
  updatedBy: 'user-1',
  updatedAt: '2026-01-01',
});

describe('getVenueScheduleConflicts', () => {
  it('finds another client exam on the same physical venue and date', () => {
    const requirements = [
      requirement({ examDate: '2026-12-20' }),
      requirement({
        id: 'requirement-2',
        clientName: 'Other Client',
        examName: 'Other Exam',
        examDate: '20/12/2026',
      }),
    ];

    expect(getVenueScheduleConflicts('requirement-1', requirements, [], [])).toEqual([{
      examDate: '2026-12-20',
      clientName: 'Other Client',
      examName: 'Other Exam',
    }]);
  });

  it("finds an exam inside another exam's recorded CCTV coverage period", () => {
    const requirements = [
      requirement({ examDate: '2026-12-14' }),
      requirement({ id: 'requirement-1-last-day', examDate: '2026-12-27' }),
      requirement({
        id: 'requirement-2',
        clientName: 'Other Client',
        examName: 'Other Exam',
        examDate: '2026-12-20',
      }),
    ];

    expect(getVenueScheduleConflicts('requirement-1', requirements, [], [])).toEqual([{
      examDate: '2026-12-20',
      clientName: 'Other Client',
      examName: 'Other Exam',
    }]);
  });

  it('ignores different venues, different dates, and the same project', () => {
    const requirements = [
      requirement({ examDate: '2026-12-20' }),
      requirement({ id: 'different-venue', clientName: 'Other Client', tcCode: 'TC-200', examDate: '2026-12-20' }),
      requirement({ id: 'different-date', clientName: 'Third Client', examDate: '2026-12-21' }),
      requirement({ id: 'same-project', examName: 'Exam A', examDate: '2026-12-20' }),
    ];

    expect(getVenueScheduleConflicts('requirement-1', requirements, [], [])).toEqual([]);
  });

  it('includes exam dates held on an existing installation', () => {
    const requirements = [
      requirement({ examDate: '2026-12-20' }),
      requirement({ id: 'requirement-2', clientName: 'Other Client', examName: 'Other Exam' }),
    ];
    const installations = [installation('installation-2', 'requirement-2')];
    const examDates: ExamDateDetail[] = [{
      id: 'date-2',
      installationRecordId: 'installation-2',
      examDate: '2026-12-20',
      scheduledCandidates: 100,
    }];

    expect(getVenueScheduleConflicts('requirement-1', requirements, installations, examDates)).toEqual([{
      examDate: '2026-12-20',
      clientName: 'Other Client',
      examName: 'Other Exam',
    }]);
  });
});
