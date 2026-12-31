import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui';
import { Input } from '../../components/ui/FormFields';
import { useAuth } from '../../context/AuthContext';
import type { RecordMandatoryField } from '../../types';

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

export default function ConfigurableParametersPage() {
  const { data, updateData, addAuditLog } = useAuth();
  const [selectedMandatoryFields, setSelectedMandatoryFields] = useState<RecordMandatoryField[]>(
    data.recordMandatoryFields ?? ['vendorName', 'localVendorCost']
  );
  const [configurationSaved, setConfigurationSaved] = useState(false);
  const [approvalDays, setApprovalDays] = useState(
    String(data.approvalAlertCriteria?.approvalDaysBeforeExam ?? 7)
  );
  const [quotationDays, setQuotationDays] = useState(
    String(data.approvalAlertCriteria?.quotationDaysBeforeExam ?? 7)
  );
  const [criteriaMessage, setCriteriaMessage] = useState('');
  const [criteriaError, setCriteriaError] = useState('');

  const saveMandatoryFields = () => {
    const fields = RECORD_MANDATORY_OPTIONS
      .map(option => option.value)
      .filter(field => selectedMandatoryFields.includes(field));
    updateData(previous => ({ ...previous, recordMandatoryFields: fields }));
    addAuditLog('UPDATE', 'RecordMandatoryFields', 'record-mandatory-fields', undefined, fields);
    setConfigurationSaved(true);
  };

  const saveApprovalCriteria = () => {
    const approvalWindow = Number(approvalDays);
    const quotationWindow = Number(quotationDays);
    if (![approvalWindow, quotationWindow].every(days => Number.isInteger(days) && days >= 1 && days <= 365)) {
      setCriteriaError('Enter whole numbers from 1 to 365 days for both alert windows.');
      setCriteriaMessage('');
      return;
    }

    const criteria = {
      approvalDaysBeforeExam: approvalWindow,
      quotationDaysBeforeExam: quotationWindow,
    };
    updateData(previous => ({
      ...previous,
      approvalAlertCriteria: criteria,
    }));
    addAuditLog('UPDATE', 'ApprovalAlertCriteria', 'approval-alert-criteria', undefined, criteria);
    setCriteriaError('');
    setCriteriaMessage('Approval alert criteria saved.');
  };

  return (
    <div>
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700 dark:text-blue-300">
          Temp. CCTV · Configuration
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Configurable Parameters</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage operational settings and required fields for Temp. CCTV.
        </p>
      </div>

      <section
        className="max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
        aria-labelledby="installation-record-parameters"
      >
        <header>
          <h2 id="installation-record-parameters" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Installation Records
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Choose which record columns must be filled during bulk upload. Invalid values and unmatched requirements will still be reported.
          </p>
        </header>
        {configurationSaved && (
          <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">
            Mandatory field settings saved.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {RECORD_MANDATORY_OPTIONS.map(option => (
            <label
              key={option.value}
              className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              <input
                type="checkbox"
                checked={selectedMandatoryFields.includes(option.value)}
                onChange={event => {
                  setConfigurationSaved(false);
                  setSelectedMandatoryFields(fields => event.target.checked
                    ? [...new Set([...fields, option.value])]
                    : fields.filter(field => field !== option.value));
                }}
              />
              {option.label}
            </label>
          ))}
        </div>
        <Button onClick={saveMandatoryFields}>Save mandatory fields</Button>
      </section>

      <section
        className="mt-5 max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
        aria-labelledby="approval-alert-criteria"
      >
        <header>
          <h2 id="approval-alert-criteria" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Approval Alert Criteria
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Set how far in advance users and approvers are alerted about upcoming exams.
          </p>
        </header>
        {criteriaMessage && <Alert type="success" onClose={() => setCriteriaMessage('')}>{criteriaMessage}</Alert>}
        {criteriaError && <Alert type="error" onClose={() => setCriteriaError('')}>{criteriaError}</Alert>}
        <div className="space-y-4">
          <div>
            <Input
              type="number"
              label="Alert quote providers before an exam (days)"
              value={quotationDays}
              onChange={event => {
                setQuotationDays(event.target.value);
                setCriteriaMessage('');
                setCriteriaError('');
              }}
              min={1}
              max={365}
              step={1}
              required
              className="max-w-xs"
            />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Alert users about requirements without a quotation in this time window. They can open the requirement and use its past quote history. Overdue requirements remain flagged.
            </p>
          </div>
          <div>
            <Input
              type="number"
              label="Alert approvers before an exam (days)"
              value={approvalDays}
              onChange={event => {
                setApprovalDays(event.target.value);
                setCriteriaMessage('');
                setCriteriaError('');
              }}
              min={1}
              max={365}
              step={1}
              required
              className="max-w-xs"
            />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Alert approvers about submitted quotations awaiting their decision. Both windows default to 7 days.
            </p>
          </div>
        </div>
        <Button onClick={saveApprovalCriteria}>Save criteria</Button>
      </section>
    </div>
  );
}
