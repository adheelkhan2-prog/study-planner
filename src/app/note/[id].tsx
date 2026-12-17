// Note editor with AI study tools: an extractive summary, key terms and auto-made flashcards.
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { flashcards, keyTerms, summarize } from '../../../shared/ai/summarize';
import { uuid } from '../../../shared/id';
import type { Note } from '../../../shared/types';
import { validateNote } from '../../../shared/validate';
import { Missing } from '../../components/Missing';
import { SubjectPicker } from '../../components/pickers';
import { Badge, Button, Card, confirm, Field, Header, IconButton, Screen, SectionTitle } from '../../components/ui';
import { haptic } from '../../feedback';
import { firstError, goBack, plural } from '../../lib';
import { useData, useStore } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

export default function NoteEditor() {
  const { id, subjectId } = useLocalSearchParams<{ id: string; subjectId?: string }>();
  const d = useData();
  const { save, remove } = useStore();
  const existing = d.notes.find((n) => n.id === id);
  const [draft, setDraft] = useState<Note>(() => {
    const now = Date.now();
    return existing ?? { id: uuid(), subjectId: subjectId && d.subjectOf(subjectId) ? subjectId : null, title: '', body: '', pinned: false, tags: [], createdAt: now, updatedAt: now };
  });
  const [tags, setTags] = useState(draft.tags.map((t) => `#${t}`).join(' '));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ai, setAi] = useState(false);
  const words = draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0;
  const tools = useMemo(() => (ai ? { summary: summarize(draft.body, 3), terms: keyTerms(draft.body, 8), cards: flashcards(draft.body) } : null), [ai, draft.body]);
  if (id !== 'new' && !existing) return <Missing />;
  const set = (p: Partial<Note>) => setDraft((x) => ({ ...x, ...p }));

  const build = () => validateNote({ ...draft, tags: tags.split(/[\s,]+/).filter(Boolean), updatedAt: Date.now() });
  const submit = (then?: (n: Note) => void) => {
    const r = build();
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('notes', r.value);
    haptic.done();
    if (then) then(r.value);
    else goBack();
  };

  return (
    <Screen
      header={
        <Header
          title={existing ? 'Edit note' : 'New note'}
          right={<IconButton name={draft.pinned ? 'pin' : 'pin-outline'} label={draft.pinned ? 'Unpin note' : 'Pin note'} tint={draft.pinned ? color.accentText : undefined} onPress={() => set({ pinned: !draft.pinned })} />}
        />
      }
    >
      <TextInput value={draft.title} onChangeText={(title) => set({ title })} placeholder="Title" placeholderTextColor={color.subtle} style={st.title} maxLength={120} accessibilityLabel="Note title" />
      {errors.title ? <Text style={[type.small, { color: color.bad }]}>{errors.title}</Text> : null}
      <SubjectPicker subjects={d.subjects} value={draft.subjectId} onChange={(v) => set({ subjectId: v })} />
      <TextInput
        value={draft.body}
        onChangeText={(body) => set({ body })}
        placeholder={'Write your notes…\n\nTip: lines like "Term: definition" become flashcards.'}
        placeholderTextColor={color.subtle}
        style={st.body}
        multiline
        textAlignVertical="top"
        accessibilityLabel="Note text"
        autoFocus={!existing}
      />
      <Text style={[type.small, { textAlign: 'right', marginTop: 4 }]}>{plural(words, 'word')}</Text>
      <Field label="Tags" value={tags} onChangeText={setTags} placeholder="#exam #week5" autoCapitalize="none" hint="Separate with spaces" />

      <SectionTitle>AI study tools</SectionTitle>
      {!tools ? (
        <Card>
          <Text style={type.small}>Summarise this note, pull out its key terms and turn it into flashcards. It runs on your phone; nothing is sent anywhere.</Text>
          <Button title="Analyse note" icon="sparkles" variant="secondary" small onPress={() => setAi(true)} disabled={words < 5} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
          {words < 5 ? <Text style={[type.small, { marginTop: space.sm }]}>Write a few sentences first.</Text> : null}
        </Card>
      ) : (
        <Card>
          <Text style={type.label}>Summary</Text>
          {tools.summary.length ? (
            tools.summary.map((s, i) => (
              <Text key={i} style={[type.body, { marginTop: 6 }]}>
                • {s}
              </Text>
            ))
          ) : (
            <Text style={type.small}>Too short to summarise.</Text>
          )}
          <Text style={[type.label, { marginTop: space.lg }]}>Key terms</Text>
          <View style={st.terms}>
            {tools.terms.map((t) => (
              <Badge key={t} text={t} tone="accent" />
            ))}
          </View>
          <Text style={[type.label, { marginTop: space.lg }]}>Flashcards</Text>
          <Text style={[type.small, { marginTop: 4 }]}>{tools.cards.length ? `${plural(tools.cards.length, 'card')} found.` : 'No cards found. Write lines like "Primary key: a column that identifies each row".'}</Text>
          {tools.cards.length ? (
            <Button title="Practise flashcards" icon="layers-outline" small style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={() => submit((n) => router.push({ pathname: '/flashcards/[id]', params: { id: n.id } }))} />
          ) : null}
        </Card>
      )}

      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save note" icon="checkmark" onPress={() => submit()} style={{ marginTop: space.lg }} testID="save" />
      {existing ? (
        <Button
          title="Delete note"
          icon="trash-outline"
          variant="danger"
          style={{ marginTop: space.sm }}
          onPress={() =>
            confirm('Delete note?', 'This cannot be undone.', 'Delete', () => {
              remove('notes', draft.id);
              goBack();
            })
          }
        />
      ) : null}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    title: { fontFamily: font.display, fontSize: size.title, color: color.text, paddingVertical: space.sm, marginBottom: space.sm },
    body: { minHeight: 240, backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.lg, color: color.text, fontFamily: font.body, fontSize: size.body, lineHeight: 23 },
    terms: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 6 },
  }),
);
