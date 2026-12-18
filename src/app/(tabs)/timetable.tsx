// Timetable: the weekly class grid with AI study blocks laid over it, and a day list where study
// blocks can be ticked off or started as a focus session.
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { addDays, DAY_SHORT, fmtDate, fmtTime, parseKey, toMin, todayKey, weekdayOf, weekStart } from '../../../shared/dates';
import { Badge, Button, Card, Empty, Fab, Icon, IconButton, Press, Screen, Segmented } from '../../components/ui';
import { haptic } from '../../feedback';
import { publicHoliday } from '../../../shared/holidays';
import { agendaFor, plural } from '../../lib';
import { useData, useStore } from '../../store';
import { color, sa, font, radius, size, space, themed, type } from '../../theme';

const HOUR_H = 44;

export default function Timetable() {
  const d = useData();
  const { save } = useStore();
  const today = todayKey();
  const [view, setView] = useState<'day' | 'week'>('day');
  const [date, setDate] = useState(today);
  const monday = weekStart(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const agenda = agendaFor(d, date);
  const { width } = useWindowDimensions();

  const toggleBlock = (id: string) => {
    const b = d.plan.find((x) => x.id === id);
    if (!b) return;
    if (!b.done) haptic.done();
    save('plan', { ...b, done: !b.done });
  };

  const monthLabel = (() => {
    const a = parseKey(monday);
    return a.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
  })();

  return (
    <Screen overlay={<Fab label="Add class" onPress={() => router.push({ pathname: '/class/[id]', params: { id: 'new', day: String(weekdayOf(date)) } })} />}>
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Text style={type.label}>{monthLabel}</Text>
          <Text style={type.display} accessibilityRole="header">
            Timetable
          </Text>
        </View>
        <IconButton name="sparkles-outline" label="AI study plan" onPress={() => router.push('/planner')} filled />
        <IconButton name="library-outline" label="Subjects" onPress={() => router.push('/subjects')} filled />
      </View>

      <Segmented
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ]}
        value={view}
        onChange={setView}
      />

      <View style={s.weekNav}>
        <IconButton name="chevron-back" label="Previous week" onPress={() => setDate(addDays(date, -7))} />
        <View style={s.strip}>
          {days.map((k, i) => {
            const on = k === date;
            const busy = agendaFor(d, k).length;
            const hol = publicHoliday(k);
            return (
              <Press key={k} onPress={() => setDate(k)} style={[s.dayPill, hol && !on && { backgroundColor: sa.gold + '22' }, on && { backgroundColor: color.accent }]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${fmtDate(k)}, ${hol ? `${hol}, ` : ''}${plural(busy, 'item')}`}>
                <Text style={[s.dayName, on && { color: color.onAccent }]}>{DAY_SHORT[i].slice(0, 2)}</Text>
                <Text style={[s.dayNum, on && { color: color.onAccent }, k === today && !on && { color: color.accentText }]}>{parseKey(k).getDate()}</Text>
                <View style={[s.busy, { backgroundColor: hol ? sa.gold : busy ? (on ? color.onAccent : color.accent) : 'transparent' }]} />
              </Press>
            );
          })}
        </View>
        <IconButton name="chevron-forward" label="Next week" onPress={() => setDate(addDays(date, 7))} />
      </View>
      {date !== today ? (
        <Press onPress={() => setDate(today)} style={{ alignSelf: 'center', marginBottom: space.sm }} accessibilityRole="button">
          <Text style={s.link}>Back to today</Text>
        </Press>
      ) : null}

      {view === 'day' ? (
        <>
          <Text style={[type.h2, { marginVertical: space.sm }]}>{fmtDate(date)}</Text>
          {publicHoliday(date) ? (
            <View style={s.holiday}>
              <Icon name="flag" size={18} color={sa.gold} />
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>{publicHoliday(date)}</Text>
                <Text style={type.small}>South African public holiday: no classes. A good day to catch up.</Text>
              </View>
            </View>
          ) : null}
          {agenda.length ? (
            <View style={{ gap: space.sm }}>
              {agenda.map((a) => {
                const sub = d.subjectOf(a.subjectId);
                const open = () => {
                  if (a.kind === 'class') router.push({ pathname: '/class/[id]', params: { id: a.key.slice(1) } });
                  if (a.kind === 'exam') router.push({ pathname: '/exam/[id]', params: { id: a.key.slice(1) } });
                };
                return (
                  <Card key={a.key} accent={sub?.color ?? color.subtle} onPress={a.kind === 'study' ? undefined : open} label={`${a.title} at ${fmtTime(a.start)}`}>
                    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
                      <View style={{ width: 62 }}>
                        <Text style={s.t1}>{fmtTime(a.start)}</Text>
                        {a.end ? <Text style={s.t2}>{fmtTime(a.end)}</Text> : null}
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={[type.h3, a.done && { textDecorationLine: 'line-through', color: color.subtle }]}>{a.title}</Text>
                        <Text style={type.small}>{a.detail}</Text>
                        {a.kind === 'study' && a.blockId ? (
                          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
                            <Button title={a.done ? 'Not done' : 'Done'} icon={a.done ? 'arrow-undo-outline' : 'checkmark'} small variant="secondary" onPress={() => toggleBlock(a.blockId!)} />
                            {!a.done ? <Button title="Focus" icon="timer-outline" small variant="ghost" onPress={() => router.push({ pathname: '/focus', params: { subjectId: a.subjectId ?? '', blockId: a.blockId! } })} /> : null}
                          </View>
                        ) : null}
                      </View>
                      <Badge text={a.kind === 'class' ? 'Class' : a.kind === 'exam' ? 'Exam' : a.done ? 'Done' : 'Study'} tone={a.kind === 'exam' ? 'bad' : a.kind === 'study' ? (a.done ? 'good' : 'accent') : 'neutral'} />
                    </View>
                  </Card>
                );
              })}
            </View>
          ) : (
            <Card>
              <Empty
                icon="calendar-clear-outline"
                title={weekdayOf(date) >= 5 ? 'A free weekend day' : 'Nothing on this day'}
                text="Add your classes once and they repeat every week. The AI planner fills free time with study blocks."
                action={
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button title="Add class" icon="add" small onPress={() => router.push({ pathname: '/class/[id]', params: { id: 'new', day: String(weekdayOf(date)) } })} />
                    <Button title="AI plan" icon="sparkles" small variant="secondary" onPress={() => router.push('/planner')} />
                  </View>
                }
              />
            </Card>
          )}
        </>
      ) : (
        <WeekGrid days={days} width={width} />
      )}
      <Legend />
    </Screen>
  );
}

function Legend() {
  return (
    <View style={s.legend}>
      <View style={s.legendItem}>
        <View style={[s.swatch, { backgroundColor: color.surface3 }]} />
        <Text style={type.small}>Class</Text>
      </View>
      <View style={s.legendItem}>
        <View style={[s.swatch, { borderWidth: 2, borderColor: color.accent, borderStyle: 'dashed' }]} />
        <Text style={type.small}>AI study block</Text>
      </View>
      <View style={s.legendItem}>
        <Icon name="flag" size={12} color={color.bad} />
        <Text style={type.small}>Exam</Text>
      </View>
      <View style={s.legendItem}>
        <View style={[s.swatch, { backgroundColor: sa.gold + '55' }]} />
        <Text style={type.small}>Public holiday</Text>
      </View>
    </View>
  );
}

function WeekGrid({ days, width }: { days: string[]; width: number }) {
  const d = useData();
  const today = todayKey();
  const items = useMemo(() => days.map((k) => agendaFor(d, k)), [d, days]);
  const all = items.flat();
  const startH = Math.min(8, ...all.map((a) => Math.floor(toMin(a.start) / 60)));
  const endH = Math.max(18, ...all.map((a) => Math.ceil(toMin(a.end ?? a.start) / 60) + (a.end ? 0 : 1)));
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const gutter = 34;
  const colW = Math.max(38, (Math.min(width, 480) - space.lg * 2 - gutter - 2) / 7);
  return (
    <Card style={{ padding: space.sm, marginTop: space.sm }}>
      <View style={{ flexDirection: 'row', marginLeft: gutter }}>
        {days.map((k, i) => (
          <Text key={k} style={[s.colHead, { width: colW }, publicHoliday(k) ? { color: sa.gold } : null, k === today && { color: color.accentText }]}>
            {DAY_SHORT[i]}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: gutter, height: hours.length * HOUR_H }}>
          {hours.map((h) => (
            <Text key={h} style={[s.hour, { top: (h - startH) * HOUR_H - 6 }]}>
              {String(h).padStart(2, '0')}:00
            </Text>
          ))}
        </View>
        {days.map((k, i) => (
          <View key={k} style={{ width: colW, height: hours.length * HOUR_H, borderLeftWidth: 1, borderLeftColor: color.line, backgroundColor: k === today ? color.accentDim : publicHoliday(k) ? sa.gold + '1A' : undefined }}>
            {publicHoliday(k) ? (
              <Text style={s.holTag} numberOfLines={1} accessibilityLabel={`${publicHoliday(k)}, public holiday`}>
                Holiday
              </Text>
            ) : null}
            {hours.map((h) => (
              <View key={h} style={{ position: 'absolute', top: (h - startH) * HOUR_H, left: 0, right: 0, borderTopWidth: 1, borderTopColor: color.line }} />
            ))}
            {items[i].map((a) => {
              const top = ((toMin(a.start) - startH * 60) / 60) * HOUR_H;
              const h = Math.max(18, (((a.end ? toMin(a.end) : toMin(a.start) + 60) - toMin(a.start)) / 60) * HOUR_H - 2);
              const sub = d.subjectOf(a.subjectId);
              const c = sub?.color ?? color.accent;
              const study = a.kind === 'study';
              return (
                <Press
                  key={a.key}
                  onPress={() => {
                    if (a.kind === 'class') router.push({ pathname: '/class/[id]', params: { id: a.key.slice(1) } });
                    else if (a.kind === 'exam') router.push({ pathname: '/exam/[id]', params: { id: a.key.slice(1) } });
                    else router.push({ pathname: '/focus', params: { subjectId: a.subjectId ?? '', blockId: a.blockId ?? '' } });
                  }}
                  style={[
                    s.block,
                    { top, height: h },
                    study ? { borderWidth: 1.5, borderColor: c, borderStyle: 'dashed', backgroundColor: color.surface } : { backgroundColor: c },
                    a.kind === 'exam' && { backgroundColor: color.bad },
                    a.done && { opacity: 0.45 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${DAY_SHORT[i]} ${fmtTime(a.start)} ${a.title}`}
                >
                  <Text style={[s.blockText, study && { color: color.text }]} numberOfLines={1} ellipsizeMode="clip">
                    {a.kind === 'exam' ? '⚑ ' : ''}
                    {(sub?.code || sub?.name || a.title).replace(/\d+$/, '')}
                  </Text>
                  {h > 34 ? (
                    <Text style={[s.blockTime, study && { color: color.subtle }]} numberOfLines={1}>
                      {a.start}
                    </Text>
                  ) : null}
                </Press>
              );
            })}
          </View>
        ))}
      </View>
    </Card>
  );
}

