import { useMemo, useState } from 'react';
import { SortableTable } from '../../components/ui/SortableTable';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormFields';
import { KPICard } from '../../components/ui/index';
import { downloadInstallationTemplate, exportRecordsToExcel } from '../../utils/excel';
import { getInstallationStats, getRequirementExamSchedule } from '../../utils/calculations';
import { ChevronDown, Download, Eye, Pencil } from 'lucide-react';
import { TablePagination } from '../../components/ui/TablePagination';
import { CostValue } from '../../components/ui/CostValue';
import { FilterDrawer, type ActiveFilter } from '../../components/ui/FilterDrawer';
import { daysUntilExam, normalizeExamDate } from '../../utils/dates';
import { PostExamObservationHistory } from '../../components/observations/PostExamObservationHistory';
import { groupPostExamObservationsByTcCode, tcCodeKey } from '../../utils/postExamObservations';
import type { RecordMandatoryField } from '../../types';

const PAGE_SIZE = 10;
const RECORD_MANDATORY_OPTIONS: Array<{ value: RecordMandatoryField; label: string }> = [
  { value: 'vendorName', label: 'Vendor Name' },
  { value: 'localVendorCost', label: 'Local Vendor Cost (₹, Excl. Tax)' },
  { value: 'examDate', label: 'Exam Date' },
  { value: 'scheduledCandidates', label: 'Scheduled Candidates' },
  { value: 'installationType', label: 'Installation Type' },
  { value: 'cameraCount', label: 'Camera Count' },
  { value: 'proxyProvided', label: 'Proxy System Provided' },
  { value: 'internetProvided', label: 'Internet Provided' },
  { value: 'storageProvided', label: 'Storage Provided' },
  { value: 'minimumCost', label: 'Minimum Cost' },
];

