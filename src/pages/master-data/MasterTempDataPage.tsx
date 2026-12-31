import { useMemo, useState } from 'react';
import { ChevronDown, Download, Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Alert, Modal } from '../../components/ui';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormFields';
import { TablePagination } from '../../components/ui/TablePagination';
import { SortableTable } from '../../components/ui/SortableTable';
import { PostExamObservationHistory } from '../../components/observations/PostExamObservationHistory';
import { exportMasterTempDataToExcel } from '../../utils/excel';
import { getInstallationStats } from '../../utils/calculations';
import { daysUntilExam, formatExamDate, normalizeExamDate } from '../../utils/dates';
import { groupPostExamObservationsByTcCode, tcCodeKey } from '../../utils/postExamObservations';
import type { InstallationRecord } from '../../types';
import { FilterDrawer, type ActiveFilter } from '../../components/ui/FilterDrawer';

const PAGE_SIZE = 10;

function storageLabel(record: InstallationRecord) {
  if (!record.storageProvided) return 'No';
  if (record.storageItems?.length) {
    return record.storageItems
      .map(item => `${item.quantity} x ${item.size}${item.unit} ${item.type}`)
      .join(', ');
  }
  if (record.storageType) {
    return `${record.storageQuantity || 1} x ${record.storageSize || 0}${record.storageUnit || ''} ${record.storageType}`;
  }
  return 'Yes';
}

