import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormFields';
import { useAuth } from '../../context/AuthContext';
import { formatExamDate } from '../../utils/dates';
import {
  buildClientExamReport,
  clientExamReportCsv,
  filterReportVenuesByDateRange,
  summarizeReportVenues,
  type ReportVenue,
} from '../../utils/reports';
import { FilterDrawer, type ActiveFilter } from '../../components/ui/FilterDrawer';

function normalizeClientName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function downloadReportCsv(clientName: string, examName: string, csv: string): void {
  const safeName = (value: string) => value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'report';
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `tempcctv-report-${safeName(clientName)}-${safeName(examName)}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const { data, currentUser, addAuditLog } = useAuth();
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedExam, setSelectedExam] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const allowedClientNames = new Set((currentUser?.reportClientNames || []).map(normalizeClientName));
  const clients = [...new Set(data.requirements
    .filter(requirement => isSuperAdmin || allowedClientNames.has(normalizeClientName(requirement.clientName)))
    .map(requirement => requirement.clientName))].sort((left, right) => left.localeCompare(right));
  const exams = [...new Set(data.requirements
    .filter(requirement =>
      normalizeClientName(requirement.clientName) === normalizeClientName(selectedClient)
    )
    .map(requirement => requirement.examName))].sort((left, right) => left.localeCompare(right));
  const report = useMemo(() => selectedClient && selectedExam
    ? buildClientExamReport(
        data.requirements,
        data.installations,
        selectedClient,
        selectedExam,
        data.examDates
      )
    : null, [data.requirements, data.installations, data.examDates, selectedClient, selectedExam]);

  const filteredVenues = useMemo(() => filterReportVenuesByDateRange(
    report?.venues || [],
    startDate,
    endDate
  ), [report, startDate, endDate]);
  const counts = summarizeReportVenues(filteredVenues);
  const zoneReports = useMemo(() => {
    const venuesByZone = new Map<string, ReportVenue[]>();
    filteredVenues.forEach(venue => {
      const venues = venuesByZone.get(venue.zone) || [];
      venues.push(venue);
      venuesByZone.set(venue.zone, venues);
    });
    return [...venuesByZone.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([zone, venues]) => ({ zone, venues, counts: summarizeReportVenues(venues) }));
  }, [filteredVenues]);

  const downloadCsv = () => {
    if (!report || filteredVenues.length === 0) return;
    downloadReportCsv(report.clientName, report.examName, clientExamReportCsv(report, filteredVenues));
    addAuditLog(
      'EXPORT',
      'ClientExamReport',
      `${report.clientName} / ${report.examName} / ${startDate || 'all'}-${endDate || 'all'}`
    );
  };
  const clearFilters = () => {
    setSelectedClient('');
    setSelectedExam('');
    setStartDate('');
    setEndDate('');
  };
  const activeFilters: ActiveFilter[] = [
    ...(selectedClient ? [{ id: 'client', label: 'Client', value: selectedClient, onRemove: () => {
      setSelectedClient('');
      setSelectedExam('');
      setStartDate('');
      setEndDate('');
    } }] : []),
    ...(selectedExam ? [{ id: 'exam', label: 'Exam', value: selectedExam, onRemove: () => {
      setSelectedExam('');
      setStartDate('');
      setEndDate('');
    } }] : []),
    ...(startDate ? [{ id: 'startDate', label: 'Start date', value: formatExamDate(startDate), onRemove: () => setStartDate('') }] : []),
    ...(endDate ? [{ id: 'endDate', label: 'End date', value: formatExamDate(endDate), onRemove: () => setEndDate('') }] : []),
  ];

  return (
    <div>
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Client reporting</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports</h1>
        <p className="mt-1 text-sm text-slate-500">Review quotation, work order, and temporary CCTV installation progress by venue and zone.</p>
      </div>

      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Report filters">
        {clients.length > 0 ? (
          <>
            <FilterDrawer activeFilters={activeFilters} onClearAll={clearFilters}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Client name" value={selectedClient}
                  onChange={event => {
                    setSelectedClient(event.target.value);
                    setSelectedExam('');
                    setStartDate('');
                    setEndDate('');
                  }}
                  options={clients.map(value => ({ value, label: value }))}
                  placeholder="Select client" className="w-full" />
                <Select label="Exam name" value={selectedExam}
                  onChange={event => {
                    setSelectedExam(event.target.value);
                    setStartDate('');
                    setEndDate('');
                  }}
                  options={exams.map(value => ({ value, label: value }))}
                  placeholder="Select exam" className="w-full" disabled={!selectedClient} />
                <Input label="Start date" type="date" value={startDate}
                  onChange={event => {
                    setStartDate(event.target.value);
                    if (endDate && event.target.value > endDate) setEndDate(event.target.value);
                  }}
                  max={endDate || undefined} disabled={!report} className="w-full" />
                <Input label="End date (latest venue date)" type="date" value={endDate}
                  onChange={event => {
                    setEndDate(event.target.value);
                    if (startDate && event.target.value < startDate) setStartDate(event.target.value);
                  }}
                  min={startDate || undefined} disabled={!report} className="w-full" />
              </div>
            </FilterDrawer>
            <div className="mt-3">
              <Button onClick={downloadCsv} disabled={!report || filteredVenues.length === 0}>
                <Download size={14} /> Download CSV
              </Button>
            </div>
            {report && (
              <p className="mt-3 text-xs text-slate-500" role="status">
                Exam date range across venues: <strong>{report.startDate ? formatExamDate(report.startDate) : 'Not set'}</strong>
                {' '}to <strong>{report.endDate ? formatExamDate(report.endDate) : 'Not set'}</strong>
                {' '}· End date is the latest scheduled date for a venue.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-600" role="status">
            No client access is assigned to your account. Contact a Super Admin to assign client access and the Reports permission.
          </p>
        )}
      </section>

      {report ? (
        filteredVenues.length > 0 ? (
          <>
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-700">
              <FileSpreadsheet size={16} className="text-blue-600" />
              {report.clientName} <span className="text-slate-400">/</span> {report.examName}
              <span className="ml-auto text-xs font-normal text-slate-500">
                {counts.venueCount} of {report.venueCount} venues
              </span>
            </div>
            <ReportMetrics counts={counts} />
            <p className="mb-5 mt-4 text-xs leading-5 text-slate-500">
              Quotations are received when an installation quotation record exists. Work orders pending release count approved quotations without a released work order; installation pending counts released work orders not yet marked installed. Venues are filtered by overlap with the selected date range.
            </p>
            <div className="space-y-5">
              {zoneReports.map(({ zone, venues, counts: zoneCounts }) => (
                <section key={zone} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h2 className="text-base font-semibold text-slate-900">Zone: {zone}</h2>
                      <span className="text-xs text-slate-500">{zoneCounts.venueCount} venues</span>
                    </div>
                    <ReportMetrics counts={zoneCounts} compact />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead className="bg-white">
                        <tr className="border-b border-slate-200">
                          {[
                            'TC code', 'Venue', 'City', 'Start date', 'End date',
                            'Quotation', 'Latest quotation cost', 'Work order', 'Installation',
                          ].map(heading => (
                            <th key={heading} scope="col" className="whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {venues.map(venue => (
                          <tr key={`${zone}-${venue.tcCode}`} className="border-t border-slate-100 hover:bg-blue-50/40">
                            <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{venue.tcCode}</td>
                            <td className="px-3 py-3 font-medium text-slate-800">{venue.tcName}</td>
                            <td className="px-3 py-3">{venue.city}</td>
                            <td className="whitespace-nowrap px-3 py-3">{venue.startDate ? formatExamDate(venue.startDate) : '—'}</td>
                            <td className="whitespace-nowrap px-3 py-3">{venue.endDate ? formatExamDate(venue.endDate) : '—'}</td>
                            <td className="px-3 py-3"><StatusBadge status={venue.quotationStatus} /></td>
                            <td className="whitespace-nowrap px-3 py-3">
                              {venue.quotationCost === null ? '—' : venue.quotationCost.toLocaleString('en-IN')}
                            </td>
                            <td className="px-3 py-3"><StatusBadge status={venue.workOrderStatus} /></td>
                            <td className="px-3 py-3"><StatusBadge status={venue.installationStatus} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No venues match the selected date range.
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a client and exam to view its zone-wise venue report.
        </div>
      )}
    </div>
  );
}

function ReportMetrics({ counts, compact = false }: { counts: ReturnType<typeof summarizeReportVenues>; compact?: boolean }) {
  const metrics = [
    ['Venues with Temp. CCTV', counts.venueCount],
    ['Quotations received', counts.quotationsReceived],
    ['Quotations pending', counts.quotationsPending],
    ['Work orders released', counts.workOrdersReleased],
    ['Work orders pending release', counts.workOrdersPendingRelease],
    ['Installations done', counts.installationsDone],
    ['Installations pending', counts.installationsPending],
  ] as const;
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${compact ? 'xl:grid-cols-7' : 'xl:grid-cols-4'}`}>
      {metrics.map(([label, value]) => (
        <article key={label} className={`rounded-xl border border-slate-200 bg-white shadow-sm ${compact ? 'px-3 py-2.5' : 'p-4'}`}>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className={`font-bold tracking-tight text-slate-900 ${compact ? 'mt-1 text-xl' : 'mt-2 text-2xl'}`}>{value}</p>
        </article>
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: ReportVenue['quotationStatus' | 'workOrderStatus' | 'installationStatus'] }) {
  const className = status === 'Received' || status === 'Released' || status === 'Done'
    ? 'bg-green-100 text-green-800'
    : status === 'Pending' || status === 'Pending release'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-slate-100 text-slate-600';
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>
      {status}
    </span>
  );
}
