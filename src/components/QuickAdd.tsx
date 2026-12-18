// One-line natural-language add: "ERD report DBMS301 fri 5pm !high 3h". Understood parts show as
// chips; Save creates the task (or exam) with them filled in.
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { parseQuickAdd } from '../../shared/ai/nlp';
import { fmtDate, fmtTime, todayKey } from '../../shared/dates';
import { haptic } from '../feedback';
import { recordFromQuickAdd } from '../lib';
import { useStore } from '../store';
import { color, font, radius, size, space, themed } from '../theme';
import { Badge, Button, Icon } from './ui';

export function QuickAdd() {
  const { state, save } = useStore();
  const [text, setText] = useState('');
  const parsed = useMemo(() => (text.trim().length > 2 ? parseQuickAdd(text, state.data.subjects, todayKey()) : null), [text, state.data.subjects]);
  const subject = state.data.subjects.find((s) => s.id === parsed?.subjectId);

  const submit = () => {
    if (!parsed) return;
    const r = recordFromQuickAdd(parsed);
    if (r.collection === 'exams') {
      save('exams', r.record);
      router.push({ pathname: '/exam/[id]', params: { id: r.record.id } });
    } else save('tasks', r.record);
    haptic.done();
    setText('');
  };

  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <Icon name="sparkles" size={18} color={color.accentText} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder="Quick add: Essay for SENG301 fri 17:00 !high 2h"
          placeholderTextColor={color.subtle}
          style={s.input}
          returnKeyType="done"
          accessibilityLabel="Quick add a task or exam in plain words"
          testID="quick-add"
        />
      </View>
      {parsed ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <View style={s.chips}>
            <Badge text={parsed.kind === 'exam' ? 'Exam' : 'Task'} tone="accent" />
            <Badge text={parsed.title} />
            {parsed.due ? <Badge text={fmtDate(parsed.due)} tone="warn" /> : null}
            {parsed.dueTime ? <Badge text={fmtTime(parsed.dueTime)} tone="warn" /> : null}
            {parsed.priority !== 'medium' ? <Badge text={`${parsed.priority} priority`} tone={parsed.priority === 'high' ? 'bad' : 'neutral'} /> : null}
            {parsed.estMinutes ? <Badge text={`${parsed.estMinutes} min`} /> : null}
            {subject ? <Badge text={subject.name} tone="good" /> : null}
          </View>
          <Button title={parsed.kind === 'exam' ? 'Add exam' : 'Add task'} icon="add" small onPress={submit} testID="quick-add-save" />
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.accentEdge, padding: space.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    input: { flex: 1, minHeight: 40, color: color.text, fontFamily: font.body, fontSize: size.body },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  }),
);
