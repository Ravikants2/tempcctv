import { Navigate, useLocation } from 'react-router-dom';
import { hddPendriveTabs } from './hddPendriveTabs';

export default function HddPendriveRequirementPage() {
  const { pathname } = useLocation();
  const activeTab = hddPendriveTabs.find(tab => pathname.endsWith(`/${tab.slug}`));

  if (!activeTab) {
    return <Navigate to={`/hdd-pendrive-requirement/${hddPendriveTabs[0].slug}`} replace />;
  }

  return (
    <section
      id="hdd-requirement-tab-panel"
      role="tabpanel"
      aria-labelledby={`hdd-requirement-tab-${activeTab.slug}`}
      className="min-h-48 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h1 className="text-xl font-semibold text-slate-900">{activeTab.label}</h1>
    </section>
  );
}
