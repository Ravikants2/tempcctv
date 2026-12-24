import * as XLSX from 'xlsx';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ApprovalEvent,
  InstallationRecord,
  QuoteRevision,
  RequirementMaster,
  TCCenterCCTVExcelRow,
  User,
  TCCenterMaster,
  VendorMaster,
} from '../types';
import {
  exportApprovalsToExcel,
  exportMasterTempDataToExcel,
  createInstallationTemplate,
  createTCCenterCCTVTemplate,
  createTCCenterTemplate,
  exportTCCenterCCTVDataToExcel,
  exportTCCenterMasterDataToExcel,
  exportRecordsToExcel,
  exportRequirementsToExcel,
  exportTCCentersToExcel,
  exportVendorsToExcel,
  parseBulkInstallationFile,
  parseRequirementFile,
  parseTCCenterCCTVFile,
  parseTCCenterFile,
} from './excel';

const makeRequirement = (index: number): RequirementMaster => ({
  id: `requirement-${index}`,
  zone: 'North',
  state: 'Delhi',
  city: `City ${index}`,
  tcCode: String(1000 + index),
  tcName: `Centre ${index}`,
  clientName: 'Client',
  examName: 'Exam',
  createdBy: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const makeVendor = (index: number): VendorMaster => ({
  id: `vendor-${index}`,
  vendorCode: `V-${index}`,
  zone: 'North',
  vendorName: `Vendor ${index}`,
  createdBy: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const makeInstallation = (index: number): InstallationRecord => ({
  id: `installation-${index}`,
  requirementId: `requirement-${index}`,
  installationType: 'Full Vendor',
  vendorId: `vendor-${index}`,
  cameraCount: 2,
  proxyProvided: true,
  internetProvided: true,
  storageProvided: true,
  storageItems: [
    { type: 'External HDD', quantity: 2, size: 2, unit: 'TB' },
    { type: 'Pen Drive', quantity: 3, size: 64, unit: 'GB' },
  ],
  localVendorCost: 5000 + index,
  minimumCost: 4000,
  createdBy: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'admin',
  updatedAt: '2026-01-01T00:00:00.000Z',
  approvalStatus: 'pending',
  approvalStage: 'surveillance_head',
});

const readRows = (workbook: XLSX.WorkBook, sheet: string) =>
  XLSX.utils.sheet_to_json<Record<string, string | number>>(workbook.Sheets[sheet]);

const readHeaders = (workbook: XLSX.WorkBook, sheet: string) =>
  XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheet], { header: 1 })[0];

describe('exportRequirementsToExcel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports every supplied requirement row in the workbook', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const requirements: RequirementMaster[] = Array.from({ length: 15 }, (_, index) => ({
      id: `requirement-${index}`,
      zone: 'North',
      state: 'Delhi',
      city: `City ${index}`,
      tcCode: index === 0 ? ' 1000 ' : String(1000 + index),
      tcName: `Centre ${index}`,
      clientName: 'Client',
      examName: 'Exam',
      examDate: '2026-03-15',
      scheduledCandidates: 400 + index,
      createdBy: 'admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    exportRequirementsToExcel(requirements);

    expect(writeFile).toHaveBeenCalledOnce();
    const workbook = writeFile.mock.calls[0][0];
    expect(workbook.SheetNames).toEqual(['Requirements']);
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(
      workbook.Sheets.Requirements
    );
    expect(rows).toHaveLength(15);
    expect(rows[0]).toMatchObject({
      'Zone': 'North',
      'City': 'City 0',
      'TC Code': '1000',
      'Date of Exam': '2026-03-15',
      'Candidate Count': 400,
    });
    expect(rows[14]).toMatchObject({
      'City': 'City 14',
      'TC Code': '1014',
      'Candidate Count': 414,
    });
  });

  it('keeps the export headers when filters leave no matching requirements', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);

    exportRequirementsToExcel([]);

    const workbook = writeFile.mock.calls[0][0];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets.Requirements,
      { header: 1 }
    );
    expect(rows[0]).toEqual([
      'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Client Name', 'Exam Name',
      'Date of Exam', 'Candidate Count',
    ]);
    expect(rows).toHaveLength(1);
  });

  it('imports requirement exam date and candidate count fields', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[
      'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Client Name', 'Exam Name',
      'Date of Exam', 'Candidate Count',
    ], [
      'North', 'Delhi', 'Delhi', '1001', 'Centre 1', 'Client', 'Exam', '2026-12-10', 240,
    ]]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Requirements');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const buffer = new ArrayBuffer(output.byteLength);
    new Uint8Array(buffer).set(new Uint8Array(output));
    const file = new File([buffer], 'requirements.xlsx');

    await expect(parseRequirementFile(file)).resolves.toMatchObject([{
      examDate: '2026-12-10',
      scheduledCandidates: 240,
    }]);
  });
});

