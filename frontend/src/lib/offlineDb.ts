import Dexie, { Table } from 'dexie';
import {
  AuditLogEntry,
  BasicRate,
  CmsContent,
  CmsProject,
  CypCutJob,
  DocumentItem,
  Invoice,
  StaffMember,
  UserRole,
  WebsiteInquiry,
} from '../types';

export interface CachedSnapshot {
  key: 'main';
  savedAt: string;
  cmsContent: CmsContent;
  projects: CmsProject[];
  inquiries: WebsiteInquiry[];
  staff: StaffMember[];
  documents: DocumentItem[];
  basicRates: BasicRate[];
  invoices: Invoice[];
  jobs: CypCutJob[];
  auditLogs: AuditLogEntry[];
}

export interface CachedUserSession {
  key: 'current';
  id: string;
  email: string;
  fullName: string;
  title: string;
  role: UserRole;
}

export interface PersistentOutboxItem {
  id: string;
  entity: string;
  action: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

class QaswaOfflineDb extends Dexie {
  snapshots!: Table<CachedSnapshot, string>;
  sessions!: Table<CachedUserSession, string>;
  outbox!: Table<PersistentOutboxItem, string>;

  constructor() {
    super('qaswa_fabrications_offline_v1');
    this.version(1).stores({
      snapshots: 'key',
      sessions: 'key',
      outbox: 'id, entity, timestamp',
    });
  }
}

export const offlineDb = new QaswaOfflineDb();

export async function saveOfflineSnapshot(data: Omit<CachedSnapshot, 'key' | 'savedAt'>) {
  await offlineDb.snapshots.put({
    ...data,
    key: 'main',
    savedAt: new Date().toISOString(),
  });
}

export async function loadOfflineSnapshot(): Promise<CachedSnapshot | undefined> {
  return offlineDb.snapshots.get('main');
}

export async function saveCachedSession(session: Omit<CachedUserSession, 'key'> | null) {
  if (!session) {
    await offlineDb.sessions.delete('current');
    return;
  }
  await offlineDb.sessions.put({ ...session, key: 'current' });
}

export async function loadCachedSession(): Promise<CachedUserSession | undefined> {
  return offlineDb.sessions.get('current');
}

export async function clearOfflineData() {
  await Promise.all([
    offlineDb.snapshots.clear(),
    offlineDb.sessions.clear(),
    offlineDb.outbox.clear(),
  ]);
}
