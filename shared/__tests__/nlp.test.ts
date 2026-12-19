import { assistantReply } from '../ai/assistant';
import { classifyIntent, parseDate, parseQuickAdd, parseTime } from '../ai/nlp';
import { flashcards, keyTerms, summarize } from '../ai/summarize';
import { sampleData } from '../sample';

const TODAY = '2026-03-04'; // Wednesday
const SUBJECTS = [
  { id: 's1', name: 'Databases', code: 'DBMS301' },
  { id: 's2', name: 'Mobile Development', code: 'PBDV301' },
];

describe('parseDate', () => {
  it.each([
    ['today', '2026-03-04'],
    ['tomorrow', '2026-03-05'],
    ['in 3 days', '2026-03-07'],
    ['in 2 weeks', '2026-03-18'],
    ['friday', '2026-03-06'],
    ['monday', '2026-03-09'],
    ['wednesday', '2026-03-11'],
    ['this wednesday', '2026-03-04'],
    ['next friday', '2026-03-13'],
    ['next week', '2026-03-09'],
    ['end of week', '2026-03-06'],
    ['12 March', '2026-03-12'],
    ['Jan 5', '2027-01-05'],
    ['15/04', '2026-04-15'],
    ['2026-05-01', '2026-05-01'],
    ['on the 20th', '2026-03-20'],
    ['on the 2nd', '2026-04-02'],
  ])('%s -> %s', (text, want) => {
    expect(parseDate(text, TODAY)?.date).toBe(want);
  });
  it('rejects impossible dates', () => {
    expect(parseDate('31/02', TODAY)).toBeNull();
  });
});

describe('parseTime', () => {
  it.each([
    ['at 5pm', '17:00'],
    ['9:30am', '09:30'],
    ['14:15', '14:15'],
    ['12am', '00:00'],
    ['noon', '12:00'],
  ])('%s -> %s', (t, want) => expect(parseTime(t)?.time).toBe(want));
});

describe('parseQuickAdd', () => {
  it('reads a full task', () => {
    const q = parseQuickAdd('ERD report for DBMS301 due friday 5pm !high 3h', SUBJECTS, TODAY);
    expect(q).toMatchObject({ kind: 'task', due: '2026-03-06', dueTime: '17:00', priority: 'high', estMinutes: 180, subjectId: 's1' });
    expect(q.title).toBe('ERD report for DBMS301');
  });
  it('matches subjects by name and hashtag', () => {
    expect(parseQuickAdd('finish wireframes #mobile tomorrow', SUBJECTS, TODAY)).toMatchObject({ subjectId: 's2', due: '2026-03-05', title: 'Finish wireframes' });
  });
  it('spots exams', () => {
    expect(parseQuickAdd('Databases test on 20 March at 9am', SUBJECTS, TODAY)).toMatchObject({ kind: 'exam', due: '2026-03-20', dueTime: '09:00', subjectId: 's1' });
    expect(parseQuickAdd('study for databases test tomorrow', SUBJECTS, TODAY).kind).toBe('task');
  });
  it('keeps a plain title', () => {
    expect(parseQuickAdd('buy a calculator', [], TODAY)).toMatchObject({ title: 'Buy a calculator', due: null, priority: 'medium', estMinutes: null });
  });
});

describe('classifyIntent', () => {
  it.each([
    ["what's due this week?", 'due'],
    ['when is my next exam', 'exams'],
    ['what should I study now', 'what_to_study'],
    ['how am i doing', 'progress'],
    ['add read chapter 4 tomorrow', 'add'],
    ['hello', 'greeting'],
    ['any tips for memorising?', 'technique'],
    ['I feel so overwhelmed', 'stress'],
    ['where is my next class', 'next_class'],
    ['blorp', 'unknown'],
  ])('%s -> %s', (m, want) => expect(classifyIntent(m).intent).toBe(want));
});

describe('assistantReply', () => {
  const now = new Date(2026, 2, 4, 9, 0);
  const data = sampleData(now);
  it('answers from the data', () => {
    expect(assistantReply("what's due this week", data, now).text).toMatch(/Due in the next 7 days/);
    expect(assistantReply('when is my next exam', data, now).text).toMatch(/Statistics Test 2/);
    expect(assistantReply('what should i study now', data, now).text).toMatch(/Top priority/);
  });
  it('offers to add a task', () => {
    const r = assistantReply('add revise subnetting tomorrow !high', data, now);
    expect(r.action?.item).toMatchObject({ title: 'Revise subnetting', priority: 'high', due: '2026-03-05' });
  });
});

describe('summaries and flashcards', () => {
  const note = sampleData().notes[0].body;
  it('picks key sentences in order', () => {
    const s = summarize(note, 2);
    expect(s).toHaveLength(2);
    expect(note.indexOf(s[0])).toBeLessThan(note.indexOf(s[1]));
  });
  it('finds key terms', () => {
    expect(keyTerms(note)).toContain('key');
  });
  it('makes cards from definitions', () => {
    const cards = flashcards(note);
    expect(cards.find((c) => c.q === 'What is 1NF?')?.a).toMatch(/atomic/);
    expect(cards.some((c) => /normalisation/i.test(c.q))).toBe(true);
  });
  it('words questions naturally and skips pronoun sentences', () => {
    const qs = flashcards('The p-value is the probability of data at least this extreme. A primary key is a column that identifies each row. SQL is a language for querying databases. This is not a definition at all, really.').map((c) => c.q);
    expect(qs).toContain('What is the p-value?');
    expect(qs).toContain('What is a primary key?');
    expect(qs).toContain('What is SQL?');
    expect(qs.some((q) => /This/i.test(q))).toBe(false);
  });
  it('turns labels, steps, formulas and roles into sensible questions', () => {
    const cards = flashcards([
      'Steps: state hypotheses - choose alpha - conclude.',
      'Hosts per subnet = 2^(host bits) - 2.',
      'Step 1 - count subnets. Step 2 - borrow host bits.',
      'Product Owner: owns the product backlog.',
      'Developers: build a usable increment every sprint.',
      'Sprint review: inspect the increment. Retrospective: improve how the team works.',
      'Expo Router uses file-based routing: every file becomes a screen.',
    ].join('\n'));
    const qs = cards.map((c) => c.q);
    expect(qs).toEqual(expect.arrayContaining([
      'What are the steps?',
      'How do you work out hosts per subnet?',
      'What does the Product Owner do?',
      'What do developers do?',
      'What is Sprint review?',
      'What is Retrospective?',
      'What does "Expo Router uses file-based routing" mean?',
    ]));
    expect(cards.find((c) => c.q === 'What is Sprint review?')?.a).toBe('inspect the increment');
    expect(qs.some((q) => /What is (Steps|Step 1)/.test(q))).toBe(false);
  });
});
