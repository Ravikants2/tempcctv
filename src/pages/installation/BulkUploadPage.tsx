import React, { useRef, useState } from 'react';
import { SortableTable } from '../../components/ui/SortableTable';
import { useNavigate } from 'react-router-dom';
import { formatExamDate, normalizeExamDate } from '../../utils/dates';
import { sameVendorName, sameZone } from '../../utils/vendorCode';
import { v4 as uuidv4 } from 'uuid';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Alert, Badge } from '../../components/ui/index';
import { Select } from '../../components/ui/FormFields';
import { downloadInstallationTemplate, parseBulkInstallationFile, type BulkInstallationRow } from '../../utils/excel';
import type { InstallationRecord, QuoteRevision } from '../../types';
import { Download, Upload, ArrowLeft } from 'lucide-react';
import * as XLSX from 'xlsx';
import { STORAGE_SIZE_OPTIONS } from '../../utils/storageOptions';
import { getRequirementExamSchedule } from '../../utils/calculations';
import { FilterDrawer, type ActiveFilter } from '../../components/ui/FilterDrawer';

type RowStatus = 'NEW' | 'UPDATE' | 'ERROR';

interface ValidatedRow extends BulkInstallationRow {
  status: RowStatus;
  errors: string[];
  requirementId?: string;
  resolvedVendorId?: string;
  totalCandidates: number;
}