const s = themed(() =>
  StyleSheet.create({
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.lg },
    weekNav: { flexDirection: 'row', alignItems: 'center', marginTop: space.md, marginBottom: space.sm },
    strip: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
    dayPill: { width: 38, paddingVertical: 6, borderRadius: radius.md, alignItems: 'center', gap: 2 },
    dayName: { fontFamily: font.bodyBold, fontSize: size.tiny, color: color.subtle, textTransform: 'uppercase' },
    dayNum: { fontFamily: font.bodyBold, fontSize: size.body, color: color.text },
    busy: { width: 5, height: 5, borderRadius: 3 },
    link: { fontFamily: font.bodyBold, fontSize: size.small, color: color.accentText },
    t1: { fontFamily: font.bodyBold, fontSize: size.small, color: color.text },
    t2: { fontFamily: font.body, fontSize: size.small, color: color.subtle },
    colHead: { textAlign: 'center', fontFamily: font.bodyBold, fontSize: size.tiny, color: color.subtle, paddingBottom: 4, textTransform: 'uppercase' },
    hour: { position: 'absolute', left: 0, fontFamily: font.body, fontSize: size.tiny, lineHeight: 12, color: color.subtle },
    block: { position: 'absolute', left: 2, right: 2, borderRadius: 6, padding: 3, overflow: 'hidden' },
    blockText: { fontFamily: font.bodyBold, fontSize: 9, color: '#FFFFFF' },
    blockTime: { fontFamily: font.body, fontSize: 8, color: 'rgba(255,255,255,0.8)' },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.lg, justifyContent: 'center' },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    swatch: { width: 16, height: 12, borderRadius: 3 },
    holiday: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: sa.gold + '1F', borderWidth: 1, borderColor: sa.gold + '55', marginBottom: space.sm },
    holTag: { position: 'absolute', top: 4, left: 0, right: 0, textAlign: 'center', fontFamily: font.bodyBold, fontSize: 8, color: sa.gold },
  }),
);