export default function MasterTempDataPage() {
  const { data, currentUser } = useAuth();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterClient, setFilterClient] = useState('');
  const [filterExam, setFilterExam] = useState('');
  const [filterZone, setFilterZone] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterTcCode, setFilterTcCode] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState('');
  const [page, setPage] = useState(1);

  const approvedRecords = useMemo(() => data.installations
    .filter(record => record.approvalStatus === 'approved')
    .map(record => {
      const requirement = data.requirements.find(item => item.id === record.requirementId);
      const vendor = data.vendors.find(item => item.id === record.vendorId);
      const approvalEvents = data.approvalEvents
        .filter(event => event.installationRecordId === record.id && event.action === 'approved')
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      return {
        record,
        requirement,
        vendor,
        approvalEvents,
        finalApproval: approvalEvents[0],
      };
    })
    .filter(({ requirement }) => currentUser?.role !== 'zonal_user' || requirement?.zone === currentUser.zone)
    .sort((left, right) =>
      (left.requirement?.tcCode || '').localeCompare(right.requirement?.tcCode || '') ||
      (left.requirement?.examName || '').localeCompare(right.requirement?.examName || '')
    ), [data, currentUser]);

  const clients = [...new Set(approvedRecords.flatMap(item => item.requirement?.clientName || []))].sort();
  const exams = [...new Set(approvedRecords
    .filter(item => !filterClient || item.requirement?.clientName === filterClient)
    .flatMap(item => item.requirement?.examName || []))].sort();
  const zones = [...new Set(approvedRecords.flatMap(item => item.requirement?.zone || []))].sort();
  const states = [...new Set(approvedRecords
    .filter(item => !filterZone || item.requirement?.zone === filterZone)
    .flatMap(item => item.requirement?.state || []))].sort();
  const cities = [...new Set(approvedRecords
    .filter(item =>
      (!filterZone || item.requirement?.zone === filterZone) &&
      (!filterState || item.requirement?.state === filterState))
    .flatMap(item => item.requirement?.city || []))].sort();

  const filtered = approvedRecords.filter(({ record, requirement }) => {
    if (!requirement) return false;
    if (filterClient && requirement.clientName !== filterClient) return false;
    if (filterExam && requirement.examName !== filterExam) return false;
    if (filterZone && requirement.zone !== filterZone) return false;
    if (filterState && requirement.state !== filterState) return false;
    if (filterCity && requirement.city !== filterCity) return false;
    if (filterTcCode && requirement.tcCode.replace(/\D/g, '').includes(filterTcCode) === false) return false;
    if (startDate || endDate) {
      const dates = data.examDates
        .filter(date => date.installationRecordId === record.id)
        .map(date => normalizeExamDate(date.examDate) || date.examDate);
      if (dates.length === 0) return false;
      if (startDate && !dates.some(date => date >= startDate)) return false;
      if (endDate && !dates.some(date => date <= endDate)) return false;
    }
    return true;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selected = approvedRecords.find(item => item.record.id === selectedRecordId);
  const observationEntriesByTcCode = useMemo(() => groupPostExamObservationsByTcCode(
    data.postExamObservations,
    data.installations,
    data.requirements,
    data.vendors
  ), [data]);

  const openQuotation = (quotationFileId?: string) => {
    if (!quotationFileId) return;
    const quotation = data.quotations.find(item => item.id === quotationFileId);
    if (!quotation) return;
    const win = window.open();
    if (win) win.document.write(`<iframe src="${quotation.dataUrl}" width="100%" height="100%" style="border:none"></iframe>`);
  };

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setFilterClient('');
    setFilterExam('');
    setFilterZone('');
    setFilterState('');
    setFilterCity('');
    setFilterTcCode('');
    setPage(1);
  };

  const activeFilters: ActiveFilter[] = [
    ...(startDate ? [{ id: 'startDate', label: 'Start date', value: formatExamDate(startDate), onRemove: () => { setStartDate(''); setPage(1); } }] : []),
    ...(endDate ? [{ id: 'endDate', label: 'End date', value: formatExamDate(endDate), onRemove: () => { setEndDate(''); setPage(1); } }] : []),
    ...(filterClient ? [{ id: 'client', label: 'Client', value: filterClient, onRemove: () => { setFilterClient(''); setFilterExam(''); setPage(1); } }] : []),
    ...(filterExam ? [{ id: 'exam', label: 'Exam', value: filterExam, onRemove: () => { setFilterExam(''); setPage(1); } }] : []),
    ...(filterZone ? [{ id: 'zone', label: 'Zone', value: filterZone, onRemove: () => { setFilterZone(''); setFilterState(''); setFilterCity(''); setPage(1); } }] : []),
    ...(filterState ? [{ id: 'state', label: 'State', value: filterState, onRemove: () => { setFilterState(''); setFilterCity(''); setPage(1); } }] : []),
    ...(filterCity ? [{ id: 'city', label: 'City', value: filterCity, onRemove: () => { setFilterCity(''); setPage(1); } }] : []),
    ...(filterTcCode ? [{ id: 'tcCode', label: 'TC Code', value: filterTcCode, onRemove: () => { setFilterTcCode(''); setPage(1); } }] : []),
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Approved records</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Master Temp. Data</h1>
          <p className="mt-1 text-sm text-slate-500">
            Approved TC details submitted by all users. Open a venue to view its complete data.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() =>
          exportMasterTempDataToExcel(filtered.map(item => item.record), data)
        }>
          <Download size={14} /> Excel ({filtered.length})
        </Button>
      </div>

      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <FilterDrawer activeFilters={activeFilters} onClearAll={clearFilters}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input type="date" label="Start date" value={startDate}
              onChange={event => { setStartDate(event.target.value); setPage(1); }} className="w-full" />
            <Input type="date" label="End date" value={endDate}
              onChange={event => { setEndDate(event.target.value); setPage(1); }} className="w-full" />
            <Select label="Client" value={filterClient}
              onChange={event => { setFilterClient(event.target.value); setFilterExam(''); setPage(1); }}
              options={clients.map(value => ({ value, label: value }))} placeholder="All clients" className="w-full" />
            <Select label="Exam" value={filterExam}
              onChange={event => { setFilterExam(event.target.value); setPage(1); }}
              options={exams.map(value => ({ value, label: value }))} placeholder="All exams" className="w-full" />
            <Select label="Zone" value={filterZone}
              onChange={event => { setFilterZone(event.target.value); setFilterState(''); setFilterCity(''); setPage(1); }}
              options={zones.map(value => ({ value, label: value }))} placeholder="All zones" className="w-full" />
            <Select label="State" value={filterState}
              onChange={event => { setFilterState(event.target.value); setFilterCity(''); setPage(1); }}
              options={states.map(value => ({ value, label: value }))} placeholder="All states" className="w-full" />
            <Select label="City" value={filterCity}
              onChange={event => { setFilterCity(event.target.value); setPage(1); }}
              options={cities.map(value => ({ value, label: value }))} placeholder="All cities" className="w-full" />
            <Input label="TC Code" value={filterTcCode}
              onChange={event => { setFilterTcCode(event.target.value.replace(/\D/g, '')); setPage(1); }}
              inputMode="numeric" pattern="[0-9]*" placeholder="Numbers only" className="w-full" />
          </div>
        </FilterDrawer>
        <p className="text-xs font-semibold text-slate-500">{filtered.length} results</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <SortableTable className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {['S No', 'Client', 'Exam', 'Zone', 'State', 'City', 'TC Code', 'TC Name', 'Exam dates'].map(header =>
                  <th key={header} className="whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {header}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">No approved master data found.</td></tr>
              ) : pageRows.map(({ record, requirement }, index) => {
                const examDays = getInstallationStats(record, data.examDates).examDays;
                return (
                  <tr key={record.id} className="border-t border-slate-100 hover:bg-blue-50/40">
                    <td className="px-3 py-3 text-gray-500">{(currentPage - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-3 py-3">{requirement?.clientName || '—'}</td>
                    <td className="px-3 py-3">{requirement?.examName || '—'}</td>
                    <td className="px-3 py-3">{requirement?.zone || '—'}</td>
                    <td className="px-3 py-3">{requirement?.state || '—'}</td>
                    <td className="px-3 py-3">{requirement?.city || '—'}</td>
                    <td className="px-3 py-3 font-mono text-xs">{requirement?.tcCode || '—'}</td>
                    <td className="px-3 py-3">{requirement?.tcName || '—'}</td>
                    <td className="px-3 py-3">
                      <button type="button" onClick={() => setSelectedRecordId(record.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                        aria-label={`View ${examDays} exam date${examDays === 1 ? '' : 's'} for TC ${requirement?.tcCode || ''}`}>
                        {examDays} day{examDays === 1 ? '' : 's'} <ChevronDown size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </SortableTable>
        </div>
        <TablePagination page={currentPage} pageSize={PAGE_SIZE} totalItems={filtered.length} onPageChange={setPage} />
      </div>

      {selected && (() => {
        const { record, requirement, vendor, approvalEvents, finalApproval } = selected;
        const examDates = data.examDates
          .filter(date => date.installationRecordId === record.id)
          .sort((left, right) => left.examDate.localeCompare(right.examDate));
        const totalCandidates = examDates.reduce((total, date) => total + date.scheduledCandidates, 0);
        const createdBy = data.users.find(user => user.id === record.createdBy);
        const updatedBy = data.users.find(user => user.id === record.updatedBy);
        const approver = finalApproval ? data.users.find(user => user.id === finalApproval.userId) : undefined;
        const alertDays = data.approvalAlertCriteria?.approvalDaysBeforeExam ??
          data.approvalAlertCriteria?.daysBeforeExam ?? 7;
        const upcomingDateDays = examDates
          .map(date => daysUntilExam(date.examDate))
          .filter((days): days is number => days !== null);
        const activeAlert = upcomingDateDays.some(days => days >= 0 && days <= alertDays);
        const observations = observationEntriesByTcCode.get(tcCodeKey(requirement?.tcCode || '')) || [];

        return (
          <Modal open={Boolean(selected)} onClose={() => setSelectedRecordId('')}
            title={`Master Temp. Data · TC ${requirement?.tcCode || ''}`} size="2xl">
            <div className="max-h-[78vh] space-y-5 overflow-y-auto pr-1">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Client', requirement?.clientName],
                  ['Exam', requirement?.examName],
                  ['Zone', requirement?.zone],
                  ['TC Code', requirement?.tcCode],
                  ['State', requirement?.state],
                  ['City', requirement?.city],
                  ['TC Name', requirement?.tcName],
                  ['Vendor', vendor?.vendorName],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                    <p className="mt-1 text-sm font-medium text-slate-900">{value || '—'}</p>
                  </div>
                ))}
              </div>

              <section>
                <h3 className="mb-2 font-semibold text-slate-900">Exam dates and candidates</h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Exam date</th><th className="px-3 py-2 text-right">Scheduled candidates</th></tr>
                    </thead>
                    <tbody>
                      {examDates.length ? examDates.map(date =>
                        <tr key={date.id} className="border-t border-slate-100">
                          <td className="px-3 py-2">{formatExamDate(date.examDate)}</td>
                          <td className="px-3 py-2 text-right">{date.scheduledCandidates.toLocaleString('en-IN')}</td>
                        </tr>
                      ) : <tr><td colSpan={2} className="px-3 py-3 text-slate-500">No exam dates recorded.</td></tr>}
                    </tbody>
                    {examDates.length > 0 && (
                      <tfoot><tr className="border-t bg-slate-50 font-semibold">
                        <td className="px-3 py-2">Total</td>
                        <td className="px-3 py-2 text-right">{totalCandidates.toLocaleString('en-IN')}</td>
                      </tr></tfoot>
                    )}
                  </table>
                </div>
              </section>

              <section>
                <h3 className="mb-2 font-semibold text-slate-900">Quotation details</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ['Installation type', record.installationType],
                    ['Camera count', record.cameraCount.toLocaleString('en-IN')],
                    ['Proxy provided', record.proxyProvided ? 'Yes' : 'No'],
                    ['Internet provided', record.internetProvided ? 'Yes' : 'No'],
                    ['Storage', storageLabel(record)],
                    ['Local cost', `₹${record.localVendorCost.toLocaleString('en-IN')}`],
                    ['Minimum cost', record.minimumCost === undefined ? '—' : `₹${record.minimumCost.toLocaleString('en-IN')}`],
                    ['Created by', createdBy?.name || record.createdBy],
                    ['Updated by', updatedBy?.name || record.updatedBy],
                    ['Approved by', approver?.name || finalApproval?.userId || '—'],
                    ['Approved at', finalApproval ? new Date(finalApproval.createdAt).toLocaleString('en-IN') : '—'],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 text-sm text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>
                {record.quotationFileId && (
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => openQuotation(record.quotationFileId)}>
                    <Eye size={14} /> View quotation
                  </Button>
                )}
              </section>

              <section>
                <h3 className="mb-2 font-semibold text-slate-900">Remarks and approval history</h3>
                <div className="space-y-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Quote remarks</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{record.remarks || 'No quote remarks recorded.'}</p>
                  </div>
                  {approvalEvents.length ? approvalEvents.map(event => (
                    <div key={event.id} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-xs font-semibold text-slate-700">
                        {event.stage === 'surveillance_head' ? 'Surveillance Head' : 'Head of Enablement'} ·
                        {' '}{new Date(event.createdAt).toLocaleString('en-IN')}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">
                        {event.remarks || 'No approval remarks recorded.'}
                      </p>
                    </div>
                  )) : <p className="text-sm text-slate-500">No approval remarks recorded.</p>}
                </div>
              </section>

              <section>
                <h3 className="mb-2 font-semibold text-slate-900">Approval alert</h3>
                {activeAlert
                  ? <Alert type="warning">An exam date is within the configured {alertDays}-day approval alert window.</Alert>
                  : <Alert type="info">No exam date is currently within the configured {alertDays}-day approval alert window.</Alert>}
              </section>

              <section>
                <h3 className="mb-2 font-semibold text-slate-900">Post-exam observations</h3>
                <PostExamObservationHistory
                  tcCode={requirement?.tcCode || '—'}
                  entries={observations}
                  users={data.users}
                  severities={data.observationSeverities}
                  observationTypes={data.observationTypes}
                />
              </section>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
