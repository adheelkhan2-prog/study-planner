// Notes: search, filter by subject, pinned first. Each note opens in the editor, where the AI can
// summarise it, pull out key terms and turn it into flashcards.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { fmtDate, keyOf } from '../../../shared/dates';
import { Chip, Dot, Empty, Fab, Icon, Press, Screen } from '../../components/ui';
import { plural } from '../../lib';
import { useData } from '../../store';
import { color, font, radius, size, space, themed, type } from '../../theme';

export default function Notes() {
  const d = useData();
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const notes = d.notes
    .filter((n) => (!subject || n.subjectId === subject) && (!needle || `${n.title}\n${n.body}\n${n.tags.join(' ')}`.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

  return (
    <Screen overlay={<Fab label="New note" onPress={() => router.push({ pathname: '/note/[id]', params: { id: 'new', subjectId: subject ?? '' } })} />}>
      <Text style={type.label}>{plural(d.notes.length, 'note')}</Text>
      <Text style={[type.display, { marginBottom: space.lg }]} accessibilityRole="header">
        Notes
      </Text>
      <View style={s.search}>
        <Icon name="search" size={18} color={color.subtle} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search notes and tags" placeholderTextColor={color.subtle} style={s.input} accessibilityLabel="Search notes" />
        {q ? (
          <Press onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10}>
            <Icon name="close-circle" size={18} color={color.subtle} />
          </Press>
        ) : null}
      </View>
      {d.subjects.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={{ marginHorizontal: -space.lg }}>
          <Chip label="All" selected={!subject} onPress={() => setSubject(null)} />
          {d.subjects.map((sub) => (
            <Chip key={sub.id} label={sub.code || sub.name} dot={sub.color} selected={subject === sub.id} onPress={() => setSubject(subject === sub.id ? null : sub.id)} />
          ))}
        </ScrollView>
      ) : null}

      {notes.length ? (
        <View style={s.grid}>
          {notes.map((n) => {
            const sub = d.subjectOf(n.subjectId);
            return (
              <Press key={n.id} onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })} style={[s.card, sub && { borderColor: sub.color + '40' }]} accessibilityRole="button" accessibilityLabel={`Note: ${n.title || 'Untitled'}`}>
                {sub ? <LinearGradient colors={[sub.color + '24', sub.color + '00']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {sub ? <Dot c={sub.color} sz={8} /> : null}
                  <Text style={s.meta} numberOfLines={1}>
                    {sub?.code || sub?.name || 'General'} · {fmtDate(keyOf(new Date(n.updatedAt)))}
                  </Text>
                  {n.pinned ? <Icon name="pin" size={14} color={color.accentText} /> : null}
                </View>
                <Text style={type.h3} numberOfLines={2}>
                  {n.title || 'Untitled'}
                </Text>
                <Text style={type.small} numberOfLines={4}>
                  {n.body.replace(/\s+/g, ' ').trim() || 'Empty note'}
                </Text>
                {n.tags.length ? (
                  <View style={s.tags}>
                    {n.tags.slice(0, 3).map((t) => (
                      <Text key={t} style={[s.tag, sub && { backgroundColor: sub.color + '22' }]}>
                        #{t}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </Press>
            );
          })}
        </View>
      ) : (
        <Empty
          icon="document-text-outline"
          title={needle ? 'No notes match' : 'No notes yet'}
          text={needle ? 'Try another word or clear the subject filter.' : 'Write lecture notes and summaries here. The AI can turn them into flashcards for revision.'}
        />
      )}
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surface2, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 46 },
    input: { flex: 1, color: color.text, fontFamily: font.body, fontSize: size.body, minHeight: 44 },
    chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
    grid: { gap: space.sm },
    card: { backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: color.line, gap: 6, overflow: 'hidden' },
    meta: { flex: 1, fontFamily: font.bodySemi, fontSize: size.label, color: color.subtle },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 2 },
    tag: { fontFamily: font.bodyBold, fontSize: size.label, color: color.text, backgroundColor: color.surface2, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  }),
);
