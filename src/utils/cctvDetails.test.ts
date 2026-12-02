import { describe, expect, it } from 'vitest';
import type { TCCenterCCTVDetail } from '../types';
import { getLatestCCTVDetails } from './cctvDetails';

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
  perCameraPerHourRequirementMb: 3,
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
