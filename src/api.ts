// REST client for the Study Planner API. Every call has a timeout, sends the bearer token, and turns
// the server's { error: { code, message, fields } } into an ApiError the screens can show.
import type { Collection, Data, Prefs, User } from '../shared/types';
import type { AssistantReply, Insights, QuickAdd, ScheduleResult } from '../shared/ai';
import { loadToken } from './secure';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const normaliseUrl = (u: string) => {
  let s = u.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s.replace(/\/api$/, '');
};

async function call<T>(base: string, method: string, path: string, body?: unknown, opts: { token?: string | null; timeout?: number } = {}): Promise<T> {
  const token = opts.token === undefined ? await loadToken() : opts.token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 15000);
  let res: Response;
  try {
    res = await fetch(`${normaliseUrl(base)}/api${path}`, {
      method,
      headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new ApiError(0, 'offline', (e as Error).name === 'AbortError' ? 'The server took too long to answer' : "Can't reach the server. Check the address and your connection.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {}
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; fields?: Record<string, string> } })?.error;
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? `Request failed (${res.status})`, err?.fields);
  }
  return json as T;
}

export const api = {
  health: (base: string) => call<{ ok: boolean; ai: 'llm' | 'local' }>(base, 'GET', '/health', undefined, { token: null, timeout: 6000 }),
  register: (base: string, body: { name: string; email: string; password: string; consent: boolean }) => call<{ token: string; user: User }>(base, 'POST', '/auth/register', body, { token: null }),
  login: (base: string, body: { email: string; password: string }) => call<{ token: string; user: User }>(base, 'POST', '/auth/login', body, { token: null }),
  me: (base: string) => call<{ user: User }>(base, 'GET', '/auth/me'),
  changePassword: (base: string, current: string, next: string) => call<void>(base, 'PUT', '/auth/password', { current, next }),
  deleteAccount: (base: string, password: string) => call<void>(base, 'DELETE', '/auth/me', { password }),
  snapshot: (base: string) => call<Data>(base, 'GET', '/data', undefined, { timeout: 30000 }),
  importData: (base: string, data: Data, mode: 'merge' | 'replace') => call<{ imported: Record<string, number>; skipped: string[] }>(base, 'POST', '/data/import', { data, mode }, { timeout: 60000 }),
  put: (base: string, c: Collection, id: string, body: unknown) => call<unknown>(base, 'PUT', `/${c}/${id}`, body),
  del: (base: string, c: Collection, id: string) => call<void>(base, 'DELETE', `/${c}/${id}`),
  putPrefs: (base: string, p: Prefs) => call<Prefs>(base, 'PUT', '/prefs', p),
  schedule: (base: string, from: string, days: number) => call<ScheduleResult & { coach: string | null; engine: 'llm' | 'local' }>(base, 'POST', '/ai/schedule', { from, days }, { timeout: 60000 }),
  insights: (base: string) => call<Insights & { coach: string | null; engine: 'llm' | 'local' }>(base, 'GET', '/ai/insights', undefined, { timeout: 60000 }),
  assistant: (base: string, message: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
    call<AssistantReply & { engine: 'llm' | 'local' }>(base, 'POST', '/ai/assistant', { message, history }, { timeout: 60000 }),
  quickAdd: (base: string, text: string) => call<QuickAdd>(base, 'POST', '/ai/quick-add', { text }),
  admin: {
    stats: (base: string) => call<Record<string, number>>(base, 'GET', '/admin/stats'),
    users: (base: string, q = '') => call<AdminUser[]>(base, 'GET', `/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    update: (base: string, id: string, body: { role?: 'student' | 'admin'; disabled?: boolean }) => call<AdminUser>(base, 'PATCH', `/admin/users/${id}`, body),
    remove: (base: string, id: string) => call<void>(base, 'DELETE', `/admin/users/${id}`),
  },
};

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'student' | 'admin';
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  tasks: number;
  studyMinutes: number;
}