describe('TC Center Excel tools', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('downloads a TC Center template with the table column headers', () => {
    const bytes = createTCCenterTemplate();
    const workbook = XLSX.read(bytes, { type: 'array' });
    expect(readHeaders(workbook, 'Template')).toEqual([
      'Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status',
    ]);
    expect(workbook.Workbook?.Names?.some(name => name.Name === 'TCCenterTypes')).toBe(true);
    expect(XLSX.utils.sheet_to_json<string[]>(workbook.Sheets['_Lists'], { header: 1 }).flat())
      .toContain('LTL');
    expect(strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']))
      .toContain('<formula1>TCCenterTypes</formula1>');
  });

  it('exports TC Centers using the same headers as the upload template', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const centers: TCCenterMaster[] = [{
      id: 'tc-center-1',
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: '\u200E\u00A037512\uFEFF ',
      tcType: 'iDZ',
      tcName: 'Central Test Center',
      tcStatus: 'Active',
      createdBy: 'admin',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }];

    exportTCCentersToExcel(centers);

    const workbook = writeFile.mock.calls[0][0];
    expect(readHeaders(workbook, 'TC Centers')).toEqual([
      'Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status',
    ]);
    expect(readRows(workbook, 'TC Centers')[0]).toMatchObject({
      'Zone': 'North 1',
      'State': 'Delhi',
      'City': 'New Delhi',
      'TC Code': '37512',
      'TC Type': 'iDZ',
      'TC Name': 'Central Test Center',
      'TC Status': 'Active',
    });
  });

  it('parses all TC Center columns from the matching upload template', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status'],
      ['North 1', 'Delhi', 'New Delhi', ' TC-1001 ', 'iDZ', 'Central Test Center', 'Not in Use'],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'TC Centers');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const buffer = new ArrayBuffer(output.byteLength);
    new Uint8Array(buffer).set(new Uint8Array(output));
    const file = new File([buffer], 'tc-centers.xlsx');

    await expect(parseTCCenterFile(file)).resolves.toMatchObject([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'iDZ',
      tcName: 'Central Test Center',
      tcStatus: 'Not in Use',
    }]);
  });
});

