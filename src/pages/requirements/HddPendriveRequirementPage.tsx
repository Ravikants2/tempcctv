import { useState } from 'react';

const requirementTabs = [
  'TC Center details',
  'CCTV Details',
  'Approval',
  'Master Data',
] as const;

export default function HddPendriveRequirementPage() {
  const [activeTab, setActiveTab] = useState<(typeof requirementTabs)[number]>(requirementTabs[0]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <h1 className="px-6 pt-6 text-xl font-semibold text-slate-900">HDD/Pen Drive Requirement</h1>
      <div className="border-b border-slate-200 px-4 pt-4">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="HDD/Pen Drive Requirement sections">
          {requirementTabs.map(tab => (
            <button
              key={tab}
              id={`hdd-requirement-tab-${tab.toLowerCase().replace(/\s+/g, '-')}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="hdd-requirement-tab-panel"
              onClick={() => setActiveTab(tab)}
              className={`rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'border-sky-600 text-sky-700'
                  : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>
      <div
        id="hdd-requirement-tab-panel"
        role="tabpanel"
        aria-labelledby={`hdd-requirement-tab-${activeTab.toLowerCase().replace(/\s+/g, '-')}`}
        className="min-h-48 p-6"
      />
    </section>
  );
}
