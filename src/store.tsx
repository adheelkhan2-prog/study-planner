// App state: the student's data (offline-first, saved on the phone with AsyncStorage) plus, when
// signed in to a server, a queue of changes ("outbox") that is sent to the REST API in order and
// retried until it succeeds. After the queue is empty the app pulls the server's copy.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Collection, Data, PlanBlock, Prefs, RecordOf, User } from '../shared/types';
import { emptyData } from '../shared/types';
import { exampleSemester } from '../shared/sample';
import { api, ApiError } from './api';
import { applyPlan, compactOutbox, removeRecord, upsertRecord, type OutboxOp } from './model';
import { saveToken } from './secure';

export type ThemeSetting = 'system' | 'light' | 'dark';
export interface Account {
  serverUrl: string;
  user: User;
}
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  engine?: 'llm' | 'local';
}
export interface State {
  data: Data;
  onboarded: boolean;
  theme: ThemeSetting;
  account: Account | null;
  outbox: OutboxOp[];
  lastSync: number | null;
  /** Example data loaded (demo); a banner offers to clear it. */
  example: boolean;
  chat: ChatMessage[];
}

export const STORAGE_KEY = 'study-planner:v1';
export const DEFAULT_STATE: State = { data: emptyData(), onboarded: false, theme: 'system', account: null, outbox: [], lastSync: null, example: false, chat: [] };

/** Older or damaged saves are mended field by field instead of being thrown away. */
export function migrate(raw: unknown): State {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<State>;
  const d = (s.data ?? {}) as Partial<Data>;
  const base = emptyData();
  const data: Data = {
    subjects: Array.isArray(d.subjects) ? d.subjects : [],
    classes: Array.isArray(d.classes) ? d.classes : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    exams: Array.isArray(d.exams) ? d.exams.map((e) => ({ ...e, topics: Array.isArray(e.topics) ? e.topics : [], reminders: Array.isArray(e.reminders) ? e.reminders : [] })) : [],
    notes: Array.isArray(d.notes) ? d.notes.map((n) => ({ ...n, tags: Array.isArray(n.tags) ? n.tags : [] })) : [],
    sessions: Array.isArray(d.sessions) ? d.sessions : [],
    assessments: Array.isArray(d.assessments) ? d.assessments : [],
    plan: Array.isArray(d.plan) ? d.plan : [],
    prefs: { ...base.prefs, ...(d.prefs ?? {}), notify: { ...base.prefs.notify, ...(d.prefs?.notify ?? {}) } },
  };
  return {
    data,
    onboarded: !!s.onboarded,
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
    account: s.account && typeof s.account.serverUrl === 'string' && s.account.user ? s.account : null,
    outbox: Array.isArray(s.outbox) ? s.outbox : [],
    lastSync: typeof s.lastSync === 'number' ? s.lastSync : null,
    example: !!s.example,
    chat: Array.isArray(s.chat) ? s.chat.slice(-60) : [],
  };
}

