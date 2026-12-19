// Focus timer (Pomodoro). Time is counted from timestamps, so it stays right when the phone sleeps;
// an alarm notification fires at the end even if the app is closed. When you stop, rate your focus
// and the session is logged for progress tracking and the AI insights.
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtMinutes, nowHHMM, todayKey } from '../../shared/dates';
import { uuid } from '../../shared/id';
import { Ring } from '../components/charts';
import { Rating, SubjectPicker } from '../components/pickers';
import { Button, Chip, Header, Screen } from '../components/ui';
import { haptic } from '../feedback';
import { goBack, plural } from '../lib';
import { timerAlarm } from '../notifications';
import { useData, useStore } from '../store';
import { color, font, size, space, themed, type } from '../theme';

type Phase = 'ready' | 'focus' | 'break' | 'rate';

/**
 * Keeps the screen on during a focus round. Turning it on is asynchronous (and can be refused, e.g. by
 * a browser), so it is only turned off once it is on; stopping early or a refusal never throws.
 */
function KeepAwake() {
  useEffect(() => {
    const tag = 'focus-timer';
    let on = false;
    let left = false;
    const off = () => deactivateKeepAwake(tag).catch(() => {});
    activateKeepAwakeAsync(tag)
      .then(() => {
        on = true;
        if (left) void off();
      })
      .catch(() => {});
    return () => {
      left = true;
      if (on) void off();
    };
  }, []);
  return null;
}

