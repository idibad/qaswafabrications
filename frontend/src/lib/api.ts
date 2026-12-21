const API_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const BRIDGE_BASE = (import.meta.env.VITE_BRIDGE_URL || 'http://127.0.0.1:47821').replace(/\/$/, '');

let authToken: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem('qaswa_jwt') : null;

export function setAuthToken(token: string | null) {
  authToken = token;
  if (typeof window !== 'undefined') {
    if (token) window.localStorage.setItem('qaswa_jwt', token);
    else window.localStorage.removeItem('qaswa_jwt');
  }
}

export function getAuthToken() {
  return authToken;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) errMsg = typeof body.error === 'string' ? body.error : JSON.stringify(body.error);
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }
  return (await res.json()) as T;
}

export async function downloadAuthenticatedFile(docId: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, { headers });
  if (!res.ok) {
    let errMsg = `Download failed (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) errMsg = body.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadAuditCsv(category?: string): Promise<void> {
  const headers = new Headers();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  const qs = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
  const res = await fetch(`${API_BASE}/api/audit-logs/export${qs}`, { headers });
  if (!res.ok) {
    throw new Error(`Audit CSV export failed (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `qaswa-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function checkBackendHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function triggerLocalCypCutOpen(
  jobId: string,
  filename: string
): Promise<{ ok: boolean; method?: string; error?: string }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, filename }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return { ok: true, method: data.method };
  } catch {
    return {
      ok: false,
      error: 'Local QaswaBridge not detected on this PC (file remains queued on Main Server for AORE Laser PC).',
    };
  }
}

export async function triggerLocalCypCutCleanup(
  jobId: string,
  filename: string
): Promise<{ ok: boolean; deleted?: boolean }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, filename }),
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: true, deleted: Boolean(data.deleted) };
  } catch {
    return { ok: false };
  }
}

export async function triggerLocalBridgeUsbSync(): Promise<{
  ok: boolean;
  usbStorageState?: string;
  error?: string;
}> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/usb/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return {
      ok: Boolean(data.ok),
      usbStorageState: data.usbStorageState,
      error: data.result?.error,
    };
  } catch {
    return { ok: false };
  }
}
