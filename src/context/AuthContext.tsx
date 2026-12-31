import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { User, AppData, AuditAction } from '../types';
import {
  changeManagedUserPassword,
  createManagedUser,
  getInitialData,
  isApiConfigured,
  loadData,
  loginUser,
  logoutUser,
  recordExportAudit,
  restoreSession,
  saveData,
} from '../utils/storage';
import { BUILT_IN_ROLE_PERMISSIONS, permissionModule, userAssignedZones } from '../utils/permissions';

export type SyncStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'error';

interface AuthContextType {
  currentUser: User | null;
  data: AppData;
  syncStatus: SyncStatus;
  syncError: string;
  isApiConfigured: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  createUserAccount: (user: User, password: string, accessRole?: AppData['accessRoles'][number]) => Promise<User>;
  changeUserPassword: (userId: string, password: string) => Promise<void>;
  updateData: (updater: (prev: AppData) => AppData) => void;
  addAuditLog: (action: AuditAction, entityType: string, entityId: string, before?: unknown, after?: unknown) => void;
  can: (action: string) => boolean;
  reloadFromGitHub: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData>(getInitialData());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('loading');
  const [syncError, setSyncError] = useState('');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveGeneration = useRef(0);
  const signedInUser = currentUser ? data.users.find(user => user.id === currentUser.id) || currentUser : null;
  const assignedGroups = useMemo(() => signedInUser && signedInUser.role !== 'super_admin'
    ? data.userGroups.filter(group => (signedInUser.groupIds || []).includes(group.id) || group.userIds.includes(signedInUser.id))
    : [], [signedInUser, data.userGroups]);
  const customRole = signedInUser?.customRoleId
    ? data.accessRoles.find(role => role.id === signedInUser.customRoleId)
    : undefined;
  const rolePolicy = useMemo(() => signedInUser?.role === 'custom'
    ? customRole
    : signedInUser
      ? {
          allZones: signedInUser.role !== 'zonal_user',
          zones: signedInUser.role === 'zonal_user' && signedInUser.zone ? [signedInUser.zone] : [],
          permissions: BUILT_IN_ROLE_PERMISSIONS[signedInUser.role] || [],
        }
      : undefined, [signedInUser, customRole]);
  const zonePolicy = useMemo(() => rolePolicy
    ? userAssignedZones(rolePolicy, assignedGroups)
    : { allZones: false, zones: [] as string[] }, [rolePolicy, assignedGroups]);
  const visibleData = useMemo(() => {
    if (!signedInUser || zonePolicy.allZones) return data;
    const requirements = data.requirements.filter(requirement => zonePolicy.zones.includes(requirement.zone));
    const requirementIds = new Set(requirements.map(requirement => requirement.id));
    const installations = data.installations.filter(record => requirementIds.has(record.requirementId));
    const installationIds = new Set(installations.map(record => record.id));
    const hddAdmin = signedInUser.role === 'super_admin' || signedInUser.role === 'sub_admin';
    const tcCenters = hddAdmin
      ? data.tcCenters
      : data.tcCenters.filter(center => zonePolicy.zones.includes(center.zone));
    const tcCodes = new Set(tcCenters.map(center => center.tcCode.trim().toLocaleLowerCase()));
    return {
      ...data,
      requirements,
      tcCenters,
      cctvDetails: hddAdmin
        ? data.cctvDetails
        : data.cctvDetails.filter(detail => tcCodes.has(detail.tcCode.trim().toLocaleLowerCase())),
      vendors: data.vendors.filter(vendor => zonePolicy.zones.includes(vendor.zone)),
      installations,
      examDates: data.examDates.filter(date => installationIds.has(date.installationRecordId)),
      postExamObservations: data.postExamObservations.filter(observation =>
        installationIds.has(observation.installationRecordId)
      ),
      quotations: data.quotations.filter(quotation => installationIds.has(quotation.installationRecordId)),
      quoteRevisions: data.quoteRevisions.filter(revision => installationIds.has(revision.installationRecordId)),
      approvalEvents: data.approvalEvents.filter(event => installationIds.has(event.installationRecordId)),
      blanketApprovals: data.blanketApprovals.map(approval => ({
        ...approval,
        installationRecordIds: approval.installationRecordIds.filter(id => installationIds.has(id)),
      })).filter(approval => approval.installationRecordIds.length > 0),
    };
  }, [data, signedInUser, zonePolicy]);

  // Load data on mount
  useEffect(() => {
    setSyncStatus('loading');
    restoreSession().then(session => {
      if (!session) {
        setData(getInitialData());
        setSyncStatus('idle');
        return;
      }
      setCurrentUser(session.user);
      setData(session.data);
      setSyncStatus('idle');
    }).catch(e => {
      setSyncStatus('error');
      setSyncError((e as Error).message);
    });
  }, []);