export default function RecordsPage() {
  const { data, can, currentUser, updateData, addAuditLog } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'records' | 'configuration'>('records');
  const [selectedMandatoryFields, setSelectedMandatoryFields] = useState<RecordMandatoryField[]>(
    data.recordMandatoryFields ?? ['vendorName', 'localVendorCost']
  );
  const [configurationSaved, setConfigurationSaved] = useState(false);
  const canManageRecordConfiguration = can('manage_users');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterClient, setFilterClient] = useState('');
  const [filterExam, setFilterExam] = useState('');
  const [filterZone, setFilterZone] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterTcCode, setFilterTcCode] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending' | 'returned'>('all');
  const [pendingProjectsOpen, setPendingProjectsOpen] = useState(false);
  const [page, setPage] = useState(1);

  const scopedRequirements = data.requirements.filter(r => currentUser?.role !== 'zonal_user' || r.zone === currentUser.zone);
  const scopedInstallations = data.installations.filter(inst =>
    scopedRequirements.some(requirement => requirement.id === inst.requirementId)
  );
  const activeScopedInstallations = scopedInstallations.filter(inst => inst.approvalStatus !== 'approved');
  const observationEntriesByTcCode = useMemo(() => groupPostExamObservationsByTcCode(
    data.postExamObservations,
    data.installations,
    data.requirements,
    data.vendors
  ), [data.postExamObservations, data.installations, data.requirements, data.vendors]);
  const clients = [...new Set(scopedRequirements.map(r => r.clientName))].sort();
  const exams = [...new Set(scopedRequirements.filter(r => !filterClient || r.clientName === filterClient).map(r => r.examName))].sort();
  const zones = [...new Set(scopedRequirements.map(r => r.zone))].sort();
  const states = [...new Set(scopedRequirements
    .filter(r => !filterZone || r.zone === filterZone)
    .map(r => r.state))].sort();
  const cities = [...new Set(scopedRequirements
    .filter(r => (!filterZone || r.zone === filterZone) && (!filterState || r.state === filterState))
    .map(r => r.city))].sort();
  const filteredWithoutApproval = activeScopedInstallations.filter(inst => {
    const req = scopedRequirements.find(r => r.id === inst.requirementId);
    if (!req) return false;
    if (filterClient && req.clientName !== filterClient) return false;
    if (filterExam && req.examName !== filterExam) return false;
    if (filterZone && req.zone !== filterZone) return false;
    if (filterState && req.state !== filterState) return false;
    if (filterCity && req.city !== filterCity) return false;
    if (filterTcCode && req.tcCode.replace(/\D/g, '') !== filterTcCode) return false;
    if (startDate || endDate) {
      const dates = data.examDates.filter(d => d.installationRecordId === inst.id)
        .map(d => normalizeExamDate(d.examDate) || d.examDate);
      if (dates.length === 0) return false;
      if (startDate && !dates.some(d => d >= startDate)) return false;
      if (endDate && !dates.some(d => d <= endDate)) return false;
    }
    return true;
  });
  const filtered = filteredWithoutApproval.filter(installation =>
    approvalFilter === 'all' ||
    (approvalFilter === 'pending'
      ? (installation.approvalStatus || 'pending') === 'pending'
      : installation.approvalStatus === approvalFilter)
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const templateRequirements = scopedRequirements.filter(requirement => {
    if (filterClient && requirement.clientName !== filterClient) return false;
    if (filterExam && requirement.examName !== filterExam) return false;
    if (filterZone && requirement.zone !== filterZone) return false;
    if (filterState && requirement.state !== filterState) return false;
    if (filterCity && requirement.city !== filterCity) return false;
    if (filterTcCode && requirement.tcCode.replace(/\D/g, '') !== filterTcCode) return false;
    if (startDate || endDate) {
      const requirementDates = [
        requirement.examDate,
        ...data.installations
          .filter(installation => installation.requirementId === requirement.id)
          .flatMap(installation => data.examDates
            .filter(date => date.installationRecordId === installation.id)
            .map(date => date.examDate)),
      ].filter((date): date is string => Boolean(date))
        .map(date => normalizeExamDate(date) || date);
      if (requirementDates.length === 0) return false;
      if (startDate && !requirementDates.some(date => date >= startDate)) return false;
      if (endDate && !requirementDates.some(date => date <= endDate)) return false;
    }
    return true;
  });
  const matchedRequirementIds = new Set(templateRequirements.map(requirement => requirement.id));
  const matchedRequirementCount = new Set(templateRequirements.map(requirement =>
    [requirement.clientName, requirement.examName, requirement.tcCode]
      .map(value => value.trim().toLocaleLowerCase()).join('\u0000')
  )).size;
  const baseInstallationRows = scopedInstallations.filter(installation =>
    matchedRequirementIds.has(installation.requirementId) &&
    filteredWithoutApproval.some(item => item.id === installation.id)
  );
  const pendingCount = baseInstallationRows.filter(installation =>
    (installation.approvalStatus || 'pending') === 'pending'
  ).length;
  const returnedCount = baseInstallationRows.filter(installation => installation.approvalStatus === 'returned').length;
  const pendingByProject = [...baseInstallationRows
    .filter(installation => (installation.approvalStatus || 'pending') === 'pending')
    .reduce((groups, installation) => {
      const requirement = scopedRequirements.find(item => item.id === installation.requirementId);
      if (!requirement) return groups;
      const key = `${requirement.clientName}\u0000${requirement.examName}`;
      const group = groups.get(key) || { clientName: requirement.clientName, examName: requirement.examName, count: 0 };
      group.count += 1;
      groups.set(key, group);
      return groups;
    }, new Map<string, { clientName: string; examName: string; count: number }>()).values()]
    .sort((left, right) => left.clientName.localeCompare(right.clientName) || left.examName.localeCompare(right.examName));
  const quotationAlertDays = data.approvalAlertCriteria?.quotationDaysBeforeExam ??
    data.approvalAlertCriteria?.daysBeforeExam ?? 7;
  const submittedVenueKeys = new Set(scopedInstallations.flatMap(installation => {
    const requirement = scopedRequirements.find(item => item.id === installation.requirementId);
    return requirement
      ? [[requirement.clientName, requirement.examName, requirement.tcCode].map(value => value.trim().toLocaleLowerCase()).join('\u0000')]
      : [];
  }));
  const unquotedVenues = [...new Map(scopedRequirements.flatMap(requirement => {
    const venueKey = [requirement.clientName, requirement.examName, requirement.tcCode]
      .map(value => value.trim().toLocaleLowerCase()).join('\u0000');
    if (submittedVenueKeys.has(venueKey)) return [];
    const schedule = getRequirementExamSchedule(
      requirement.id, scopedRequirements, scopedInstallations, data.examDates
    );
    const approaching = schedule.some(item => {
      const days = daysUntilExam(item.examDate);
      return days !== null && days <= quotationAlertDays;
    });
    return approaching ? [[venueKey, requirement] as const] : [];
  })).values()];
  const quotationsToProvide = [...unquotedVenues.reduce((projects, requirement) => {
    const key = `${requirement.clientName}\u0000${requirement.examName}`;
    const project = projects.get(key) || { clientName: requirement.clientName, examName: requirement.examName, count: 0 };
    project.count += 1;
    projects.set(key, project);
    return projects;
  }, new Map<string, { clientName: string; examName: string; count: number }>()).values()]
    .sort((left, right) => left.clientName.localeCompare(right.clientName) || left.examName.localeCompare(right.examName));
  const templateVendors = data.vendors.filter(vendor =>
    currentUser?.role !== 'zonal_user' ||
    scopedRequirements.some(requirement => requirement.zone === vendor.zone)
  );
  const templateRequirementIds = new Set(templateRequirements.map(requirement => requirement.id));
  const templateInstallationRequirementIds = new Map(data.installations.map(installation => [
    installation.id,
    installation.requirementId,
  ]));
  const templateExamDates = data.examDates.flatMap(date => {
    const requirementId = templateInstallationRequirementIds.get(date.installationRecordId);
    if (!requirementId || !templateRequirementIds.has(requirementId)) return [];
    const examDate = normalizeExamDate(date.examDate) || date.examDate;
    if (startDate && examDate < startDate) return [];
    if (endDate && examDate > endDate) return [];
    return [{ requirementId, examDate, scheduledCandidates: date.scheduledCandidates }];
  });

  const showApprovalStatus = (status: 'all' | 'pending' | 'returned') => {
    setApprovalFilter(status);
    setPage(1);
  };

  const clearAllFilters = () => {
    setFilterClient('');
    setFilterExam('');
    setFilterZone('');
    setFilterState('');
    setFilterCity('');
    setFilterTcCode('');
    setStartDate('');
    setEndDate('');
    showApprovalStatus('all');
  };
  const activeFilters: ActiveFilter[] = [
    ...(startDate ? [{ id: 'startDate', label: 'Start date', value: startDate, onRemove: () => { setStartDate(''); setPage(1); } }] : []),
    ...(endDate ? [{ id: 'endDate', label: 'End date', value: endDate, onRemove: () => { setEndDate(''); setPage(1); } }] : []),
    ...(filterClient ? [{ id: 'client', label: 'Client', value: filterClient, onRemove: () => { setFilterClient(''); setFilterExam(''); setPage(1); } }] : []),
    ...(filterExam ? [{ id: 'exam', label: 'Exam', value: filterExam, onRemove: () => { setFilterExam(''); setPage(1); } }] : []),
    ...(approvalFilter !== 'all' ? [{
      id: 'approvalStatus',
      label: 'Approval status',
      value: approvalFilter === 'pending' ? 'Pending approval' : 'Sent back',
      onRemove: () => showApprovalStatus('all'),
    }] : []),
    ...(filterZone ? [{ id: 'zone', label: 'Zone', value: filterZone, onRemove: () => { setFilterZone(''); setFilterState(''); setFilterCity(''); setPage(1); } }] : []),
    ...(filterState ? [{ id: 'state', label: 'State', value: filterState, onRemove: () => { setFilterState(''); setFilterCity(''); setPage(1); } }] : []),
    ...(filterCity ? [{ id: 'city', label: 'City', value: filterCity, onRemove: () => { setFilterCity(''); setPage(1); } }] : []),
    ...(filterTcCode ? [{ id: 'tcCode', label: 'TC Code', value: filterTcCode, onRemove: () => { setFilterTcCode(''); setPage(1); } }] : []),
  ];

  const showProjectPendingRecords = (clientName: string, examName: string) => {
    setFilterClient(clientName);
    setFilterExam(examName);
    setFilterZone('');
    setFilterState('');
    setFilterCity('');
    setFilterTcCode('');
    setStartDate('');
    setEndDate('');
    showApprovalStatus('pending');
  };

  const handleViewQuotation = (quotationFileId: string) => {
    const q = data.quotations.find(q => q.id === quotationFileId);
    if (!q) return;
    const win = window.open();
    if (win) win.document.write(`<iframe src="${q.dataUrl}" width="100%" height="100%" style="border:none"></iframe>`);
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Installation register</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Installation Records</h1>
          <p className="mt-1 text-sm text-slate-500">Review schedules, vendors, and installation costs.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => exportRecordsToExcel(filtered, scopedRequirements, data.vendors.filter(vendor => currentUser?.role !== 'zonal_user' || vendor.zone === currentUser.zone), data.examDates)}>
            <Download size={14} /> Excel ({filtered.length})
          </Button>
          <Button variant="outline" size="sm"
            onClick={() => downloadInstallationTemplate(templateRequirements, templateVendors, templateExamDates)}>
            <Download size={14} /> Template ({templateRequirements.length})
          </Button>
          {can('create_installation') && (
            <Button size="sm" onClick={() => navigate('/installation/new')}>+ New Record</Button>
          )}
          {can('bulk_records') && (
            <Button variant="secondary" size="sm" onClick={() => navigate('/installation/bulk')}>Bulk Upload</Button>
          )}
        </div>
      </div>

      <nav className="mb-5 flex gap-2 border-b border-slate-200" role="tablist" aria-label="Records tabs">
        <button type="button" role="tab" aria-selected={activeTab === 'records'}
          onClick={() => setActiveTab('records')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${activeTab === 'records' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
          Records
        </button>
        {canManageRecordConfiguration && (
          <button type="button" role="tab" aria-selected={activeTab === 'configuration'}
            onClick={() => setActiveTab('configuration')}
            className={`border-b-2 px-4 py-2 text-sm font-medium ${activeTab === 'configuration' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            Configuration parameter
          </button>
        )}
      </nav>

      {activeTab === 'configuration' && canManageRecordConfiguration ? (
        <section className="max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" role="tabpanel">
          <header>
            <h2 className="text-lg font-semibold text-slate-900">Bulk upload mandatory fields</h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose which record columns must be filled during bulk upload. Invalid values and unmatched requirements will still be reported.
            </p>
          </header>
          {configurationSaved && (
            <p className="text-sm text-emerald-700" role="status">Mandatory field settings saved.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {RECORD_MANDATORY_OPTIONS.map(option => (
              <label key={option.value} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                <input type="checkbox" checked={selectedMandatoryFields.includes(option.value)}
                  onChange={event => {
                    setConfigurationSaved(false);
                    setSelectedMandatoryFields(fields => event.target.checked
                      ? [...new Set([...fields, option.value])]
                      : fields.filter(field => field !== option.value));
                  }} />
                {option.label}
              </label>
            ))}
          </div>
          <Button onClick={() => {
            const fields = RECORD_MANDATORY_OPTIONS
              .map(option => option.value)
              .filter(field => selectedMandatoryFields.includes(field));
            updateData(previous => ({ ...previous, recordMandatoryFields: fields }));
            addAuditLog('UPDATE', 'RecordMandatoryFields', 'record-mandatory-fields', undefined, fields);
            setConfigurationSaved(true);
          }}>
            Save mandatory fields
          </Button>
        </section>
      ) : (
      <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KPICard title="Requirements" value={matchedRequirementCount}
          subtitle="Click to view matching requirements" color="purple"
          onClick={() => navigate(`/requirements?client=${encodeURIComponent(filterClient)}&exam=${encodeURIComponent(filterExam)}`)} />
        <KPICard title="Quotations provided" value={baseInstallationRows.length}
          subtitle="All statuses" color="blue" onClick={() => showApprovalStatus('all')} />
        <KPICard title="Pending approval" value={pendingCount}
          subtitle="Click to review pending quotations" color="orange"
          onClick={() => showApprovalStatus('pending')} />
        <KPICard title="Sent back" value={returnedCount}
          subtitle="Changes requested" color="red" onClick={() => showApprovalStatus('returned')} />
      </div>

      {can('create_installation') && quotationsToProvide.length > 0 && (
        <section className="mb-5 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Quotations to provide">
          <h2 className="font-semibold text-amber-950">Quotations to provide</h2>
          <div className="flex flex-wrap gap-2">
            {quotationsToProvide.map(project => (
              <button key={`${project.clientName}-${project.examName}`} type="button"
                onClick={() => navigate(`/installation/new?${new URLSearchParams({
                  client: project.clientName,
                  exam: project.examName,
                }).toString()}`)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100">
                {project.clientName} · {project.examName} ({project.count})
              </button>
            ))}
          </div>
        </section>
      )}

      {pendingByProject.length > 0 && (
        <section className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Quotations pending approval by client and exam">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-amber-950">Quotations waiting for approval</h2>
            <button type="button" onClick={() => setPendingProjectsOpen(open => !open)}
              aria-expanded={pendingProjectsOpen} aria-controls="pending-project-quotations"
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-950 hover:bg-amber-100">
              {pendingProjectsOpen ? 'Hide' : `View ${pendingByProject.length} projects`}
              <ChevronDown size={16} className={pendingProjectsOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
            </button>
          </div>
          {pendingProjectsOpen && (
            <div id="pending-project-quotations" className="mt-2 flex flex-wrap gap-2">
              {pendingByProject.map(project => (
                <button key={`${project.clientName}-${project.examName}`} type="button"
                  onClick={() => showProjectPendingRecords(project.clientName, project.examName)}
                  title="View these pending quotations in Records"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-left text-sm text-amber-950 hover:bg-amber-100">
                  <span className="font-medium">{project.clientName} · {project.examName}</span>
                  <span className="ml-2">{project.count} pending · View records</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <FilterDrawer activeFilters={activeFilters} onClearAll={clearAllFilters}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input type="date" label="Start date" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1); }} className="w-full" />
          <Input type="date" label="End date" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1); }} className="w-full" />
          <Select label="Client" value={filterClient} onChange={e => { setFilterClient(e.target.value); setFilterExam(''); setPage(1); }}
            options={clients.map(c => ({ value: c, label: c }))} placeholder="All Clients" className="w-full" />
          <Select label="Exam" value={filterExam} onChange={e => { setFilterExam(e.target.value); setPage(1); }}
            options={exams.map(e => ({ value: e, label: e }))} placeholder="All Exams" className="w-full" />
          <Select label="Approval status" value={approvalFilter}
            onChange={e => showApprovalStatus(e.target.value as typeof approvalFilter)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'pending', label: 'Pending approval' },
              { value: 'returned', label: 'Sent back' },
            ]} className="w-full" />
          <Select label="Zone" value={filterZone} onChange={e => { setFilterZone(e.target.value); setFilterState(''); setFilterCity(''); setPage(1); }}
            options={zones.map(z => ({ value: z, label: z }))} placeholder="All zones" className="w-full" />
          <Select label="State" value={filterState} onChange={e => { setFilterState(e.target.value); setFilterCity(''); setPage(1); }}
            options={states.map(state => ({ value: state, label: state }))} placeholder="All states" className="w-full" />
          <Select label="City" value={filterCity} onChange={e => { setFilterCity(e.target.value); setPage(1); }}
            options={cities.map(city => ({ value: city, label: city }))} placeholder="All cities" className="w-full" />
          <Input label="TC Code" value={filterTcCode}
            onChange={e => { setFilterTcCode(e.target.value.replace(/\D/g, '')); setPage(1); }}
            inputMode="numeric" pattern="[0-9]*" placeholder="Numbers only" className="w-full" />
        </div>
      </FilterDrawer>
      <div className="mb-3 text-xs font-semibold text-slate-500">{filtered.length} results</div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
        <SortableTable className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {['S No','Zone','State','City','TC Code','TC Name','Exam Days','Candidates','Vendor','Cost (Excl. Tax)','Approval','Quotation','Observation count','Actions'].map(h => (
                <th key={h} className="whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={14} className="px-4 py-8 text-center text-gray-400">No records found.</td></tr>
            ) : pageRows.map((inst, idx) => {
              const req = scopedRequirements.find(r => r.id === inst.requirementId);
              const vendor = data.vendors.find(v => v.id === inst.vendorId);
              const { examDays, totalCandidates } = getInstallationStats(inst, data.examDates);
              const perCandidateCost = totalCandidates > 0 ? inst.localVendorCost / totalCandidates : undefined;
              return (
                <tr key={inst.id} className="border-t border-slate-100 transition-colors hover:bg-blue-50/40">
                  <td className="px-3 py-3 text-gray-500">{(currentPage - 1) * PAGE_SIZE + idx + 1}</td>
                  <td className="px-3 py-3">{req?.zone}</td>
                  <td className="px-3 py-3">{req?.state}</td>
                  <td className="px-3 py-3">{req?.city}</td>
                  <td className="px-3 py-3 font-mono text-xs">{req?.tcCode}</td>
                  <td className="px-3 py-3">{req?.tcName}</td>
                  <td className="px-3 py-3 text-center">{examDays}</td>
                  <td className="px-3 py-3 text-right">{totalCandidates.toLocaleString('en-IN')}</td>
                  <td className="px-3 py-3">{vendor?.vendorName}</td>
                  <td className="px-3 py-3 text-right font-medium">
                    <CostValue amount={inst.localVendorCost} />
                    <p className="mt-1 text-left text-[10px] font-normal text-slate-500">
                      Per candidate: {perCandidateCost === undefined
                        ? '—'
                        : `₹${perCandidateCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    {inst.approvalStatus === 'returned'
                      ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">Changes requested</span>
                      : inst.approvalStatus === 'approved'
                          ? <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800">Approved</span>
                          : <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">Awaiting approval</span>}
                  </td>
                  <td className="px-3 py-3">
                    {inst.quotationFileId ? (
                      <Button variant="ghost" size="sm" onClick={() => handleViewQuotation(inst.quotationFileId!)}>
                        <Eye size={12} /> View
                      </Button>
                    ) : <span className="text-gray-400 text-xs">—</span>}
                  </td>
                  <td className="px-3 py-3">
                    <PostExamObservationHistory
                      tcCode={req?.tcCode || '—'}
                      entries={observationEntriesByTcCode.get(tcCodeKey(req?.tcCode || '')) || []}
                      users={data.users}
                      severities={data.observationSeverities}
                      observationTypes={data.observationTypes}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-1">
                      {inst.approvalStatus === 'returned' && can('edit_installation') && (
                        <Button variant="ghost" size="sm" onClick={() => navigate(`/installation/edit/${inst.id}`)}>
                          <Pencil size={12} />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </SortableTable>
        </div>
        <TablePagination page={currentPage} pageSize={PAGE_SIZE} totalItems={filtered.length} onPageChange={setPage} />
      </div>
      </>
      )}
    </div>
  );
}
