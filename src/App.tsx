import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FilterProvider } from './context/FilterContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/layout/Layout';
import { Loader2 } from 'lucide-react';
import LoginPage from './pages/LoginPage';
import RequirementsPage from './pages/requirements/RequirementsPage';
import VendorsPage from './pages/vendors/VendorsPage';
import RecordsPage from './pages/records/RecordsPage';
import InstallationFormPage from './pages/installation/InstallationFormPage';
import BulkUploadPage from './pages/installation/BulkUploadPage';
import ExecutiveDashboard from './pages/dashboard/ExecutiveDashboard';
import FinancialDashboard from './pages/dashboard/FinancialDashboard';
import OperationsDashboard from './pages/dashboard/OperationsDashboard';
import VendorDashboard from './pages/dashboard/VendorDashboard';
import VenueDashboard from './pages/dashboard/VenueDashboard';
import InsightsDashboard from './pages/dashboard/InsightsDashboard';
import UserManagementPage from './pages/users/UserManagementPage';
import ConfigurableParametersPage from './pages/configuration/ConfigurableParametersPage';
import ApprovalAlertCriteriaPage from './pages/users/ApprovalAlertCriteriaPage';
import ApprovalsPage from './pages/approvals/ApprovalsPage';
import WorkorderPage from './pages/workorders/WorkorderPage';
import InstallationStatusPage from './pages/installations/InstallationStatusPage';
import PostExamObservationPage from './pages/observations/PostExamObservationPage';
import ReportsPage from './pages/reports/ReportsPage';
import MasterTempDataPage from './pages/master-data/MasterTempDataPage';
import HddPendriveRequirementPage from './pages/requirements/HddPendriveRequirementPage';
import NotificationPage from './pages/notifications/NotificationPage';
import CCTVConfigurationStandardPage from './pages/requirements/CCTVConfigurationStandardPage';
import { getAccessibleHddTabs } from './pages/requirements/hddPendriveTabs';
import { getLandingPath } from './utils/landingPath';

function WorkspaceLoading() {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#f5f8fe] px-6 text-slate-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.18),_transparent_56%)]" />
      <section className="relative flex max-w-sm flex-col items-center text-center" role="status" aria-live="polite">
        <span className="mb-7 grid h-16 w-16 place-items-center rounded-2xl border border-blue-100 bg-white shadow-xl shadow-blue-900/10">
          <Loader2 className="animate-spin text-blue-700" size={27} />
        </span>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-blue-700">iON CCTV workspace</p>
        <h1 className="mt-3 text-xl font-semibold tracking-tight">Preparing your workspace</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Restoring your demo session and loading data saved in this browser.
        </p>
        <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-blue-100">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-cyan-500 to-blue-600" />
        </div>
      </section>
    </main>
  );
}

function NoWorkspaceAccess() {
  const { currentUser, syncStatus } = useAuth();
  if (syncStatus === 'loading') return <WorkspaceLoading />;
  if (!currentUser) return <Navigate to="/login" replace />;
  return (
    <Layout>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950" role="alert">
        <h1 className="font-semibold">No workspace access assigned</h1>
        <p className="mt-1 text-sm">
          Your account does not have access to any page or tab. Ask your Super Admin to enable a workspace,
          at least one page or tab, and matching permissions for any assigned groups.
        </p>
      </div>
    </Layout>
  );
}

