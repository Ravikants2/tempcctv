import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/index';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormFields';
import { SortableTable } from '../../components/ui/SortableTable';
import { TablePagination } from '../../components/ui/TablePagination';
import { useAuth } from '../../context/AuthContext';
import { getCCTVDetailSummary } from '../../utils/cctvDetails';
import {
  getHddDashboardMetrics,
  getHddDashboardRows,
  getHddDashboardStatusLabel,
  getHddDashboardZoneStats,
  getHddRequirementBandCounts,
  HDD_REQUIREMENT_BANDS,
  type HddDashboardFilters,
  type HddDashboardRow,
} from '../../utils/hddDashboard';
import { hasHddPermission } from './hddPendriveTabs';
import { FilterDrawer, type ActiveFilter } from '../../components/ui/FilterDrawer';

const PAGE_SIZE = 10;

type DrilldownKey =
  | 'totalCenters'
  | 'received'
  | 'pendingToReceive'
  | 'approved'
  | 'pendingApproval'
  | 'pendingSurveillanceApproval'
  | 'sentBack'
  | 'reopened'
  | 'totalNodes'
  | 'totalCameras'
  | 'estimatedMbPerHour'
  | 'over150Mb'
  | 'over150MbPendingApproval'
  | 'requirementBand';

interface Drilldown {
  key: DrilldownKey;
  title: string;
  zone?: string;
  bandKey?: string;
}

const EMPTY_FILTERS: HddDashboardFilters = {
  zone: '',
  state: '',
  city: '',
  tcStatus: '',
  startDate: '',
  endDate: '',
};

const statusVariants: Record<string, 'neutral' | 'success' | 'warning' | 'error'> = {
  Approved: 'success',
  'Pending Approval': 'warning',
  'Pending Surveillance Approval': 'warning',
  'Sent Back': 'error',
  'Pending Data': 'neutral',
};

function options(values: string[]) {
  return [...new Set(values)]
    .sort((left, right) => left.localeCompare(right))
    .map(value => ({ value, label: value }));
}

function getRequirementMb(row: HddDashboardRow): number | undefined {
  return row.detail ? getCCTVDetailSummary(row.detail)?.footageSizePerCameraPerHourMb : undefined;
}

function matchesBand(row: HddDashboardRow, bandKey: string): boolean {
  const band = HDD_REQUIREMENT_BANDS.find(item => item.key === bandKey);
  const value = getRequirementMb(row);
  if (!band || value === undefined || value < 0) return false;
  return (value > band.min && value <= band.max) || (band.min === 0 && value === 0);
}

