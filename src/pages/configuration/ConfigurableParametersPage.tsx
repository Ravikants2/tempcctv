import { useState } from 'react';
import { Button } from '../../components/ui/Button';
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

  const saveMandatoryFields = () => {
    const fields = RECORD_MANDATORY_OPTIONS
      .map(option => option.value)
      .filter(field => selectedMandatoryFields.includes(field));
    updateData(previous => ({ ...previous, recordMandatoryFields: fields }));
    addAuditLog('UPDATE', 'RecordMandatoryFields', 'record-mandatory-fields', undefined, fields);
    setConfigurationSaved(true);
  };

  return (
    <div>
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700 dark:text-blue-300">
          Temp. CCTV · Installation Records
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Configurable Parameters</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure which fields are required when uploading installation records.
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
    </div>
  );
}
