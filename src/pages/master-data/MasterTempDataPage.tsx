import { useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import { CostValue } from '../../components/ui/CostValue';
import { TablePagination } from '../../components/ui/TablePagination';
import { SortableTable } from '../../components/ui/SortableTable';
import { getInstallationStats } from '../../utils/calculations';
import { formatExamDate } from '../../utils/dates';

const PAGE_SIZE = 10;

function storageLabel(record: {
  storageProvided: boolean;
  storageItems?: Array<{ type: string; quantity: number; size: number; unit: string }>;
  storageType?: string;
  storageQuantity?: number;
  storageSize?: number;
  storageUnit?: string;
}) {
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
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const approvedRecords = useMemo(() => data.installations
    .filter(record => record.approvalStatus === 'approved')
    .map(record => {
      const requirement = data.requirements.find(item => item.id === record.requirementId);
      const vendor = data.vendors.find(item => item.id === record.vendorId);
      const finalApproval = [...data.approvalEvents]
        .filter(event => event.installationRecordId === record.id && event.action === 'approved')
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
      const approver = finalApproval
        ? data.users.find(user => user.id === finalApproval.userId)
        : undefined;
      return { record, requirement, vendor, finalApproval, approver };
    })
    .filter(({ requirement }) => currentUser?.role !== 'zonal_user' || requirement?.zone === currentUser.zone)
    .sort((left, right) =>
      (left.requirement?.tcCode || '').localeCompare(right.requirement?.tcCode || '') ||
      (left.requirement?.examName || '').localeCompare(right.requirement?.examName || '')
    ), [data, currentUser]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = approvedRecords.filter(({ record, requirement, vendor }) => {
    if (!normalizedQuery) return true;
    return [
      requirement?.clientName,
      requirement?.examName,
      requirement?.zone,
      requirement?.state,
      requirement?.city,
      requirement?.tcCode,
      requirement?.tcName,
      vendor?.vendorName,
      record.remarks,
      record.createdBy,
      record.updatedBy,
    ].some(value => value?.toLocaleLowerCase().includes(normalizedQuery));
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const openQuotation = (quotationFileId?: string) => {
    if (!quotationFileId) return;
    const quotation = data.quotations.find(item => item.id === quotationFileId);
    if (!quotation) return;
    const win = window.open();
    if (win) win.document.write(`<iframe src="${quotation.dataUrl}" width="100%" height="100%" style="border:none"></iframe>`);
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Approved records</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create Master Temp. data</h1>
          <p className="mt-1 text-sm text-slate-500">
            Approved TC details submitted by all users, with the complete quotation and approval information.
          </p>
        </div>
        <Input
          label="Search master data"
          value={query}
          onChange={event => { setQuery(event.target.value); setPage(1); }}
          placeholder="Client, exam, TC, vendor..."
          className="w-72"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <SortableTable className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {[
                  'S No', 'Client', 'Exam', 'Zone', 'State', 'City', 'TC Code', 'TC Name',
                  'Exam dates', 'Candidates', 'Vendor', 'Installation type', 'Camera count',
                  'Proxy', 'Internet', 'Storage', 'Local cost', 'Minimum cost', 'Remarks',
                  'Created by', 'Updated by', 'Approved by', 'Approved at', 'Quotation',
                ].map(header => (
                  <th key={header} className="whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr><td colSpan={24} className="px-4 py-8 text-center text-gray-400">No approved master data found.</td></tr>
              ) : pageRows.map(({ record, requirement, vendor, finalApproval, approver }, index) => {
                const examDates = data.examDates
                  .filter(date => date.installationRecordId === record.id)
                  .sort((left, right) => left.examDate.localeCompare(right.examDate));
                const { totalCandidates } = getInstallationStats(record, data.examDates);
                const createdBy = data.users.find(user => user.id === record.createdBy);
                const updatedBy = data.users.find(user => user.id === record.updatedBy);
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
                      {examDates.length
                        ? examDates.map(date => `${formatExamDate(date.examDate)} (${date.scheduledCandidates})`).join(', ')
                        : '—'}
                    </td>
                    <td className="px-3 py-3 text-right">{totalCandidates.toLocaleString('en-IN')}</td>
                    <td className="px-3 py-3">{vendor?.vendorName || '—'}</td>
                    <td className="px-3 py-3">{record.installationType}</td>
                    <td className="px-3 py-3 text-right">{record.cameraCount}</td>
                    <td className="px-3 py-3">{record.proxyProvided ? 'Yes' : 'No'}</td>
                    <td className="px-3 py-3">{record.internetProvided ? 'Yes' : 'No'}</td>
                    <td className="px-3 py-3">{storageLabel(record)}</td>
                    <td className="px-3 py-3 text-right"><CostValue amount={record.localVendorCost} /></td>
                    <td className="px-3 py-3 text-right">
                      {record.minimumCost === undefined ? '—' : <CostValue amount={record.minimumCost} />}
                    </td>
                    <td className="max-w-64 px-3 py-3">{record.remarks || '—'}</td>
                    <td className="px-3 py-3">{createdBy?.name || record.createdBy}</td>
                    <td className="px-3 py-3">{updatedBy?.name || record.updatedBy}</td>
                    <td className="px-3 py-3">{approver?.name || finalApproval?.userId || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {finalApproval ? new Date(finalApproval.createdAt).toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="px-3 py-3">
                      {record.quotationFileId
                        ? <Button variant="ghost" size="sm" onClick={() => openQuotation(record.quotationFileId)}>
                            <Eye size={12} /> View
                          </Button>
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </SortableTable>
        </div>
        <TablePagination page={currentPage} pageSize={PAGE_SIZE} totalItems={filtered.length} onPageChange={setPage} />
      </div>
    </div>
  );
}