export default function HddPendriveDashboard() {
  const { data, currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<HddDashboardFilters>(EMPTY_FILTERS);
  const [drilldown, setDrilldown] = useState<Drilldown | null>(null);
  const [detailPage, setDetailPage] = useState(1);
  const [highRequirementPage, setHighRequirementPage] = useState(1);

  const rows = getHddDashboardRows(data.tcCenters, data.cctvDetails, filters);
  const metrics = getHddDashboardMetrics(rows);
  const zoneStats = getHddDashboardZoneStats(rows);
  const requirementBands = getHddRequirementBandCounts(rows);
  const centersInZone = data.tcCenters.filter(center => !filters.zone || center.zone === filters.zone);
  const centersInState = centersInZone.filter(center => !filters.state || center.state === filters.state);
  const centersInCity = centersInState.filter(center => !filters.city || center.city === filters.city);
  const highRequirementRows = rows.filter(row =>
    (getRequirementMb(row) ?? 0) > 150
  );
  const highPageCount = Math.max(1, Math.ceil(highRequirementRows.length / PAGE_SIZE));
  const currentHighPage = Math.min(highRequirementPage, highPageCount);
  const highPageRows = highRequirementRows.slice((currentHighPage - 1) * PAGE_SIZE, currentHighPage * PAGE_SIZE);
  const canOpenCCTV = hasHddPermission(currentUser?.role, can, 'hdd:cctv-details:view');
  const canOpenApproval = hasHddPermission(currentUser?.role, can, 'hdd:approval:view');
  const canOpenSurveillanceApproval = hasHddPermission(currentUser?.role, can, 'hdd:surveillance-approval:view');
  const canOpenMasterData = hasHddPermission(currentUser?.role, can, 'hdd:master-data:view');

  const updateFilter = (key: keyof HddDashboardFilters, value: string) => {
    setFilters(previous => {
      const next = { ...previous, [key]: value };
      if (key === 'zone') {
        next.state = '';
        next.city = '';
        next.tcStatus = '';
      } else if (key === 'state') {
        next.city = '';
        next.tcStatus = '';
      } else if (key === 'city') {
        next.tcStatus = '';
      }
      return next;
    });
    setDetailPage(1);
    setHighRequirementPage(1);
  };

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setDetailPage(1);
    setHighRequirementPage(1);
  };
  const activeFilters: ActiveFilter[] = [
    ...(filters.zone ? [{ id: 'zone', label: 'Zone', value: filters.zone, onRemove: () => updateFilter('zone', '') }] : []),
    ...(filters.state ? [{ id: 'state', label: 'State', value: filters.state, onRemove: () => updateFilter('state', '') }] : []),
    ...(filters.city ? [{ id: 'city', label: 'City', value: filters.city, onRemove: () => updateFilter('city', '') }] : []),
    ...(filters.tcStatus ? [{ id: 'tcStatus', label: 'TC Status', value: filters.tcStatus, onRemove: () => updateFilter('tcStatus', '') }] : []),
    ...(filters.startDate ? [{ id: 'startDate', label: 'From date', value: filters.startDate, onRemove: () => updateFilter('startDate', '') }] : []),
    ...(filters.endDate ? [{ id: 'endDate', label: 'To date', value: filters.endDate, onRemove: () => updateFilter('endDate', '') }] : []),
  ];

  const openDrilldown = (next: Drilldown) => {
    setDrilldown(next);
    setDetailPage(1);
  };

  const drilldownRows = !drilldown
    ? []
    : rows.filter(row => {
        if (drilldown.zone && row.center.zone !== drilldown.zone) return false;
        switch (drilldown.key) {
          case 'totalCenters': return true;
          case 'received': return Boolean(row.detail);
          case 'pendingToReceive': return !row.detail;
          case 'totalNodes':
          case 'totalCameras':
          case 'estimatedMbPerHour':
            return Boolean(row.detail);
          case 'approved': return row.detail?.approvalStatus === 'approved';
          case 'pendingApproval': return row.detail?.approvalStatus === 'pending';
          case 'pendingSurveillanceApproval': return row.detail?.approvalStatus === 'surveillance_pending';
          case 'sentBack': return row.detail?.approvalStatus === 'returned';
          case 'reopened': return Boolean(row.center.cctvEditEnabled);
          case 'over150Mb': return (getRequirementMb(row) ?? 0) > 150;
          case 'over150MbPendingApproval':
            return Boolean(row.detail &&
              (getRequirementMb(row) ?? 0) > 150 &&
              row.detail.approvalStatus === 'pending');
          case 'requirementBand': return matchesBand(row, drilldown.bandKey || '');
        }
      });
  const detailPageCount = Math.max(1, Math.ceil(drilldownRows.length / PAGE_SIZE));
  const currentDetailPage = Math.min(detailPage, detailPageCount);
  const detailRows = drilldownRows.slice((currentDetailPage - 1) * PAGE_SIZE, currentDetailPage * PAGE_SIZE);

  const metricCards: Array<{ key: DrilldownKey; label: string; value: string; hint: string; color: string }> = [
    { key: 'totalCenters', label: 'TC Centers', value: metrics.totalCenters.toLocaleString('en-IN'), hint: 'In the selected filters', color: 'border-slate-200' },
    { key: 'received', label: 'CCTV Data Received', value: metrics.received.toLocaleString('en-IN'), hint: 'Latest revision exists', color: 'border-blue-200' },
    { key: 'pendingToReceive', label: 'Pending to Receive', value: metrics.pendingToReceive.toLocaleString('en-IN'), hint: 'No CCTV Details submitted', color: 'border-amber-200' },
    { key: 'pendingApproval', label: 'Pending Approval', value: metrics.pendingApproval.toLocaleString('en-IN'), hint: 'Awaiting ROM/ZOM decision', color: 'border-orange-200' },
    { key: 'pendingSurveillanceApproval', label: 'Pending Surveillance Approval', value: metrics.pendingSurveillanceApproval.toLocaleString('en-IN'), hint: 'Awaiting Surveillance Team decision', color: 'border-violet-200' },
    { key: 'sentBack', label: 'Sent Back', value: metrics.sentBack.toLocaleString('en-IN'), hint: 'Needs resubmission', color: 'border-rose-200' },
    { key: 'reopened', label: 'Reopened to Edit', value: metrics.reopened.toLocaleString('en-IN'), hint: 'Unlocked; awaiting updated data', color: 'border-purple-200' },
    { key: 'approved', label: 'Approved', value: metrics.approved.toLocaleString('en-IN'), hint: 'Latest revision approved', color: 'border-emerald-200' },
    { key: 'totalNodes', label: 'Nodes in Received Data', value: metrics.totalNodes.toLocaleString('en-IN'), hint: 'Sum across latest revisions', color: 'border-cyan-200' },
    { key: 'totalCameras', label: 'Cameras in Received Data', value: metrics.totalCameras.toLocaleString('en-IN'), hint: 'Sum across latest revisions', color: 'border-teal-200' },
    { key: 'estimatedMbPerHour', label: 'Estimated Total MB / Hour', value: metrics.estimatedMbPerHour.toLocaleString('en-IN', { maximumFractionDigits: 2 }), hint: 'Camera count × calculated per-camera rate', color: 'border-indigo-200' },
    { key: 'over150Mb', label: 'Above 150 MB', value: metrics.over150Mb.toLocaleString('en-IN'), hint: 'Latest CCTV requirement', color: 'border-red-200' },
    { key: 'over150MbPendingApproval', label: '>150 MB Pending Approval', value: metrics.over150MbPendingApproval.toLocaleString('en-IN'), hint: 'Requires ROM/ZOM decision', color: 'border-red-300' },
  ];

  if (drilldown) {
    return (
      <section id="hdd-requirement-tab-panel" role="tabpanel" aria-labelledby="hdd-requirement-tab-dashboard">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{drilldown.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{drilldownRows.length} matching TC Center records.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canOpenMasterData && (
              <Button variant="outline" onClick={() => navigate('/hdd-pendrive-requirement/master-data')}>Open Master Data</Button>
            )}
            <Button variant="outline" onClick={() => setDrilldown(null)}>Back to Dashboard</Button>
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <SortableTable className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50">
                  {['Zone', 'State', 'City', 'TC Code', 'TC Name', 'TC Status', 'Nodes', 'CCTV Setup', 'Camera Count', 'Footage MB / Camera / Hr', 'Approval Status', 'Date', 'Open'].map(label => (
                    <th key={label} className="whitespace-nowrap px-3 py-3 text-left text-xs font-semibold text-gray-600">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detailRows.length === 0 ? (
                  <tr><td colSpan={13} className="px-4 py-8 text-center text-gray-400">No records match this dashboard selection.</td></tr>
                ) : detailRows.map(row => {
                  const status = getHddDashboardStatusLabel(row.detail?.approvalStatus);
                  return (
                    <tr key={row.center.id} className="border-t hover:bg-gray-50">
                      <td className="whitespace-nowrap px-3 py-3">{row.center.zone}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.center.state}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.center.city}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{row.center.tcCode}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.center.tcName}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.center.tcStatus}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.detail?.nodes ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.detail?.cctvSetupType ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.detail?.cameraCount ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.detail
                        ? getRequirementMb(row) ?? '—'
                        : '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3"><Badge variant={statusVariants[status]}>{status}</Badge></td>
                      <td className="whitespace-nowrap px-3 py-3">{row.dataDate || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {row.detail?.approvalStatus === 'pending' && canOpenApproval ? (
                          <Button variant="outline" size="sm" onClick={() => navigate('/hdd-pendrive-requirement/approval')}>Approval</Button>
                        ) : row.detail?.approvalStatus === 'surveillance_pending' && canOpenSurveillanceApproval ? (
                          <Button variant="outline" size="sm" onClick={() => navigate('/hdd-pendrive-requirement/surveillance-approval')}>Surveillance Approval</Button>
                        ) : canOpenCCTV ? (
                          <Button variant="outline" size="sm" onClick={() => navigate('/hdd-pendrive-requirement/cctv-details')}>CCTV Details</Button>
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </SortableTable>
          </div>
          <TablePagination
            page={currentDetailPage}
            pageSize={PAGE_SIZE}
            totalItems={drilldownRows.length}
            onPageChange={setDetailPage}
          />
        </div>
      </section>
    );
  }

  return (
    <section id="hdd-requirement-tab-panel" role="tabpanel" aria-labelledby="hdd-requirement-tab-dashboard">
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Latest CCTV revision per TC Code. Date filters use submission date, or TC Center creation date when data has not been received.
        </p>
      </div>

      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <FilterDrawer activeFilters={activeFilters} onClearAll={resetFilters}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Zone"
              value={filters.zone}
              onChange={event => updateFilter('zone', event.target.value)}
              options={options(data.tcCenters.map(center => center.zone))}
              placeholder="All Zones"
            />
            <Select
              label="State"
              value={filters.state}
              onChange={event => updateFilter('state', event.target.value)}
              options={options(centersInZone.map(center => center.state))}
              placeholder="All States"
            />
            <Select
              label="City"
              value={filters.city}
              onChange={event => updateFilter('city', event.target.value)}
              options={options(centersInState.map(center => center.city))}
              placeholder="All Cities"
            />
            <Select
              label="TC Status"
              value={filters.tcStatus}
              onChange={event => updateFilter('tcStatus', event.target.value)}
              options={options(centersInCity.map(center => center.tcStatus))}
              placeholder="All Statuses"
            />
            <Input label="From Date" type="date" max={filters.endDate || undefined} value={filters.startDate} onChange={event => updateFilter('startDate', event.target.value)} />
            <Input label="To Date" type="date" min={filters.startDate || undefined} value={filters.endDate} onChange={event => updateFilter('endDate', event.target.value)} />
          </div>
        </FilterDrawer>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metricCards.map(card => (
          <button
            key={card.key}
            type="button"
            onClick={() => openDrilldown({ key: card.key, title: `${card.label} Details` })}
            className={`rounded-xl border-l-4 ${card.color} bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500`}
          >
            <span className="block text-sm font-medium text-slate-600">{card.label}</span>
            <span className="mt-1 block text-2xl font-bold text-slate-900">{card.value}</span>
            <span className="mt-1 block text-xs text-slate-500">{card.hint}</span>
          </button>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b px-4 py-3">
            <h2 className="font-semibold text-slate-800">Approval &amp; Requirement by Zone</h2>
            <p className="mt-1 text-xs text-slate-500">Pending and sent-back counts use each TC Code&apos;s latest revision.</p>
          </div>
          <div className="overflow-x-auto">
            <SortableTable className="w-full text-sm">
              <thead><tr className="bg-gray-50">
                {['Zone', 'Centers', 'Received', 'Pending Data', 'Approved', 'Pending Approval', 'Pending Surveillance', 'Sent Back', 'Reopened', '>150 MB', '>150 MB Pending'].map(label => (
                  <th key={label} className="whitespace-nowrap px-3 py-3 text-left text-xs font-semibold text-gray-600">{label}</th>
                ))}
              </tr></thead>
              <tbody>
                {zoneStats.length === 0 ? (
                  <tr><td colSpan={11} className="px-4 py-8 text-center text-gray-400">No centers match the selected filters.</td></tr>
                ) : zoneStats.map(stat => (
                  <tr key={stat.zone} className="border-t">
                    <td className="whitespace-nowrap px-3 py-3 font-medium">{stat.zone}</td>
                    <td className="px-3 py-3">{stat.totalCenters}</td>
                    <td className="px-3 py-3">{stat.received}</td>
                    <td className="px-3 py-3">{stat.pendingToReceive}</td>
                    <td className="px-3 py-3">{stat.approved}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        className="font-semibold text-blue-700 hover:underline"
                        aria-label={`View ${stat.zone} pending approval records`}
                        onClick={() => openDrilldown({ key: 'pendingApproval', title: `${stat.zone} Pending Approval`, zone: stat.zone })}
                      >
                        {stat.pendingApproval}
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        className="font-semibold text-blue-700 hover:underline"
                        aria-label={`View ${stat.zone} pending Surveillance Team approval records`}
                        onClick={() => openDrilldown({ key: 'pendingSurveillanceApproval', title: `${stat.zone} Pending Surveillance Approval`, zone: stat.zone })}
                      >
                        {stat.pendingSurveillanceApproval}
                      </button>
                    </td>
                    <td className="px-3 py-3">{stat.sentBack}</td>
                    <td className="px-3 py-3">{stat.reopened}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        className="font-semibold text-blue-700 hover:underline"
                        aria-label={`View ${stat.zone} above 150 MB records`}
                        onClick={() => openDrilldown({ key: 'over150Mb', title: `${stat.zone} Above 150 MB`, zone: stat.zone })}
                      >
                        {stat.over150Mb}
                      </button>
                    </td>
                    <td className="px-3 py-3">{stat.over150MbPendingApproval}</td>
                  </tr>
                ))}
              </tbody>
            </SortableTable>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b px-4 py-3 font-semibold text-slate-800">Centers by Per-Camera Hourly Requirement</div>
          <div className="divide-y">
            {requirementBands.map(band => (
              <button
                type="button"
                key={band.key}
                onClick={() => openDrilldown({ key: 'requirementBand', title: `${band.label} Requirement Details`, bandKey: band.key })}
                className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50"
              >
                <span className="text-sm font-medium text-slate-700">{band.label}</span>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">{band.count}</span>
              </button>
            ))}
          </div>
          <p className="border-t px-4 py-3 text-xs text-slate-500">Each TC Code is counted once using its latest revision.</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="font-semibold text-slate-800">High Requirement Watchlist (&gt;150 MB)</h2>
            <p className="text-xs text-slate-500">{metrics.over150MbPendingApproval} are pending ROM/ZOM approval.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openDrilldown({ key: 'over150Mb', title: 'Above 150 MB Details' })}
          >
            View all ({highRequirementRows.length})
          </Button>
        </div>
        <div className="overflow-x-auto">
          <SortableTable className="w-full text-sm">
            <thead><tr className="bg-gray-50">
              {['Zone', 'State', 'City', 'TC Code', 'TC Name', 'Footage MB / Camera / Hr', 'Approval Status'].map(label => (
                <th key={label} className="whitespace-nowrap px-3 py-3 text-left text-xs font-semibold text-gray-600">{label}</th>
              ))}
            </tr></thead>
            <tbody>
              {highPageRows.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No TC Centers are above 150 MB for the selected filters.</td></tr>
              ) : highPageRows.map(row => {
                const status = getHddDashboardStatusLabel(row.detail?.approvalStatus);
                return (
                  <tr key={row.center.id} className="border-t hover:bg-gray-50">
                    <td className="whitespace-nowrap px-3 py-3">{row.center.zone}</td>
                    <td className="whitespace-nowrap px-3 py-3">{row.center.state}</td>
                    <td className="whitespace-nowrap px-3 py-3">{row.center.city}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{row.center.tcCode}</td>
                    <td className="whitespace-nowrap px-3 py-3">{row.center.tcName}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold">{row.detail
                      ? getRequirementMb(row) ?? '—'
                      : '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3"><Badge variant={statusVariants[status]}>{status}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </SortableTable>
        </div>
        <TablePagination
          page={currentHighPage}
          pageSize={PAGE_SIZE}
          totalItems={highRequirementRows.length}
          onPageChange={setHighRequirementPage}
        />
      </div>
    </section>
  );
}
