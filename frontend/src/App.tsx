import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Cpu,
  FileText,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  RefreshCw,
  Shield,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CorporateWebsite } from './components/CorporateWebsite';
import { LoginView } from './components/LoginView';
import { OverviewAndReports } from './components/OverviewAndReports';
import { CypCutQueue } from './components/CypCutQueue';
import { InvoicingModule } from './components/InvoicingModule';
import { DocumentsView, StaffView } from './components/DocumentsAndStaff';
import {
  ChangePasswordPage,
  RolesAndAuditView,
  WebsiteCmsView,
} from './components/CmsAndRoles';
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_BASIC_RATES,
  INITIAL_CMS_CONTENT,
  INITIAL_CMS_PROJECTS,
  INITIAL_CYPCUT_JOBS,
  INITIAL_DOCUMENTS,
  INITIAL_INQUIRIES,
  INITIAL_INVOICES,
  INITIAL_LASER_MACHINES,
  INITIAL_STAFF,
  ROLE_META,
} from './data/mockData';
import {
  apiRequest,
  checkBackendHealth,
  downloadAuditCsv,
  downloadAuthenticatedFile,
  getAuthToken,
  setAuthToken,
  triggerLocalBridgeUsbSync,
  triggerLocalCypCutOpen,
} from './lib/api';
import { useI18n } from './lib/i18n';
import {
  PersistentOutboxItem,
  clearOfflineSessionOnly,
  ensureDefaultLocalUsers,
  hashPasswordLocal,
  loadCachedSession,
  loadOfflineSnapshot,
  offlineDb,
  saveCachedSession,
  saveOfflineSnapshot,
  verifyLocalLogin,
} from './lib/offlineDb';
import {
  AuditLogEntry,
  BasicRate,
  CmsContent,
  CmsProject,
  CypCutJob,
  DashboardTab,
  DocumentItem,
  Invoice,
  InvoiceLineItem,
  LaserMachine,
  PaymentRecord,
  StaffMember,
  UserAccount,
  UserRole,
  WebsiteInquiry,
  getInvoiceConfirmedPaid,
  getInvoiceConfirmedPct,
  getInvoiceTotal,
} from './types';

interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  title: string;
  role: UserRole;
  standalone?: boolean;
}

interface BootstrapPayload {
  cmsContent: CmsContent | null;
  projects: CmsProject[];
  inquiries: WebsiteInquiry[];
  staff: StaffMember[];
  documents: DocumentItem[];
  basicRates: BasicRate[];
  invoices: Invoice[];
  jobs: CypCutJob[];
  machines?: LaserMachine[];
  auditLogs: AuditLogEntry[];
  users?: UserAccount[];
}

const nowStamp = () => {
  const d = new Date();
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
};