type SyncStatus = { busy: boolean; error: string | null };
interface Store {
  ready: boolean;
  state: State;
  sync: SyncStatus;
  update: (fn: (s: State) => State) => void;
  save: <C extends Collection>(c: C, item: RecordOf<C>) => void;
  remove: (c: Collection, id: string) => void;
  setPrefs: (p: Partial<Prefs>) => void;
  applyPlan: (blocks: PlanBlock[], from: string, to: string) => void;
  signIn: (serverUrl: string, token: string, user: User, mode: 'upload' | 'download') => Promise<void>;
  signOut: (keepData: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  resetAll: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children, initial }: { children: React.ReactNode; initial?: State }) {
  const [state, setState] = useState<State>(initial ?? DEFAULT_STATE);
  const [ready, setReady] = useState(!!initial);
  const [sync, setSync] = useState<SyncStatus>({ busy: false, error: null });
  const ref = useRef(state);
  useEffect(() => {
    ref.current = state;
  }, [state]);
  const syncing = useRef(false);

  useEffect(() => {
    if (initial) return;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setState(migrate(JSON.parse(raw)));
        // The web demo starts with an example semester so every screen has something to show.
        else if (process.env.EXPO_PUBLIC_DEMO === '1') setState({ ...DEFAULT_STATE, data: exampleSemester(), onboarded: true, example: true });
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, [initial]);

  // Save shortly after each change (one write for a burst of changes).
  useEffect(() => {
    if (!ready) return;
    const write = () => void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
    const t = setTimeout(write, 250);
    // In the browser, a reload or closed tab must not lose the last change.
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('pagehide', write);
    return () => {
      clearTimeout(t);
      if (web) window.removeEventListener('pagehide', write);
    };
  }, [state, ready]);

  const update = useCallback((fn: (s: State) => State) => setState((s) => fn(s)), []);
  const queue = (s: State, ops: OutboxOp[]): State => (s.account && ops.length ? { ...s, outbox: compactOutbox([...s.outbox, ...ops]) } : s);

  const save = useCallback(<C extends Collection>(c: C, item: RecordOf<C>) => {
    setState((s) => {
      const data = upsertRecord(s.data, c, item);
      const saved = (data[c] as RecordOf<C>[]).find((x) => x.id === item.id);
      return queue({ ...s, data }, [{ kind: 'put', collection: c, id: item.id, body: saved }]);
    });
  }, []);

  const remove = useCallback((c: Collection, id: string) => {
    setState((s) => {
      const { data, touched } = removeRecord(s.data, c, id);
      return queue({ ...s, data }, [...touched, { kind: 'delete', collection: c, id }]);
    });
  }, []);

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    setState((s) => queue({ ...s, data: { ...s.data, prefs: { ...s.data.prefs, ...p, updatedAt: Date.now() } } }, [{ kind: 'prefs' }]));
  }, []);

  const applyPlanCb = useCallback((blocks: PlanBlock[], from: string, to: string) => {
    setState((s) => {
      const r = applyPlan(s.data, blocks, from, to);
      return queue({ ...s, data: r.data }, r.ops);
    });
  }, []);

  /** Send queued changes in order, then pull the server's copy. */
  const syncNow = useCallback(async () => {
    const acc = ref.current.account;
    if (!acc || syncing.current) return;
    syncing.current = true;
    setSync({ busy: true, error: null });
    try {
      // Snapshot of the queue; changes made while syncing stay queued for the next round.
      const ops = ref.current.outbox;
      let sent = 0;
      for (const op of ops) {
        try {
          if (op.kind === 'put') await api.put(acc.serverUrl, op.collection, op.id, op.body);
          else if (op.kind === 'delete') await api.del(acc.serverUrl, op.collection, op.id);
          else await api.putPrefs(acc.serverUrl, ref.current.data.prefs);
        } catch (e) {
          // A record the server refuses (400/404/409) is dropped so it can't block the queue.
          if (!(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status === 403 || e.status >= 500) throw e;
        }
        sent++;
      }
      const done = new Set(ops.slice(0, sent));
      setState((s) => ({ ...s, outbox: s.outbox.filter((o) => !done.has(o)) }));
      const server = await api.snapshot(acc.serverUrl);
      setState((s) => (s.outbox.length ? { ...s, lastSync: Date.now() } : { ...s, data: migrate({ data: server }).data, lastSync: Date.now() }));
      setSync({ busy: false, error: null });
    } catch (e) {
      const msg = e instanceof ApiError ? (e.status === 401 ? 'Signed out on the server. Sign in again to sync.' : e.message) : 'Sync failed';
      setSync({ busy: false, error: msg });
    } finally {
      syncing.current = false;
    }
  }, []);

  const signIn = useCallback(async (serverUrl: string, token: string, user: User, mode: 'upload' | 'download') => {
    await saveToken(token);
    if (mode === 'upload') await api.importData(serverUrl, ref.current.data, 'merge');
    const server = await api.snapshot(serverUrl);
    setState((s) => ({ ...s, account: { serverUrl, user }, outbox: [], data: migrate({ data: server }).data, lastSync: Date.now(), example: false, onboarded: true }));
  }, []);

  const signOut = useCallback(async (keepData: boolean) => {
    await saveToken(null);
    setState((s) => ({ ...s, account: null, outbox: [], lastSync: null, data: keepData ? s.data : emptyData(), chat: keepData ? s.chat : [] }));
  }, []);

  const resetAll = useCallback(async () => {
    await saveToken(null);
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    setState({ ...DEFAULT_STATE, data: emptyData() });
  }, []);

  // Sync a moment after changes, and whenever the app comes back to the foreground.
  const pending = state.outbox.length;
  useEffect(() => {
    if (!ready || !state.account || !pending) return;
    const t = setTimeout(() => void syncNow(), 1500);
    return () => clearTimeout(t);
  }, [ready, pending, state.account, syncNow]);
  useEffect(() => {
    if (!ready || !state.account) return;
    void syncNow();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void syncNow());
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, !!state.account]);

  const value = useMemo<Store>(
    () => ({ ready, state, sync, update, save, remove, setPrefs, applyPlan: applyPlanCb, signIn, signOut, syncNow, resetAll }),
    [ready, state, sync, update, save, remove, setPrefs, applyPlanCb, signIn, signOut, syncNow, resetAll],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** Look-ups used on many screens. */
export function useData() {
  const { state } = useStore();
  const d = state.data;
  return useMemo(() => {
    const subjects = new Map(d.subjects.map((s) => [s.id, s]));
    return { ...d, subjectOf: (id: string | null | undefined) => (id ? subjects.get(id) : undefined) };
  }, [d]);
}