export default function BulkUploadPage() {
  const { data, updateData, addAuditLog, currentUser } = useAuth();
  const requiredFields = new Set(data.recordMandatoryFields ?? ['vendorName', 'localVendorCost']);
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ValidatedRow[] | null>(null);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [filterClient, setFilterClient] = useState('');
  const [filterExam, setFilterExam] = useState('');
  const scopedRequirements = data.requirements.filter(requirement =>
    currentUser?.role !== 'zonal_user' || requirement.zone === currentUser.zone
  );
  const normalizeRequirementValue = (value: string | undefined) =>
    (value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const getRequirementKey = (requirement: typeof scopedRequirements[number]) => {
    const identity = [
      normalizeRequirementValue(requirement.clientName),
      normalizeRequirementValue(requirement.examName),
      normalizeRequirementValue(requirement.tcCode),
    ];
    if (!identity[2]) {
      identity.push(
        normalizeRequirementValue(requirement.tcName),
        normalizeRequirementValue(requirement.zone),
        normalizeRequirementValue(requirement.state),
        normalizeRequirementValue(requirement.city)
      );
    }
    return identity.join('\u0000');
  };
  const findRequirement = (row: BulkInstallationRow) => {
    const projectRequirements = scopedRequirements.filter(requirement =>
      normalizeRequirementValue(requirement.clientName) === normalizeRequirementValue(row.clientName) &&
      normalizeRequirementValue(requirement.examName) === normalizeRequirementValue(row.examName)
    );
    if (row.tcCode.trim()) {
      return projectRequirements.find(requirement =>
        normalizeRequirementValue(requirement.tcCode) === normalizeRequirementValue(row.tcCode)
      );
    }

    const venueRequirements = projectRequirements.filter(requirement =>
      (!row.tcName?.trim() || normalizeRequirementValue(requirement.tcName) === normalizeRequirementValue(row.tcName)) &&
      (!row.zone?.trim() || normalizeRequirementValue(requirement.zone) === normalizeRequirementValue(row.zone)) &&
      (!row.state?.trim() || normalizeRequirementValue(requirement.state) === normalizeRequirementValue(row.state)) &&
      (!row.city?.trim() || normalizeRequirementValue(requirement.city) === normalizeRequirementValue(row.city))
    );
    const uniqueRequirements = new Map(venueRequirements.map(requirement => [
      getRequirementKey(requirement),
      requirement,
    ]));
    return uniqueRequirements.size === 1 ? [...uniqueRequirements.values()][0] : undefined;
  };
  const getTCKey = (row: BulkInstallationRow) => {
    const requirement = findRequirement(row);
    if (requirement) return `requirement:${getRequirementKey(requirement)}`;
    const identity = [
      row.clientName,
      row.examName,
      row.tcCode,
      row.tcName || '',
      row.zone || '',
      row.state || '',
      row.city || '',
    ].map(normalizeRequirementValue);
    return identity.slice(2).some(Boolean)
      ? `source:${identity.join('\u0000')}`
      : `row:${row._rowIndex}`;
  };
  const clients = [...new Set(scopedRequirements.map(requirement => requirement.clientName))].sort();
  const exams = [...new Set(scopedRequirements
    .filter(requirement => !filterClient || requirement.clientName === filterClient)
    .map(requirement => requirement.examName))].sort();
  const templateRequirements = scopedRequirements.filter(requirement =>
    (!filterClient || requirement.clientName === filterClient) &&
    (!filterExam || requirement.examName === filterExam)
  );
  const templateTCCount = new Set(templateRequirements.map(requirement =>
    [requirement.clientName, requirement.examName, requirement.tcCode]
      .map(value => value.trim().toLocaleLowerCase()).join('\u0000')
  )).size;
  const activeFilters: ActiveFilter[] = [
    ...(filterClient ? [{ id: 'templateClient', label: 'Template client', value: filterClient, onRemove: () => {
      setFilterClient('');
      setFilterExam('');
    } }] : []),
    ...(filterExam ? [{ id: 'templateExam', label: 'Template exam', value: filterExam, onRemove: () => setFilterExam('') }] : []),
  ];
  const scopedVendors = data.vendors.filter(vendor =>
    currentUser?.role !== 'zonal_user' || vendor.zone === currentUser.zone
  );
  const scopedRequirementIds = new Set(templateRequirements.map(requirement => requirement.id));
  const installationRequirementIds = new Map(data.installations.map(installation => [
    installation.id,
    installation.requirementId,
  ]));
  const templateExamDates = data.examDates.flatMap(date => {
    const requirementId = installationRequirementIds.get(date.installationRecordId);
    return requirementId && scopedRequirementIds.has(requirementId)
      ? [{ requirementId, examDate: date.examDate, scheduledCandidates: date.scheduledCandidates }]
      : [];
  });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseBulkInstallationFile(file);
      const costsByTC = new Map<string, { cost?: number; error?: string }>();
      const sourceRowsByTC = new Map<string, BulkInstallationRow[]>();
      parsed.forEach(row => {
        const key = getTCKey(row);
        const group = sourceRowsByTC.get(key) || [];
        group.push(row);
        sourceRowsByTC.set(key, group);
      });
      sourceRowsByTC.forEach((group, key) => {
        const costs = group.filter(row => row.localVendorCostProvided).map(row => row.localVendorCost);
        const uniqueCosts = [...new Set(costs)];
        costsByTC.set(key, uniqueCosts.length === 1
          ? { cost: uniqueCosts[0] }
          : uniqueCosts.length === 0 && !requiredFields.has('localVendorCost')
            ? {}
            : { error: uniqueCosts.length === 0
                ? 'Enter the Local Vendor Cost once for this TC code'
                : 'Use one consistent Local Vendor Cost for this TC code' });
      });
      const expandedRows = parsed.flatMap(sourceRow => {
        const req = findRequirement(sourceRow);
        if (normalizeExamDate(sourceRow.examDate) || !req) return [sourceRow];

        const schedule = getRequirementExamSchedule(
          req.id,
          data.requirements,
          data.installations,
          data.examDates
        );
        if (schedule.length === 0) return [sourceRow];
        return schedule.map(date => ({
          ...sourceRow,
          examDate: date.examDate,
          scheduledCandidates: date.scheduledCandidates,
          scheduledCandidatesProvided: true,
        }));
      });
      const rowsByTC = new Map<string, BulkInstallationRow[]>();
      expandedRows.forEach(row => {
        const key = getTCKey(row);
        const group = rowsByTC.get(key) || [];
        group.push(row);
        rowsByTC.set(key, group);
      });
      const validated: ValidatedRow[] = expandedRows.map(sourceRow => {
        const row = { ...sourceRow };
        const rowKey = getTCKey(row);
        const cost = costsByTC.get(rowKey);
        if (cost?.cost !== undefined) {
          row.localVendorCost = cost.cost;
          row.localVendorCostProvided = true;
        }
        const errors: string[] = [];
        if (cost?.error) errors.push(cost.error);
        const req = findRequirement(row);
        const relatedRequirementIds = new Set(scopedRequirements
          .filter(requirement => req && getRequirementKey(requirement) === getRequirementKey(req))
          .map(requirement => requirement.id));
        const existing = req
          ? data.installations.find(installation => relatedRequirementIds.has(installation.requirementId))
          : undefined;
        if (!req) errors.push('Requirement not found; check Client, Exam, and TC Code or TC Name/venue details');
        const normalizedDate = normalizeExamDate(row.examDate);
        if (row.examDate && !normalizedDate) errors.push('Invalid exam date');
        else if (!row.examDate && requiredFields.has('examDate')) errors.push('Exam date is required');
        if (normalizedDate) row.examDate = normalizedDate;
        if (!row.scheduledCandidatesProvided && requiredFields.has('scheduledCandidates')) {
          errors.push('Candidate count is required');
        } else if (row.scheduledCandidatesProvided &&
          (!Number.isInteger(row.scheduledCandidates) || row.scheduledCandidates < 0)) {
          errors.push('Candidate count must be filled with a non-negative whole number');
        }
        if (!row.installationType && requiredFields.has('installationType')) {
          errors.push('Installation type is required');
        } else if (row.installationType && !['Full Vendor', 'Partial Vendor'].includes(row.installationType)) {
          errors.push('Invalid installation type');
        }
        const vendor = req ? data.vendors.find(v => sameZone(v.zone, req.zone) && sameVendorName(v.vendorName, row.vendorName)) : undefined;
        if (!row.vendorName && requiredFields.has('vendorName')) errors.push('Vendor Name is required');
        else if (req && row.vendorName && !vendor) errors.push(`Vendor "${row.vendorName}" not approved for zone ${req.zone}`);
        if ((row.localVendorCostProvided || requiredFields.has('localVendorCost')) &&
          (!Number.isFinite(row.localVendorCost) || row.localVendorCost < 0)) {
          errors.push('Local vendor cost must be filled with a non-negative amount');
        }
        if (!row.localVendorCostProvided && requiredFields.has('localVendorCost') && !cost?.error) {
          errors.push('Local Vendor Cost is required');
        }
        if (!row.cameraCountProvided && requiredFields.has('cameraCount')) {
          errors.push('Camera count is required');
        } else if (row.cameraCountProvided && (!Number.isFinite(row.cameraCount) || row.cameraCount < 0)) {
          errors.push('Camera count must be non-negative');
        }
        if (!row.minimumCostProvided && requiredFields.has('minimumCost')) errors.push('Minimum cost is required');
        else if (row.minimumCostProvided && (!Number.isFinite(row.minimumCost) || row.minimumCost < 0)) {
          errors.push('Minimum cost must be a non-negative amount');
        }
        if (!row.proxyProvidedValue && requiredFields.has('proxyProvided')) errors.push('Proxy System Provided is required');
        else if (row.proxyProvidedValue && !['yes', 'no'].includes(row.proxyProvidedValue.toLowerCase())) {
          errors.push('Proxy System Provided must be Yes or No');
        }
        if (!row.internetProvidedValue && requiredFields.has('internetProvided')) errors.push('Internet Provided is required');
        else if (row.internetProvidedValue && !['yes', 'no'].includes(row.internetProvidedValue.toLowerCase())) {
          errors.push('Internet Provided must be Yes or No');
        }
        if (row.storageProvidedValue && !['yes', 'no'].includes(row.storageProvidedValue.toLowerCase())) {
          errors.push('Storage Provided must be Yes or No');
        }
        if (!row.storageProvidedValue && !row.storageProvided && requiredFields.has('storageProvided')) {
          errors.push('Storage Provided is required');
        }
        row.storageItems.forEach((item, index) => {
          if (!['Pen Drive', 'External HDD'].includes(item.type)) errors.push(`Invalid storage ${index + 1} type`);
          if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10) {
            errors.push(`Storage ${index + 1} quantity must be between 1 and 10`);
          }
          if (!STORAGE_SIZE_OPTIONS.some(option => option.size === item.size && option.unit === item.unit)) {
            errors.push(`Storage ${index + 1} size must be from 32 GB to 8 TB`);
          }
        });
        if (row.storageItems.length > 2) errors.push('No more than two storage entries are allowed');
        if (row.storageProvided && row.storageItems.length === 0) {
          errors.push('Add at least one external storage entry or set Storage Provided to No');
        }

        const candidatesByDate = new Map<string, number>();
        if (existing) {
          data.examDates
            .filter(date => date.installationRecordId === existing.id)
            .forEach(date => candidatesByDate.set(
              normalizeExamDate(date.examDate) || date.examDate,
              date.scheduledCandidates
            ));
        }
        (rowsByTC.get(rowKey) || []).forEach(item => {
          const examDate = normalizeExamDate(item.examDate);
          if (examDate) candidatesByDate.set(examDate, item.scheduledCandidates);
        });
        const totalCandidates = [...candidatesByDate.values()]
          .reduce((total, candidates) => total + candidates, 0);
        if (existing && existing.approvalStatus !== 'returned') {
          errors.push('This quotation is already submitted or approved; it cannot be changed unless sent back');
        }
        return {
          ...row,
          status: errors.length > 0 ? 'ERROR' : existing ? 'UPDATE' : 'NEW',
          errors,
          requirementId: existing?.requirementId || req?.id,
          resolvedVendorId: vendor?.id,
          totalCandidates,
        };
      });
      setRows(validated);
    } catch {
      setAlert({ type: 'error', msg: 'Failed to parse file.' });
    }
    e.target.value = '';
  };

  const handleImport = () => {
    if (!rows) return;
    setImporting(true);
    const valid = rows.filter(r => r.status !== 'ERROR');

    // Group by requirementId
    const grouped = new Map<string, ValidatedRow[]>();
    valid.forEach(row => {
      const key = row.requirementId!;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(row);
    });

    updateData(prev => {
      let installations = [...prev.installations];
      let examDates = [...prev.examDates];
      const quoteRevisions = [...prev.quoteRevisions];

      grouped.forEach((groupRows, reqId) => {
        const firstRow = groupRows[0];
        const existing = installations.find(i => i.requirementId === reqId);
        const recordId = existing?.id || uuidv4();
        const now = new Date().toISOString();

        const record: InstallationRecord = {
          id: recordId,
          requirementId: reqId,
          installationType: (firstRow.installationType || 'Full Vendor') as InstallationRecord['installationType'],
          vendorId: firstRow.resolvedVendorId || '',
          cameraCount: firstRow.cameraCount,
          proxyProvided: firstRow.proxyProvided,
          internetProvided: firstRow.internetProvided,
          storageProvided: firstRow.storageProvided,
          storageType: firstRow.storageItems[0]?.type as InstallationRecord['storageType'],
          storageQuantity: firstRow.storageItems[0]?.quantity,
          storageSize: firstRow.storageItems[0]?.size,
          storageUnit: firstRow.storageItems[0]?.unit as InstallationRecord['storageUnit'],
          storageItems: firstRow.storageItems.map(item => ({
            type: item.type as NonNullable<InstallationRecord['storageType']>,
            quantity: item.quantity,
            size: item.size,
            unit: item.unit as NonNullable<InstallationRecord['storageUnit']>,
          })),
          localVendorCost: firstRow.localVendorCost,
          minimumCost: firstRow.minimumCost || undefined,
          remarks: [...new Set(groupRows.map(row => row.remarks.trim()).filter(Boolean))].join('; ') || undefined,
          createdBy: existing?.createdBy || currentUser!.id,
          createdAt: existing?.createdAt || now,
          updatedBy: currentUser!.id,
          updatedAt: now,
          approvalStatus: 'pending',
          approvalStage: existing?.approvalStage || 'surveillance_head',
        };

        if (existing) {
          if (!quoteRevisions.some(revision => revision.installationRecordId === recordId)) {
            const previousDates = examDates
              .filter(date => date.installationRecordId === recordId)
              .map(date => ({ examDate: date.examDate, scheduledCandidates: date.scheduledCandidates }));
            const legacyRevision: QuoteRevision = {
              id: uuidv4(),
              installationRecordId: recordId,
              createdAt: existing.updatedAt,
              createdBy: existing.updatedBy,
              remarks: existing.remarks,
              vendorId: existing.vendorId,
              localVendorCost: existing.localVendorCost,
              minimumCost: existing.minimumCost,
              quotationFileId: existing.quotationFileId,
              installationType: existing.installationType,
              cameraCount: existing.cameraCount,
              totalCandidates: previousDates.reduce((total, date) => total + date.scheduledCandidates, 0),
              examDates: previousDates,
            };
            quoteRevisions.push(legacyRevision);
          }
          installations = installations.map(i => i.id === recordId ? record : i);
        } else {
          installations.push(record);
        }

        // Merge exam dates
        const existingDates = examDates.filter(d => d.installationRecordId === recordId);
        const otherDates = examDates.filter(d => d.installationRecordId !== recordId);
        const mergedDates = [...existingDates];

        groupRows.forEach(row => {
          if (!row.examDate) return;
          const existing = mergedDates.find(d => d.examDate === row.examDate);
          if (existing) {
            existing.scheduledCandidates = row.scheduledCandidates;
          } else {
            mergedDates.push({ id: uuidv4(), installationRecordId: recordId, examDate: row.examDate, scheduledCandidates: row.scheduledCandidates });
          }
        });

        examDates = [...otherDates, ...mergedDates];
        quoteRevisions.push({
          id: uuidv4(),
          installationRecordId: recordId,
          createdAt: now,
          createdBy: currentUser!.id,
          remarks: record.remarks,
          vendorId: record.vendorId,
          localVendorCost: record.localVendorCost,
          minimumCost: record.minimumCost,
          quotationFileId: record.quotationFileId,
          installationType: record.installationType,
          cameraCount: record.cameraCount,
          totalCandidates: mergedDates.reduce((total, date) => total + date.scheduledCandidates, 0),
          examDates: mergedDates.map(date => ({
            examDate: date.examDate,
            scheduledCandidates: date.scheduledCandidates,
          })),
        });
        addAuditLog(existing ? 'UPDATE' : 'CREATE', 'InstallationRecord', recordId, existing, record);
      });

      return { ...prev, installations, examDates, quoteRevisions };
    });

    addAuditLog('IMPORT', 'BulkInstallation', 'bulk', undefined, { count: valid.length });
    setAlert({ type: 'success', msg: `Imported ${valid.length} rows across ${grouped.size} records.` });
    setRows(null);
    setImporting(false);
  };

  const downloadErrorReport = () => {
    if (!rows) return;
    const errors = rows.filter(r => r.status === 'ERROR').map(r => ({
      'Row': r._rowIndex,
      'Client Name': r.clientName,
      'Exam Name': r.examName,
      'TC Code': r.tcCode,
      'Errors': r.errors.join('; '),
    }));
    const ws = XLSX.utils.json_to_sheet(errors);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Errors');
    XLSX.writeFile(wb, 'bulk-import-errors.xlsx');
  };

  const newCount = rows?.filter(r => r.status === 'NEW').length || 0;
  const updateCount = rows?.filter(r => r.status === 'UPDATE').length || 0;
  const errorCount = rows?.filter(r => r.status === 'ERROR').length || 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/records')}>
            <ArrowLeft size={14} /> Back
          </Button>
          <h1 className="text-xl font-bold text-gray-900">Bulk Installation Upload</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm"
            onClick={() => downloadInstallationTemplate(templateRequirements, scopedVendors, templateExamDates)}>
            <Download size={14} /> Template ({templateTCCount})
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}><Upload size={14} /> Upload File</Button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={handleFile} />
        </div>
      </div>
      <p className="mb-4 text-xs text-slate-500">
        Enter the total quotation cost once per TC code; it will be applied to all its exam-date rows. Per-candidate cost is calculated from the total candidate count. Submitted quotations move to approval and can only be edited if sent back.
      </p>

      <div className="mb-4">
        <FilterDrawer activeFilters={activeFilters} onClearAll={() => { setFilterClient(''); setFilterExam(''); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Template client" value={filterClient}
              onChange={event => { setFilterClient(event.target.value); setFilterExam(''); }}
              options={clients.map(client => ({ value: client, label: client }))} placeholder="All clients" className="w-full" />
            <Select label="Template exam" value={filterExam}
              onChange={event => setFilterExam(event.target.value)}
              options={exams.map(exam => ({ value: exam, label: exam }))} placeholder="All exams" className="w-full" />
          </div>
        </FilterDrawer>
      </div>

      {alert && <div className="mb-4"><Alert type={alert.type} onClose={() => setAlert(null)}>{alert.msg}</Alert></div>}

      {rows && (
        <div className="bg-white border rounded-xl p-4 shadow-sm">
          <div className="flex flex-wrap gap-4 text-sm mb-4">
            <span>Total Rows: <strong>{rows.length}</strong></span>
            <span className="text-green-700">New: <strong>{newCount}</strong></span>
            <span className="text-blue-700">Update: <strong>{updateCount}</strong></span>
            <span className="text-red-700">Errors: <strong>{errorCount}</strong></span>
          </div>

          <div className="overflow-x-auto max-h-96 mb-4">
            <SortableTable className="w-full text-xs">
              <thead><tr className="bg-gray-50 sticky top-0">
                {['Row','Status','Client','Exam','TC Code','Date','Candidates','Vendor','Total cost','Cost / candidate','Errors'].map(h => (
                  <th key={h} className="px-2 py-2 text-left font-semibold text-gray-600">{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-2 py-1">{r._rowIndex}</td>
                    <td className="px-2 py-1"><Badge variant={r.status === 'NEW' ? 'success' : r.status === 'UPDATE' ? 'info' : 'error'}>{r.status}</Badge></td>
                    <td className="px-2 py-1">{r.clientName}</td>
                    <td className="px-2 py-1">{r.examName}</td>
                    <td className="px-2 py-1">{r.tcCode}</td>
                    <td className="px-2 py-1">{formatExamDate(r.examDate)}</td>
                    <td className="px-2 py-1">{r.scheduledCandidates}</td>
                    <td className="px-2 py-1">{r.vendorName}</td>
                    <td className="px-2 py-1">
                      ₹{r.localVendorCost.toLocaleString('en-IN')}
                    </td>
                    <td className="px-2 py-1">
                      {r.totalCandidates > 0
                        ? `₹${(r.localVendorCost / r.totalCandidates).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : '—'}
                    </td>
                    <td className="px-2 py-1 text-red-600">{r.errors.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </SortableTable>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleImport} disabled={importing || (newCount + updateCount === 0)}>
              {importing ? 'Importing…' : `Import ${newCount + updateCount} Valid Rows`}
            </Button>
            {errorCount > 0 && (
              <Button variant="outline" size="sm" onClick={downloadErrorReport}><Download size={14} /> Error Report</Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setRows(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {!rows && (
        <div className="bg-white border-2 border-dashed border-gray-300 rounded-xl p-12 text-center">
          <Upload size={32} className="mx-auto text-gray-400 mb-3" />
          <p className="text-gray-500 text-sm">Upload an XLSX file using the template above</p>
          <p className="text-gray-400 text-xs mt-1">Rows will be validated and previewed before import</p>
        </div>
      )}
    </div>
  );
}