describe('TC Center CCTV Excel tools', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const templateHeaders = [
    'Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'No. of Nodes',
    'CCTV Setup Type', '# Camera Count',
    'Screenshot 1 - Hrs of Recording', 'Screenshot 1 - Footage Size (GB)',
    'Screenshot 2 - Hrs of Recording', 'Screenshot 2 - Footage Size (GB)',
    'Screenshot 3 - Hrs of Recording', 'Screenshot 3 - Footage Size (GB)',
    'Resubmission Remarks',
  ];
  const exportHeaders = [
    'Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'No. of Nodes',
    'CCTV Setup Type', '# Camera Count',
    'Screenshot 1 - Hrs of Recording', 'Screenshot 1 - Footage Size (GB)',
    'Screenshot 2 - Hrs of Recording', 'Screenshot 2 - Footage Size (GB)',
    'Screenshot 3 - Hrs of Recording', 'Screenshot 3 - Footage Size (GB)',
    'Footage Size (GB)',
    'Footage Size Per Camera Per Hr (MB)', 'Resubmission Remarks',
  ];
  const row: TCCenterCCTVExcelRow = {
    zone: 'North 1',
    state: 'Delhi',
    city: 'New Delhi',
    tcCode: '\u200E\u00A037512\uFEFF ',
    tcType: 'iDZ',
    tcName: 'Central Test Center',
    nodes: 2,
    cctvSetupType: 'Venue',
    cameraCount: 24,
    screenshot1RecordingHours: 2,
    screenshot1FootageSizeGb: 1,
    screenshot2RecordingHours: 1,
    screenshot2FootageSizeGb: 0.5,
    screenshot3RecordingHours: 4,
    screenshot3FootageSizeGb: 3,
    footageSizeGb: 3,
    footageSizePerCameraPerHourMb: 32,
  };

  it('creates a prefilled CCTV Details template with all upload columns', () => {
    const bytes = createTCCenterCCTVTemplate([row]);
    const workbook = XLSX.read(bytes, { type: 'array' });
    expect(readHeaders(workbook, 'Template')).toEqual(templateHeaders);
    expect(readRows(workbook, 'Template')[0]).toMatchObject({
      'Zone': 'North 1',
      'TC Code': '37512',
      'No. of Nodes': 2,
      'CCTV Setup Type': 'Center set up',
      '# Camera Count': 24,
      'Screenshot 1 - Hrs of Recording': 2,
      'Screenshot 1 - Footage Size (GB)': 1,
      'Screenshot 2 - Hrs of Recording': 1,
      'Screenshot 2 - Footage Size (GB)': 0.5,
      'Screenshot 3 - Hrs of Recording': 4,
      'Screenshot 3 - Footage Size (GB)': 3,
      'Resubmission Remarks': '',
    });
    expect(readHeaders(workbook, 'Template')).not.toContain('Footage Size Per Camera Per Hr (MB)');
    expect(readHeaders(workbook, 'Template')).not.toContain('Footage Size (GB)');
    expect(workbook.Workbook?.Sheets?.[1].Hidden).toBe(1);
    const worksheetXml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(worksheetXml).toContain('<formula1>TCCenterTypes</formula1>');
    expect(worksheetXml).toContain('<formula1>CCTVSetupTypes</formula1>');
  });

  it('exports CCTV Details data using the matching upload columns', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);

    exportTCCenterCCTVDataToExcel([row]);

    const workbook = writeFile.mock.calls[0][0];
    expect(readHeaders(workbook, 'CCTV Details')).toEqual(exportHeaders);
    expect(readRows(workbook, 'CCTV Details')[0]).toMatchObject({
      'Zone': 'North 1',
      'State': 'Delhi',
      'City': 'New Delhi',
      'TC Code': '37512',
      'TC Type': 'iDZ',
      'TC Name': 'Central Test Center',
      'No. of Nodes': 2,
      'CCTV Setup Type': 'Venue',
      '# Camera Count': 24,
      'Screenshot 1 - Hrs of Recording': 2,
      'Screenshot 1 - Footage Size (GB)': 1,
      'Screenshot 2 - Hrs of Recording': 1,
      'Screenshot 2 - Footage Size (GB)': 0.5,
      'Screenshot 3 - Hrs of Recording': 4,
      'Screenshot 3 - Footage Size (GB)': 3,
      'Footage Size (GB)': 3,
      'Footage Size Per Camera Per Hr (MB)': 32,
      'Resubmission Remarks': '',
    });
  });

  it('exports Master Data with the calculated per-hour footage size', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);

    exportTCCenterMasterDataToExcel([row]);

    const workbook = writeFile.mock.calls[0][0];
    expect(readHeaders(workbook, 'Master Data')).toEqual([
      'Zone',
      'State',
      'City',
      'TC Code',
      'TC Type',
      'TC Name',
      'No. of Nodes',
      '# Camera Count',
      'Per Hr  footage Size(GB)',
    ]);
    expect(readRows(workbook, 'Master Data')[0]).toMatchObject({
      'TC Code': '37512',
      '# Camera Count': 24,
      'Per Hr  footage Size(GB)': 0.75,
    });
  });

  it('parses all CCTV Details upload columns', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([templateHeaders, [
      'North 1', 'Delhi', 'New Delhi', 'TC-1001', 'iDZ', 'Central Test Center', 2, 'Venue', 24,
      2, 1, 1, 0.5, 4, 3, 'Corrected setup',
    ]]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'CCTV Details');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const buffer = new ArrayBuffer(output.byteLength);
    new Uint8Array(buffer).set(new Uint8Array(output));
    const file = new File([buffer], 'cctv-details.xlsx');

    await expect(parseTCCenterCCTVFile(file)).resolves.toMatchObject([{
      zone: 'North 1',
      state: 'Delhi',
      city: 'New Delhi',
      tcCode: 'TC-1001',
      tcType: 'iDZ',
      tcName: 'Central Test Center',
      nodes: '2',
      cctvSetupType: 'Venue',
      cameraCount: '24',
      screenshot1RecordingHours: '2',
      screenshot1FootageSizeGb: '1',
      screenshot2RecordingHours: '1',
      screenshot2FootageSizeGb: '0.5',
      screenshot3RecordingHours: '4',
      screenshot3FootageSizeGb: '3',
      resubmissionRemarks: 'Corrected setup',
    }]);
  });
});

