import Dexie, { Table } from 'dexie';
import {
  AuditLogEntry,
  BasicRate,
  CmsContent,
  CmsProject,
  CypCutJob,
  DocumentItem,
  Invoice,
  LaserMachine,
  StaffMember,
  UserAccount,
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
  machines?: LaserMachine[];
  auditLogs: AuditLogEntry[];
}

export interface CachedUserSession {
  key: 'current';
  id: string;
  email: string;
  fullName: string;
  title: string;
  role: UserRole;
  standalone?: boolean;
}

export interface LocalUserRecord extends UserAccount {
  passwordHash: string;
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
  localUsers!: Table<LocalUserRecord, string>;

  constructor() {
    super('qaswa_fabrications_offline_v1');
    this.version(1).stores({
      snapshots: 'key',
      sessions: 'key',
      outbox: 'id, entity, timestamp',
    });
    this.version(2).stores({
      snapshots: 'key',
      sessions: 'key',
      outbox: 'id, entity, timestamp',
      localUsers: 'id, &email',
    });
  }
}

export const offlineDb = new QaswaOfflineDb();

export async function hashPasswordLocal(password: string): Promise<string> {
  const input = `qaswa-local-salt-2026::${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for non-secure contexts
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

const DEFAULT_STANDALONE_USERS: Omit<LocalUserRecord, 'passwordHash'>[] = [
  {
    id: 'local-superadmin',
    email: 'superadmin@qaswafabrications.com',
    fullName: 'Super Admin',
    title: 'Managing Director',
    role: 'SUPER_ADMIN',
    isActive: true,
  },
  {
    id: 'local-admin',
    email: 'admin@qaswafabrications.com',
    fullName: 'Admin',
    title: 'Operations Admin',
    role: 'ADMIN',
    isActive: true,
  },
  {
    id: 'local-accountant',
    email: 'accountant@qaswafabrications.com',
    fullName: 'Accountant',
    title: 'Senior Accountant',
    role: 'ACCOUNTANT',
    isActive: true,
  },
  {
    id: 'local-designer',
    email: 'designer@qaswafabrications.com',
    fullName: 'Designer',
    title: 'CAD / Nesting Designer',
    role: 'DESIGNER',
    isActive: true,
  },
  {
    id: 'local-operator',
    email: 'operator@qaswafabrications.com',
    fullName: 'Machine Operator',
    title: 'AORE Laser & Bending Operator',
    role: 'MACHINE_OPERATOR',
    isActive: true,
  },
];

export async function ensureDefaultLocalUsers(): Promise<LocalUserRecord[]> {
  const count = await offlineDb.localUsers.count();
  if (count === 0) {
    const defaultHash = await hashPasswordLocal('Qaswa@2026!');
    await offlineDb.localUsers.bulkPut(
      DEFAULT_STANDALONE_USERS.map((u) => ({ ...u, passwordHash: defaultHash }))
    );
  }
  return offlineDb.localUsers.toArray();
}

export async function verifyLocalLogin(
  email: string,
  password: string
): Promise<{ user?: LocalUserRecord; error?: string }> {
  await ensureDefaultLocalUsers();
  const normalized = email.trim().toLowerCase();
  const user = await offlineDb.localUsers.where('email').equals(normalized).first();
  if (!user) return { error: 'Invalid credentials' };
  if (!user.isActive) return { error: 'Account is disabled' };
  const hash = await hashPasswordLocal(password);
  if (hash !== user.passwordHash) return { error: 'Invalid credentials' };
  return { user };
}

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

export async function clearOfflineSessionOnly() {
  await offlineDb.sessions.delete('current');
}

export async function clearOfflineData() {
  await Promise.all([
    offlineDb.snapshots.clear(),
    offlineDb.sessions.clear(),
    offlineDb.outbox.clear(),
  ]);
}
