// Subjects (modules) list. Subjects give colour to the timetable and drive the AI planner's targets.
import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { addDays, fmtMinutes, todayKey } from '../../shared/dates';
import { Button, Card, Dot, Empty, Header, Icon, Press, Screen } from '../components/ui';
import { minutesInRange, plural } from '../lib';
import { useData } from '../store';
import { color, space, type } from '../theme';

export default function Subjects() {
  const d = useData();
  const today = todayKey();
  return (
    <Screen header={<Header title="Subjects" right={<Button title="Add" icon="add" small variant="ghost" onPress={() => router.push({ pathname: '/subject/[id]', params: { id: 'new' } })} />} />}>
      <Text style={[type.small, { marginBottom: space.md }]}>Your modules this semester. Set how hard each one is and how many hours a week you want to study it; the AI planner uses both.</Text>
      {d.subjects.length ? (
        <View style={{ gap: space.sm }}>
          {d.subjects.map((s) => {
            const classes = d.classes.filter((c) => c.subjectId === s.id).length;
            const open = d.tasks.filter((t) => t.subjectId === s.id && !t.done).length;
            const week = minutesInRange(d, addDays(today, -6), today, s.id);
            return (
              <Card key={s.id} accent={s.color} onPress={() => router.push({ pathname: '/subject/[id]', params: { id: s.id } })} label={`Edit ${s.name}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.h3}>{s.name}</Text>
                    <Text style={type.small}>
                      {s.code ? `${s.code} · ` : ''}
                      {plural(classes, 'class')} a week · {plural(open, 'open task')}
                    </Text>
                    <Text style={type.small}>
                      Studied {fmtMinutes(week)} in 7 days · goal {s.targetHours} h · difficulty {s.difficulty}/5
                    </Text>
                  </View>
                  <Icon name="chevron-forward" size={18} color={color.subtle} />
                </View>
              </Card>
            );
          })}
          <Press onPress={() => router.push({ pathname: '/class/[id]', params: { id: 'new' } })} style={{ alignSelf: 'center', padding: space.md }} accessibilityRole="button">
            <Text style={[type.small, { color: color.accentText }]}>Add a class to the timetable</Text>
          </Press>
        </View>
      ) : (
        <Card>
          <Empty icon="library-outline" title="No subjects yet" text="Add each module you're taking, e.g. PBDV301 Mobile Development." action={<Button title="Add subject" icon="add" onPress={() => router.push({ pathname: '/subject/[id]', params: { id: 'new' } })} />} />
        </Card>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg }}>
        {d.subjects.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Dot c={s.color} sz={8} />
            <Text style={type.small}>{s.code || s.name}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}