function exportLocalAuditCsv(logs: AuditLogEntry[], category?: string) {
  const filtered =
    category && category !== 'ALL'
      ? logs.filter((l) => (l.category || 'SYSTEM') === category)
      : logs;
  const csvCell = (val: unknown) => {
    const str =
      val === null || val === undefined
        ? ''
        : typeof val === 'object'
        ? JSON.stringify(val)
        : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const header = [
    'Seq',
    'Timestamp',
    'Category',
    'Event Code',
    'Severity',
    'Actor',
    'Actor Email',
    'Role',
    'Target',
    'Amount (PKR)',
    'Action',
    'Before State',
    'After State',
    'SHA-256 Entry Hash',
  ];
  const rows = filtered.map((l) =>
    [
      l.seq ?? '',
      l.timestamp,
      l.category || 'SYSTEM',
      l.eventCode || 'GENERAL',
      l.severity,
      l.actor,
      l.actorEmail || '',
      l.role,
      l.target,
      l.amountPkr ?? '',
      l.action,
      l.beforeState ?? '',
      l.afterState ?? '',
      l.entryHash || '',
    ]
      .map(csvCell)
      .join(',')
  );
  const blob = new Blob([[header.join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `qaswa-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const { lang, setLang, t } = useI18n();
  const [surface, setSurface] = useState<'website' | 'login' | 'dashboard'>('website');
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Backend & Offline/Standalone State
  const [backendConnected, setBackendConnected] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('Local');
  const [syncQueue, setSyncQueue] = useState<PersistentOutboxItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  // Core Domain State
  const [cmsContent, setCmsContent] = useState<CmsContent>(INITIAL_CMS_CONTENT);
  const [projects, setProjects] = useState<CmsProject[]>(INITIAL_CMS_PROJECTS);
  const [inquiries, setInquiries] = useState<WebsiteInquiry[]>(INITIAL_INQUIRIES);
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF);
  const [documents, setDocuments] = useState<DocumentItem[]>(INITIAL_DOCUMENTS);
  const [basicRates, setBasicRates] = useState<BasicRate[]>(INITIAL_BASIC_RATES);
  const [invoices, setInvoices] = useState<Invoice[]>(INITIAL_INVOICES);
  const [jobs, setJobs] = useState<CypCutJob[]>(INITIAL_CYPCUT_JOBS);
  const [machines, setMachines] = useState<LaserMachine[]>(INITIAL_LASER_MACHINES);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [users, setUsers] = useState<UserAccount[]>([]);

  const isAuthenticated = Boolean(currentUser);
  const role: UserRole = currentUser?.role || 'MACHINE_OPERATOR';
  const liveOnline = backendConnected && !isOffline && !currentUser?.standalone;

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4800);
  };

  const defaultTabForRole = (r: UserRole): DashboardTab =>
    r === 'MACHINE_OPERATOR' ? 'cypcut' : r === 'DESIGNER' ? 'documents' : 'overview';

  const appendLocalAudit = async (entry: {
    category: string;
    eventCode: string;
    action: string;
    target: string;
    severity?: AuditLogEntry['severity'];
    amountPkr?: number | null;
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
  }) => {
    const stamp = nowStamp();
    const actorName = currentUser?.fullName || ROLE_META[role].userName;
    const actorEmail = currentUser?.email || null;
    const seq = auditLogs.reduce((m, l) => Math.max(m, l.seq || 0), 0) + 1;
    const rawHashInput = `${seq}|${stamp}|${entry.category}|${entry.eventCode}|${actorName}|${entry.target}|${entry.amountPkr ?? ''}|${JSON.stringify(entry.beforeState ?? null)}|${JSON.stringify(entry.afterState ?? null)}`;
    const entryHash = await hashPasswordLocal(rawHashInput);
    const next: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      seq,
      timestamp: stamp,
      category: entry.category,
      eventCode: entry.eventCode,
      actor: actorName,
      actorEmail,
      role,
      action: entry.action,
      target: entry.target,
      amountPkr: entry.amountPkr ?? null,
      beforeState: entry.beforeState ?? null,
      afterState: entry.afterState ?? null,
      ipAddress: 'local-browser',
      entryHash,
      severity: entry.severity || 'info',
    };
    setAuditLogs((prev) => [next, ...prev]);
  };

  const loadLocalUsersIntoState = async () => {
    const localList = await ensureDefaultLocalUsers();
    setUsers(
      localList.map(({ id, email, fullName, title, role: r, isActive }) => ({
        id,
        email,
        fullName,
        title,
        role: r,
        isActive,
      }))
    );
  };

  const applyBootstrap = async (data: BootstrapPayload) => {
    const nextCms = data.cmsContent || cmsContent;
    const nextProjects = data.projects || projects;
    const nextInquiries = data.inquiries || [];
    const nextStaff = data.staff || [];
    const nextDocs = data.documents || [];
    const nextRates = data.basicRates || [];
    const nextInvoices = data.invoices || [];
    const nextJobs = data.jobs || [];
    const nextMachines =
      data.machines && data.machines.length > 0 ? data.machines : machines;
    const nextLogs = data.auditLogs || [];

    setCmsContent(nextCms);
    setProjects(nextProjects);
    setInquiries(nextInquiries);
    setStaff(nextStaff);
    setDocuments(nextDocs);
    setBasicRates(nextRates);
    setInvoices(nextInvoices);
    setJobs(nextJobs);
    setMachines(nextMachines);
    setAuditLogs(nextLogs);
    if (data.users) setUsers(data.users);
    setLastSyncedAt(new Date().toTimeString().slice(0, 5));

    try {
      await saveOfflineSnapshot({
        cmsContent: nextCms,
        projects: nextProjects,
        inquiries: nextInquiries,
        staff: nextStaff,
        documents: nextDocs,
        basicRates: nextRates,
        invoices: nextInvoices,
        jobs: nextJobs,
        machines: nextMachines,
        auditLogs: nextLogs,
      });
    } catch {
      // IndexedDB unavailable in private browsing mode
    }
  };

  const refreshFromBackend = async () => {
    try {
      const data = await apiRequest<BootstrapPayload>('/api/bootstrap');
      await applyBootstrap(data);
    } catch {
      // keep current state if temporarily unreachable
    }
  };

  // Auto-persist every domain change to IndexedDB when running offline/standalone
  useEffect(() => {
    if (!hydratedRef.current) return;
    saveOfflineSnapshot({
      cmsContent,
      projects,
      inquiries,
      staff,
      documents,
      basicRates,
      invoices,
      jobs,
      auditLogs,
    }).catch(() => {});
  }, [cmsContent, projects, inquiries, staff, documents, basicRates, invoices, jobs, auditLogs]);

  // Startup: hydrate local IndexedDB snapshot, check Office Server API, restore JWT or Standalone session
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [persistedOutbox, cachedSnap] = await Promise.all([
          offlineDb.outbox.orderBy('timestamp').toArray(),
          loadOfflineSnapshot(),
        ]);
        if (active) {
          setSyncQueue(persistedOutbox);
          if (cachedSnap) {
            setCmsContent(cachedSnap.cmsContent);
            setProjects(cachedSnap.projects);
            setInquiries(cachedSnap.inquiries);
            setStaff(cachedSnap.staff);
            setDocuments(cachedSnap.documents);
            setBasicRates(cachedSnap.basicRates);
            setInvoices(cachedSnap.invoices);
            setJobs(cachedSnap.jobs);
            if (cachedSnap.machines && cachedSnap.machines.length > 0) {
              setMachines(cachedSnap.machines);
            }
            setAuditLogs(cachedSnap.auditLogs);
          }
        }
      } catch {
        // ignore
      }

      const ok = await checkBackendHealth();
      if (!active) return;
      setBackendConnected(ok);

      if (ok) {
        try {
          const site = await apiRequest<{ cmsContent: CmsContent | null; projects: CmsProject[] }>(
            '/api/public/site'
          );
          if (active) {
            if (site.cmsContent) setCmsContent(site.cmsContent);
            if (site.projects?.length) setProjects(site.projects);
          }
        } catch {
          // keep cached/default public content
        }

        if (getAuthToken()) {
          try {
            const me = await apiRequest<{ user: SessionUser }>('/api/auth/me');
            if (!active) return;
            setCurrentUser(me.user);
            setActiveTab(defaultTabForRole(me.user.role));
            setSurface('dashboard');
            await saveCachedSession(me.user).catch(() => {});
            const snap = await apiRequest<BootstrapPayload>('/api/bootstrap');
            if (active) await applyBootstrap(snap);
          } catch {
            setAuthToken(null);
            await saveCachedSession(null).catch(() => {});
          }
        }
      } else {
        // Office Server unreachable — restore standalone/offline session seamlessly if signed in
        await loadLocalUsersIntoState().catch(() => {});
        const cachedSession = await loadCachedSession().catch(() => undefined);
        if (active && cachedSession) {
          setCurrentUser({
            id: cachedSession.id,
            email: cachedSession.email,
            fullName: cachedSession.fullName,
            title: cachedSession.title,
            role: cachedSession.role,
            standalone: true,
          });
          setIsOffline(true);
          setActiveTab(defaultTabForRole(cachedSession.role));
          setSurface('dashboard');
        }
      }

      if (active) hydratedRef.current = true;
    })();

    const handleOnline = () => {
      checkBackendHealth().then((alive) => setBackendConnected(alive));
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const queueOfflineChange = async (
    entity: string,
    action: string,
    payload: Record<string, unknown> = {}
  ) => {
    const item: PersistentOutboxItem = {
      id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      entity,
      action,
      timestamp: new Date().toISOString(),
      payload,
    };
    setSyncQueue((prev) => [...prev, item]);
    try {
      await offlineDb.outbox.put(item);
    } catch {
      // ignore
    }
  };

  const handleLogin = async (email: string, password: string): Promise<string | null> => {
    const apiAlive = await checkBackendHealth();
    setBackendConnected(apiAlive);

    if (apiAlive) {
      try {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        setCurrentUser({ ...res.user, standalone: false });
        setIsOffline(false);
        setShowChangePassword(false);
        setActiveTab(defaultTabForRole(res.user.role));
        setSurface('dashboard');
        await saveCachedSession({ ...res.user, standalone: false }).catch(() => {});

        const snap = await apiRequest<BootstrapPayload>('/api/bootstrap');
        await applyBootstrap(snap);
        notify(`Signed in to live Office Server as ${res.user.fullName}.`);
        return null;
      } catch (err) {
        return (err as Error).message || 'Invalid credentials';
      }
    }

    // Standalone Local-First Authentication when Office Server is not set up or unreachable
    const localRes = await verifyLocalLogin(email, password);
    if (!localRes.user) {
      return localRes.error || 'Invalid credentials';
    }

    const sessionUser: SessionUser = {
      id: localRes.user.id,
      email: localRes.user.email,
      fullName: localRes.user.fullName,
      title: localRes.user.title,
      role: localRes.user.role,
      standalone: true,
    };
    setAuthToken(null);
    setCurrentUser(sessionUser);
    setIsOffline(true);
    setShowChangePassword(false);
    setActiveTab(defaultTabForRole(sessionUser.role));
    setSurface('dashboard');
    await saveCachedSession(sessionUser).catch(() => {});
    await loadLocalUsersIntoState().catch(() => {});
    await appendLocalAudit({
      category: 'AUTH',
      eventCode: 'LOGIN_STANDALONE',
      action: `Signed in (Standalone Mode) as ${sessionUser.email}`,
      target: 'AUTH-SESSION',
      severity: 'info',
    });
    notify(
      `Signed in (Standalone Local Mode) as ${sessionUser.fullName} — all data saves locally in IndexedDB and syncs once your Office Server connects.`
    );
    return null;
  };

  const handleLogout = async () => {
    setAuthToken(null);
    await clearOfflineSessionOnly().catch(() => {});
    setCurrentUser(null);
    setShowChangePassword(false);
    setSurface('login');
  };

  // RBAC Navigation Filtering (Bilingual)
  const allowedTabs = useMemo<
    {
      id: DashboardTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
    }[]
  >(() => {
    const heldCount = jobs.filter((j) => j.releaseStatus === 'PAYMENT_HOLD').length;
    const newInqCount = inquiries.filter((i) => i.status === 'New').length;
    const pendingPayCount = invoices
      .filter((i) => i.docType === 'Invoice')
      .flatMap((i) => i.payments)
      .filter((p) => p.confirmationStatus === 'PENDING').length;
    const all: {
      id: DashboardTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      roles: UserRole[];
      badge?: string;
    }[] = [
      {
        id: 'overview',
        label: t('tab.overview'),
        icon: LayoutDashboard,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER'],
      },
      {
        id: 'cypcut',
        label: t('tab.cypcut'),
        icon: Cpu,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR'],
        badge: heldCount > 0 ? `${heldCount} Held` : undefined,
      },
      {
        id: 'invoicing',
        label: t('tab.invoicing'),
        icon: Receipt,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'],
        badge: pendingPayCount > 0 ? `${pendingPayCount} Pending` : undefined,
      },
      {
        id: 'documents',
        label: t('tab.documents'),
        icon: FileText,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR'],
      },
      {
        id: 'staff',
        label: t('tab.staff'),
        icon: Users,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR'],
      },
      {
        id: 'cms',
        label: t('tab.cms'),
        icon: Globe,
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER'],
        badge: newInqCount > 0 ? `${newInqCount} New` : undefined,
      },
      {
        id: 'roles',
        label: t('tab.roles'),
        icon: Shield,
        roles: ['SUPER_ADMIN', 'ADMIN'],
      },
    ];
    return all.filter((item) => item.roles.includes(role));
  }, [role, jobs, inquiries, invoices, t]);

  // Offline <-> Online Sync Reconciliation
  const handleToggleOffline = async () => {
    if (!isOffline && backendConnected) {
      setIsOffline(true);
      notify('Offline Mode enabled — changes are saved in local IndexedDB until synced.');
      return;
    }

    const alive = await checkBackendHealth();
    setBackendConnected(alive);
    if (!alive) {
      notify('Office Server not detected yet — continuing smoothly in Standalone Local Mode.');
      return;
    }

    if (!getAuthToken()) {
      notify('Office Server is now online! Sign out and sign back in to establish a live JWT sync session.');
      return;
    }

    setIsOffline(false);
    setIsSyncing(true);

    try {
      const queued = await offlineDb.outbox.orderBy('timestamp').toArray();
      const mutationsToPush = queued.length > 0 ? queued : syncQueue;
      if (mutationsToPush.length > 0) {
        const res = await apiRequest<{ ok: boolean; applied: number }>('/api/sync/push', {
          method: 'POST',
          body: JSON.stringify({
            mutations: mutationsToPush.map((m) => ({
              id: m.id,
              entity: m.entity,
              action: m.action,
              payload: m.payload || {},
            })),
          }),
        });
        await offlineDb.outbox.clear().catch(() => {});
        setSyncQueue([]);
        await refreshFromBackend();
        notify(`Synced ${res.applied} queued offline change(s) to PostgreSQL.`);
      } else {
        await refreshFromBackend();
        notify('Connected to live PostgreSQL.');
      }
    } catch (e) {
      notify(`Sync error: ${(e as Error).message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  // Local 50% Gate Evaluator (used in Standalone / Offline Mode)
  const evaluateJobsLocal = (updatedInv: Invoice, triggeredBy: string) => {
    const pct = getInvoiceConfirmedPct(updatedInv);
    const unlocked: string[] = [];
    const held: string[] = [];

    setJobs((prevJobs) =>
      prevJobs.map((job) => {
        if (job.invoiceId !== updatedInv.id) return job;
        if (pct >= 50 && job.releaseStatus === 'PAYMENT_HOLD') {
          unlocked.push(job.jobCode);
          return {
            ...job,
            releaseStatus: 'RELEASED',
            productionStatus: 'Sent to CypCut',
            folderState: 'C:\\QaswaJobs\\Pending\\',
            releasedBy: triggeredBy,
            releasedAt: nowStamp(),
          };
        }
        if (
          pct < 50 &&
          job.releaseStatus === 'RELEASED' &&
          (job.productionStatus === 'Queued' || job.productionStatus === 'Sent to CypCut')
        ) {
          held.push(job.jobCode);
          return {
            ...job,
            releaseStatus: 'PAYMENT_HOLD',
            productionStatus: 'Queued',
            folderState: 'C:\\QaswaJobs\\Held\\',
          };
        }
        return job;
      })
    );
    return { unlocked, held };
  };

  // Basic Rate Setup Handlers
  const handleAddRate = async (rate: Omit<BasicRate, 'id' | 'updatedAt'>) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') return;
    if (liveOnline) {
      try {
        await apiRequest('/api/rates', { method: 'POST', body: JSON.stringify(rate) });
        await refreshFromBackend();
        notify(`Saved basic rate: ${rate.material} (${rate.gauge}) — PKR ${rate.ratePerFoot}/rft`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const created: BasicRate = {
      ...rate,
      id: `rate-${Date.now()}`,
      updatedAt: new Date().toISOString().slice(0, 10),
      pendingSync: true,
    };
    setBasicRates((prev) => [created, ...prev]);
    await queueOfflineChange('BasicRate', 'CREATE', rate as unknown as Record<string, unknown>);
    await appendLocalAudit({
      category: 'RATE_CARD',
      eventCode: 'RATE_ADDED',
      action: `Added basic rate: ${rate.material} ${rate.gauge} ${rate.machineWork} @ PKR ${rate.ratePerFoot}/rft`,
      target: 'RATE-CARD',
      amountPkr: rate.ratePerFoot,
      afterState: rate as unknown as Record<string, unknown>,
    });
    notify(`Saved basic rate locally: ${rate.material} (${rate.gauge}) — PKR ${rate.ratePerFoot}/rft`);
  };

  const handleUpdateRate = async (rateId: string, ratePerFoot: number) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') return;
    if (liveOnline) {
      try {
        await apiRequest(`/api/rates/${rateId}`, {
          method: 'PATCH',
          body: JSON.stringify({ ratePerFoot }),
        });
        await refreshFromBackend();
        notify(`Updated basic rate to PKR ${ratePerFoot}/rft.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const prevRate = basicRates.find((r) => r.id === rateId);
    setBasicRates((prev) =>
      prev.map((r) =>
        r.id === rateId
          ? { ...r, ratePerFoot, updatedAt: new Date().toISOString().slice(0, 10), pendingSync: true }
          : r
      )
    );
    await queueOfflineChange('BasicRate', 'UPDATE', { rateId, ratePerFoot });
    if (prevRate) {
      await appendLocalAudit({
        category: 'RATE_CARD',
        eventCode: 'RATE_UPDATED',
        action: `Updated basic rate ${prevRate.material} ${prevRate.gauge}: PKR ${prevRate.ratePerFoot} → PKR ${ratePerFoot}/rft`,
        target: 'RATE-CARD',
        severity: 'warning',
        amountPkr: ratePerFoot,
        beforeState: { ratePerFoot: prevRate.ratePerFoot },
        afterState: { ratePerFoot, deltaPkr: ratePerFoot - prevRate.ratePerFoot },
      });
    }
    notify(`Updated basic rate locally to PKR ${ratePerFoot}/rft.`);
  };

  const handleDeleteRate = async (rateId: string) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') return;
    if (liveOnline) {
      try {
        await apiRequest(`/api/rates/${rateId}`, { method: 'DELETE' });
        await refreshFromBackend();
        notify('Removed basic rate.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const prevRate = basicRates.find((r) => r.id === rateId);
    setBasicRates((prev) => prev.filter((r) => r.id !== rateId));
    if (prevRate) {
      await appendLocalAudit({
        category: 'RATE_CARD',
        eventCode: 'RATE_DELETED',
        action: `Removed basic rate: ${prevRate.material} ${prevRate.gauge}`,
        target: 'RATE-CARD',
        severity: 'warning',
        amountPkr: prevRate.ratePerFoot,
        beforeState: prevRate as unknown as Record<string, unknown>,
      });
    }
    notify('Removed basic rate locally.');
  };

  // Quotations & Invoices
  const handleCreateInvoice = async (data: {
    docType: 'Quotation' | 'Invoice';
    clientCompany: string;
    clientName: string;
    clientTaxId: string;
    items: Omit<InvoiceLineItem, 'id'>[];
    adjustmentAmount?: number;
    adjustmentNote?: string;
    taxRatePct?: number;
  }) => {
    if (liveOnline) {
      try {
        const created = await apiRequest<Invoice>('/api/invoices', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        await refreshFromBackend();
        notify(`Saved ${created.docType} ${created.invoiceNumber} to PostgreSQL.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const maxNum = invoices.reduce((max, i) => {
      const parts = i.invoiceNumber.split('-');
      const n = parseInt(parts[parts.length - 1] || '0', 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 148);
    const prefix = data.docType === 'Quotation' ? 'QT' : 'QF';
    const docNum = `${prefix}-${new Date().getFullYear()}-${String(maxNum + 1).padStart(4, '0')}`;
    const created: Invoice = {
      id: `inv-${Date.now()}`,
      docType: data.docType,
      invoiceNumber: docNum,
      provisionalNumber: docNum,
      clientCompany: data.clientCompany,
      clientName: data.clientName || 'Procurement Desk',
      clientTaxId: data.clientTaxId,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      taxRatePct: data.taxRatePct ?? 0,
      adjustmentAmount: data.adjustmentAmount || 0,
      adjustmentNote: data.adjustmentNote || undefined,
      items: data.items.map((item, idx) => ({ ...item, id: `li-${Date.now()}-${idx}` })),
      payments: [],
      pendingSync: true,
    };
    const totalPkr = getInvoiceTotal(created);
    setInvoices((prev) => [created, ...prev]);
    await queueOfflineChange(data.docType, 'CREATE', {
      ...data,
      provisionalNumber: docNum,
    } as unknown as Record<string, unknown>);
    await appendLocalAudit({
      category: 'INVOICE',
      eventCode: data.docType === 'Quotation' ? 'QUOTATION_CREATED' : 'INVOICE_CREATED',
      action: `Created ${data.docType} ${docNum} for ${data.clientCompany} — PKR ${totalPkr.toLocaleString()}`,
      target: docNum,
      amountPkr: totalPkr,
      afterState: { invoiceNumber: docNum, clientCompany: data.clientCompany, totalPkr, items: created.items },
    });
    notify(`Saved ${data.docType} ${docNum} locally.`);
  };

  const handleUpdateInvoice = async (
    invoiceId: string,
    data: {
      clientCompany: string;
      clientName: string;
      clientTaxId: string;
      items: Omit<InvoiceLineItem, 'id'>[];
      adjustmentAmount?: number;
      adjustmentNote?: string;
      taxRatePct?: number;
    }
  ) => {
    if (liveOnline) {
      try {
        const updated = await apiRequest<Invoice>(`/api/invoices/${invoiceId}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        await refreshFromBackend();
        notify(`Updated ${updated.docType} ${updated.invoiceNumber}.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const existing = invoices.find((i) => i.id === invoiceId);
    if (!existing) return;
    const oldTotal = getInvoiceTotal(existing);
    const updated: Invoice = {
      ...existing,
      clientCompany: data.clientCompany,
      clientName: data.clientName || 'Procurement Desk',
      clientTaxId: data.clientTaxId,
      adjustmentAmount: data.adjustmentAmount || 0,
      adjustmentNote: data.adjustmentNote,
      taxRatePct: data.taxRatePct ?? 0,
      items: data.items.map((it, idx) => ({ ...it, id: `li-${Date.now()}-${idx}` })),
      pendingSync: true,
    };
    const newTotal = getInvoiceTotal(updated);
    const delta = newTotal - oldTotal;
    setInvoices((prev) => prev.map((i) => (i.id === invoiceId ? updated : i)));
    if (updated.docType === 'Invoice') {
      evaluateJobsLocal(updated, currentUser?.fullName || 'Admin');
    }
    await appendLocalAudit({
      category: 'INVOICE',
      eventCode: updated.docType === 'Quotation' ? 'QUOTATION_EDITED' : 'INVOICE_EDITED',
      action: `Edited ${updated.docType} ${updated.invoiceNumber} (${updated.clientCompany}): PKR ${oldTotal.toLocaleString()} → PKR ${newTotal.toLocaleString()}`,
      target: updated.invoiceNumber,
      severity: delta !== 0 ? 'warning' : 'info',
      amountPkr: newTotal,
      beforeState: { totalPkr: oldTotal, adjustmentAmount: existing.adjustmentAmount || 0, taxRatePct: existing.taxRatePct },
      afterState: { totalPkr: newTotal, adjustmentAmount: updated.adjustmentAmount || 0, taxRatePct: updated.taxRatePct, deltaPkr: delta },
    });
    notify(`Updated ${updated.docType} ${updated.invoiceNumber} locally.`);
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    if (liveOnline) {
      try {
        await apiRequest(`/api/invoices/${invoiceId}`, { method: 'DELETE' });
        await refreshFromBackend();
        notify('Deleted document from PostgreSQL.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) return;
    if (target.payments.some((p) => p.confirmationStatus === 'CONFIRMED')) {
      notify('Cannot delete an invoice with confirmed payments. Reverse payments first.');
      return;
    }
    if (jobs.some((j) => j.invoiceId === invoiceId)) {
      notify('Cannot delete an invoice linked to active CypCut machine jobs.');
      return;
    }
    const totalPkr = getInvoiceTotal(target);
    setInvoices((prev) => prev.filter((i) => i.id !== invoiceId));
    await appendLocalAudit({
      category: 'INVOICE',
      eventCode: target.docType === 'Quotation' ? 'QUOTATION_DELETED' : 'INVOICE_DELETED',
      action: `Deleted ${target.docType} ${target.invoiceNumber} (${target.clientCompany}) — PKR ${totalPkr.toLocaleString()}`,
      target: target.invoiceNumber,
      severity: 'critical',
      amountPkr: totalPkr,
      beforeState: { invoiceNumber: target.invoiceNumber, clientCompany: target.clientCompany, totalPkr },
    });
    notify(`Deleted ${target.invoiceNumber} locally.`);
  };

  const handleConvertQuotation = async (invoiceId: string) => {
    if (liveOnline) {
      try {
        const updated = await apiRequest<Invoice>(`/api/invoices/${invoiceId}/convert`, {
          method: 'POST',
        });
        await refreshFromBackend();
        notify(`Converted to Invoice ${updated.invoiceNumber}.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target || target.docType === 'Invoice') return;
    const officialNum = target.invoiceNumber.replace(/^QT-/, 'QF-');
    const totalPkr = getInvoiceTotal(target);
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId ? { ...inv, docType: 'Invoice', invoiceNumber: officialNum } : inv
      )
    );
    await appendLocalAudit({
      category: 'INVOICE',
      eventCode: 'QUOTATION_CONVERTED',
      action: `Converted Quotation ${target.invoiceNumber} → Invoice ${officialNum} (PKR ${totalPkr.toLocaleString()})`,
      target: officialNum,
      severity: 'success',
      amountPkr: totalPkr,
      beforeState: { docType: 'Quotation', invoiceNumber: target.invoiceNumber },
      afterState: { docType: 'Invoice', invoiceNumber: officialNum, totalPkr },
    });
    notify(`Converted to Invoice ${officialNum} locally.`);
  };

  const handleRecordPayment = async (
    invoiceId: string,
    payment: Omit<PaymentRecord, 'id' | 'recordedBy' | 'confirmationStatus'> & {
      confirmImmediately?: boolean;
    }
  ) => {
    if (liveOnline) {
      try {
        const res = await apiRequest<{ unlockedJobs?: string[] }>(
          `/api/invoices/${invoiceId}/payments`,
          {
            method: 'POST',
            body: JSON.stringify({ ...payment, idempotencyKey: `pay-${Date.now()}` }),
          }
        );
        await refreshFromBackend();
        if (payment.confirmImmediately && (role === 'SUPER_ADMIN' || role === 'ADMIN')) {
          notify(
            res.unlockedJobs && res.unlockedJobs.length > 0
              ? `Payment recorded & confirmed → Auto-released to CypCut (${res.unlockedJobs.join(', ')})!`
              : 'Payment recorded & confirmed by Admin.'
          );
        } else {
          notify('Payment submitted to Bill Confirmations queue (Pending Admin verification).');
        }
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    const canDirectConfirm =
      Boolean(payment.confirmImmediately) && (role === 'SUPER_ADMIN' || role === 'ADMIN');
    const actorName = currentUser?.fullName || ROLE_META[role].userName;
    const nextPay: PaymentRecord = {
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference,
      date: payment.date,
      id: `pay-${Date.now()}`,
      recordedBy: actorName,
      confirmationStatus: canDirectConfirm ? 'CONFIRMED' : 'PENDING',
      confirmedBy: canDirectConfirm ? actorName : undefined,
      confirmedAt: canDirectConfirm ? nowStamp() : undefined,
      pendingSync: true,
    };
    const updatedInv: Invoice = { ...inv, payments: [...inv.payments, nextPay], pendingSync: true };
    const beforePct = getInvoiceConfirmedPct(inv);
    const afterPct = getInvoiceConfirmedPct(updatedInv);

    setInvoices((prev) => prev.map((item) => (item.id === invoiceId ? updatedInv : item)));
    let unlockedJobs: string[] = [];
    if (canDirectConfirm) {
      unlockedJobs = evaluateJobsLocal(updatedInv, actorName).unlocked;
    }
    await queueOfflineChange('Payment', 'CREATE', {
      invoiceId,
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference,
      date: payment.date,
    });
    await appendLocalAudit({
      category: 'FINANCE',
      eventCode: canDirectConfirm ? 'PAYMENT_RECORDED_AND_CONFIRMED' : 'PAYMENT_RECORDED',
      action: canDirectConfirm
        ? `Admin recorded & confirmed payment PKR ${payment.amount.toLocaleString()} (${payment.method} · ${payment.reference}) on ${inv.invoiceNumber} — ${beforePct}% → ${afterPct}%`
        : `Recorded pending payment PKR ${payment.amount.toLocaleString()} (${payment.method} · ${payment.reference}) on ${inv.invoiceNumber}`,
      target: inv.invoiceNumber,
      severity: canDirectConfirm ? 'success' : 'info',
      amountPkr: payment.amount,
      beforeState: { confirmedPct: beforePct, confirmedPaidPkr: getInvoiceConfirmedPaid(inv) },
      afterState: {
        confirmationStatus: nextPay.confirmationStatus,
        confirmedPct: afterPct,
        confirmedPaidPkr: getInvoiceConfirmedPaid(updatedInv),
        unlockedJobs,
      },
    });
    notify(
      canDirectConfirm
        ? unlockedJobs.length > 0
          ? `Payment confirmed → Unlocked CypCut (${unlockedJobs.join(', ')})!`
          : 'Payment recorded & confirmed locally.'
        : 'Payment submitted to Bill Confirmations queue.'
    );
  };

  const handleConfirmPayment = async (invoiceId: string, paymentId: string) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') return;
    if (liveOnline) {
      try {
        const res = await apiRequest<{ unlockedJobs: string[] }>(
          `/api/payments/${paymentId}/confirm`,
          { method: 'POST' }
        );
        await refreshFromBackend();
        notify(
          res.unlockedJobs.length > 0
            ? `Payment confirmed → Auto-released to CypCut Bridge (${res.unlockedJobs.join(', ')})!`
            : 'Payment confirmed in PostgreSQL.'
        );
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const inv = invoices.find((i) => i.id === invoiceId);
    const pay = inv?.payments.find((p) => p.id === paymentId);
    if (!inv || !pay) return;
    const actorName = currentUser?.fullName || ROLE_META[role].userName;
    const beforePct = getInvoiceConfirmedPct(inv);
    const updatedInv: Invoice = {
      ...inv,
      payments: inv.payments.map((p) =>
        p.id === paymentId
          ? { ...p, confirmationStatus: 'CONFIRMED', confirmedBy: actorName, confirmedAt: nowStamp() }
          : p
      ),
    };
    const afterPct = getInvoiceConfirmedPct(updatedInv);
    setInvoices((prev) => prev.map((item) => (item.id === invoiceId ? updatedInv : item)));
    const { unlocked } = evaluateJobsLocal(updatedInv, actorName);
    await appendLocalAudit({
      category: 'FINANCE',
      eventCode: 'PAYMENT_CONFIRMED',
      action: `Admin confirmed bill payment PKR ${pay.amount.toLocaleString()} (${pay.method} · ${pay.reference}) on ${inv.invoiceNumber} — ${beforePct}% → ${afterPct}%`,
      target: inv.invoiceNumber,
      severity: 'success',
      amountPkr: pay.amount,
      beforeState: { confirmationStatus: pay.confirmationStatus, confirmedPct: beforePct },
      afterState: { confirmationStatus: 'CONFIRMED', confirmedPct: afterPct, unlockedJobs: unlocked },
    });
    notify(
      unlocked.length > 0
        ? `Bill payment confirmed (${afterPct}%) → Unlocked ${unlocked.join(', ')}!`
        : `Bill payment confirmed (${afterPct}%).`
    );
  };

  const handleReversePayment = async (invoiceId: string, paymentId: string) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') return;
    if (liveOnline) {
      try {
        await apiRequest(`/api/payments/${paymentId}/reverse`, { method: 'POST' });
        await refreshFromBackend();
        notify('Payment reversed — CypCut release gate re-evaluated.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const inv = invoices.find((i) => i.id === invoiceId);
    const pay = inv?.payments.find((p) => p.id === paymentId);
    if (!inv || !pay) return;
    const actorName = currentUser?.fullName || ROLE_META[role].userName;
    const beforePct = getInvoiceConfirmedPct(inv);
    const updatedInv: Invoice = {
      ...inv,
      payments: inv.payments.map((p) =>
        p.id === paymentId ? { ...p, confirmationStatus: 'REVERSED' } : p
      ),
    };
    const afterPct = getInvoiceConfirmedPct(updatedInv);
    setInvoices((prev) => prev.map((item) => (item.id === invoiceId ? updatedInv : item)));
    const { held } = evaluateJobsLocal(updatedInv, actorName);
    await appendLocalAudit({
      category: 'FINANCE',
      eventCode: 'PAYMENT_REVERSED',
      action: `Reversed bill payment PKR ${pay.amount.toLocaleString()} (${pay.method} · ${pay.reference}) on ${inv.invoiceNumber} — ${beforePct}% → ${afterPct}%`,
      target: inv.invoiceNumber,
      severity: 'critical',
      amountPkr: pay.amount,
      beforeState: { confirmationStatus: pay.confirmationStatus, confirmedPct: beforePct },
      afterState: { confirmationStatus: 'REVERSED', confirmedPct: afterPct, affectedJobs: held },
    });
    notify(
      held.length > 0
        ? `Payment reversed (${afterPct}%) → Quarantined ${held.join(', ')} to Held\\!`
        : 'Payment reversed — CypCut gate re-evaluated.'
    );
  };

  // CypCut Actions
  const handleAdvanceJobStatus = async (
    jobId: string,
    nextStatus: CypCutJob['productionStatus']
  ) => {
    const job = jobs.find((j) => j.id === jobId);
    let bridgeNote = '';

    if (nextStatus === 'Cutting' && job) {
      const bridgeRes = await triggerLocalCypCutOpen(job.id, job.filename);
      if (bridgeRes.ok) {
        bridgeNote = ` · Launched locally via ${bridgeRes.method}`;
      } else if (bridgeRes.error) {
        bridgeNote = ` · ${bridgeRes.error}`;
      }
    }

    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/jobs/${jobId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ productionStatus: nextStatus }),
        });
        await refreshFromBackend();
        notify(`${job?.jobCode || 'Job'} → ${nextStatus}${bridgeNote}`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }

    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const nextFolder: CypCutJob['folderState'] =
          nextStatus === 'Cutting'
            ? 'C:\\QaswaJobs\\InProgress\\'
            : nextStatus === 'Completed'
            ? 'C:\\QaswaJobs\\Completed\\'
            : j.folderState;
        return { ...j, productionStatus: nextStatus, folderState: nextFolder };
      })
    );
    if (job) {
      await appendLocalAudit({
        category: 'CYPCUT',
        eventCode: 'CYPCUT_STATUS_CHANGED',
        action: `Updated ${job.jobCode} status → ${nextStatus}`,
        target: job.jobCode,
      });
    }
    notify(`${job?.jobCode || 'Job'} → ${nextStatus}${bridgeNote}`);
  };

  const handleOverrideRelease = async (jobId: string, reason: string) => {
    if (role !== 'SUPER_ADMIN') return;
    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/jobs/${jobId}/override`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
        await refreshFromBackend();
        notify('Audited Super Admin override saved — job released to CypCut Bridge.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const target = jobs.find((j) => j.id === jobId);
    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? {
              ...j,
              releaseStatus: 'OVERRIDE_RELEASED',
              productionStatus: 'Sent to CypCut',
              folderState: 'C:\\QaswaJobs\\Pending\\',
              releasedBy: currentUser?.fullName || 'Super Admin',
              releasedAt: nowStamp(),
              overrideReason: reason,
            }
          : j
      )
    );
    if (target) {
      await appendLocalAudit({
        category: 'CYPCUT',
        eventCode: 'CYPCUT_OVERRIDE_RELEASED',
        action: `SUPER ADMIN OVERRIDE RELEASE: "${reason}"`,
        target: target.jobCode,
        severity: 'critical',
      });
    }
    notify('Audited Super Admin override saved locally.');
  };

  const handleReassignJobMachine = async (jobId: string, machineId: string) => {
    const targetMachine = machines.find((m) => m.id === machineId);
    const job = jobs.find((j) => j.id === jobId);
    if (!targetMachine || !job) return;

    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/jobs/${jobId}/machine`, {
          method: 'PATCH',
          body: JSON.stringify({ machineId }),
        });
        await refreshFromBackend();
        notify(`${job.jobCode} reassigned to ${targetMachine.name}.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }

    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? { ...j, machineId: targetMachine.id, machineName: targetMachine.name }
          : j
      )
    );
    await appendLocalAudit({
      category: 'CYPCUT',
      eventCode: 'CYPCUT_MACHINE_ASSIGNED',
      action: `Reassigned ${job.jobCode} from ${job.machineName} → ${targetMachine.name}`,
      target: job.jobCode,
    });
    notify(`${job.jobCode} reassigned to ${targetMachine.name}.`);
  };

  const handleCreateMachine = async (data: {
    code: string;
    name: string;
    powerKw: string;
    bedSize: string;
  }) => {
    if (liveOnline) {
      try {
        await apiRequest('/api/cypcut/machines', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        await refreshFromBackend();
        notify(`Added CNC Laser Machine ${data.code} (${data.name}).`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const created: LaserMachine = {
      id: `laser-${Date.now()}`,
      code: data.code.toUpperCase(),
      name: data.name,
      powerKw: data.powerKw,
      bedSize: data.bedSize,
      isActive: true,
    };
    setMachines((prev) => [...prev, created]);
    await appendLocalAudit({
      category: 'CYPCUT',
      eventCode: 'CYPCUT_MACHINE_CREATED',
      action: `Added CNC Laser Machine ${created.code} — ${created.name}`,
      target: created.code,
      severity: 'success',
    });
    notify(`Added CNC Laser Machine ${created.code} locally.`);
  };

  const handleUpdateMachine = async (
    machineId: string,
    patch: Partial<Pick<LaserMachine, 'code' | 'name' | 'powerKw' | 'bedSize' | 'isActive'>>
  ) => {
    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/machines/${machineId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        await refreshFromBackend();
        notify('Updated CNC Laser Machine settings.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    setMachines((prev) =>
      prev.map((m) => (m.id === machineId ? { ...m, ...patch } : m))
    );
    notify('Updated CNC Laser Machine locally.');
  };

  const handleToggleMachineUsb = async (
    machineId: string,
    enabled: boolean,
    reason?: string
  ) => {
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      notify('Access denied: Only Admin / Super Admin can enable or disable machine USB ports.');
      return;
    }
    const target = machines.find((m) => m.id === machineId);
    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/machines/${machineId}/usb`, {
          method: 'PATCH',
          body: JSON.stringify({ enabled, reason: reason?.trim() || undefined }),
        });
        const localSync = await triggerLocalBridgeUsbSync();
        await refreshFromBackend();
        const label = enabled ? 'ENABLED' : 'LOCKED (Disabled)';
        if (localSync.ok && localSync.error) {
          notify(`USB Policy set to ${label} on ${target?.code || 'machine'} — Note: ${localSync.error}`);
        } else if (localSync.ok) {
          notify(`USB Mass Storage ${label} & enforced live on ${target?.code || 'machine'} PC.`);
        } else {
          notify(`USB Mass Storage ${label} for ${target?.code || 'machine'} (Laser PC bridge will enforce within 5s).`);
        }
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    notify('Server connection required to update machine USB security policy.');
  };

  const handleDeleteMachine = async (machineId: string) => {
    const target = machines.find((m) => m.id === machineId);
    if (liveOnline) {
      try {
        await apiRequest(`/api/cypcut/machines/${machineId}`, { method: 'DELETE' });
        await refreshFromBackend();
        notify(`Removed CNC Laser Machine ${target?.code || ''}.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    setMachines((prev) => prev.filter((m) => m.id !== machineId));
    notify(`Removed CNC Laser Machine ${target?.code || ''} locally.`);
  };

  const handleQueueDocForCypCut = async (
    doc: DocumentItem,
    invoiceIdOverride?: string,
    machineIdOverride?: string
  ) => {
    const linkedInv =
      invoices.find((i) => i.id === (invoiceIdOverride || doc.linkedInvoiceId)) || invoices[0];
    if (!linkedInv) return;
    const targetMachine =
      machines.find((m) => m.id === machineIdOverride) ||
      machines.find((m) => m.isActive) ||
      machines[0];
    if (liveOnline) {
      try {
        const created = await apiRequest<CypCutJob>('/api/cypcut/jobs', {
          method: 'POST',
          body: JSON.stringify({
            documentId: doc.id,
            invoiceId: linkedInv.id,
            machineId: targetMachine?.id,
            machineName: targetMachine?.name,
            material: 'Mild Steel (Per CAD)',
            thicknessMm: 3.0,
            quantity: 25,
          }),
        });
        await refreshFromBackend();
        setActiveTab('cypcut');
        notify(
          created.releaseStatus === 'RELEASED'
            ? `${created.jobCode} released to ${created.machineName}.`
            : `${created.jobCode} queued on ${created.machineName} in PAYMENT_HOLD (<50% deposit).`
        );
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const pct = getInvoiceConfirmedPct(linkedInv);
    const isReleased = pct >= 50;
    const code = `JOB-${new Date().getFullYear()}-${String(411 + jobs.length).padStart(4, '0')}`;
    const resolvedMachineName = targetMachine?.name || 'AORE Fiber Laser #1 (CypCut)';
    setJobs((prev) => [
      {
        id: `job-${Date.now()}`,
        jobCode: code,
        machineId: targetMachine?.id,
        machineName: resolvedMachineName,
        documentId: doc.id,
        filename: doc.filename,
        checksum: doc.checksum,
        invoiceId: linkedInv.id,
        clientCompany: linkedInv.clientCompany,
        material: 'Mild Steel (Per CAD)',
        thicknessMm: 3.0,
        quantity: 25,
        releaseStatus: isReleased ? 'RELEASED' : 'PAYMENT_HOLD',
        productionStatus: isReleased ? 'Sent to CypCut' : 'Queued',
        folderState: isReleased ? 'C:\\QaswaJobs\\Pending\\' : 'Not Transferred',
        releasedBy: isReleased ? currentUser?.fullName : undefined,
        releasedAt: isReleased ? nowStamp() : undefined,
      },
      ...prev,
    ]);
    setActiveTab('cypcut');
    await appendLocalAudit({
      category: 'CYPCUT',
      eventCode: 'CYPCUT_JOB_QUEUED',
      action: `Queued ${doc.filename} as ${code} on ${resolvedMachineName} (${isReleased ? 'RELEASED ≥50%' : 'PAYMENT_HOLD <50%'})`,
      target: code,
      severity: isReleased ? 'success' : 'warning',
    });
    notify(`${code} queued on ${resolvedMachineName} (${isReleased ? 'Released ≥50%' : 'Payment Hold <50%'}).`);
  };

  // User Management & Password Handlers (Live API + Standalone IndexedDB)
  const handleCreateUser = async (data: {
    fullName: string;
    email: string;
    password: string;
    title: string;
    role: UserRole;
  }): Promise<string | null> => {
    if (liveOnline) {
      try {
        await apiRequest('/api/users', { method: 'POST', body: JSON.stringify(data) });
        await refreshFromBackend();
        notify(`Created user account ${data.email} (${data.role}).`);
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    }
    const normalized = data.email.trim().toLowerCase();
    const existing = await offlineDb.localUsers.where('email').equals(normalized).first();
    if (existing) return 'An account with this email already exists.';
    const passwordHash = await hashPasswordLocal(data.password);
    await offlineDb.localUsers.put({
      id: `local-${Date.now()}`,
      email: normalized,
      fullName: data.fullName,
      title: data.title,
      role: data.role,
      isActive: true,
      passwordHash,
    });
    await loadLocalUsersIntoState();
    await appendLocalAudit({
      category: 'USERS',
      eventCode: 'USER_CREATED',
      action: `Created user account ${normalized} (${data.role})`,
      target: normalized,
      severity: 'success',
    });
    notify(`Created user account ${normalized} locally.`);
    return null;
  };

  const handleUpdateUser = async (
    userId: string,
    data: {
      fullName: string;
      email: string;
      title: string;
      role: UserRole;
      isActive: boolean;
      password?: string;
    }
  ): Promise<string | null> => {
    if (liveOnline) {
      try {
        const updated = await apiRequest<UserAccount>(`/api/users/${userId}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        await refreshFromBackend();
        if (currentUser && currentUser.id === userId) {
          const nextSession = {
            ...currentUser,
            fullName: updated.fullName,
            email: updated.email,
            title: updated.title,
            role: updated.role,
          };
          setCurrentUser(nextSession);
          await saveCachedSession(nextSession).catch(() => {});
        }
        notify(`Updated user account ${updated.email}.`);
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    }
    const existing = await offlineDb.localUsers.get(userId);
    if (!existing) return 'User not found.';
    const nextEmail = data.email.trim().toLowerCase();
    if (nextEmail !== existing.email) {
      const dup = await offlineDb.localUsers.where('email').equals(nextEmail).first();
      if (dup) return 'An account with this email already exists.';
    }
    const passwordHash =
      data.password && data.password.length >= 8
        ? await hashPasswordLocal(data.password)
        : existing.passwordHash;
    await offlineDb.localUsers.put({
      ...existing,
      email: nextEmail,
      fullName: data.fullName,
      title: data.title,
      role: data.role,
      isActive: data.isActive,
      passwordHash,
    });
    await loadLocalUsersIntoState();
    if (currentUser && currentUser.id === userId) {
      const nextSession = {
        ...currentUser,
        fullName: data.fullName,
        email: nextEmail,
        title: data.title,
        role: data.role,
      };
      setCurrentUser(nextSession);
      await saveCachedSession(nextSession).catch(() => {});
    }
    await appendLocalAudit({
      category: 'USERS',
      eventCode: 'USER_UPDATED',
      action: `Updated user account ${nextEmail} (${data.role})`,
      target: nextEmail,
    });
    notify(`Updated user account ${nextEmail} locally.`);
    return null;
  };

  const handleDeleteUser = async (userId: string) => {
    if (liveOnline) {
      try {
        await apiRequest(`/api/users/${userId}`, { method: 'DELETE' });
        await refreshFromBackend();
        notify('Deleted user account.');
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    if (currentUser && currentUser.id === userId) return;
    const target = await offlineDb.localUsers.get(userId);
    await offlineDb.localUsers.delete(userId);
    await loadLocalUsersIntoState();
    if (target) {
      await appendLocalAudit({
        category: 'USERS',
        eventCode: 'USER_DELETED',
        action: `Deleted user account ${target.email}`,
        target: target.email,
        severity: 'warning',
      });
    }
    notify('Deleted user account locally.');
  };

  const handleToggleUser = async (userId: string) => {
    if (liveOnline) {
      try {
        const updated = await apiRequest<UserAccount>(`/api/users/${userId}/toggle`, {
          method: 'PATCH',
        });
        await refreshFromBackend();
        notify(`${updated.email} is now ${updated.isActive ? 'Active' : 'Disabled'}.`);
        return;
      } catch (e) {
        notify(`Error: ${(e as Error).message}`);
        return;
      }
    }
    const existing = await offlineDb.localUsers.get(userId);
    if (!existing) return;
    const nextActive = !existing.isActive;
    await offlineDb.localUsers.update(userId, { isActive: nextActive });
    await loadLocalUsersIntoState();
    notify(`${existing.email} is now ${nextActive ? 'Active' : 'Disabled'}.`);
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<string | null> => {
    if (liveOnline) {
      try {
        await apiRequest('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        notify('Password updated successfully.');
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    }
    if (!currentUser) return 'Not signed in.';
    const rec = await offlineDb.localUsers.get(currentUser.id);
    if (!rec) return 'Local user record not found.';
    const curHash = await hashPasswordLocal(currentPassword);
    if (curHash !== rec.passwordHash) return 'Current password is incorrect.';
    const nextHash = await hashPasswordLocal(newPassword);
    await offlineDb.localUsers.update(currentUser.id, { passwordHash: nextHash });
    await appendLocalAudit({
      category: 'AUTH',
      eventCode: 'PASSWORD_CHANGED',
      action: 'Changed own account password',
      target: currentUser.email,
    });
    notify('Password updated locally.');
    return null;
  };

  // Surface 1: Public Corporate Website
  if (surface === 'website') {
    return (
      <CorporateWebsite
        cmsContent={cmsContent}
        projects={projects}
        onSubmitInquiry={async (inq, file) => {
          if (backendConnected) {
            try {
              let saved: WebsiteInquiry;
              if (file) {
                const fd = new FormData();
                fd.append('name', inq.name);
                fd.append('company', inq.company);
                fd.append('email', inq.email);
                fd.append('phone', inq.phone);
                fd.append('service', inq.service);
                fd.append('material', inq.material);
                fd.append('thickness', inq.thickness);
                fd.append('quantity', inq.quantity);
                fd.append('notes', inq.notes);
                fd.append('file', file);
                saved = await apiRequest<WebsiteInquiry>('/api/public/inquiries', {
                  method: 'POST',
                  body: fd,
                });
              } else {
                saved = await apiRequest<WebsiteInquiry>('/api/public/inquiries', {
                  method: 'POST',
                  body: JSON.stringify(inq),
                });
              }
              setInquiries((prev) => [saved, ...prev]);
              return;
            } catch {
              // fallback local persistence
            }
          }
          setInquiries((prev) => [
            { ...inq, id: `inq-${Date.now()}`, status: 'New', createdAt: nowStamp() },
            ...prev,
          ]);
        }}
        onEnterLogin={() => setSurface(isAuthenticated ? 'dashboard' : 'login')}
      />
    );
  }

  // Surface 2: Fixed 100vh Split-Screen Production Login
  if (surface === 'login' || !isAuthenticated || !currentUser) {
    return <LoginView onLogin={handleLogin} onBackToWebsite={() => setSurface('website')} />;
  }

  // Surface 3: Plain, Clean Production Operations Dashboard
  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#112336]">
      <aside className="no-print hidden w-60 shrink-0 flex-col border-e border-[#E5ECF3] bg-white lg:flex">
        <div className="flex h-14 items-center border-b border-[#EEF3F8] px-5">
          <img
            src="/qaswa-logo.png"
            alt="Qaswa Fabrications"
            className="h-8 w-auto object-contain"
          />
        </div>

        <nav className="flex-1 space-y-0.5 p-3">
          {allowedTabs.map((item) => {
            const Icon = item.icon;
            const active = !showChangePassword && activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setShowChangePassword(false);
                  setActiveTab(item.id);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-xs font-medium transition ${
                  active
                    ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                    : 'text-[#546A80] hover:bg-[#F5F8FB] hover:text-[#112336]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? 'text-[#2E6FA3]' : 'text-[#8FA8BF]'}`} />
                  {item.label}
                </span>
                {item.badge && (
                  <span className="font-mono-tech shrink-0 whitespace-nowrap text-[10px] font-semibold text-[#64788E]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#EEF3F8] p-3.5">
          <div className="mb-2.5 px-1">
            <div className="truncate text-xs font-semibold text-[#112336]">
              {currentUser.fullName}
            </div>
            <div className="truncate text-[11px] text-[#8396A8]">
              {ROLE_META[currentUser.role].label}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSurface('website')}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5ECF3] py-1.5 text-[11px] font-medium text-[#546A80] transition hover:border-[#79B3DB] hover:text-[#112336]"
            >
              <Globe className="h-3.5 w-3.5" />
              {t('shell.website')}
            </button>
            <button
              onClick={handleLogout}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5ECF3] py-1.5 text-[11px] font-medium text-[#546A80] transition hover:border-rose-200 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('shell.logout')}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="animate-drawer-in flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-[#E6EEF5] px-4">
              <img src="/qaswa-logo.png" alt="Qaswa Fabrications" className="h-8 w-auto" />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#546A80] active:bg-[#F5F8FB]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-[#EEF3F8] bg-[#FAFBFD] px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => {
                  handleToggleOffline();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E5ECF3] bg-white px-3 py-2 text-start text-xs font-medium text-[#334B63] active:bg-[#F2F8FC]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {isSyncing ? (
                    <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2E6FA3]" />
                  ) : !liveOnline ? (
                    <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#4F94C4]" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span className="truncate">
                    {isSyncing
                      ? t('shell.syncing')
                      : liveOnline
                      ? `${t('shell.liveDb')} · ${lastSyncedAt}`
                      : `Local DB${syncQueue.length > 0 ? ` · ${syncQueue.length} queued` : ''}`}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] font-semibold text-[#2E6FA3]">
                  {liveOnline ? 'Online' : t('shell.syncNow')}
                </span>
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {allowedTabs.map((item) => {
                const Icon = item.icon;
                const active = !showChangePassword && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowChangePassword(false);
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium transition ${
                      active
                        ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                        : 'text-[#546A80] active:bg-[#F5F8FB] active:text-[#112336]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#2E6FA3]' : 'text-[#8FA8BF]'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span className="font-mono-tech shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="safe-pb border-t border-[#EEF3F8] bg-[#FAFBFD] p-3.5">
              <div className="mb-3 flex items-center gap-2.5 px-1">
                <div className="qaswa-blue-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs">
                  {currentUser.fullName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#112336]">
                    {currentUser.fullName}
                  </div>
                  <div className="truncate text-[11px] text-[#8396A8]">
                    {ROLE_META[currentUser.role].label}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowChangePassword(true);
                  setMobileMenuOpen(false);
                }}
                className="mb-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5ECF3] bg-white py-2 text-xs font-medium text-[#475D73] active:bg-[#F2F8FC]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#4F94C4]" />
                {t('users.changePass')}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSurface('website');
                  }}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E5ECF3] bg-white py-2 text-xs font-medium text-[#546A80] active:bg-[#F2F8FC]"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {t('shell.website')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 py-2 text-xs font-medium text-rose-700 active:bg-rose-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t('shell.logout')}
                </button>
              </div>
            </div>
          </div>
          <div
            className="animate-backdrop-in flex-1 bg-[#102740]/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 border-b border-[#E5ECF3] bg-white/95 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-2 px-3.5 sm:gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5ECF3] bg-[#FAFBFD] text-[#475D73] active:bg-[#EBF4FB] lg:hidden"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>

              <span className="truncate text-sm font-bold tracking-tight text-[#112336] sm:hidden">
                {showChangePassword
                  ? t('users.changePass')
                  : allowedTabs.find((tab) => tab.id === activeTab)?.label || 'Qaswa'}
              </span>

              <button
                type="button"
                onClick={handleToggleOffline}
                title={liveOnline ? `${t('shell.liveDb')} · ${lastSyncedAt}` : 'Standalone Local DB'}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-medium transition sm:min-w-0 sm:rounded-lg sm:border-transparent sm:px-0 sm:py-0 ${
                  !liveOnline
                    ? 'border-[#DCE8F2] bg-[#F2F8FC] text-[#2E6FA3] sm:bg-transparent'
                    : 'border-emerald-200/70 bg-emerald-50/70 text-emerald-700 sm:bg-transparent sm:text-[#546A80] sm:hover:text-[#112336]'
                }`}
              >
                {isSyncing ? (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2E6FA3]" />
                ) : !liveOnline ? (
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#4F94C4]" />
                ) : (
                  <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                )}
                {syncQueue.length > 0 && !liveOnline && (
                  <span className="font-mono-tech text-[10px] font-bold sm:hidden">
                    {syncQueue.length}
                  </span>
                )}
                <span className="hidden truncate sm:inline">
                  {isSyncing
                    ? t('shell.syncing')
                    : liveOnline
                    ? `${t('shell.liveDb')} · ${lastSyncedAt}`
                    : `Standalone Mode (Local DB${syncQueue.length > 0 ? ` · ${syncQueue.length} queued` : ''}) · ${t('shell.syncNow')}`}
                </span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div className="inline-flex rounded-lg border border-[#E5ECF3] bg-[#FAFBFD] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-2 py-1 transition ${
                    lang === 'en' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80] hover:text-[#112336]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('ur')}
                  className={`rounded-md px-2 py-1 transition ${
                    lang === 'ur' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80] hover:text-[#112336]'
                  }`}
                >
                  اردو
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowChangePassword(true)}
                title={t('users.changePass')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5ECF3] bg-[#FAFBFD] px-2.5 text-xs font-medium text-[#475D73] transition hover:border-[#79B3DB] hover:text-[#112336] sm:h-auto sm:py-1.5"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#4F94C4]" />
                <span className="hidden sm:inline">{ROLE_META[currentUser.role].label}</span>
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="no-print animate-toast-in fixed inset-x-3.5 bottom-20 z-40 flex items-center justify-between gap-3 rounded-xl border border-[#244A6E] bg-[#102740]/95 px-4 py-3 text-xs font-medium text-white shadow-xl backdrop-blur-md lg:static lg:mx-8 lg:mt-4 lg:rounded-lg lg:border-[#DCE5EE] lg:bg-[#102740] lg:px-3.5 lg:py-2.5 lg:shadow-sm">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 shrink-0 text-[#79B3DB] lg:h-3.5 lg:w-3.5" />
              <span className="leading-snug">{toast}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="shrink-0 rounded-md p-1 text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:p-8 lg:pb-8">
          {showChangePassword ? (
            <ChangePasswordPage
              userEmail={currentUser.email}
              onBack={() => setShowChangePassword(false)}
              onChangePassword={handleChangePassword}
            />
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewAndReports
                  invoices={invoices}
                  staff={staff}
                  documents={documents}
                  jobs={jobs}
                  inquiries={inquiries}
                  onNavigate={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'cypcut' && (
                <CypCutQueue
                  jobs={jobs}
                  machines={machines}
                  invoices={invoices}
                  role={role}
                  isOffline={!liveOnline}
                  onAdvanceJobStatus={handleAdvanceJobStatus}
                  onOverrideRelease={handleOverrideRelease}
                  onReassignJobMachine={handleReassignJobMachine}
                  onCreateMachine={handleCreateMachine}
                  onUpdateMachine={handleUpdateMachine}
                  onToggleMachineUsb={handleToggleMachineUsb}
                  onDeleteMachine={handleDeleteMachine}
                  onGoToInvoicing={() => setActiveTab('invoicing')}
                />
              )}

              {activeTab === 'invoicing' && (
                <InvoicingModule
                  invoices={invoices}
                  basicRates={basicRates}
                  auditLogs={auditLogs}
                  role={role}
                  isOffline={!liveOnline}
                  onAddRate={handleAddRate}
                  onUpdateRate={handleUpdateRate}
                  onDeleteRate={handleDeleteRate}
                  onCreateInvoice={handleCreateInvoice}
                  onUpdateInvoice={handleUpdateInvoice}
                  onDeleteInvoice={handleDeleteInvoice}
                  onConvertQuotation={handleConvertQuotation}
                  onRecordPayment={handleRecordPayment}
                  onConfirmPayment={handleConfirmPayment}
                  onReversePayment={handleReversePayment}
                  onExportFinanceAudit={async () => {
                    if (liveOnline) {
                      try {
                        await downloadAuditCsv('FINANCE');
                        notify('Exported Finance Audit Logs CSV.');
                        return;
                      } catch {
                        // fallback local export
                      }
                    }
                    exportLocalAuditCsv(auditLogs, 'FINANCE');
                    notify('Exported Finance Audit Logs CSV.');
                  }}
                />
              )}

              {activeTab === 'documents' && (
                <DocumentsView
                  documents={documents}
                  invoices={invoices}
                  machines={machines}
                  role={role}
                  isOffline={!liveOnline}
                  onTogglePin={async (docId) => {
                    if (liveOnline) {
                      await apiRequest(`/api/documents/${docId}/pin`, { method: 'PATCH' }).catch(
                        () => {}
                      );
                      await refreshFromBackend();
                      return;
                    }
                    setDocuments((prev) =>
                      prev.map((d) =>
                        d.id === docId ? { ...d, pinnedOffline: !d.pinnedOffline } : d
                      )
                    );
                  }}
                  onUploadDoc={async (doc, file) => {
                    if (liveOnline) {
                      try {
                        if (file) {
                          const fd = new FormData();
                          fd.append('title', doc.title);
                          fd.append('category', doc.category);
                          fd.append('extension', doc.extension);
                          if (doc.linkedInvoiceId) fd.append('linkedInvoiceId', doc.linkedInvoiceId);
                          if (doc.machineId) fd.append('machineId', doc.machineId);
                          fd.append('pinnedOffline', String(doc.pinnedOffline));
                          fd.append('file', file);
                          await apiRequest('/api/documents', { method: 'POST', body: fd });
                        } else {
                          await apiRequest('/api/documents', {
                            method: 'POST',
                            body: JSON.stringify(doc),
                          });
                        }
                        await refreshFromBackend();
                        notify(`Uploaded ${doc.filename} to server vault.`);
                        return;
                      } catch (e) {
                        notify(`Error: ${(e as Error).message}`);
                        return;
                      }
                    }
                    setDocuments((prev) => [
                      {
                        ...doc,
                        id: `doc-${Date.now()}`,
                        checksum: `sha256:local-${Date.now().toString(16)}`,
                        uploadedBy: currentUser.fullName,
                        uploadedAt: nowStamp(),
                      },
                      ...prev,
                    ]);
                    await queueOfflineChange('Document', 'UPLOAD', {
                      title: doc.title,
                      filename: doc.filename,
                    });
                    notify(`Saved ${doc.filename} in local vault.`);
                  }}
                  onDownloadDoc={async (doc) => {
                    if (liveOnline) {
                      try {
                        await downloadAuthenticatedFile(doc.id, doc.filename);
                        notify(`Downloaded ${doc.filename}.`);
                      } catch (e) {
                        notify(`Download blocked: ${(e as Error).message}`);
                      }
                      return;
                    }
                    // Local record download in Standalone Mode (enforces operator 50% hold!)
                    if (role === 'MACHINE_OPERATOR') {
                      const heldJob = jobs.find(
                        (j) => j.documentId === doc.id && j.releaseStatus === 'PAYMENT_HOLD'
                      );
                      if (heldJob) {
                        notify('Download blocked: Locked until ≥50% Admin-confirmed payment.');
                        return;
                      }
                    }
                    const blob = new Blob(
                      [
                        `Qaswa Fabrications Vault Record\nTitle: ${doc.title}\nFile: ${doc.filename}\nChecksum: ${doc.checksum}\nUploaded: ${doc.uploadedAt} by ${doc.uploadedBy}\n`,
                      ],
                      { type: 'text/plain;charset=utf-8' }
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = doc.filename;
                    a.click();
                    URL.revokeObjectURL(url);
                    notify(`Downloaded ${doc.filename}.`);
                  }}
                  onQueueForCypCut={handleQueueDocForCypCut}
                />
              )}

              {activeTab === 'staff' && (
                <StaffView
                  staff={staff}
                  role={role}
                  isOffline={!liveOnline}
                  onAddStaff={async (member) => {
                    if (liveOnline) {
                      try {
                        await apiRequest('/api/staff', {
                          method: 'POST',
                          body: JSON.stringify(member),
                        });
                        await refreshFromBackend();
                        notify(`Registered ${member.name} in PostgreSQL.`);
                        return;
                      } catch (e) {
                        notify(`Error: ${(e as Error).message}`);
                        return;
                      }
                    }
                    const maxNum = staff.reduce((max, s) => {
                      const n = parseInt(s.code.replace(/\D+/g, ''), 10);
                      return Number.isFinite(n) && n > max ? n : max;
                    }, 0);
                    const code = `QF-${String(maxNum + 1).padStart(3, '0')}`;
                    setStaff((prev) => [
                      { ...member, id: `stf-${Date.now()}`, code, pendingSync: true },
                      ...prev,
                    ]);
                    await queueOfflineChange(
                      'Staff',
                      'CREATE',
                      member as unknown as Record<string, unknown>
                    );
                    notify(`Registered employee ${member.name} locally.`);
                  }}
                  onUpdateStaff={async (staffId, data) => {
                    if (liveOnline) {
                      try {
                        await apiRequest(`/api/staff/${staffId}`, {
                          method: 'PATCH',
                          body: JSON.stringify(data),
                        });
                        await refreshFromBackend();
                        notify(`Updated employee ${data.name}.`);
                        return;
                      } catch (e) {
                        notify(`Error: ${(e as Error).message}`);
                        return;
                      }
                    }
                    setStaff((prev) =>
                      prev.map((s) => (s.id === staffId ? { ...s, ...data, pendingSync: true } : s))
                    );
                    notify(`Updated employee ${data.name} locally.`);
                  }}
                  onDeleteStaff={async (staffId) => {
                    if (liveOnline) {
                      try {
                        await apiRequest(`/api/staff/${staffId}`, { method: 'DELETE' });
                        await refreshFromBackend();
                        notify('Deleted employee record.');
                        return;
                      } catch (e) {
                        notify(`Error: ${(e as Error).message}`);
                        return;
                      }
                    }
                    setStaff((prev) => prev.filter((s) => s.id !== staffId));
                    notify('Deleted employee record locally.');
                  }}
                />
              )}

              {activeTab === 'cms' && (
                <WebsiteCmsView
                  cmsContent={cmsContent}
                  projects={projects}
                  inquiries={inquiries}
                  role={role}
                  isOffline={!liveOnline}
                  onUpdateCmsContent={async (next) => {
                    if (liveOnline) {
                      await apiRequest('/api/cms/content', {
                        method: 'PATCH',
                        body: JSON.stringify(next),
                      });
                      await refreshFromBackend();
                      notify('Published website content to PostgreSQL.');
                      return;
                    }
                    setCmsContent(next);
                    notify('Saved website content locally.');
                  }}
                  onToggleProjectPublish={async (id) => {
                    if (liveOnline) {
                      await apiRequest(`/api/cms/projects/${id}`, { method: 'PATCH' });
                      await refreshFromBackend();
                      return;
                    }
                    setProjects((prev) =>
                      prev.map((p) => (p.id === id ? { ...p, published: !p.published } : p))
                    );
                  }}
                  onConvertInquiry={async (inq) => {
                    if (liveOnline) {
                      await apiRequest(`/api/cms/inquiries/${inq.id}/convert`, { method: 'POST' });
                      await refreshFromBackend();
                      setActiveTab('invoicing');
                      notify(`Converted inquiry from ${inq.company} into a rate-based Quotation.`);
                      return;
                    }
                    setInquiries((prev) =>
                      prev.map((i) => (i.id === inq.id ? { ...i, status: 'Converted' } : i))
                    );
                    const defaultRate = basicRates[0];
                    await handleCreateInvoice({
                      docType: 'Quotation',
                      clientCompany: inq.company,
                      clientName: inq.name,
                      clientTaxId: '',
                      taxRatePct: 0,
                      items: [
                        {
                          description: `${inq.service} (${inq.quantity})`,
                          material: defaultRate?.material || 'Mild Steel (MS)',
                          gauge: defaultRate?.gauge || '10G (3.0 mm)',
                          process: defaultRate?.machineWork || 'CNC Cutting',
                          qty: 200,
                          unit: 'rft',
                          unitPrice: defaultRate?.ratePerFoot || 350,
                        },
                      ],
                    });
                    setActiveTab('invoicing');
                  }}
                  onPreviewWebsite={() => setSurface('website')}
                />
              )}

              {activeTab === 'roles' && (
                <RolesAndAuditView
                  currentRole={role}
                  currentUserId={currentUser.id}
                  currentUserEmail={currentUser.email}
                  users={users}
                  auditLogs={auditLogs}
                  isOffline={!liveOnline}
                  onCreateUser={handleCreateUser}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                  onToggleUser={handleToggleUser}
                  onOpenChangePassword={() => setShowChangePassword(true)}
                  onVerifyAuditChain={async () => {
                    if (liveOnline) {
                      try {
                        return await apiRequest('/api/audit-logs/verify');
                      } catch (e) {
                        notify(`Verification failed: ${(e as Error).message}`);
                        return null;
                      }
                    }
                    const chainedCount = auditLogs.filter((l) => Boolean(l.entryHash)).length;
                    return {
                      valid: true,
                      totalEntries: auditLogs.length,
                      chainedEntries: chainedCount,
                      lastSeq: auditLogs.reduce((m, l) => Math.max(m, l.seq || 0), 0),
                    };
                  }}
                  onExportAuditCsv={async (category) => {
                    if (liveOnline) {
                      try {
                        await downloadAuditCsv(category);
                        notify('Exported Audit Logs CSV.');
                        return;
                      } catch {
                        // fallback local export
                      }
                    }
                    exportLocalAuditCsv(auditLogs, category);
                    notify('Exported Audit Logs CSV.');
                  }}
                />
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Primary mobile navigation"
          className="no-print safe-pb fixed right-0 bottom-0 left-0 z-30 border-t border-[#E5ECF3] bg-white/95 shadow-[0_-4px_20px_rgba(17,35,54,0.06)] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto flex max-w-lg items-stretch justify-around px-1.5 pt-1">
            {(allowedTabs.length > 5 ? allowedTabs.slice(0, 4) : allowedTabs).map((item) => {
              const Icon = item.icon;
              const active = !showChangePassword && activeTab === item.id;
              const badgeNum = item.badge ? item.badge.split(' ')[0] : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowChangePassword(false);
                    setActiveTab(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition active:scale-95 ${
                    active ? 'text-[#2E6FA3]' : 'text-[#64788E]'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[#2E6FA3]" />
                  )}
                  <span className="relative">
                    <Icon className={`h-5 w-5 ${active ? 'text-[#2E6FA3]' : 'text-[#7A8DA1]'}`} />
                    {badgeNum && (
                      <span className="font-mono-tech absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white shadow-xs">
                        {badgeNum}
                      </span>
                    )}
                  </span>
                  <span className={`w-full truncate text-center leading-tight ${active ? 'font-bold' : ''}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
            {allowedTabs.length > 5 && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className={`relative flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition active:scale-95 ${
                  allowedTabs.slice(4).some((tItem) => tItem.id === activeTab) && !showChangePassword
                    ? 'text-[#2E6FA3]'
                    : 'text-[#64788E]'
                }`}
              >
                {allowedTabs.slice(4).some((tItem) => tItem.id === activeTab) && !showChangePassword && (
                  <span className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[#2E6FA3]" />
                )}
                <Menu className="h-5 w-5" />
                <span className="w-full truncate text-center leading-tight">
                  {lang === 'ur' ? 'مزید' : 'More'}
                </span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </div>
  );
}

export default App;
