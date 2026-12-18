import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtTime, relDay, todayKey } from '../../shared/dates';
import type { Task } from '../../shared/types';
import { haptic } from '../feedback';
import { taskTone } from '../lib';
import { useData, useStore } from '../store';
import { color, font, size, space, themed, type } from '../theme';
import { Badge, Dot, Icon, Press } from './ui';

export function TaskRow({ task }: { task: Task }) {
  const { save } = useStore();
  const { subjectOf } = useData();
  const subj = subjectOf(task.subjectId);
  const tone = taskTone(task);
  const toggle = () => {
    if (!task.done) haptic.done();
    save('tasks', { ...task, done: !task.done, doneAt: task.done ? null : Date.now() });
  };
  return (
    <View style={s.row}>
      <Press onPress={toggle} style={[s.check, subj && { borderColor: subj.color, backgroundColor: subj.color + '1A' }, task.done && { backgroundColor: color.good, borderColor: color.good }]} accessibilityRole="checkbox" accessibilityState={{ checked: task.done }} accessibilityLabel={`Mark ${task.title} ${task.done ? 'not done' : 'done'}`} hitSlop={8}>
        {task.done ? <Icon name="checkmark" size={16} color="#FFFFFF" /> : null}
      </Press>
      <Press onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })} style={{ flex: 1, gap: 3 }} accessibilityRole="button" accessibilityLabel={`Open ${task.title}`}>
        <Text style={[type.body, task.done && { textDecorationLine: 'line-through', color: color.subtle }]} numberOfLines={2}>
          {task.title}
        </Text>
        <View style={s.meta}>
          {subj ? (
            <View style={s.subj}>
              <Dot c={subj.color} sz={8} />
              <Text style={type.small}>{subj.code || subj.name}</Text>
            </View>
          ) : null}
          {task.due ? <Badge text={`${task.due < todayKey() && !task.done ? 'Late · ' : ''}${relDay(task.due, todayKey())}${task.dueTime ? ` ${fmtTime(task.dueTime)}` : ''}`} tone={tone === 'good' ? 'neutral' : tone} /> : null}
          {task.priority === 'high' && !task.done ? <Badge text="High" tone="bad" /> : null}
          {task.estMinutes ? <Text style={s.est}>{task.estMinutes} min</Text> : null}
        </View>
      </Press>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
    check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: color.subtle, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
    subj: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    est: { fontFamily: font.bodySemi, fontSize: size.label, color: color.subtle },
  }),
);
