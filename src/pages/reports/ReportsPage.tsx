import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/FormFields';
import { useAuth } from '../../context/AuthContext';
import { buildClientExamReport, clientExamReportCsv } from '../../utils/reports';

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
    ? buildClientExamReport(data.requirements, data.installations, selectedClient, selectedExam)
    : null, [data.requirements, data.installations, selectedClient, selectedExam]);

  const downloadCsv = () => {
    if (!report) return;
    downloadReportCsv(report.clientName, report.examName, clientExamReportCsv(report));
    addAuditLog('EXPORT', 'ClientExamReport', `${report.clientName} / ${report.examName}`);
  };

  return (
    <div>
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Client reporting</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports</h1>
        <p className="mt-1 text-sm text-slate-500">Review quotation, work order, and temporary CCTV installation progress for a client exam.</p>
      </div>

      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Report filters">
        {clients.length > 0 ? (
          <div className="flex flex-wrap items-end gap-3">
            <Select label="Client" value={selectedClient}
              onChange={event => {
                setSelectedClient(event.target.value);
                setSelectedExam('');
              }}
              options={clients.map(value => ({ value, label: value }))}
              placeholder="Select client" className="w-56" />
            <Select label="Exam" value={selectedExam}
              onChange={event => setSelectedExam(event.target.value)}
              options={exams.map(value => ({ value, label: value }))}
              placeholder="Select exam" className="w-56" disabled={!selectedClient} />
            <Button onClick={downloadCsv} disabled={!report}>
              <Download size={14} /> Download CSV
            </Button>
          </div>
        ) : (
          <p className="text-sm text-slate-600" role="status">
            No client access is assigned to your account. Contact a Super Admin to assign client access and the Reports permission.
          </p>
        )}
      </section>

      {report ? (
        <>
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-700">
            <FileSpreadsheet size={16} className="text-blue-600" />
            {report.clientName} <span className="text-slate-400">/</span> {report.examName}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <ReportMetric label="Venues with Temp. CCTV" value={report.venueCount} />
            <ReportMetric label="Quotations received" value={report.quotationsReceived} detail={`of ${report.venueCount} venues`} />
            <ReportMetric label="Quotations pending" value={report.quotationsPending} />
            <ReportMetric label="Work orders released" value={report.workOrdersReleased} />
            <ReportMetric label="Work orders pending release" value={report.workOrdersPendingRelease} detail="Approved quotations only" />
            <ReportMetric label="Installations done" value={report.installationsDone} />
            <ReportMetric label="Installations pending" value={report.installationsPending} detail="Released work orders only" />
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Counts are unique venues. A quotation is received when an installation quotation record exists. Work orders pending release count approved quotations without a released work order; installation pending counts released work orders not yet marked installed.
          </p>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a client and exam to view and download its summary.
        </div>
      )}
    </div>
  );
}

function ReportMetric({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-400">{detail}</p>}
    </article>
  );
}
