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
  // "Term: meaning" lines. Several on one line ("Sprint review: ... Retrospective: ...") become separate cards,
  // and list labels ("Steps: ...") are asked as "What are the steps?".
  const LIST = /^(?:steps|stages|phases|examples|types|kinds|advantages|disadvantages|benefits|features|causes|effects|uses|properties|rules|tips|methods|components|characteristics|pros|cons)$/i;
  const VERB = /\s(?:uses?|has|have|is|are|was|were|means|makes|needs|lets|allows|gives|becomes|keeps|works|splits)\s/i;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    // "Step 1 - ... Step 2 - ..." -> one card listing the steps in order.
    if (/^step\s*1\b/i.test(line)) {
      const steps = [...line.matchAll(/step\s*(\d+)\s*[-–—:]\s*(.+?)(?=\s*step\s*\d+\s*[-–—:]|$)/gi)].map((x) => `${x[1]}) ${x[2].trim().replace(/\.$/, '')}`);
      if (steps.length > 1) { add('What are the steps?', steps.join(' ')); continue; }
    }
    // "Hosts per subnet = 2^(host bits) - 2" -> "How do you work out hosts per subnet?"
    const f = line.match(/^([A-Za-z][A-Za-z ]{2,40}?)\s*=\s*(.{2,})$/);
    if (f) { add(`How do you work out ${f[1].trim().toLowerCase()}?`, f[2].trim().replace(/\.$/, '')); continue; }
    for (const part of line.split(/(?<=\.)\s+(?=[A-Z][^.:]{1,58}:\s)/)) {
      const m = part.match(/^([^:–—]{2,60}?)\s*(?::|\s[-–—]\s)\s*(.{3,})$/);
      if (!m || /^https?$/i.test(m[1])) continue;
      const label = m[1].trim();
      const DOES = /^(?:owns?|coach(?:es)?|manages?|leads?|runs?|builds?|handles?|stores?|sends?|controls?|checks?|creates?|removes?|maintains?|tests?|writes?|forwards?|connects?|assigns?|translates?|protects?)\b/;
      const plural = /^[A-Z][a-z]+s$/.test(label) && !/ss$/.test(label);
      const q = DOES.test(m[2]) // a role and what it does
        ? plural ? `What do ${label.toLowerCase()} do?` : `What does the ${label} do?`
        : LIST.test(label)
        ? `What are the ${label.toLowerCase()}?`
        : VERB.test(` ${label} `) // a whole statement before the colon, not a term
          ? `What does "${label}" mean?`
          : plural
            ? `What are ${label.toLowerCase()}?`
            : `What is ${label}?`;
      add(q, m[2].trim().replace(/\.$/, ''));
    }
  }
  // "The p-value is ..." -> "What is the p-value?"; "Normalisation is ..." -> "What is normalisation?".
  // Pronoun starts ("This is ...", "It means ...") are not definitions.
  const PRONOUN = /^(?:this|that|these|those|it|there|they|he|she|we|you|which|what|who|here)$/i;
  for (const s of sentences(text)) {
    const m = s.match(/^(?:(an?|the)\s+)?([A-Za-z0-9][\w\s()'-]{1,50}?)\s+(is|are|means|refers to)\s+(.{8,})$/i);
    if (!m) continue;
    const [, article, rawTerm, verb, answer] = m;
    const first = rawTerm.trim().split(/\s+/)[0];
    if (PRONOUN.test(first) || (!article && !/^[A-Z0-9]/.test(rawTerm))) continue;
    // Lower-case a sentence-start capital, but keep acronyms and names such as SQL or IPv4.
    const term = /^[A-Z][a-z]/.test(rawTerm) && !/^[A-Z][a-z]+[A-Z0-9]/.test(rawTerm) ? rawTerm[0].toLowerCase() + rawTerm.slice(1) : rawTerm;
    const v = verb.toLowerCase();
    const lead = article ? `${article.toLowerCase()} ` : '';
    add(`What ${v === 'are' ? 'are' : v === 'is' ? 'is' : 'does'} ${lead}${term.trim()}${v === 'means' ? ' mean' : v === 'refers to' ? ' refer to' : ''}?`, answer.replace(/\.$/, ''));
  }
  return cards.slice(0, max);
}
