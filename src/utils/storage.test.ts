import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Cloudflare Worker API client', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_API_ENDPOINT', 'https://worker.example');
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('authenticates with the app credentials and keeps only the returned session', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      token: 'signed-app-session',
      user: { id: 'admin-1', email: 'admin@example.com', name: 'Admin', role: 'super_admin' },
      data: { users: [] },
    }), { status: 200 }));
    const { loginUser } = await import('./storage');

    await expect(loginUser('admin@example.com', 'app-password')).resolves.toMatchObject({
      user: { id: 'admin-1' },
    });

    expect(fetchMock).toHaveBeenCalledWith('https://worker.example/api/auth/login', expect.objectContaining({
      method: 'POST',
      headers: expect.any(Headers),
      body: JSON.stringify({ email: 'admin@example.com', password: 'app-password' }),
    }));
    const requestHeaders = new Headers(vi.mocked(fetchMock).mock.calls[0][1]?.headers);
    expect(requestHeaders.has('Authorization')).toBe(false);
    expect(sessionStorage.getItem('ion_session')).toBe('signed-app-session');
    expect(localStorage.length).toBe(0);
  });

  it('retries a transient network failure during sign-in', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        token: 'signed-app-session',
        user: { id: 'admin-1', email: 'admin@example.com', name: 'Admin', role: 'super_admin' },
        data: { users: [] },
      }), { status: 200 }));
    const { loginUser } = await import('./storage');

    await expect(loginUser('admin@example.com', 'app-password')).resolves.toMatchObject({
      user: { id: 'admin-1' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects oversized saves before sending them to the Worker', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const { getInitialData, saveData } = await import('./storage');
    const data = getInitialData();
    data.postExamObservations = [{
      id: 'large-observation',
      installationRecordId: 'installation-1',
      examDate: '2026-11-18',
      comment: 'x'.repeat(16_000_001),
      createdBy: 'user-1',
      createdAt: '2026-11-18T00:00:00.000Z',
    }];

    await expect(saveData(data)).rejects.toMatchObject({
      message: 'The database exceeds the 16 MB limit. Remove or reduce quotation files or CCTV screenshots, then retry.',
      status: 413,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('attaches the app session to authenticated API calls and clears it on logout', async () => {
    sessionStorage.setItem('ion_session', 'signed-app-session');
    sessionStorage.setItem('pending-notification:admin:cctv-status:1', '1');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    const { logoutUser, loadData } = await import('./storage');

    await loadData();
    await logoutUser();

    expect(new Headers(vi.mocked(fetchMock).mock.calls[0][1]?.headers).get('Authorization'))
      .toBe('Bearer signed-app-session');
    expect(new Headers(vi.mocked(fetchMock).mock.calls[1][1]?.headers).get('Authorization'))
      .toBe('Bearer signed-app-session');
    expect(sessionStorage.getItem('ion_session')).toBeNull();
    expect(sessionStorage.getItem('pending-notification:admin:cctv-status:1')).toBeNull();
  });

  it('removes previously remembered GitHub tokens from browser storage', async () => {
    localStorage.setItem('ion_github_data_token_remembered', 'old-github-token');
    sessionStorage.setItem('ion_github_data_token', 'old-session-github-token');
    const { restoreSession } = await import('./storage');

    await expect(restoreSession()).resolves.toBeNull();

    expect(localStorage.getItem('ion_github_data_token_remembered')).toBeNull();
    expect(sessionStorage.getItem('ion_github_data_token')).toBeNull();
  });

  it('normalizes TC Center master data and defaults it for older backups', async () => {
    const { getInitialData, normalizeAppData } = await import('./storage');
    const tcCenter = {
      id: 'tc-center-1',
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'College',
      tcName: 'Central Test Center',
      tcStatus: 'Inactive' as const,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };
    const cctvDetail = {
      id: 'cctv-detail-1',
      tcCode: 'TC-1001',
      nodes: 2,
      cctvSetupType: 'IP CCTV',
      cameraCount: 24,
      recordingHours: 1,
      footageSizeGb: 24 * 3.5 / 1024,
      approvalStatus: 'approved' as const,
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    expect(getInitialData().tcCenters).toEqual([]);
    expect(getInitialData().cctvDetails).toEqual([]);
    expect(normalizeAppData({ tcCenters: [tcCenter] }).tcCenters).toEqual([
      { ...tcCenter, tcType: 'Data', cctvEditEnabled: false },
    ]);
    expect(normalizeAppData({ tcCenters: [{ ...tcCenter, tcType: 'idz' }] }).tcCenters[0].tcType).toBe('iDZ');
    expect(normalizeAppData({ tcCenters: [{ ...tcCenter, tcType: 'ltl' }] }).tcCenters[0].tcType).toBe('LTL');
    expect(normalizeAppData({ tcCenters: [tcCenter] }).cctvDetails).toEqual([]);
    const legacyCctvDetail = Object.fromEntries(
      Object.entries(cctvDetail).filter(([key]) => key !== 'recordingHours')
    );
    expect(normalizeAppData({ cctvDetails: [cctvDetail] }).cctvDetails).toEqual([
      {
        ...legacyCctvDetail,
        approvalStatus: 'surveillance_pending',
        recordings: [
          { recordingHours: 1, footageSizeGb: cctvDetail.footageSizeGb },
          {},
          {},
        ],
        revision: 1,
      },
    ]);
    expect(normalizeAppData({
      cctvDetails: [{ ...cctvDetail, surveillanceReviewedAt: '2026-01-02T00:00:00.000Z' }],
    }).cctvDetails[0].approvalStatus).toBe('approved');
    const legacyCctvData = JSON.parse(JSON.stringify({ cctvDetails: [cctvDetail] }));
    delete legacyCctvData.cctvDetails[0].approvalStatus;
    expect(normalizeAppData(legacyCctvData).cctvDetails[0].approvalStatus).toBe('pending');
    const revisionData = JSON.parse(JSON.stringify({
      cctvDetails: [
        cctvDetail,
        { ...cctvDetail, id: 'cctv-detail-2', createdAt: '2026-01-02' },
      ],
    }));
    revisionData.cctvDetails.forEach((detail: Record<string, unknown>) => delete detail.revision);
    expect(normalizeAppData(revisionData).cctvDetails.map(detail => detail.revision)).toEqual([1, 2]);
    expect(normalizeAppData({}).tcCenters).toEqual([]);
    const legacyData = JSON.parse(JSON.stringify({ tcCenters: [tcCenter] }));
    delete legacyData.tcCenters[0].tcStatus;
    expect(normalizeAppData(legacyData).tcCenters[0].tcStatus).toBe('Active');
  });

  it('defaults record mandatory fields to vendor name and local vendor cost', async () => {
    const { getInitialData, normalizeAppData } = await import('./storage');

    expect(getInitialData().recordMandatoryFields).toEqual(['vendorName', 'localVendorCost']);
    expect(normalizeAppData({}).recordMandatoryFields).toEqual(['vendorName', 'localVendorCost']);
    expect(normalizeAppData({ recordMandatoryFields: ['examDate', 'examDate', 'unknown'] as never })
      .recordMandatoryFields).toEqual(['examDate']);
  });

  it('preserves workorder download status and actor metadata', async () => {
    const { normalizeAppData } = await import('./storage');
    const downloadedAt = '2026-11-18T11:30:00.000Z';
    const normalized = normalizeAppData({
      installations: [{
        id: 'installation-1',
        requirementId: 'requirement-1',
        installationType: 'Full Vendor',
        vendorId: 'vendor-1',
        cameraCount: 4,
        proxyProvided: true,
        internetProvided: true,
        storageProvided: false,
        localVendorCost: 50000,
        createdBy: 'user-1',
        createdAt: downloadedAt,
        updatedBy: 'user-1',
        updatedAt: downloadedAt,
        workOrderDownloadedAt: downloadedAt,
        workOrderDownloadedBy: 'user-1',
        tempCctvInstalledAt: '2026-11-17',
        tempCctvInstalledBy: 'zonal-1',
        tempCctvInstallationDeclaredAt: downloadedAt,
        tempCctvInstallationDeclaration: 'Installation confirmed.',
      }],
    });

    expect(normalized.installations[0]).toMatchObject({
      workOrderDownloadedAt: downloadedAt,
      workOrderDownloadedBy: 'user-1',
      tempCctvInstalledAt: '2026-11-17',
      tempCctvInstalledBy: 'zonal-1',
      tempCctvInstallationDeclaredAt: downloadedAt,
      tempCctvInstallationDeclaration: 'Installation confirmed.',
    });
  });

  it('preserves post-exam observations when normalizing saved application data', async () => {
    const { normalizeAppData } = await import('./storage');
    const observation = {
      id: 'observation-1',
      installationRecordId: 'installation-1',
      examDate: '2026-02-01',
      comment: 'Post-exam review completed.',
      createdBy: 'backend-1',
      createdAt: '2026-02-02T10:00:00.000Z',
    };

    expect(normalizeAppData({ postExamObservations: [observation] }).postExamObservations)
      .toEqual([observation]);
  });
});
