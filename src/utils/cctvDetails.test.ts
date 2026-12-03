import { describe, expect, it } from 'vitest';
import type { TCCenterCCTVDetail } from '../types';
import {
  calculateFootageSizePerCameraPerHourMb,
  getLatestCCTVDetails,
  getMaximumCCTVRecording,
} from './cctvDetails';

const makeRevision = (
  revision: number,
  approvalStatus: TCCenterCCTVDetail['approvalStatus'],
  createdAt: string
): TCCenterCCTVDetail => ({
  id: `cctv-${revision}`,
  tcCode: ' TC-1001 ',
  nodes: revision,
  cctvSetupType: 'IP CCTV',
  cameraCount: 20,
  recordingHours: 1,
  footageSizeGb: 20 * 3 / 1024,
  revision,
  approvalStatus,
  createdBy: 'user',
  createdAt,
  updatedAt: createdAt,
});

describe('getLatestCCTVDetails', () => {
  it('returns only the latest revision per normalized TC Code', () => {
    const revisions = [
      makeRevision(1, 'approved', '2026-01-01'),
      makeRevision(2, 'returned', '2026-01-02'),
      { ...makeRevision(1, 'pending', '2026-01-03'), id: 'cctv-other', tcCode: 'TC-2002' },
    ];

    expect(getLatestCCTVDetails(revisions).map(detail => [detail.tcCode, detail.revision])).toEqual([
      [' TC-1001 ', 2],
      ['TC-2002', 1],
    ]);
  });
});

describe('calculateFootageSizePerCameraPerHourMb', () => {
  it('converts the combined GB size to a rounded-up per-camera hourly MB size', () => {
    expect(calculateFootageSizePerCameraPerHourMb(10, 2, 2)).toBe(2560);
    expect(calculateFootageSizePerCameraPerHourMb(0.001, 1, 1)).toBe(2);
  });

  it('does not calculate when camera count or recording hours are zero', () => {
    expect(calculateFootageSizePerCameraPerHourMb(10, 0, 1)).toBeUndefined();
    expect(calculateFootageSizePerCameraPerHourMb(10, 2, 0)).toBeUndefined();
  });
});

describe('getMaximumCCTVRecording', () => {
  it('uses the footage size from the entry with the highest calculated rate', () => {
    expect(getMaximumCCTVRecording([
      { recordingHours: 1, footageSizeGb: 1 },
      { recordingHours: 2, footageSizeGb: 4 },
      { recordingHours: 2, footageSizeGb: 3 },
    ], 10)).toEqual({
      recordingHours: 2,
      footageSizeGb: 4,
      footageSizePerCameraPerHourMb: 205,
      screenshotIndex: 1,
    });
  });
});
