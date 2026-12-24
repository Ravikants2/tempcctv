import * as XLSX from 'xlsx';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type {
  ApprovalEvent,
  AppData,
  ExamDateDetail,
  InstallationRecord,
  QuoteRevision,
  RequirementMaster,
  StorageItem,
  TCCenterCCTVExcelRow,
  TCCenterMaster,
  VendorMaster,
} from '../types';
import { normalizeExamDate } from './dates';
import { calculatePerHourFootageSizeGb } from './cctvDetails';
import {
  canonicalizeOption,
  CCTV_SETUP_TYPE_OPTIONS,
  normalizeLegacyTCType,
  TC_TYPE_OPTIONS,
} from './tcCenterOptions';
import { getVendorCode, sameZone } from './vendorCode';
import { STORAGE_SIZE_OPTIONS, STORAGE_QUANTITIES } from './storageOptions';

const STORAGE_TEMPLATE_SLOTS = 2;
const LEGACY_STORAGE_SLOT_LIMIT = 5;

const storageSlotHeaders = (slot: number) => [
  `Storage ${slot} Type`,
  `Storage ${slot} Quantity`,
  `Storage ${slot} Size`,
];

const bulkInstallationHeaders = [
  'Client Name', 'Exam Name', 'Zone', 'State', 'City', 'TC Code', 'TC Name',
  'Exam Dates', 'Scheduled Candidates',
  'Installation Type', 'Vendor Name', 'Camera Count',
  'Proxy System Provided', 'Internet Provided',
  ...Array.from({ length: STORAGE_TEMPLATE_SLOTS }, (_, index) => storageSlotHeaders(index + 1)).flat(),
  'Local Vendor Cost', 'Minimum Cost', 'Remarks',
];

function excelColumn(index: number): string {
  let column = '';
  let value = index;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    value = Math.floor((value - 1) / 26);
  }
  return column;
}

