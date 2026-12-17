// Date and time fields: the phone's own pickers on Android/iOS, typed fields in the web build.
// Values are 'YYYY-MM-DD' and 'HH:MM'. Plus quick chips (Today, Tomorrow, ...) and a subject picker.
import RNDateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { addDays, DAY_SHORT, fmtDate, fmtTime, isDateKey, isHHMM, keyOf, parseKey, todayKey } from '../../shared/dates';
import type { Subject } from '../../shared/types';
import { color, font, radius, size, space, themed, touch, type } from '../theme';
import { Chip, Icon, Press } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const timeDate = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
};

function PickerRow({ label, value, icon, onPress, onClear }: { label: string; value: string; icon: 'calendar-outline' | 'time-outline'; onPress: () => void; onClear?: () => void }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Press onPress={onPress} style={st.box} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Tap to change`}>
          <Icon name={icon} size={18} color={color.muted} />
          <Text style={[type.body, { flex: 1 }]}>{value}</Text>
        </Press>
        {onClear ? (
          <Press onPress={onClear} style={st.clear} accessibilityRole="button" accessibilityLabel={`Clear ${label}`}>
            <Icon name="close" size={18} color={color.muted} />
          </Press>
        ) : null}
      </View>
    </View>
  );
}

function WebField({ label, value, placeholder, ok, onChange, onClear }: { label: string; value: string | null; placeholder: string; ok: (s: string) => boolean; onChange: (s: string) => void; onClear?: () => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed != null && typed !== '' && !ok(typed);
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={st.label}>{label}</Text>
      <TextInput
        value={typed ?? value ?? ''}
        placeholder={placeholder}
        placeholderTextColor={color.subtle}
        onChangeText={(t) => {
          setTyped(t);
          if (ok(t)) onChange(t);
          if (t === '' && onClear) onClear();
        }}
        onBlur={() => setTyped(null)}
        style={[st.box, { color: color.text, fontFamily: font.body, fontSize: size.body }, bad && { borderColor: color.bad }]}
        accessibilityLabel={label}
      />
      {bad ? <Text style={st.err}>Use {placeholder}</Text> : null}
    </View>
  );
}

export function DateField({ label, value, onChange, optional, quick = true }: { label: string; value: string | null; onChange: (d: string | null) => void; optional?: boolean; quick?: boolean }) {
  const [iosOpen, setIosOpen] = useState(false);
  const today = todayKey();
  const chips = quick ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, marginTop: -space.xs, marginBottom: space.md }}>
      {[0, 1, 2, 3, 7].map((n) => {
        const d = addDays(today, n);
        return <Chip key={n} label={n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === 7 ? 'In a week' : DAY_SHORT[(parseKey(d).getDay() + 6) % 7]} selected={value === d} onPress={() => onChange(d)} />;
      })}
    </ScrollView>
  ) : null;
  if (Platform.OS === 'web')
    return (
      <View>
        <WebField label={label} value={value} placeholder="YYYY-MM-DD" ok={isDateKey} onChange={onChange} onClear={optional ? () => onChange(null) : undefined} />
        {chips}
      </View>
    );
  const shown = value ? fmtDate(value) : 'No date';
  const open = () => {
    if (Platform.OS === 'ios') return setIosOpen((v) => !v);
    DateTimePickerAndroid.open({ value: value ? parseKey(value) : new Date(), mode: 'date', onChange: (e, d) => e.type === 'set' && d && onChange(keyOf(d)) });
  };
  return (
    <View>
      <PickerRow label={label} value={shown} icon="calendar-outline" onPress={open} onClear={optional && value ? () => onChange(null) : undefined} />
      {iosOpen ? <RNDateTimePicker value={value ? parseKey(value) : new Date()} mode="date" display="inline" onChange={(_, d) => d && onChange(keyOf(d))} /> : null}
      {chips}
    </View>
  );
}

export function TimeField({ label, value, onChange, optional }: { label: string; value: string | null; onChange: (t: string | null) => void; optional?: boolean }) {
  const [iosOpen, setIosOpen] = useState(false);
  if (Platform.OS === 'web') return <WebField label={label} value={value} placeholder="HH:MM" ok={isHHMM} onChange={onChange} onClear={optional ? () => onChange(null) : undefined} />;
  const open = () => {
    if (Platform.OS === 'ios') return setIosOpen((v) => !v);
    DateTimePickerAndroid.open({ value: timeDate(value ?? '09:00'), mode: 'time', is24Hour: true, onChange: (e, d) => e.type === 'set' && d && onChange(`${pad(d.getHours())}:${pad(d.getMinutes())}`) });
  };
  return (
    <View>
      <PickerRow label={label} value={value ? fmtTime(value) : 'No time'} icon="time-outline" onPress={open} onClear={optional && value ? () => onChange(null) : undefined} />
      {iosOpen ? <RNDateTimePicker value={timeDate(value ?? '09:00')} mode="time" display="spinner" onChange={(_, d) => d && onChange(`${pad(d.getHours())}:${pad(d.getMinutes())}`)} /> : null}
    </View>
  );
}

export function SubjectPicker({ subjects, value, onChange, allowNone = true, label = 'Subject' }: { subjects: Subject[]; value: string | null; onChange: (id: string | null) => void; allowNone?: boolean; label?: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={st.label}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {allowNone ? <Chip label="None" selected={!value} onPress={() => onChange(null)} /> : null}
        {subjects.map((s) => (
          <Chip key={s.id} label={s.code || s.name} dot={s.color} selected={value === s.id} onPress={() => onChange(s.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

/** One-of chips (priority, class type, ...). */
export function ChoiceRow<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => (
          <Chip key={String(o.value)} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  );
}

/** 1..5 rating with dots. */
export function Rating({ label, value, onChange, low, high }: { label: string; value: number; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={st.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="adjustable" accessibilityValue={{ min: 1, max: 5, now: value }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Press key={n} onPress={() => onChange(n)} style={[st.rate, n <= value && { backgroundColor: color.accent, borderColor: color.accent }]} accessibilityRole="button" accessibilityLabel={`${label} ${n} of 5`} accessibilityState={{ selected: n === value }}>
            <Text style={[st.rateText, n <= value && { color: color.onAccent }]}>{n}</Text>
          </Press>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={type.small}>{low}</Text>
        <Text style={type.small}>{high}</Text>
      </View>
    </View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    label: { fontFamily: font.bodySemi, fontSize: size.small, color: color.muted, marginBottom: 6 },
    box: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.primary - 4, borderRadius: radius.md, backgroundColor: color.surface2, borderWidth: 1, borderColor: color.border, paddingHorizontal: space.md },
    clear: { width: touch.primary - 4, borderRadius: radius.md, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' },
    err: { fontFamily: font.bodySemi, fontSize: size.small, color: color.bad, marginTop: 4 },
    rate: { flex: 1, height: touch.min, borderRadius: radius.sm, borderWidth: 1, borderColor: color.border, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface2 },
    rateText: { fontFamily: font.bodyBold, fontSize: size.body, color: color.muted },
  }),
);