  const reloadFromGitHub = useCallback(async () => {
    setSyncStatus('loading');
    setSyncError('');
    try {
      const loaded = await loadData();
      setData(loaded);
      setSyncStatus('idle');
    } catch (e) {
      setSyncStatus('error');
      setSyncError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const refreshTimer = window.setInterval(() => {
      void loadData().then(loaded => {
        setData(loaded);
      }).catch(error => {
        setSyncStatus('error');
        setSyncError((error as Error).message);
      });
    }, 60_000);
    return () => window.clearInterval(refreshTimer);
  }, [currentUser]);

  const updateData = useCallback((updater: (prev: AppData) => AppData) => {
    setData(prev => {
      const next = updater(prev);
      const generation = ++saveGeneration.current;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSyncStatus('saving');
      saveTimer.current = setTimeout(() => {
        void saveData(next).then(saved => {
          if (generation !== saveGeneration.current) return;
          setData(saved);
          setSyncStatus('saved');
          setTimeout(() => {
            if (generation === saveGeneration.current) setSyncStatus('idle');
          }, 2000);
        }).catch(error => {
          if (generation !== saveGeneration.current) return;
          setSyncStatus('error');
          setSyncError((error as Error).message);
        });
      }, 800);
      return next;
    });
  }, []);

  const addAuditLog = useCallback((
    action: AuditAction, entityType: string, entityId: string,
    before?: unknown, after?: unknown
  ) => {
    if (action === 'EXPORT') {
      void recordExportAudit(entityType, entityId).then(setData).catch(error => {
        setSyncStatus('error');
        setSyncError((error as Error).message);
      });
      return;
    }
    const auditSnapshot = (value: unknown) => {
      if (entityType !== 'TCCenterCCTVDetail' || !value || typeof value !== 'object') return value;
      const stripImageData = (item: unknown): unknown => {
        if (Array.isArray(item)) return item.map(stripImageData);
        if (!item || typeof item !== 'object') return item;
        return Object.fromEntries(Object.entries(item)
          .filter(([key]) => key.toLocaleLowerCase() !== 'dataurl')
          .map(([key, nestedValue]) => [key, stripImageData(nestedValue)]));
      };
      return stripImageData(value);
    };
    setData(prev => {
      const next = {
        ...prev,
        auditLogs: [...prev.auditLogs, {
          id: uuidv4(),
          userId: currentUser?.id || 'system',
          userEmail: currentUser?.email,
          action, entityType, entityId,
          beforeJson: before ? JSON.stringify(auditSnapshot(before)) : undefined,
          afterJson: after ? JSON.stringify(auditSnapshot(after)) : undefined,
          timestamp: new Date().toISOString(),
        }],
      };
      return next;
    });
  }, [currentUser]);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    try {
      const session = await loginUser(email, password);
      setSyncStatus('loading');
      setData(session.data);
      setCurrentUser(session.user);
      setSyncError('');
      setSyncStatus('idle');
      return true;
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      if (status === 401) return false;
      setSyncStatus('error');
      setSyncError((error as Error).message);
      throw error;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setCurrentUser(null);
      setData(getInitialData());
      setSyncStatus('idle');
    }
  }, []);

  const createUserAccount = useCallback((user: User, password: string, accessRole?: AppData['accessRoles'][number]) => (
    createManagedUser(user, password, accessRole)
  ), []);

  const changeUserPassword = useCallback((userId: string, password: string) => (
    changeManagedUserPassword(userId, password)
  ), []);

  const can = useCallback((action: string): boolean => {
    if (!signedInUser) return false;
    const isSuperAdmin = signedInUser.role === 'super_admin';
    if (action === 'manage_users' || action === 'manage_access') return isSuperAdmin;

    const rolePermissions = signedInUser.role === 'custom'
      ? customRole?.permissions || []
      : BUILT_IN_ROLE_PERMISSIONS[signedInUser.role] || [];
    const permissionForAction: Record<string, string[]> = {
      create_installation: ['records:create'],
      edit_installation: ['records:edit'],
      upload_requirements: ['requirements:import'],
      delete_requirements: ['requirements:delete'],
      manage_requirements: ['requirements:manage'],
      upload_vendors: ['vendors:import'],
      delete_vendors: ['vendors:delete'],
      manage_vendors: ['vendors:manage'],
      bulk_records: ['records:bulk'],
      view_approvals: ['page:approvals'],
      approve_surveillance: ['approvals:surveillance'],
      approve_enablement: ['approvals:enablement'],
      view_dashboard: ['page:dashboard.executive', 'page:dashboard.financial', 'page:dashboard.operations', 'page:dashboard.vendor', 'page:dashboard.venue', 'page:dashboard.insights'],
      export_data: ['workspace:backup'],
    };
    const requested = permissionForAction[action] || [action];
    const hasRolePermission = requested.some(permission => {
      const module = permissionModule(permission);
      return rolePermissions.includes(permission) && (!module || rolePermissions.includes(module));
    });
    if (!hasRolePermission) return false;
    if (assignedGroups.length > 0 && !requested.some(permission =>
      assignedGroups.every(group => {
        const module = permissionModule(permission);
        return group.permissions.includes(permission) && (!module || group.permissions.includes(module));
      })
    )) return false;
    return true;
  }, [signedInUser, customRole, assignedGroups]);

  return (
    <AuthContext.Provider value={{
      currentUser: signedInUser, data: visibleData, syncStatus, syncError,
      isApiConfigured: isApiConfigured(),
      login, logout, createUserAccount, changeUserPassword, updateData, addAuditLog, can, reloadFromGitHub,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

// The provider and its matching hook intentionally share this context module.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