describe('filtered operational Excel exports', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports every supplied vendor and keeps headers for an empty filter result', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const vendors = Array.from({ length: 15 }, (_, index) => makeVendor(index));

    exportVendorsToExcel(vendors);
    expect(readRows(writeFile.mock.calls[0][0], 'Vendors')).toHaveLength(15);
    expect(readRows(writeFile.mock.calls[0][0], 'Vendors')[14]['Vendor Name']).toBe('Vendor 14');

    exportVendorsToExcel([]);
    expect(readHeaders(writeFile.mock.calls[1][0], 'Vendors')).toEqual(['Vendor ID', 'Zone', 'Vendor Name']);
  });

  it('creates a requirement-prefilled installation template with zone-specific dropdowns', () => {
    const requirement = {
      ...makeRequirement(1),
      examDate: '2026-12-10',
      scheduledCandidates: 240,
    };
    const vendors = [
      makeVendor(1),
      { ...makeVendor(2), zone: 'South', vendorName: 'South Vendor' },
    ];
    const template = createInstallationTemplate([requirement], vendors);
    const workbook = XLSX.read(template, { type: 'array' });
    const row = readRows(workbook, 'Template')[0];

    expect(row).toMatchObject({
      'Client Name': 'Client',
      'Exam Name': 'Exam',
      'Zone': 'North',
      'State': 'Delhi',
      'City': 'City 1',
      'TC Code': '1001',
      'TC Name': 'Centre 1',
      'Scheduled Candidates': 240,
    });
    expect(XLSX.SSF.format('yyyy-mm-dd', workbook.Sheets.Template.H2.v)).toBe('2026-12-10');
    expect(workbook.Workbook?.Sheets?.[1].Hidden).toBe(1);
    expect(workbook.Workbook?.Names?.some(name => name.Name === 'VendorZone_North_1')).toBe(true);
    const listRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets._Lists, { header: 1 });
    expect(listRows.flat()).toContain('Vendor 1');
    expect(listRows.flat()).not.toContain('South Vendor');
    const worksheetXml = strFromU8(unzipSync(template)['xl/worksheets/sheet1.xml']);
    expect(worksheetXml).toContain('<dataValidations');
    expect(worksheetXml).toContain('<formula1>VendorZone_North_1</formula1>');
    expect(worksheetXml).toContain('<formula1>StorageTypes</formula1>');
    expect(worksheetXml).toContain('sqref="K2"');
  });

  it('creates one row per TC with a summarized schedule and one cost entry', async () => {
    const requirement = {
      ...makeRequirement(7),
      examDate: '2026-01-01',
      scheduledCandidates: 100,
    };
    const template = createInstallationTemplate(
      [requirement],
      [makeVendor(7)],
      [
        { requirementId: requirement.id, examDate: '2026-12-11', scheduledCandidates: 250 },
        { requirementId: requirement.id, examDate: '2026-12-12', scheduledCandidates: 275 },
      ]
    );
    const workbook = XLSX.read(template, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(workbook.Sheets.Template);
    const worksheet = workbook.Sheets.Template;

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      'Client Name': requirement.clientName,
      'Exam Name': requirement.examName,
      'TC Code': requirement.tcCode,
      'Exam Dates': '2026-12-11, 2026-12-12',
      'Scheduled Candidates': 525,
    });
    expect(worksheet['!merges']).toBeUndefined();

    worksheet.U2 = { t: 'n', v: 1200 };
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const file = new File([new Uint8Array(output)], 'compact-cost-template.xlsx');
    const parsed = await parseBulkInstallationFile(file);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      examDate: '2026-12-11, 2026-12-12',
      scheduledCandidates: 525,
      localVendorCost: 1200,
      localVendorCostProvided: true,
    });
  });

  it('removes duplicate schedule rows and limits storage fields to two dropdown slots', () => {
    const requirement = {
      ...makeRequirement(8),
      examDate: '2026-12-10',
      scheduledCandidates: 240,
    };
    const duplicateRequirement = {
      ...requirement,
      id: 'requirement-8-duplicate',
    };
    const template = createInstallationTemplate(
      [requirement, duplicateRequirement],
      [makeVendor(8)],
      [
        { requirementId: requirement.id, examDate: '2026-12-10', scheduledCandidates: 240 },
        { requirementId: duplicateRequirement.id, examDate: '2026-12-10', scheduledCandidates: 240 },
      ]
    );
    const workbook = XLSX.read(template, { type: 'array' });
    const headers = readHeaders(workbook, 'Template') as string[];
    const rows = readRows(workbook, 'Template');
    const worksheetXml = strFromU8(unzipSync(template)['xl/worksheets/sheet1.xml']);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      'Exam Dates': '2026-12-10',
      'Scheduled Candidates': 240,
    });
    expect(headers).toContain('Storage 2 Type');
    expect(headers).not.toContain('Storage 3 Type');
    expect(headers).not.toContain('Storage 1 Unit');
    expect(worksheetXml).toContain('<formula1>StorageQuantities</formula1>');
    expect(worksheetXml).toContain('<formula1>StorageSizes</formula1>');
  });

  it('parses multiple storage entries from bulk installation rows', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[
      'Client Name', 'Exam Name', 'TC Code', 'Exam Date', 'Scheduled Candidates',
      'Installation Type', 'Vendor Name', 'Camera Count', 'Storage 1 Type',
      'Storage 1 Quantity', 'Storage 1 Size', 'Storage 1 Unit', 'Storage 2 Type',
      'Storage 2 Quantity', 'Storage 2 Size', 'Storage 2 Unit', 'Local Vendor Cost',
    ], [
      'Client', 'Exam', '1001', '2026-12-10', 240, 'Full Vendor', 'Vendor 1', 4,
      'External HDD', 2, 2, 'TB', 'Pen Drive', 3, 64, 'GB', 5000,
    ]]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const buffer = new ArrayBuffer(output.byteLength);
    new Uint8Array(buffer).set(new Uint8Array(output));
    const file = new File([buffer], 'bulk-template.xlsx');

    await expect(parseBulkInstallationFile(file)).resolves.toMatchObject([{
      scheduledCandidates: 240,
      storageItems: [
        { type: 'External HDD', quantity: 2, size: 2, unit: 'TB' },
        { type: 'Pen Drive', quantity: 3, size: 64, unit: 'GB' },
      ],
      localVendorCost: 5000,
    }]);
  });

  it('does not treat an empty legacy storage unit as an entered storage item', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['Client Name', 'Exam Name', 'TC Code', 'Vendor Name', 'Local Vendor Cost'],
      ['Client', 'Exam', '1001', 'Vendor 1', 5000],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const file = new File([new Uint8Array(output)], 'bulk-template.xlsx');

    await expect(parseBulkInstallationFile(file)).resolves.toMatchObject([{
      storageItems: [],
      storageProvided: false,
      cameraCountProvided: false,
    }]);
  });

  it('reads trimmed case-insensitive headers and venue fields from bulk uploads', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['Client Name', 'Exam Name', 'TC Code ', ' TC Name ', ' Zone ', 'Local Vendor Cost (₹, Excl. Tax)'],
      ['Client', 'Exam', 'TC-100', 'Venue 100', 'East 1', 5000],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const file = new File([new Uint8Array(output)], 'bulk-template.xlsx');

    await expect(parseBulkInstallationFile(file)).resolves.toMatchObject([{
      clientName: 'Client',
      examName: 'Exam',
      tcCode: 'TC-100',
      tcName: 'Venue 100',
      zone: 'East 1',
      localVendorCost: 5000,
      localVendorCostProvided: true,
    }]);
  });

  it('exports every supplied record and keeps headers for an empty filter result', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const installations = Array.from({ length: 15 }, (_, index) => makeInstallation(index));
    const requirements = installations.map((_, index) => makeRequirement(index));
    const vendors = installations.map((_, index) => makeVendor(index));

    exportRecordsToExcel(installations, requirements, vendors, []);
    expect(readRows(writeFile.mock.calls[0][0], 'Records')).toHaveLength(15);
    expect(readRows(writeFile.mock.calls[0][0], 'Records')[14]['TC Code']).toBe('1014');
    expect(readRows(writeFile.mock.calls[0][0], 'Records')[0]['External Storage Details'])
      .toBe('External HDD: 2 x 2 TB; Pen Drive: 3 x 64 GB');

    exportRecordsToExcel([], requirements, vendors, []);
    expect(readHeaders(writeFile.mock.calls[1][0], 'Records')).toContain('TC Code');
  });

  it('exports every supplied approval and keeps headers for an empty filter result', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const installations = Array.from({ length: 15 }, (_, index) => makeInstallation(index));
    const requirements = installations.map((_, index) => makeRequirement(index));
    const vendors = installations.map((_, index) => makeVendor(index));
    const users: User[] = [{
      id: 'admin',
      name: 'Admin User',
      email: 'admin@example.com',
      role: 'super_admin',
    }];
    const quoteRevisions: QuoteRevision[] = [];
    const approvalEvents: ApprovalEvent[] = [];
    const data = { requirements, vendors, users, quoteRevisions, approvalEvents };

    exportApprovalsToExcel(installations, data, 'Pending approval queue');
    expect(readRows(writeFile.mock.calls[0][0], 'Approvals')).toHaveLength(15);
    expect(readRows(writeFile.mock.calls[0][0], 'Approvals')[14]).toMatchObject({
      'TC Code': '1014',
      'Vendor Name': 'Vendor 14',
      'Approval List': 'Pending approval queue',
      'Approval Status': 'pending',
    });

    exportApprovalsToExcel([], data, 'Pending approval queue');
    expect(readHeaders(writeFile.mock.calls[1][0], 'Approvals')).toContain('Approval Status');
  });

  it('exports complete approved master data details', () => {
    const writeFile = vi.spyOn(XLSX, 'writeFile').mockImplementation(() => undefined);
    const installation = makeInstallation(0);
    installation.approvalStatus = 'approved';
    installation.remarks = 'Quote remarks';
    const data = {
      installations: [installation],
      requirements: [makeRequirement(0)],
      vendors: [makeVendor(0)],
      examDates: [{
        id: 'date-1',
        installationRecordId: installation.id,
        examDate: '2026-01-10',
        scheduledCandidates: 100,
      }],
      users: [{
        id: 'admin',
        name: 'Admin User',
        email: 'admin@example.com',
        role: 'super_admin' as const,
      }],
      approvalEvents: [{
        id: 'event-1',
        installationRecordId: installation.id,
        stage: 'enablement_head' as const,
        action: 'approved' as const,
        userId: 'admin',
        remarks: 'Approval remarks',
        quoteRevisionId: 'revision-1',
        createdAt: '2026-01-01T00:00:00.000Z',
      }],
      postExamObservations: [],
    };

    exportMasterTempDataToExcel([installation], data);

    expect(readRows(writeFile.mock.calls[0][0], 'Master Temp. Data')[0]).toMatchObject({
      'TC Code': '1000',
      'Exam Dates': '2026-01-10',
      'Scheduled Candidates': 100,
      'Quote Remarks': 'Quote remarks',
      'Approval Remarks': 'Approval remarks',
      'Approved By': 'Admin User',
    });
  });
});