function ProtectedRoute({ children, viewerAllowed = false, zonalAllowed = false, approvalAllowed = false, permission, permissions }: {
  children: React.ReactNode;
  viewerAllowed?: boolean;
  zonalAllowed?: boolean;
  approvalAllowed?: boolean;
  permission?: string;
  permissions?: string[];
}) {
  const { currentUser, syncStatus, can } = useAuth();
  if (syncStatus === 'loading') return <WorkspaceLoading />;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (currentUser.role === 'viewer' && !viewerAllowed) {
    return <Navigate to="/dashboard/executive" replace />;
  }
  if (currentUser.role === 'zonal_user' && !zonalAllowed) {
    return <Navigate to="/requirements" replace />;
  }
  if ((currentUser.role === 'surveillance_head' || currentUser.role === 'enablement_head') && !approvalAllowed) {
    return <Navigate to="/approvals" replace />;
  }
  if (approvalAllowed && !can('view_approvals')) {
    return <Navigate to="/dashboard/executive" replace />;
  }
  const hasPermission = permission
    ? can(permission)
    : permissions
      ? currentUser.role === 'super_admin' || currentUser.role === 'sub_admin' || permissions.some(can)
      : true;
  if (!hasPermission) {
    return (
      <Layout>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900" role="alert">
          You do not have access to this page. Contact your Super Admin if you need access.
        </div>
      </Layout>
    );
  }
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  const { currentUser, syncStatus, can } = useAuth();

  if (syncStatus === 'loading') return <WorkspaceLoading />;

  const accessibleHddTabs = getAccessibleHddTabs(currentUser?.role, can);
  const landingPath = currentUser ? getLandingPath(currentUser.role, can) : '/login';

  return (
    <Routes>
      <Route path="/login" element={currentUser ? <Navigate to={landingPath} replace /> : <LoginPage />} />
      <Route path="/no-access" element={<NoWorkspaceAccess />} />
      <Route path="/dashboard/executive"  element={<ProtectedRoute viewerAllowed permission="page:dashboard.executive"><ExecutiveDashboard /></ProtectedRoute>} />
      <Route path="/dashboard/financial"  element={<ProtectedRoute viewerAllowed permission="page:dashboard.financial"><FinancialDashboard /></ProtectedRoute>} />
      <Route path="/dashboard/operations" element={<ProtectedRoute viewerAllowed permission="page:dashboard.operations"><OperationsDashboard /></ProtectedRoute>} />
      <Route path="/dashboard/vendor"     element={<ProtectedRoute permission="page:dashboard.vendor"><VendorDashboard /></ProtectedRoute>} />
      <Route path="/dashboard/venue"      element={<ProtectedRoute viewerAllowed permission="page:dashboard.venue"><VenueDashboard /></ProtectedRoute>} />
      <Route path="/dashboard/insights"   element={<ProtectedRoute viewerAllowed zonalAllowed permission="page:dashboard.insights"><InsightsDashboard /></ProtectedRoute>} />
      <Route path="/requirements"         element={<ProtectedRoute zonalAllowed permission="page:requirements"><RequirementsPage /></ProtectedRoute>} />
      <Route path="/vendors"              element={<ProtectedRoute viewerAllowed zonalAllowed permission="page:vendors"><VendorsPage /></ProtectedRoute>} />
      <Route path="/records"              element={<ProtectedRoute zonalAllowed permission="page:records"><RecordsPage /></ProtectedRoute>} />
      <Route path="/master-temp-data"     element={<ProtectedRoute zonalAllowed permission="page:records"><MasterTempDataPage /></ProtectedRoute>} />
      <Route path="/workorders"           element={<ProtectedRoute zonalAllowed permission="page:workorders"><WorkorderPage /></ProtectedRoute>} />
      <Route path="/installation-status"  element={<ProtectedRoute zonalAllowed permission="page:installation-status"><InstallationStatusPage /></ProtectedRoute>} />
      <Route path="/approvals"            element={<ProtectedRoute approvalAllowed permission="page:approvals"><ApprovalsPage /></ProtectedRoute>} />
      <Route path="/post-exam-observations" element={<ProtectedRoute permission="page:post-exam-observations"><PostExamObservationPage /></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute viewerAllowed zonalAllowed permission="page:reports"><ReportsPage /></ProtectedRoute>} />
      <Route path="/camera-configuration-standard" element={<ProtectedRoute permission="hdd:cctv-details:view"><CCTVConfigurationStandardPage /></ProtectedRoute>} />
      <Route path="/hdd-pendrive-requirement/*" element={<ProtectedRoute viewerAllowed zonalAllowed permissions={accessibleHddTabs.map(tab => tab.permission)}><HddPendriveRequirementPage /></ProtectedRoute>} />
      <Route path="/notifications" element={<ProtectedRoute viewerAllowed zonalAllowed permission="page:notifications"><NotificationPage category="temp-cctv" /></ProtectedRoute>} />
      <Route path="/configurable-parameters" element={<ProtectedRoute permission="manage_users"><ConfigurableParametersPage /></ProtectedRoute>} />
      <Route path="/users"                element={<ProtectedRoute permission="manage_users"><UserManagementPage /></ProtectedRoute>} />
      <Route path="/approval-alert-criteria" element={<ProtectedRoute permission="manage_users"><ApprovalAlertCriteriaPage /></ProtectedRoute>} />
      <Route path="/installation/new"     element={<ProtectedRoute zonalAllowed permission="records:create"><InstallationFormPage /></ProtectedRoute>} />
      <Route path="/installation/edit/:id" element={<ProtectedRoute zonalAllowed permission="records:edit"><InstallationFormPage /></ProtectedRoute>} />
      <Route path="/installation/bulk"    element={<ProtectedRoute permission="records:bulk"><BulkUploadPage /></ProtectedRoute>} />
      <Route path="/"  element={<Navigate to={landingPath} replace />} />
      <Route path="*"  element={<Navigate to={landingPath} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <FilterProvider>
          <BrowserRouter basename="/tempcctv">
            <AppRoutes />
          </BrowserRouter>
        </FilterProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
