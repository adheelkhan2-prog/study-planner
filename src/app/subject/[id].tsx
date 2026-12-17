import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { uuid } from '../../../shared/id';
import { SUBJECT_COLORS, type Subject } from '../../../shared/types';
import { validateSubject } from '../../../shared/validate';
import { Rating } from '../../components/pickers';
import { Missing } from '../../components/Missing';
import { Button, confirm, Field, Header, Icon, Press, Screen, Stepper } from '../../components/ui';
import { haptic } from '../../feedback';
import { firstError, goBack, plural } from '../../lib';
import { useData, useStore } from '../../store';
import { color, space, themed, type } from '../../theme';

export default function SubjectEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData();
  const { save, remove } = useStore();
  const existing = d.subjects.find((s) => s.id === id);
  const [draft, setDraft] = useState<Subject>(
    () => existing ?? { id: uuid(), name: '', code: '', color: SUBJECT_COLORS[d.subjects.length % SUBJECT_COLORS.length], difficulty: 3, targetHours: 3, updatedAt: Date.now() },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (id !== 'new' && !existing) return <Missing />;
  const set = (p: Partial<Subject>) => setDraft((x) => ({ ...x, ...p }));

  const submit = () => {
    const r = validateSubject({ ...draft, updatedAt: Date.now() });
    if (!r.ok) {
      setErrors(r.errors);
      haptic.warn();
      return;
    }
    save('subjects', r.value);
    haptic.done();
    goBack();
  };
  const del = () => {
    const linked = d.classes.filter((c) => c.subjectId === draft.id).length + d.tasks.filter((t) => t.subjectId === draft.id).length;
    confirm('Delete subject?', linked ? `${plural(linked, 'class or task')} will be kept without a subject.` : 'This cannot be undone.', 'Delete', () => {
      remove('subjects', draft.id);
      goBack();
    });
  };

  return (
    <Screen header={<Header title={existing ? 'Edit subject' : 'New subject'} />}>
      <Field label="Name" value={draft.name} onChangeText={(name) => set({ name })} placeholder="e.g. Mobile Development" error={errors.name} maxLength={60} autoFocus={!existing} />
      <Field label="Module code (optional)" value={draft.code} onChangeText={(code) => set({ code: code.toUpperCase() })} placeholder="e.g. PBDV301" error={errors.code} maxLength={16} autoCapitalize="characters" />
      <Text style={st.label}>Colour</Text>
      <View style={st.colors}>
        {SUBJECT_COLORS.map((c) => (
          <Press key={c} onPress={() => set({ color: c })} style={[st.swatch, { backgroundColor: c }]} accessibilityRole="button" accessibilityLabel={`Colour ${c}`} accessibilityState={{ selected: draft.color === c }}>
            {draft.color === c ? <Icon name="checkmark" size={18} color="#FFFFFF" /> : null}
          </Press>
        ))}
      </View>
      <Rating label="How hard is it for you?" value={draft.difficulty} onChange={(difficulty) => set({ difficulty })} low="Easy" high="Very hard" />
      <Stepper label="Study hours a week (outside class)" value={draft.targetHours} onChange={(targetHours) => set({ targetHours })} min={0} max={40} step={0.5} format={(v) => `${v} h`} />
      {Object.keys(errors).length ? <Text style={[type.small, { color: color.bad, marginTop: space.md }]}>{firstError(errors)}</Text> : null}
      <Button title="Save subject" icon="checkmark" onPress={submit} style={{ marginTop: space.lg }} testID="save" />
      {existing ? <Button title="Delete subject" icon="trash-outline" variant="danger" onPress={del} style={{ marginTop: space.sm }} /> : null}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    label: { ...type.small, color: color.muted, marginBottom: 6 },
    colors: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
    swatch: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  }),
);