function normalizeExcelHeader(header: string): string {
  return header.normalize('NFKC')
    .replace(/[\u00a0\u202f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

interface ExcelOptionList {
  name: string;
  options: readonly string[];
}

interface ExcelListValidation {
  column: number;
  listName: string;
  endRow: number;
}

function createWorkbookWithListValidations(
  workbook: XLSX.WorkBook,
  optionLists: ExcelOptionList[],
  validations: ExcelListValidation[],
  sheetName = 'Template'
): Uint8Array {
  const maxOptions = Math.max(...optionLists.map(list => list.options.length));
  const listsSheet = XLSX.utils.aoa_to_sheet(Array.from({ length: maxOptions }, (_, row) =>
    optionLists.map(list => list.options[row] || '')
  ));
  XLSX.utils.book_append_sheet(workbook, listsSheet, '_Lists');
  workbook.Workbook = {
    Sheets: workbook.SheetNames.map(name => ({ name, Hidden: name === '_Lists' ? 1 : 0 })),
    Names: optionLists.map((list, index) => ({
      Name: list.name,
      Ref: `'_Lists'!$${excelColumn(index + 1)}$1:$${excelColumn(index + 1)}$${list.options.length}`,
    })),
  };

  const worksheetIndex = workbook.SheetNames.indexOf(sheetName) + 1;
  if (worksheetIndex < 1) throw new Error(`Worksheet "${sheetName}" does not exist`);
  const workbookBytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const archive = unzipSync(new Uint8Array(workbookBytes));
  const worksheetPath = `xl/worksheets/sheet${worksheetIndex}.xml`;
  const worksheet = archive[worksheetPath];
  if (!worksheet) throw new Error(`Worksheet XML "${worksheetPath}" is missing`);
  const worksheetXml = strFromU8(worksheet);
  const validationXml = `<dataValidations count="${validations.length}">${validations.map(validation =>
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(validation.column)}2:${excelColumn(validation.column)}${validation.endRow}"><formula1>${validation.listName}</formula1></dataValidation>`
  ).join('')}</dataValidations>`;
  const insertionPoint = worksheetXml.includes('<ignoredErrors')
    ? '<ignoredErrors'
    : '</worksheet>';
  if (!worksheetXml.includes(insertionPoint)) {
    throw new Error(`Could not add dropdown validations to worksheet "${sheetName}"`);
  }
  archive[worksheetPath] = strToU8(worksheetXml.replace(insertionPoint, `${validationXml}${insertionPoint}`));
  return zipSync(archive);
}

function downloadWorkbookBytes(bytes: Uint8Array, filename: string): void {
  const blobBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(blobBuffer).set(bytes);
  const blob = new Blob([blobBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function trimTCCode(value: string): string {
  return value.replace(/^[\s\p{Cf}]+|[\s\p{Cf}]+$/gu, '');
}

export function createInstallationTemplate(
  requirements: RequirementMaster[],
  vendors: VendorMaster[],
  existingDates: Array<{ requirementId: string; examDate: string; scheduledCandidates: number }> = []
): Uint8Array {
  const zones = [...new Set(requirements.map(requirement => requirement.zone))].sort();
  const vendorNamesByZone = new Map(zones.map(zone => [
    zone,
    [...new Set(vendors.filter(vendor => sameZone(vendor.zone, zone)).map(vendor => vendor.vendorName))].sort(),
  ]));
  const listColumns: string[][] = [
    ['Installation Type', 'Full Vendor', 'Partial Vendor'],
    ['Yes or No', 'Yes', 'No'],
    ['Storage Type', 'Pen Drive', 'External HDD'],
    ['Storage Quantity', ...STORAGE_QUANTITIES.map(String)],
    ['Storage Size', ...STORAGE_SIZE_OPTIONS.map(option => option.label)],
  ];
  const vendorRangeNames = new Map<string, string>();
  zones.forEach((zone, index) => {
    const rangeName = `VendorZone_${zone.replace(/[^A-Za-z0-9_]/g, '_')}_${index + 1}`;
    vendorRangeNames.set(zone, rangeName);
    listColumns.push([rangeName, ...(vendorNamesByZone.get(zone) || [])]);
  });
  const listRows = Array.from({ length: Math.max(...listColumns.map(column => column.length)) }, (_, row) =>
    listColumns.map(column => column[row] || '')
  );
  const groupedRequirements = new Map<string, RequirementMaster[]>();
  requirements.forEach(requirement => {
    const key = [requirement.clientName, requirement.examName, requirement.tcCode]
      .map(value => value.trim().toLocaleLowerCase()).join('\u0000');
    const group = groupedRequirements.get(key) || [];
    group.push(requirement);
    groupedRequirements.set(key, group);
  });
  const requirementGroups = [...groupedRequirements.values()];
  const getRequirementDates = (group: RequirementMaster[]) => {
    const requirementIds = new Set(group.map(requirement => requirement.id));
    const recordsDates = existingDates.filter(date => requirementIds.has(date.requirementId));
    const requirementDates = group
      .filter(requirement => requirement.examDate || requirement.scheduledCandidates !== undefined)
      .map(requirement => ({
        examDate: requirement.examDate || '',
        scheduledCandidates: requirement.scheduledCandidates ?? '',
      }));
    const sourceDates = recordsDates.length ? recordsDates : requirementDates;
    if (sourceDates.length === 0) return [{ examDate: '', scheduledCandidates: '' as number | string }];

    const candidatesByDate = new Map<string, Set<number>>();
    sourceDates.forEach(date => {
      const examDate = normalizeExamDate(date.examDate) || date.examDate;
      const candidates = candidatesByDate.get(examDate) || new Set<number>();
      if (date.scheduledCandidates !== '') candidates.add(Number(date.scheduledCandidates));
      candidatesByDate.set(examDate, candidates);
    });
    return [...candidatesByDate.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([examDate, candidates]) => ({
        examDate,
        scheduledCandidates: candidates.size
          ? [...candidates].reduce((total, count) => total + count, 0)
          : '',
      }));
  };
  const templateRows = requirementGroups.map(group => {
    const requirement = group[0];
    const dates = getRequirementDates(group);
    const examDates = dates
      .map(date => normalizeExamDate(date.examDate) || date.examDate)
      .filter(Boolean);
    const scheduledCandidates = dates.some(date => date.scheduledCandidates !== '')
      ? dates.reduce((total, date) => total + Number(date.scheduledCandidates || 0), 0)
      : '';
    return [
      requirement.clientName,
      requirement.examName,
      requirement.zone,
      requirement.state,
      requirement.city,
      trimTCCode(requirement.tcCode),
      requirement.tcName,
      examDates.join(', '),
      scheduledCandidates,
      ...Array(bulkInstallationHeaders.length - 9).fill(''),
    ];
  });
  const templateSheet = XLSX.utils.aoa_to_sheet([bulkInstallationHeaders, ...templateRows]);
  const listSheet = XLSX.utils.aoa_to_sheet(listRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, templateSheet, 'Template');
  XLSX.utils.book_append_sheet(workbook, listSheet, '_Lists');
  const definedNames: XLSX.DefinedName[] = [
    { Name: 'InstallationTypes', Ref: "'_Lists'!$A$2:$A$3" },
    { Name: 'YesNoOptions', Ref: "'_Lists'!$B$2:$B$3" },
    { Name: 'StorageTypes', Ref: "'_Lists'!$C$2:$C$3" },
    { Name: 'StorageQuantities', Ref: `'_Lists'!$D$2:$D$${STORAGE_QUANTITIES.length + 1}` },
    { Name: 'StorageSizes', Ref: `'_Lists'!$E$2:$E$${STORAGE_SIZE_OPTIONS.length + 1}` },
  ];
  zones.forEach((zone, index) => {
    const column = excelColumn(6 + index);
    const count = Math.max(1, vendorNamesByZone.get(zone)?.length || 0);
    const rangeName = vendorRangeNames.get(zone)!;
    definedNames.push({
      Name: rangeName,
      Ref: `'_Lists'!$${column}$2:$${column}$${count + 1}`,
    });
  });
  workbook.Workbook = {
    Sheets: [{ name: 'Template', Hidden: 0 }, { name: '_Lists', Hidden: 1 }],
    Names: definedNames,
  };

  const validationEndRow = Math.max(1000, templateRows.length + 100);
  const columnIndex = (header: string) => bulkInstallationHeaders.indexOf(header) + 1;
  const validations = [
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(columnIndex('Installation Type'))}2:${excelColumn(columnIndex('Installation Type'))}${validationEndRow}"><formula1>InstallationTypes</formula1></dataValidation>`,
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(columnIndex('Proxy System Provided'))}2:${excelColumn(columnIndex('Internet Provided'))}${validationEndRow}"><formula1>YesNoOptions</formula1></dataValidation>`,
  ];
  const storageStartColumn = columnIndex('Internet Provided') + 1;
  for (let slot = 0; slot < STORAGE_TEMPLATE_SLOTS; slot += 1) {
    const startColumn = storageStartColumn + slot * 3;
    validations.push(
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(startColumn)}2:${excelColumn(startColumn)}${validationEndRow}"><formula1>StorageTypes</formula1></dataValidation>`,
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(startColumn + 1)}2:${excelColumn(startColumn + 1)}${validationEndRow}"><formula1>StorageQuantities</formula1></dataValidation>`,
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(startColumn + 2)}2:${excelColumn(startColumn + 2)}${validationEndRow}"><formula1>StorageSizes</formula1></dataValidation>`
    );
  }
  const vendorValidationRows = new Map<string, number[]>();
  let templateRow = 2;
  requirementGroups.forEach(group => {
    const requirement = group[0];
    const rangeName = vendorRangeNames.get(requirement.zone);
    if (rangeName) {
      const rows = vendorValidationRows.get(rangeName) || [];
      rows.push(templateRow);
      vendorValidationRows.set(rangeName, rows);
    }
    templateRow += 1;
  });
  vendorValidationRows.forEach((rows, rangeName) => {
    const vendorColumn = excelColumn(columnIndex('Vendor Name'));
    const cells = rows.map(row => `${vendorColumn}${row}`).join(' ');
    validations.push(
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${cells}"><formula1>${rangeName}</formula1></dataValidation>`
    );
  });
  for (const [column, type, lowerBound] of [
    [columnIndex('Scheduled Candidates'), 'whole', 0],
    [columnIndex('Camera Count'), 'whole', 0],
    [bulkInstallationHeaders.length - 2, 'decimal', 0],
    [bulkInstallationHeaders.length - 1, 'decimal', 0],
  ] as const) {
    validations.push(
      `<dataValidation type="${type}" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" errorStyle="stop" sqref="${excelColumn(column)}2:${excelColumn(column)}${validationEndRow}"><formula1>${lowerBound}</formula1></dataValidation>`
    );
  }

  const workbookBytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const archive = unzipSync(new Uint8Array(workbookBytes));
  const worksheetXml = strFromU8(archive['xl/worksheets/sheet1.xml']);
  archive['xl/worksheets/sheet1.xml'] = strToU8(worksheetXml.replace(
    '<ignoredErrors',
    `<dataValidations count="${validations.length}">${validations.join('')}</dataValidations><ignoredErrors`
  ));
  return zipSync(archive);
}

