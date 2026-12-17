import { sampleData } from '../../shared/sample';
import { backupJson, parseBackup } from '../backup';

// Native modules replaced for Jest (jest.mock calls are hoisted above the imports).
jest.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-secure-store', () => ({}));

describe('backups', () => {
  const data = sampleData(new Date(2026, 2, 10, 9));
  it('round-trips a full semester', () => {
    const r = parseBackup(backupJson(data));
    expect(r.skipped).toBe(0);
    expect(r.data.subjects).toHaveLength(data.subjects.length);
    expect(r.data.tasks.map((t) => t.id)).toEqual(data.tasks.map((t) => t.id));
    expect(r.data.sessions).toHaveLength(data.sessions.length);
  });
  it('rejects files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow(/isn't a Study Planner backup/);
    expect(() => parseBackup('{"hello":1}')).toThrow();
  });
  it('skips invalid records, cleans text and clears links to missing records', () => {
    const bad = JSON.parse(backupJson(data));
    bad.data.tasks.push({ id: 'not-a-uuid', title: '' });
    bad.data.notes[0].title = '<script>alert(1)</script>Notes';
    bad.data.subjects.splice(0, 1);
    const r = parseBackup(JSON.stringify(bad));
    expect(r.skipped).toBe(1);
    expect(r.data.notes[0].title).not.toContain('<');
    const ids = new Set(r.data.subjects.map((s) => s.id));
    expect(r.data.tasks.every((t) => t.subjectId == null || ids.has(t.subjectId))).toBe(true);
  });
});
