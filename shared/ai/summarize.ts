// Note tools that run on the phone: extractive summary (TF-IDF-style sentence scoring), key terms,
// and flashcards generated from "Term: definition" lines and definition sentences.

const STOP = new Set(
  'a an the find finds use used uses using make makes made get gets try tries seeing see like and or but if then else of to in on at by for with from as is are was were be been being it its this that these those there their they them we you your i me my our he she his her not no yes do does did so such than too very can could should would will just also into over under about after before between through during each other some any all most more many much one two three which who whom what when where why how'.split(' '),
);

export const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w));

export function sentences(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z0-9"'(])|\n(?=[-*•]\s)|\n/)
    .map((s) => s.replace(/^[-*•]\s*/, '').trim())
    .filter((s) => s.length > 15);
}

/** Top-n terms by frequency (ignoring common words). */
export function keyTerms(text: string, n = 8): string[] {
  const f = new Map<string, number>();
  for (const w of words(text)) f.set(w, (f.get(w) ?? 0) + 1);
  return [...f.entries()]
    .filter(([, c]) => c > 1 || f.size < 12)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([w]) => w);
}

/** The n sentences that carry the most of the text's key words, in their original order. */
export function summarize(text: string, n = 3): string[] {
  const all = sentences(text);
  if (all.length <= n) return all;
  const f = new Map<string, number>();
  for (const w of words(text)) f.set(w, (f.get(w) ?? 0) + 1);
  const max = Math.max(...f.values());
  const scored = all.map((s, i) => {
    const ws = words(s);
    const sc = ws.reduce((a, w) => a + (f.get(w) ?? 0) / max, 0) / Math.sqrt(ws.length || 1);
    // Lead sentences and definitions carry more meaning in study notes.
    const bonus = (i === 0 ? 0.25 : 0) + (/\b(is|are|means|refers to|defined as)\b/i.test(s) ? 0.2 : 0);
    return { s, i, sc: sc + bonus };
  });
  return scored
    .sort((a, b) => b.sc - a.sc)
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

export interface Flashcard {
  q: string;
  a: string;
}

/** Cards from "Term: definition" / "Term - definition" lines and "X is/are Y" sentences. */
export function flashcards(text: string, max = 20): Flashcard[] {
  const cards: Flashcard[] = [];
  const seen = new Set<string>();
  const add = (q: string, a: string) => {
    const key = q.toLowerCase();
    if (seen.has(key) || a.length < 3) return;
    seen.add(key);
    cards.push({ q, a });
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    const m = line.match(/^([^:–—]{2,60}?)\s*(?::|\s[-–—]\s)\s*(.{3,})$/);
    if (m && !/^https?$/i.test(m[1])) add(`What is ${m[1].trim()}?`, m[2].trim());
  }
  for (const s of sentences(text)) {
    const m = s.match(/^(?:an?\s|the\s)?([A-Z][\w\s()'-]{1,50}?)\s+(is|are|means|refers to)\s+(.{8,})$/);
    if (m) add(`What ${m[2] === 'are' ? 'are' : m[2] === 'is' ? 'is' : 'does'} ${m[1].trim()}${m[2] === 'means' || m[2] === 'refers to' ? ` ${m[2] === 'means' ? 'mean' : 'refer to'}` : ''}?`, m[3].replace(/\.$/, ''));
  }
  return cards.slice(0, max);
}
