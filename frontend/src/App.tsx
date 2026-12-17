import React, { useEffect, useMemo, useState } from 'react';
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
  triggerLocalCypCutCleanup,
  triggerLocalCypCutOpen,
} from './lib/api';
import { useI18n } from './lib/i18n';
import {
  PersistentOutboxItem,
  clearOfflineData,
  loadCachedSession,
  loadOfflineSnapshot,
  offlineDb,
  saveCachedSession,
  saveOfflineSnapshot,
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
  PaymentRecord,
  StaffMember,
  UserAccount,
  UserRole,
  WebsiteInquiry,
  getInvoiceConfirmedPct,
} from './types';

interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  title: string;
  role: UserRole;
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
  auditLogs: AuditLogEntry[];
  users?: UserAccount[];
}

const nowStamp = () => {
  const d = new Date();
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
};

export function App() {
  const { lang, setLang, t } = useI18n();
  const [surface, setSurface] = useState<'website' | 'login' | 'dashboard'>('website');
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Backend & Offline State
  const [backendConnected, setBackendConnected] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('Just now');
  const [syncQueue, setSyncQueue] = useState<PersistentOutboxItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Core Domain State
  const [cmsContent, setCmsContent] = useState<CmsContent>(INITIAL_CMS_CONTENT);
  const [projects, setProjects] = useState<CmsProject[]>(INITIAL_CMS_PROJECTS);
  const [inquiries, setInquiries] = useState<WebsiteInquiry[]>(INITIAL_INQUIRIES);
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF);
  const [documents, setDocuments] = useState<DocumentItem[]>(INITIAL_DOCUMENTS);
  const [basicRates, setBasicRates] = useState<BasicRate[]>(INITIAL_BASIC_RATES);
  const [invoices, setInvoices] = useState<Invoice[]>(INITIAL_INVOICES);
  const [jobs, setJobs] = useState<CypCutJob[]>(INITIAL_CYPCUT_JOBS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [users, setUsers] = useState<UserAccount[]>([]);

  const isAuthenticated = Boolean(currentUser);
  const role: UserRole = currentUser?.role || 'MACHINE_OPERATOR';
  const liveOnline = backendConnected && !isOffline;

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4800);
  };

  const defaultTabForRole = (r: UserRole): DashboardTab =>
    r === 'MACHINE_OPERATOR' ? 'cypcut' : r === 'DESIGNER' ? 'documents' : 'overview';

  const applyBootstrap = async (data: BootstrapPayload) => {
    const nextCms = data.cmsContent || cmsContent;
    const nextProjects = data.projects || projects;
    const nextInquiries = data.inquiries || [];
    const nextStaff = data.staff || [];
    const nextDocs = data.documents || [];
    const nextRates = data.basicRates || [];
    const nextInvoices = data.invoices || [];
    const nextJobs = data.jobs || [];
    const nextLogs = data.auditLogs || [];

    setCmsContent(nextCms);
    setProjects(nextProjects);
    setInquiries(nextInquiries);
    setStaff(nextStaff);
    setDocuments(nextDocs);
    setBasicRates(nextRates);
    setInvoices(nextInvoices);
    setJobs(nextJobs);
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

  // Startup: check API health, load public site, and auto-restore persisted JWT / Offline IndexedDB session
  useEffect(() => {
    let active = true;
    (async () => {
      const ok = await checkBackendHealth();
      if (!active) return;
      setBackendConnected(ok);

      try {
        const persistedOutbox = await offlineDb.outbox.orderBy('timestamp').toArray();
        if (active) setSyncQueue(persistedOutbox);
      } catch {
        // ignore
      }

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
          // keep default public content
        }

        // Restore live JWT session across page reloads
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
        // Offline startup: restore cached IndexedDB session & snapshot if previously signed in
        const [cachedSession, cachedSnap] = await Promise.all([
          loadCachedSession().catch(() => undefined),
          loadOfflineSnapshot().catch(() => undefined),
        ]);
        if (!active) return;
        if (cachedSnap) {
          setCmsContent(cachedSnap.cmsContent);
          setProjects(cachedSnap.projects);
          setInquiries(cachedSnap.inquiries);
          setStaff(cachedSnap.staff);
          setDocuments(cachedSnap.documents);
          setBasicRates(cachedSnap.basicRates);
          setInvoices(cachedSnap.invoices);
          setJobs(cachedSnap.jobs);
          setAuditLogs(cachedSnap.auditLogs);
        }
        if (cachedSession && getAuthToken()) {
          setCurrentUser({
            id: cachedSession.id,
            email: cachedSession.email,
            fullName: cachedSession.fullName,
            title: cachedSession.title,
            role: cachedSession.role,
          });
          setIsOffline(true);
          setActiveTab(defaultTabForRole(cachedSession.role));
          setSurface('dashboard');
        }
      }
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

    if (!apiAlive) {
      return 'Office server API is unreachable. Check your LAN / internet connection and try again.';
    }

    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setCurrentUser(res.user);
      setIsOffline(false);
      setShowChangePassword(false);
      setActiveTab(defaultTabForRole(res.user.role));
      setSurface('dashboard');
      await saveCachedSession(res.user).catch(() => {});

      const snap = await apiRequest<BootstrapPayload>('/api/bootstrap');
      await applyBootstrap(snap);
      notify(`Signed in as ${res.user.fullName} (${ROLE_META[res.user.role].label}).`);
      return null;
    } catch (err) {
      return (err as Error).message || 'Invalid credentials';
    }
  };

  const handleLogout = async () => {
    setAuthToken(null);
    await clearOfflineData().catch(() => {});
    setCurrentUser(null);
    setUsers([]);
    setSyncQueue([]);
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
        roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER'],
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

  // Offline <-> Online Sync Reconciliation (Persistent IndexedDB Outbox)
  const handleToggleOffline = async () => {
    if (!isOffline) {
      setIsOffline(true);
      notify('Offline Mode enabled — changes are saved in local IndexedDB until synced.');
      return;
    }

    const alive = await checkBackendHealth();
    setBackendConnected(alive);
    if (!alive) {
      notify('Server still unreachable — remaining in Offline Mode.');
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

  // Local 50% Gate Evaluator (used only if somehow invoked offline)
  const evaluateJobsLocal = (updatedInv: Invoice, triggeredBy: string) => {
    const pct = getInvoiceConfirmedPct(updatedInv);
    setJobs((prevJobs) =>
      prevJobs.map((job) => {
        if (job.invoiceId !== updatedInv.id) return job;
        if (pct >= 50 && job.releaseStatus === 'PAYMENT_HOLD') {
          return {
            ...job,
            releaseStatus: 'RELEASED',
            productionStatus: 'Sent to CypCut',
            folderState: 'Server Vault (Ready for CypCut)',
            releasedBy: triggeredBy,
            releasedAt: nowStamp(),
          };
        }
        return job;
      })
    );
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
    notify(`Queued offline rate: ${rate.material} (${rate.gauge})`);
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
    setBasicRates((prev) =>
      prev.map((r) => (r.id === rateId ? { ...r, ratePerFoot, pendingSync: true } : r))
    );
    await queueOfflineChange('BasicRate', 'UPDATE', { rateId, ratePerFoot });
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
    notify('Deleting master rates requires a live server connection.');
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
    const provisionalNumber = `OFF-D01-${String(invoices.length + 1).padStart(4, '0')}`;
    const created: Invoice = {
      id: `inv-${Date.now()}`,
      docType: data.docType,
      invoiceNumber: provisionalNumber,
      provisionalNumber,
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
    setInvoices((prev) => [created, ...prev]);
    await queueOfflineChange(data.docType, 'CREATE', {
      ...data,
      provisionalNumber,
    } as unknown as Record<string, unknown>);
    notify(`Queued offline ${data.docType} ${provisionalNumber}.`);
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
    if (!liveOnline) {
      notify('Editing quotations or invoices requires a live connection.');
      return;
    }
    try {
      const updated = await apiRequest<Invoice>(`/api/invoices/${invoiceId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
      await refreshFromBackend();
      notify(`Updated ${updated.docType} ${updated.invoiceNumber}.`);
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    if (!liveOnline) {
      notify('Deleting documents requires a live connection.');
      return;
    }
    try {
      await apiRequest(`/api/invoices/${invoiceId}`, { method: 'DELETE' });
      await refreshFromBackend();
      notify('Deleted document from PostgreSQL.');
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleConvertQuotation = async (invoiceId: string) => {
    if (!liveOnline) {
      notify('Converting quotations to official invoices requires a live connection.');
      return;
    }
    try {
      const updated = await apiRequest<Invoice>(`/api/invoices/${invoiceId}/convert`, {
        method: 'POST',
      });
      await refreshFromBackend();
      notify(`Converted to Invoice ${updated.invoiceNumber}.`);
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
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
    const nextPay: PaymentRecord = {
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference,
      date: payment.date,
      id: `pay-${Date.now()}`,
      recordedBy: currentUser?.fullName || ROLE_META[role].userName,
      confirmationStatus: 'PENDING',
      pendingSync: true,
    };
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId
          ? { ...inv, payments: [...inv.payments, nextPay], pendingSync: true }
          : inv
      )
    );
    await queueOfflineChange('Payment', 'CREATE', {
      invoiceId,
      amount: payment.amount,
      method: payment.method,
      reference: payment.reference,
      date: payment.date,
    });
    notify('Queued offline payment (will enter as Pending Admin Confirmation on sync).');
  };

  const handleConfirmPayment = async (invoiceId: string, paymentId: string) => {
    if ((role !== 'SUPER_ADMIN' && role !== 'ADMIN') || !liveOnline) return;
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
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleReversePayment = async (invoiceId: string, paymentId: string) => {
    if ((role !== 'SUPER_ADMIN' && role !== 'ADMIN') || !liveOnline) return;
    try {
      await apiRequest(`/api/payments/${paymentId}/reverse`, { method: 'POST' });
      await refreshFromBackend();
      notify('Payment reversed — CypCut release gate re-evaluated.');
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
    const inv = invoices.find((i) => i.id === invoiceId);
    if (inv && !liveOnline) evaluateJobsLocal(inv, currentUser?.fullName || 'Admin');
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
    } else if (nextStatus === 'Completed' && job) {
      const cleanupRes = await triggerLocalCypCutCleanup(job.id, job.filename);
      if (cleanupRes.deleted) {
        bridgeNote = ' · Local temp file deleted';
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
    notify(`${job?.jobCode || 'Job'} → ${nextStatus}${bridgeNote}`);
  };

  const handleOverrideRelease = async (jobId: string, reason: string) => {
    if (role !== 'SUPER_ADMIN' || !liveOnline) return;
    try {
      await apiRequest(`/api/cypcut/jobs/${jobId}/override`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      await refreshFromBackend();
      notify('Audited Super Admin override saved — job released to CypCut Bridge.');
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleQueueDocForCypCut = async (doc: DocumentItem, overrideInvoiceId?: string) => {
    if (!liveOnline) {
      notify('Queuing jobs for CypCut requires a live server connection.');
      return;
    }
    const targetInvoiceId = overrideInvoiceId || doc.linkedInvoiceId;
    const linkedInv = targetInvoiceId ? invoices.find((i) => i.id === targetInvoiceId) : undefined;
    if (!linkedInv) {
      notify('Please select an Invoice or Quotation to link this CAD file first.');
      return;
    }
    try {
      const created = await apiRequest<CypCutJob>('/api/cypcut/jobs', {
        method: 'POST',
        body: JSON.stringify({
          documentId: doc.id,
          invoiceId: linkedInv.id,
          material: 'Mild Steel (Per CAD)',
          thicknessMm: 3.0,
          quantity: 25,
        }),
      });
      await refreshFromBackend();
      setActiveTab('cypcut');
      notify(
        created.releaseStatus === 'RELEASED'
          ? `${created.jobCode} released to CypCut Bridge.`
          : `${created.jobCode} queued in PAYMENT_HOLD (<50% deposit).`
      );
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  // User Management & Password Handlers
  const handleCreateUser = async (data: {
    fullName: string;
    email: string;
    password: string;
    title: string;
    role: UserRole;
  }): Promise<string | null> => {
    if (!liveOnline) return 'Creating user accounts requires a live connection.';
    try {
      await apiRequest('/api/users', { method: 'POST', body: JSON.stringify(data) });
      await refreshFromBackend();
      notify(`Created user account ${data.email} (${data.role}).`);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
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
    if (!liveOnline) return 'Updating user accounts requires a live connection.';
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
  };

  const handleDeleteUser = async (userId: string) => {
    if (!liveOnline) return;
    try {
      await apiRequest(`/api/users/${userId}`, { method: 'DELETE' });
      await refreshFromBackend();
      notify('Deleted user account.');
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleToggleUser = async (userId: string) => {
    if (!liveOnline) return;
    try {
      const updated = await apiRequest<UserAccount>(`/api/users/${userId}/toggle`, {
        method: 'PATCH',
      });
      await refreshFromBackend();
      notify(`${updated.email} is now ${updated.isActive ? 'Active' : 'Disabled'}.`);
    } catch (e) {
      notify(`Error: ${(e as Error).message}`);
    }
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<string | null> => {
    if (!liveOnline) return 'Changing password requires a live server connection.';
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
              // fallback local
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
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="flex w-72 flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6EEF5] px-4 py-4">
              <img src="/qaswa-logo.png" alt="Qaswa Fabrications" className="h-8 w-auto" />
              <button onClick={() => setMobileMenuOpen(false)}>
                <X className="h-5 w-5 text-[#546A80]" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {allowedTabs.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setShowChangePassword(false);
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-medium ${
                      !showChangePassword && activeTab === item.id
                        ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                        : 'text-[#546A80]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
          <div
            className="flex-1 bg-[#102740]/45"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 border-b border-[#E5ECF3] bg-white">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-[#E5ECF3] p-1.5 text-[#546A80] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>

              <button
                onClick={handleToggleOffline}
                className={`inline-flex items-center gap-2 text-xs font-medium transition ${
                  isOffline ? 'text-amber-700' : 'text-[#546A80] hover:text-[#112336]'
                }`}
              >
                {isSyncing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#2E6FA3]" />
                ) : isOffline ? (
                  <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                ) : (
                  <Wifi
                    className={`h-3.5 w-3.5 ${
                      backendConnected ? 'text-emerald-600' : 'text-[#79B3DB]'
                    }`}
                  />
                )}
                <span>
                  {isSyncing
                    ? t('shell.syncing')
                    : isOffline
                    ? `${t('shell.offline')} (${syncQueue.length}) · ${t('shell.syncNow')}`
                    : `${t('shell.liveDb')} · ${lastSyncedAt}`}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Bilingual EN | اردو Toggle */}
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5ECF3] bg-[#FAFBFD] px-2.5 py-1.5 text-xs font-medium text-[#475D73] transition hover:border-[#79B3DB] hover:text-[#112336]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#4F94C4]" />
                <span className="hidden sm:inline">{ROLE_META[currentUser.role].label}</span>
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="no-print mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg border border-[#DCE5EE] bg-[#102740] px-4 py-2.5 text-xs font-medium text-white shadow-sm sm:mx-8">
            <div className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 shrink-0 text-[#79B3DB]" />
              <span>{toast}</span>
            </div>
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 sm:p-8">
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
                  invoices={invoices}
                  role={role}
                  isOffline={isOffline}
                  onAdvanceJobStatus={handleAdvanceJobStatus}
                  onOverrideRelease={handleOverrideRelease}
                  onGoToInvoicing={() => setActiveTab('invoicing')}
                />
              )}

              {activeTab === 'invoicing' && (
                <InvoicingModule
                  invoices={invoices}
                  basicRates={basicRates}
                  auditLogs={auditLogs}
                  role={role}
                  isOffline={isOffline}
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
                    try {
                      await downloadAuditCsv('FINANCE');
                      notify('Exported Finance Audit Logs CSV.');
                    } catch (e) {
                      notify(`Export failed: ${(e as Error).message}`);
                    }
                  }}
                />
              )}

              {activeTab === 'documents' && (
                <DocumentsView
                  documents={documents}
                  invoices={invoices}
                  role={role}
                  isOffline={isOffline}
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
                        let res: { autoQueuedJob?: CypCutJob | null };
                        if (file) {
                          const fd = new FormData();
                          fd.append('title', doc.title);
                          fd.append('category', doc.category);
                          fd.append('extension', doc.extension);
                          if (doc.linkedInvoiceId) fd.append('linkedInvoiceId', doc.linkedInvoiceId);
                          fd.append('pinnedOffline', String(doc.pinnedOffline));
                          fd.append('file', file);
                          res = await apiRequest('/api/documents', { method: 'POST', body: fd });
                        } else {
                          res = await apiRequest('/api/documents', {
                            method: 'POST',
                            body: JSON.stringify(doc),
                          });
                        }
                        await refreshFromBackend();
                        if (res?.autoQueuedJob) {
                          notify(
                            res.autoQueuedJob.releaseStatus === 'RELEASED'
                              ? `Uploaded ${doc.filename} & released to CypCut (${res.autoQueuedJob.jobCode}).`
                              : `Uploaded ${doc.filename} & queued in CypCut (${res.autoQueuedJob.jobCode} — 50% deposit hold).`
                          );
                        } else {
                          notify(`Uploaded ${doc.filename} to server vault.`);
                        }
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
                        checksum: `sha256:offline-pending`,
                        uploadedBy: currentUser.fullName,
                        uploadedAt: nowStamp(),
                      },
                      ...prev,
                    ]);
                    await queueOfflineChange('Document', 'UPLOAD', {
                      title: doc.title,
                      filename: doc.filename,
                    });
                    notify(`Queued ${doc.filename} locally.`);
                  }}
                  onDownloadDoc={async (doc) => {
                    if (!liveOnline) {
                      notify('File download requires connection to the office server.');
                      return;
                    }
                    try {
                      await downloadAuthenticatedFile(doc.id, doc.filename);
                      notify(`Downloaded ${doc.filename}.`);
                    } catch (e) {
                      notify(`Download blocked: ${(e as Error).message}`);
                    }
                  }}
                  onQueueForCypCut={handleQueueDocForCypCut}
                />
              )}

              {activeTab === 'staff' && (
                <StaffView
                  staff={staff}
                  role={role}
                  isOffline={isOffline}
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
                    const code = `QF-00${staff.length + 1}`;
                    setStaff((prev) => [
                      { ...member, id: `stf-${Date.now()}`, code, pendingSync: true },
                      ...prev,
                    ]);
                    await queueOfflineChange(
                      'Staff',
                      'CREATE',
                      member as unknown as Record<string, unknown>
                    );
                    notify(`Queued offline employee ${member.name}.`);
                  }}
                  onUpdateStaff={async (staffId, data) => {
                    if (!liveOnline) {
                      notify('Editing staff profiles requires a live connection.');
                      return;
                    }
                    try {
                      await apiRequest(`/api/staff/${staffId}`, {
                        method: 'PATCH',
                        body: JSON.stringify(data),
                      });
                      await refreshFromBackend();
                      notify(`Updated employee ${data.name}.`);
                    } catch (e) {
                      notify(`Error: ${(e as Error).message}`);
                    }
                  }}
                  onDeleteStaff={async (staffId) => {
                    if (!liveOnline) {
                      notify('Deleting staff profiles requires a live connection.');
                      return;
                    }
                    try {
                      await apiRequest(`/api/staff/${staffId}`, { method: 'DELETE' });
                      await refreshFromBackend();
                      notify('Deleted employee record.');
                    } catch (e) {
                      notify(`Error: ${(e as Error).message}`);
                    }
                  }}
                />
              )}

              {activeTab === 'cms' && (
                <WebsiteCmsView
                  cmsContent={cmsContent}
                  projects={projects}
                  inquiries={inquiries}
                  role={role}
                  isOffline={isOffline}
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
                    if (!liveOnline) {
                      notify('Converting inquiries requires a live connection.');
                      return;
                    }
                    await apiRequest(`/api/cms/inquiries/${inq.id}/convert`, { method: 'POST' });
                    await refreshFromBackend();
                    setActiveTab('invoicing');
                    notify(`Converted inquiry from ${inq.company} into a rate-based Quotation.`);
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
                  isOffline={isOffline}
                  onCreateUser={handleCreateUser}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                  onToggleUser={handleToggleUser}
                  onOpenChangePassword={() => setShowChangePassword(true)}
                  onVerifyAuditChain={async () => {
                    try {
                      return await apiRequest('/api/audit-logs/verify');
                    } catch (e) {
                      notify(`Verification failed: ${(e as Error).message}`);
                      return null;
                    }
                  }}
                  onExportAuditCsv={async (category) => {
                    try {
                      await downloadAuditCsv(category);
                      notify('Exported Audit Logs CSV.');
                    } catch (e) {
                      notify(`Export failed: ${(e as Error).message}`);
                    }
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
