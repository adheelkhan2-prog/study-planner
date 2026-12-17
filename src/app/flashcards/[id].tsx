// Flashcard practice from a note: tap to flip, then say whether you knew it. Cards you missed come
// back at the end of the round (simple Leitner-style repetition).
import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { flashcards, type Flashcard } from '../../../shared/ai/summarize';
import { Missing } from '../../components/Missing';
import { Button, Empty, Header, Press, ProgressBar, Screen } from '../../components/ui';
import { haptic } from '../../feedback';
import { goBack } from '../../lib';
import { useData } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export default function Flashcards() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData();
  const note = d.notes.find((n) => n.id === id);
  const all = useMemo(() => (note ? flashcards(note.body) : []), [note]);
  const [queue, setQueue] = useState<Flashcard[]>(() => shuffle(all));
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [missed, setMissed] = useState(0);
  if (!note) return <Missing />;
  if (!all.length)
    return (
      <Screen header={<Header title="Flashcards" />}>
        <Empty icon="layers-outline" title="No flashcards in this note" text='Write lines like "Foreign key: a column that refers to another table" and try again.' action={<Button title="Back to note" onPress={goBack} />} />
      </Screen>
    );

  const card = queue[0];
  const answer = (ok: boolean) => {
    haptic.tap();
    setFlipped(false);
    if (ok) setKnown((k) => k + 1);
    else setMissed((m) => m + 1);
    setQueue((q) => (ok ? q.slice(1) : [...q.slice(1), q[0]]));
  };
  const restart = () => {
    setQueue(shuffle(all));
    setKnown(0);
    setMissed(0);
    setFlipped(false);
  };

  return (
    <Screen header={<Header title={note.title || 'Flashcards'} />}>
      <ProgressBar value={known / all.length} tint={color.good} />
      <Text style={[type.small, { marginTop: space.sm, marginBottom: space.lg }]}>
        {known} of {all.length} known · {missed} misses
      </Text>
      {card ? (
        <>
          <Press onPress={() => setFlipped((f) => !f)} style={[st.card, flipped && { backgroundColor: color.accentDim, borderColor: color.accentEdge }]} accessibilityRole="button" accessibilityLabel={flipped ? `Answer: ${card.a}` : `Question: ${card.q}. Tap to show the answer`}>
            <Text style={type.label}>{flipped ? 'Answer' : 'Question'}</Text>
            <Text style={st.text}>{flipped ? card.a : card.q}</Text>
            {!flipped ? <Text style={type.small}>Tap to flip</Text> : null}
          </Press>
          {flipped ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
              <Button title="Missed it" icon="refresh" variant="secondary" style={{ flex: 1 }} onPress={() => answer(false)} />
              <Button title="Knew it" icon="checkmark" style={{ flex: 1 }} onPress={() => answer(true)} />
            </View>
          ) : (
            <Button title="Show answer" variant="secondary" onPress={() => setFlipped(true)} style={{ marginTop: space.lg }} />
          )}
        </>
      ) : (
        <View style={st.card}>
          <Text style={st.text}>Round complete 🎉</Text>
          <Text style={type.small}>
            {all.length} cards · {missed ? `${missed} misses on the way` : 'no misses'}
          </Text>
          <Button title="Practise again" icon="refresh" onPress={restart} style={{ marginTop: space.lg }} />
        </View>
      )}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    card: { minHeight: 280, backgroundColor: color.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: color.border, padding: space.xxl, alignItems: 'center', justifyContent: 'center', gap: space.md },
    text: { fontFamily: font.displaySemi, fontSize: size.h2, lineHeight: 28, color: color.text, textAlign: 'center' },
  }),
);