export default function Focus() {
  const params = useLocalSearchParams<{ subjectId?: string; blockId?: string; taskId?: string }>();
  const d = useData();
  const { save } = useStore();
  const block = d.plan.find((b) => b.id === params.blockId);
  const task = d.tasks.find((t) => t.id === (params.taskId || block?.taskId));
  const [subjectId, setSubjectId] = useState<string | null>(params.subjectId && d.subjectOf(params.subjectId) ? params.subjectId : (task?.subjectId ?? null));
  const [length, setLength] = useState(25);
  const [phase, setPhase] = useState<Phase>('ready');
  const [endsAt, setEndsAt] = useState(0);
  const [startedAt, setStartedAt] = useState<{ ms: number; hhmm: string } | null>(null);
  const [focusMs, setFocusMs] = useState(0); // finished focus time from earlier rounds
  const [rounds, setRounds] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [rating, setRating] = useState(4);
  const breakLen = rounds > 0 && rounds % 4 === 0 ? 20 : Math.max(5, d.prefs.breakMinutes);

  // Called by the clock when a focus round or break runs out.
  const periodDone = useEffectEvent(() => {
    haptic.heavy();
    if (phase === 'focus') {
      setFocusMs((m) => m + length * 60000);
      setRounds((r) => r + 1);
      const b = (rounds + 1) % 4 === 0 ? 20 : Math.max(5, d.prefs.breakMinutes);
      const end = Date.now() + b * 60000;
      setEndsAt(end);
      setPhase('break');
      void timerAlarm(end, 'Break over', 'Ready for the next focus round?');
    } else setPhase('ready');
  });

  useEffect(() => {
    if (phase !== 'focus' && phase !== 'break') return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= endsAt) periodDone();
    }, 500);
    return () => clearInterval(t);
  }, [phase, endsAt]);

  useEffect(() => () => void timerAlarm(null), []);

  const start = () => {
    haptic.tap();
    const end = Date.now() + length * 60000;
    if (!startedAt) setStartedAt({ ms: Date.now(), hhmm: nowHHMM() });
    setEndsAt(end);
    setNow(Date.now());
    setPhase('focus');
    void timerAlarm(end, 'Focus round done', `Take a ${breakLen}-minute break.`);
  };

  const currentFocus = phase === 'focus' ? Math.max(0, length * 60000 - Math.max(0, endsAt - now)) : 0;
  const totalMin = Math.round((focusMs + currentFocus) / 60000);

  const stop = () => {
    void timerAlarm(null);
    setFocusMs((m) => m + currentFocus);
    setPhase('rate');
  };

  const finish = (keep: boolean) => {
    if (keep && totalMin >= 1) {
      const n = Date.now();
      save('sessions', {
        id: uuid(),
        subjectId,
        taskId: task?.id ?? null,
        date: todayKey(),
        start: startedAt?.hhmm ?? nowHHMM(),
        minutes: Math.min(720, totalMin),
        focus: rating,
        source: block ? 'plan' : 'timer',
        createdAt: n,
        updatedAt: n,
      });
      if (block) save('plan', { ...block, done: true, updatedAt: n });
      haptic.done();
    }
    goBack();
  };

  const left = Math.max(0, endsAt - now);
  const total = (phase === 'break' ? breakLen : length) * 60000;
  const mm = String(Math.floor(left / 60000)).padStart(2, '0');
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  const sub = d.subjectOf(subjectId);

  return (
    <Screen header={<Header title="Focus" />}>
      {phase === 'focus' ? <KeepAwake /> : null}
      <Text style={[type.small, { textAlign: 'center' }]}>{block ? block.title : task ? task.title : sub ? sub.name : 'General study'}</Text>

      {phase === 'rate' ? (
        <View style={{ marginTop: space.xl }}>
          <Text style={[type.title, { textAlign: 'center' }]}>{totalMin >= 1 ? `${fmtMinutes(totalMin)} of focus` : 'Less than a minute'}</Text>
          <Text style={[type.small, { textAlign: 'center', marginBottom: space.xl }]}>{plural(rounds, 'round')} completed</Text>
          {totalMin >= 1 ? (
            <>
              <SubjectPicker subjects={d.subjects} value={subjectId} onChange={setSubjectId} />
              <Rating label="How focused were you?" value={rating} onChange={setRating} low="Distracted" high="In the zone" />
              <Button title="Save session" icon="checkmark" onPress={() => finish(true)} testID="save" />
              {block ? <Text style={[type.small, { textAlign: 'center', marginTop: space.sm }]}>The planned block will be marked done.</Text> : null}
            </>
          ) : null}
          <Button title={totalMin >= 1 ? 'Discard' : 'Close'} variant="ghost" onPress={() => finish(false)} style={{ marginTop: space.sm }} />
        </View>
      ) : (
        <>
          <View style={{ alignItems: 'center', marginVertical: space.xxl }}>
            <Ring value={phase === 'ready' ? 0 : 1 - left / total} size={240} stroke={14} label={phase === 'ready' ? `${length}:00` : `${mm}:${ss}`} sub={phase === 'break' ? 'Break' : phase === 'focus' ? 'Focus' : 'Ready'} tint={phase === 'break' ? color.good : (sub?.color ?? color.accent)} />
          </View>
          {phase === 'ready' ? (
            <>
              <SubjectPicker subjects={d.subjects} value={subjectId} onChange={setSubjectId} />
              <Text style={st.label}>Length</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
                {[15, 25, 45, d.prefs.sessionMinutes, 90].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map((m) => (
                  <Chip key={m} label={`${m} min`} selected={length === m} onPress={() => setLength(m)} />
                ))}
              </View>
              <Button title={rounds ? 'Next round' : 'Start focus'} icon="play" onPress={start} testID="start" />
              {rounds ? <Button title="Finish and log" variant="secondary" onPress={() => setPhase('rate')} style={{ marginTop: space.sm }} /> : null}
            </>
          ) : (
            <>
              <Text style={[type.small, { textAlign: 'center', marginBottom: space.lg }]}>
                {phase === 'focus' ? 'Phone down. One thing at a time.' : `Stand up, stretch, drink water. ${rounds % 4 === 0 ? 'Long break after 4 rounds.' : ''}`}
              </Text>
              {phase === 'break' ? <Button title="Skip break" variant="secondary" icon="play-skip-forward" onPress={start} /> : null}
              <Button title="Stop and log" variant={phase === 'focus' ? 'primary' : 'ghost'} icon="stop" onPress={stop} style={{ marginTop: space.sm }} />
            </>
          )}
          <Text style={[type.small, { textAlign: 'center', marginTop: space.lg }]}>
            {rounds ? `${plural(rounds, 'round')} · ${fmtMinutes(totalMin)} so far` : 'The timer keeps running if you leave the app.'}
          </Text>
        </>
      )}
    </Screen>
  );
}

const st = themed(() =>
  StyleSheet.create({
    label: { fontFamily: font.bodySemi, fontSize: size.small, color: color.muted, marginBottom: 6 },
  }),
);