export function downloadInstallationTemplate(
  requirements: RequirementMaster[],
  vendors: VendorMaster[],
  existingDates: Array<{ requirementId: string; examDate: string; scheduledCandidates: number }> = []
): void {
  downloadWorkbookBytes(
    createInstallationTemplate(requirements, vendors, existingDates),
    `bulk-installation-template-${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function createTCCenterTemplate(): Uint8Array {
  const headers = ['Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status'];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers]), 'Template');
  return createWorkbookWithListValidations(
    workbook,
    [{ name: 'TCCenterTypes', options: TC_TYPE_OPTIONS }],
    [{ column: headers.indexOf('TC Type') + 1, listName: 'TCCenterTypes', endRow: 1000 }]
  );
}

export function downloadTemplate(type: 'requirement' | 'vendor' | 'installation' | 'tc-center'): void {
  if (type === 'tc-center') {
    downloadWorkbookBytes(createTCCenterTemplate(), 'tc-center-template.xlsx');
    return;
  }
  let headers: string[] = [];
  if (type === 'requirement') {
    headers = [
      'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Client Name', 'Exam Name',
      'Date of Exam', 'Candidate Count',
    ];
  } else if (type === 'vendor') {
    headers = ['Zone', 'Vendor ID', 'Vendor Name'];
  } else {
    headers = bulkInstallationHeaders;
  }
  const ws = XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  XLSX.writeFile(wb, `${type}-template.xlsx`);
}

export type TCCenterImportRow = Partial<Omit<TCCenterMaster, 'tcStatus'>> & { tcStatus?: string };

export function parseTCCenterFile(file: File): Promise<TCCenterImportRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => {
      try {
        const workbook = XLSX.read(event.target?.result, { type: 'binary' });
        const worksheetName = workbook.SheetNames[0];
        const worksheet = worksheetName ? workbook.Sheets[worksheetName] : undefined;
        if (!worksheet) throw new Error('Workbook contains no worksheet');
        const rows = XLSX.utils.sheet_to_json<Record<string, string>>(worksheet, { defval: '' });
        resolve(rows.map(row => ({
          zone: String(row['Zone'] || '').trim(),
          state: String(row['State'] || '').trim(),
          city: String(row['City'] || '').trim(),
          tcCode: String(row['TC Code'] || '').trim(),
          tcType: String(row['TC Type'] || '').trim(),
          tcName: String(row['TC Name'] || '').trim(),
          tcStatus: String(row['TC Status'] || '').trim(),
        })));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsBinaryString(file);
  });
}

export function exportTCCentersToExcel(centers: TCCenterMaster[]): void {
  const headers = ['Zone', 'State', 'City', 'TC Code', 'TC Type', 'TC Name', 'TC Status'];
  const rows = centers.map(center => ({
    'Zone': center.zone,
    'State': center.state,
    'City': center.city,
    'TC Code': trimTCCode(center.tcCode),
    'TC Type': normalizeLegacyTCType(center.tcType),
    'TC Name': center.tcName,
    'TC Status': center.tcStatus,
  }));
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'TC Centers');
  XLSX.writeFile(workbook, `ion-cctv-tc-centers-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

const tcCenterCCTVColumns: Array<[string, keyof TCCenterCCTVExcelRow]> = [
  ['Zone', 'zone'],
  ['State', 'state'],
  ['City', 'city'],
  ['TC Code', 'tcCode'],
  ['TC Type', 'tcType'],
  ['TC Name', 'tcName'],
  ['No. of Nodes', 'nodes'],
  ['CCTV Setup Type', 'cctvSetupType'],
  ['# Camera Count', 'cameraCount'],
  ['Screenshot 1 - Hrs of Recording', 'screenshot1RecordingHours'],
  ['Screenshot 1 - Footage Size (GB)', 'screenshot1FootageSizeGb'],
  ['Screenshot 2 - Hrs of Recording', 'screenshot2RecordingHours'],
  ['Screenshot 2 - Footage Size (GB)', 'screenshot2FootageSizeGb'],
  ['Screenshot 3 - Hrs of Recording', 'screenshot3RecordingHours'],
  ['Screenshot 3 - Footage Size (GB)', 'screenshot3FootageSizeGb'],
  ['Footage Size (GB)', 'footageSizeGb'],
  ['Footage Size Per Camera Per Hr (MB)', 'footageSizePerCameraPerHourMb'],
];
const tcCenterCCTVInputColumns = tcCenterCCTVColumns
  .filter(([, key]) => key !== 'footageSizeGb' && key !== 'footageSizePerCameraPerHourMb');

type TCCenterCCTVExportRow = TCCenterCCTVExcelRow & { resubmissionRemarks?: string };

function createTCCenterCCTVWorksheet(
  rows: TCCenterCCTVExportRow[],
  columns: Array<[string, keyof TCCenterCCTVExcelRow]>
): XLSX.WorkSheet {
  return XLSX.utils.aoa_to_sheet([
    [...columns.map(([header]) => header), 'Resubmission Remarks'],
    ...rows.map(row => [
      ...columns.map(([, key]) =>
        key === 'tcCode'
          ? trimTCCode(row.tcCode)
          : key === 'tcType'
            ? normalizeLegacyTCType(row.tcType)
            : row[key]
      ),
      row.resubmissionRemarks || '',
    ]),
  ]);
}

export function downloadTCCenterCCTVTemplate(rows: TCCenterCCTVExportRow[]): void {
  downloadWorkbookBytes(createTCCenterCCTVTemplate(rows), 'tc-cctv-details-template.xlsx');
}

export function createTCCenterCCTVTemplate(rows: TCCenterCCTVExportRow[]): Uint8Array {
  const workbook = XLSX.utils.book_new();
  const templateRows = rows.map(row => ({
    ...row,
    tcType: canonicalizeOption(row.tcType, TC_TYPE_OPTIONS) || 'Data',
    cctvSetupType: canonicalizeOption(row.cctvSetupType, CCTV_SETUP_TYPE_OPTIONS) || '',
  }));
  XLSX.utils.book_append_sheet(
    workbook,
    createTCCenterCCTVWorksheet(templateRows, tcCenterCCTVInputColumns),
    'Template'
  );
  const endRow = Math.max(1000, rows.length + 100);
  return createWorkbookWithListValidations(
    workbook,
    [
      { name: 'TCCenterTypes', options: TC_TYPE_OPTIONS },
      { name: 'CCTVSetupTypes', options: CCTV_SETUP_TYPE_OPTIONS },
    ],
    [
      {
        column: tcCenterCCTVInputColumns.findIndex(([, key]) => key === 'tcType') + 1,
        listName: 'TCCenterTypes',
        endRow,
      },
      {
        column: tcCenterCCTVInputColumns.findIndex(([, key]) => key === 'cctvSetupType') + 1,
        listName: 'CCTVSetupTypes',
        endRow,
      },
    ]
  );
}

export function exportTCCenterCCTVDataToExcel(rows: TCCenterCCTVExportRow[]): void {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, createTCCenterCCTVWorksheet(rows, tcCenterCCTVColumns), 'CCTV Details');
  XLSX.writeFile(workbook, `ion-cctv-details-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTCCenterMasterDataToExcel(rows: TCCenterCCTVExportRow[]): void {
  const columns: Array<[string, keyof TCCenterCCTVExcelRow]> = [
    ['Zone', 'zone'],
    ['State', 'state'],
    ['City', 'city'],
    ['TC Code', 'tcCode'],
    ['TC Type', 'tcType'],
    ['TC Name', 'tcName'],
    ['No. of Nodes', 'nodes'],
    ['# Camera Count', 'cameraCount'],
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...columns.map(([header]) => header), 'Per Hr  footage Size(GB)'],
    ...rows.map(row => [
      ...columns.map(([, key]) =>
        key === 'tcCode'
          ? trimTCCode(row.tcCode)
          : key === 'tcType'
            ? normalizeLegacyTCType(row.tcType)
            : row[key]
      ),
      calculatePerHourFootageSizeGb(
        row.cameraCount,
        row.footageSizePerCameraPerHourMb
      ) ?? '',
    ]),
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master Data');
  XLSX.writeFile(workbook, `ion-cctv-master-data-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export interface TCCenterCCTVImportRow {
  zone?: string;
  state?: string;
  city?: string;
  tcCode?: string;
  tcType?: string;
  tcName?: string;
  nodes?: string;
  cctvSetupType?: string;
  cameraCount?: string;
  screenshot1RecordingHours?: string;
  screenshot1FootageSizeGb?: string;
  screenshot2RecordingHours?: string;
  screenshot2FootageSizeGb?: string;
  screenshot3RecordingHours?: string;
  screenshot3FootageSizeGb?: string;
  resubmissionRemarks?: string;
}

export function parseTCCenterCCTVFile(file: File): Promise<TCCenterCCTVImportRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => {
      try {
        const workbook = XLSX.read(event.target?.result, { type: 'binary' });
        const worksheetName = workbook.SheetNames[0];
        const worksheet = worksheetName ? workbook.Sheets[worksheetName] : undefined;
        if (!worksheet) throw new Error('Workbook contains no worksheet');
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
        const importColumns: Array<[string, string]> = [
          ...tcCenterCCTVInputColumns
            .map(([header, key]): [string, string] => [header, key]),
          ['Resubmission Remarks', 'resubmissionRemarks'],
        ];
        resolve(rows.map(row => Object.fromEntries(
          importColumns.map(([header, key]) => [key, String(row[header] ?? '').trim()])
        )));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsBinaryString(file);
  });
}

export function exportRequirementsToExcel(requirements: RequirementMaster[]): void {
  const rows = requirements.map(requirement => ({
    'Zone': requirement.zone,
    'State': requirement.state,
    'City': requirement.city,
    'TC Code': trimTCCode(requirement.tcCode),
    'TC Name': requirement.tcName,
    'Client Name': requirement.clientName,
    'Exam Name': requirement.examName,
    'Date of Exam': requirement.examDate || '',
    'Candidate Count': requirement.scheduledCandidates ?? '',
  }));
  const headers = [
    'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Client Name', 'Exam Name',
    'Date of Exam', 'Candidate Count',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Requirements');
  XLSX.writeFile(workbook, `ion-cctv-requirements-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function parseRequirementFile(file: File): Promise<Partial<RequirementMaster>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, string>>(ws, { defval: '' });
        const parsed = rows.map(r => {
          const dateOfExam = String(r['Date of Exam'] || '').trim();
          const candidateCount = String(r['Candidate Count'] ?? '').trim();
          return {
            zone: String(r['Zone'] || '').trim(),
            state: String(r['State'] || '').trim(),
            city: String(r['City'] || '').trim(),
            tcCode: String(r['TC Code'] || '').trim(),
            tcName: String(r['TC Name'] || '').trim(),
            clientName: String(r['Client Name'] || '').trim(),
            examName: String(r['Exam Name'] || '').trim(),
            examDate: dateOfExam ? normalizeExamDate(dateOfExam) || dateOfExam : undefined,
            scheduledCandidates: candidateCount ? Number(candidateCount) : undefined,
          };
        });
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsBinaryString(file);
  });
}

export function parseVendorFile(file: File): Promise<Partial<VendorMaster>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, string>>(ws, { defval: '' });
        const parsed = rows.map(r => ({
          zone: String(r['Zone'] || '').trim(),
          vendorCode: String(r['Vendor ID'] || '').trim(),
          vendorName: String(r['Vendor Name'] || '').trim(),
        }));
        resolve(parsed);
      } catch (err) {
        reject(err);
      }

    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsBinaryString(file);
  });
}

export function exportVendorsToExcel(vendors: VendorMaster[]): void {
  const rows = vendors.map(vendor => ({
    'Vendor ID': getVendorCode(vendor),
    'Zone': vendor.zone,
    'Vendor Name': vendor.vendorName,
  }));
  const headers = ['Vendor ID', 'Zone', 'Vendor Name'];
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Vendors');
  XLSX.writeFile(workbook, `ion-cctv-vendors-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export interface BulkInstallationRow {
  clientName: string;
  examName: string;
  tcCode: string;
  zone?: string;
  state?: string;
  city?: string;
  tcName?: string;
  examDate: string;
  scheduledCandidates: number;
  scheduledCandidatesProvided: boolean;
  installationType: string;
  vendorName: string;
  cameraCount: number;
  cameraCountProvided: boolean;
  proxyProvided: boolean;
  proxyProvidedValue: string;
  internetProvided: boolean;
  internetProvidedValue: string;
  storageProvided: boolean;
  storageProvidedValue: string;
  storageType: string;
  storageQuantity: number;
  storageSize: number;
  storageUnit: string;
  storageItems: Array<{ type: string; quantity: number; size: number; unit: string }>;
  localVendorCost: number;
  localVendorCostProvided: boolean;
  minimumCost: number;
  minimumCostProvided: boolean;
  remarks: string;
  _rowIndex: number;
}

export function parseBulkInstallationFile(file: File): Promise<BulkInstallationRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        const parsed: BulkInstallationRow[] = rows
          .filter(row => Object.values(row).some(value => String(value ?? '').trim() !== ''))
          .map((r, i) => {
            const cells = new Map(Object.entries(r).map(([header, value]) => [
              normalizeExcelHeader(header),
              value,
            ]));
            const cell = (header: string) => cells.get(normalizeExcelHeader(header));
            const readNumber = (value: unknown) => {
              const text = String(value ?? '').trim();
              return text ? Number(text) : 0;
            };
            const storageItems = Array.from({ length: LEGACY_STORAGE_SLOT_LIMIT }, (_, index) => {
              const slot = index + 1;
              const legacyFirstSlot = slot === 1;
              const type = String(cell(`Storage ${slot} Type`) ?? (legacyFirstSlot ? cell('Storage Type') : '') ?? '').trim();
              const quantity = readNumber(cell(`Storage ${slot} Quantity`) ?? (legacyFirstSlot ? cell('Storage Quantity') : ''));
              const sizeValue = String(cell(`Storage ${slot} Size`) ?? (legacyFirstSlot ? cell('Storage Size') : '') ?? '').trim();
              const unitValue = cell(`Storage ${slot} Unit`);
              const legacyUnit = String(cell('Storage Unit') ?? '').trim();
              const marketSize = STORAGE_SIZE_OPTIONS.find(option =>
                option.label.toLocaleLowerCase() === sizeValue.toLocaleLowerCase()
              );
              const sizeMatch = sizeValue.match(/^(\d+(?:\.\d+)?)\s*(GB|TB)$/i);
              const size = marketSize?.size ?? (sizeMatch ? Number(sizeMatch[1]) : readNumber(sizeValue));
              const unit = marketSize?.unit ?? sizeMatch?.[2]?.toUpperCase() ?? String(unitValue ??
                (legacyFirstSlot ? legacyUnit : '')).trim();
              return { type, quantity, size, unit };
            }).filter(item => item.type || item.quantity || item.size || item.unit);
            const legacyStorageProvided = String(cell('Storage Provided') ?? '').trim().toLowerCase() === 'yes';
            const date = String(cell('Exam Dates') ?? cell('Exam Date') ?? '').trim();
            const scheduledCandidates = String(cell('Scheduled Candidates') ?? '').trim();
            const cameraCount = String(cell('Camera Count') ?? '').trim();
            const localVendorCost = String(cell('Local Vendor Cost') ?? cell('Local Vendor Cost (₹, Excl. Tax)') ?? '').trim();
            const minimumCost = String(cell('Minimum Cost') ?? '').trim();
            const proxyProvidedValue = String(cell('Proxy System Provided') ?? '').trim();
            const internetProvidedValue = String(cell('Internet Provided') ?? '').trim();
            const storageProvidedValue = String(cell('Storage Provided') ?? '').trim();
            const firstStorage = storageItems[0];
            return {
              clientName: String(cell('Client Name') || '').trim(),
              examName: String(cell('Exam Name') || '').trim(),
              tcCode: String(cell('TC Code') || '').trim(),
              zone: String(cell('Zone') || '').trim(),
              state: String(cell('State') || '').trim(),
              city: String(cell('City') || '').trim(),
              tcName: String(cell('TC Name') || '').trim(),
              examDate: normalizeExamDate(date) || date,
              scheduledCandidates: readNumber(cell('Scheduled Candidates')),
              scheduledCandidatesProvided: scheduledCandidates !== '',
              installationType: String(cell('Installation Type') || '').trim(),
              vendorName: String(cell('Vendor Name') || '').trim(),
              cameraCount: readNumber(cell('Camera Count')),
              cameraCountProvided: cameraCount !== '',
              proxyProvided: proxyProvidedValue.toLowerCase() === 'yes',
              proxyProvidedValue,
              internetProvided: internetProvidedValue.toLowerCase() === 'yes',
              internetProvidedValue,
              storageProvided: legacyStorageProvided || storageItems.length > 0,
              storageProvidedValue,
              storageType: firstStorage?.type || '',
              storageQuantity: firstStorage?.quantity || 0,
              storageSize: firstStorage?.size || 0,
              storageUnit: firstStorage?.unit || '',
              storageItems,
              localVendorCost: readNumber(cell('Local Vendor Cost') ?? cell('Local Vendor Cost (₹, Excl. Tax)')),
              localVendorCostProvided: localVendorCost !== '',
              minimumCost: readNumber(minimumCost),
              minimumCostProvided: minimumCost !== '',
              remarks: String(cell('Remarks') || '').trim(),
              _rowIndex: i + 2,
            };
          });
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsBinaryString(file);
  });
}

export function exportRecordsToExcel(
  installations: InstallationRecord[],
  requirements: RequirementMaster[],
  vendors: VendorMaster[],
  examDates: ExamDateDetail[]
): void {
  const rows = installations.map((inst, idx) => {
    const req = requirements.find(r => r.id === inst.requirementId);
    const vendor = vendors.find(v => v.id === inst.vendorId);
    const dates = examDates.filter(d => d.installationRecordId === inst.id);
    const uniqueDates = [...new Set(dates.map(d => d.examDate))];
    const totalCandidates = dates.reduce((s, d) => s + d.scheduledCandidates, 0);
    return {
      'S No': idx + 1,
      'Zone': req?.zone || '',
      'State': req?.state || '',
      'City': req?.city || '',
      'TC Code': req ? trimTCCode(req.tcCode) : '',
      'TC Name': req?.tcName || '',
      'Client Name': req?.clientName || '',
      'Exam Name': req?.examName || '',
      'No. Of Exam Days': uniqueDates.length,
      'No. Of Scheduled Candidates': totalCandidates,
      'Vendor Name': vendor?.vendorName || '',
      'Local Vendor Cost (Excl. Tax)': inst.localVendorCost,
      'Minimum Cost': inst.minimumCost || '',
      'Camera Count': inst.cameraCount,
      'Installation Type': inst.installationType,
      'Proxy Provided': inst.proxyProvided ? 'Yes' : 'No',
      'Internet Provided': inst.internetProvided ? 'Yes' : 'No',
      'Storage Provided': inst.storageProvided ? 'Yes' : 'No',
      'External Storage Details': (inst.storageItems?.length
        ? inst.storageItems
        : inst.storageProvided && inst.storageType
          ? [{
              type: inst.storageType,
              quantity: inst.storageQuantity || 1,
              size: inst.storageSize || 0,
              unit: inst.storageUnit || 'GB',
            }]
          : [] as StorageItem[]
      ).map(item => `${item.type}: ${item.quantity} x ${item.size} ${item.unit}`).join('; '),
    };
  });
  const headers = [
    'S No', 'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Client Name', 'Exam Name',
    'No. Of Exam Days', 'No. Of Scheduled Candidates', 'Vendor Name',
    'Local Vendor Cost (Excl. Tax)', 'Minimum Cost', 'Camera Count', 'Installation Type',
    'Proxy Provided', 'Internet Provided', 'Storage Provided', 'External Storage Details',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Records');
  XLSX.writeFile(workbook, `ion-cctv-records-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportMasterTempDataToExcel(
  installations: InstallationRecord[],
  data: Pick<AppData,
    'installations' | 'requirements' | 'vendors' | 'examDates' | 'users' |
    'approvalEvents' | 'postExamObservations'
  >
): void {
  const requirementsById = new Map(data.requirements.map(requirement => [requirement.id, requirement]));
  const vendorsById = new Map(data.vendors.map(vendor => [vendor.id, vendor]));
  const usersById = new Map(data.users.map(user => [user.id, user]));
  const rows = installations.map((installation, index) => {
    const requirement = requirementsById.get(installation.requirementId);
    const vendor = vendorsById.get(installation.vendorId);
    const dates = data.examDates
      .filter(date => date.installationRecordId === installation.id)
      .sort((left, right) => left.examDate.localeCompare(right.examDate));
    const approvalEvents = data.approvalEvents
      .filter(event => event.installationRecordId === installation.id && event.action === 'approved')
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const finalApproval = approvalEvents[approvalEvents.length - 1];
    const tcCodeKey = requirement?.tcCode.trim().toLocaleUpperCase() || '';
    const observationCount = data.postExamObservations.filter(observation => {
      const observationInstallation = data.installations.find(item => item.id === observation.installationRecordId);
      const observationRequirement = observationInstallation
        ? requirementsById.get(observationInstallation.requirementId)
        : undefined;
      return observationRequirement?.tcCode.trim().toLocaleUpperCase() === tcCodeKey;
    }).length;
    return {
      'S No': index + 1,
      'Client': requirement?.clientName || '',
      'Exam': requirement?.examName || '',
      'Zone': requirement?.zone || '',
      'State': requirement?.state || '',
      'City': requirement?.city || '',
      'TC Code': requirement ? trimTCCode(requirement.tcCode) : '',
      'TC Name': requirement?.tcName || '',
      'Exam Dates': dates.map(date => normalizeExamDate(date.examDate) || date.examDate).join(', '),
      'Scheduled Candidates': dates.reduce((total, date) => total + date.scheduledCandidates, 0),
      'Vendor': vendor?.vendorName || '',
      'Installation Type': installation.installationType,
      'Camera Count': installation.cameraCount,
      'Proxy Provided': installation.proxyProvided ? 'Yes' : 'No',
      'Internet Provided': installation.internetProvided ? 'Yes' : 'No',
      'Storage Provided': installation.storageProvided ? 'Yes' : 'No',
      'External Storage Details': (installation.storageItems?.length
        ? installation.storageItems
        : installation.storageProvided && installation.storageType
          ? [{
              type: installation.storageType,
              quantity: installation.storageQuantity || 1,
              size: installation.storageSize || 0,
              unit: installation.storageUnit || 'GB',
            }]
          : [] as StorageItem[]
      ).map(item => `${item.type}: ${item.quantity} x ${item.size} ${item.unit}`).join('; '),
      'Local Vendor Cost (Excl. Tax)': installation.localVendorCost,
      'Minimum Cost': installation.minimumCost ?? '',
      'Quote Remarks': installation.remarks || '',
      'Created By': usersById.get(installation.createdBy)?.name || installation.createdBy,
      'Updated By': usersById.get(installation.updatedBy)?.name || installation.updatedBy,
      'Approved By': finalApproval
        ? usersById.get(finalApproval.userId)?.name || finalApproval.userId
        : '',
      'Approved At': finalApproval?.createdAt || '',
      'Approval Remarks': approvalEvents.map(event => event.remarks).filter(Boolean).join(' | '),
      'Post-exam Observation Count': observationCount,
    };
  });
  const headers = [
    'S No', 'Client', 'Exam', 'Zone', 'State', 'City', 'TC Code', 'TC Name',
    'Exam Dates', 'Scheduled Candidates', 'Vendor', 'Installation Type', 'Camera Count',
    'Proxy Provided', 'Internet Provided', 'Storage Provided', 'External Storage Details',
    'Local Vendor Cost (Excl. Tax)', 'Minimum Cost', 'Quote Remarks', 'Created By',
    'Updated By', 'Approved By', 'Approved At', 'Approval Remarks',
    'Post-exam Observation Count',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master Temp. Data');
  XLSX.writeFile(workbook, `master-temp-data-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportApprovalsToExcel(
  records: InstallationRecord[],
  data: Pick<AppData, 'requirements' | 'vendors' | 'quoteRevisions' | 'approvalEvents' | 'users'>,
  viewLabel: string
): void {
  const requirementsById = new Map(data.requirements.map(requirement => [requirement.id, requirement]));
  const vendorsById = new Map(data.vendors.map(vendor => [vendor.id, vendor]));
  const usersById = new Map(data.users.map(user => [user.id, user]));
  const revisionsByRecord = new Map<string, QuoteRevision[]>();
  data.quoteRevisions.forEach(revision => {
    const revisions = revisionsByRecord.get(revision.installationRecordId) || [];
    revisions.push(revision);
    revisionsByRecord.set(revision.installationRecordId, revisions);
  });
  const eventsByRecord = new Map<string, ApprovalEvent[]>();
  data.approvalEvents.forEach(event => {
    const events = eventsByRecord.get(event.installationRecordId) || [];
    events.push(event);
    eventsByRecord.set(event.installationRecordId, events);
  });

  const rows = records.flatMap(record => {
    const requirement = requirementsById.get(record.requirementId);
    if (!requirement) return [];
    const recordEvents = [...(eventsByRecord.get(record.id) || [])]
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const recordRevisions = [...(revisionsByRecord.get(record.id) || [])]
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const lastEvent = recordEvents[recordEvents.length - 1];
    const latestRevision = recordRevisions[recordRevisions.length - 1];
    return [{
      'Client Name': requirement.clientName,
      'Exam Name': requirement.examName,
      'Zone': requirement.zone,
      'State': requirement.state,
      'City': requirement.city,
      'TC Code': trimTCCode(requirement.tcCode),
      'TC Name': requirement.tcName,
      'Vendor Name': vendorsById.get(record.vendorId)?.vendorName || 'Vendor unavailable',
      'Quote': record.localVendorCost,
      'Candidates': latestRevision?.totalCandidates ?? '',
      'Approval List': viewLabel,
      'Approval Status': record.approvalStatus || 'pending',
      'Approval Stage': record.approvalStage || lastEvent?.stage || 'surveillance_head',
      'Last Decision': lastEvent?.action || '',
      'Last Approver': lastEvent ? usersById.get(lastEvent.userId)?.name || 'Former user' : '',
      'Decision Date': lastEvent?.createdAt || '',
      'Remarks': lastEvent?.remarks || '',
    }];
  });
  const headers = [
    'Client Name', 'Exam Name', 'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Vendor Name',
    'Quote', 'Candidates', 'Approval List', 'Approval Status', 'Approval Stage', 'Last Decision',
    'Last Approver', 'Decision Date', 'Remarks',
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A2', skipHeader: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Approvals');
  XLSX.writeFile(workbook, `ion-cctv-approvals-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
