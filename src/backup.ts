// Backup files: export everything as JSON (share sheet on phones, download in the browser) and
// restore from such a file. Restored data is checked record by record with the shared validators.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { keyOf } from '../shared/dates';
import { COLLECTIONS, type Data } from '../shared/types';
import { validatePrefs, VALIDATORS } from '../shared/validate';
import { migrate } from './store';

export function backupJson(data: Data) {
  return JSON.stringify({ app: 'study-planner', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
}

export async function exportBackup(data: Data): Promise<void> {
  const name = `study-planner-${keyOf(new Date())}.json`;
  const json = backupJson(data);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your study planner backup' });
}

/** Parse and check a backup file. Invalid records are skipped and counted. */
export function parseBackup(text: string): { data: Data; skipped: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Study Planner backup.");
  }
  const body = (raw as { data?: unknown })?.data ?? raw;
  if (!body || typeof body !== 'object' || !Array.isArray((body as Data).subjects)) throw new Error("That file isn't a Study Planner backup.");
  const loose = migrate({ data: body }).data;
  let skipped = 0;
  const data = { ...loose } as Data;
  for (const c of COLLECTIONS) {
    const ok: unknown[] = [];
    for (const item of loose[c] as unknown[]) {
      const r = VALIDATORS[c]((item ?? {}) as Record<string, unknown>);
      if (r.ok) ok.push(r.value);
      else skipped++;
    }
    (data as unknown as Record<string, unknown[]>)[c] = ok;
  }
  const p = validatePrefs(loose.prefs as unknown as Record<string, unknown>);
  data.prefs = p.ok ? p.value : loose.prefs;
  // Links to records that didn't survive are cleared.
  const subjects = new Set(data.subjects.map((s) => s.id));
  const tasks = new Set(data.tasks.map((t) => t.id));
  const exams = new Set(data.exams.map((e) => e.id));
  const fix = <T extends { subjectId: string | null }>(x: T): T => (x.subjectId && !subjects.has(x.subjectId) ? { ...x, subjectId: null } : x);
  data.classes = data.classes.map(fix);
  data.tasks = data.tasks.map(fix);
  data.exams = data.exams.map(fix);
  data.notes = data.notes.map(fix);
  data.assessments = data.assessments.map(fix);
  data.sessions = data.sessions.map(fix).map((s) => (s.taskId && !tasks.has(s.taskId) ? { ...s, taskId: null } : s));
  data.plan = data.plan.map(fix).map((b) => ({ ...b, taskId: b.taskId && tasks.has(b.taskId) ? b.taskId : null, examId: b.examId && exams.has(b.examId) ? b.examId : null }));
  return { data, skipped };
}

export async function pickBackup(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        f.text().then(resolve, () => resolve(null));
      };
      input.click();
    });
  }
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', '*/*'] });
  if (r.canceled || !r.result) return null;
  return r.result.text();
}
