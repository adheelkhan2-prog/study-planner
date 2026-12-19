// The app's building blocks. Every screen is made from these, so spacing, colours, touch sizes and
// accessibility labels stay consistent.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BottomTabBarHeightContext } from 'expo-router/tabs';
import React, { useContext, useId } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { haptic } from '../feedback';
import { color, font, radius, size, space, themed, touch, type } from '../theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size: s = 20, color: c }: { name: IconName; size?: number; color?: string }) => <Ionicons name={name} size={s} color={c ?? color.text} />;

/** Every tappable thing: dims and shrinks a little on press, with a haptic tick. */
export function Press({ style, children, tick = true, onPress, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: React.ReactNode; tick?: boolean }) {
  return (
    <Pressable
      {...rest}
      onPress={(e) => {
        if (tick) haptic.tap();
        onPress?.(e);
      }}
      style={({ pressed }) => [style, pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] }]}
    >
      {children}
    </Pressable>
  );
}

/** Soft violet and teal glow behind the top of every screen, so pages aren't a flat slab of colour. */
export function Backdrop() {
  const o = Number(color.glowOpacity);
  // Ids must be unique: on web a stacked screen would otherwise point at the hidden screen's gradient.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const a = `glowA${uid}`, b = `glowB${uid}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height={460} viewBox="0 0 400 460" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={a} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color.glowA} stopOpacity={o} />
            <Stop offset="1" stopColor={color.glowA} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={b} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color.glowB} stopOpacity={o * 0.7} />
            <Stop offset="1" stopColor={color.glowB} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={60} cy={20} rx={300} ry={230} fill={`url(#${a})`} />
        <Ellipse cx={380} cy={90} rx={220} ry={200} fill={`url(#${b})`} />
      </Svg>
    </View>
  );
}

/** The South African flag, drawn to scale (2:3). */
export function SAFlag({ width = 24 }: { width?: number }) {
  const Y = 'M0,0 L4.5,3 L0,6 M4.5,3 L9,3';
  return (
    <Svg width={width} height={(width * 2) / 3} viewBox="0 0 9 6" accessibilityLabel="South African flag">
      <Rect x={0} y={0} width={9} height={6} fill="#001489" />
      <Rect x={0} y={0} width={9} height={3} fill="#E03C31" />
      <Path d={Y} stroke="#FFFFFF" strokeWidth={2} fill="none" strokeLinejoin="miter" />
      <Path d={Y} stroke="#007749" strokeWidth={1.2} fill="none" strokeLinejoin="miter" />
      <Path d="M0,0.9 L3.15,3 L0,5.1 Z" fill="#FFB81C" />
      <Path d="M0,1.5 L2.25,3 L0,4.5 Z" fill="#000000" />
    </Svg>
  );
}

/** The accent gradient as a background layer; put it first inside a view with overflow hidden. */
export const GradientFill = ({ from, to, style }: { from?: string; to?: string; style?: StyleProp<ViewStyle> }) => (
  <LinearGradient colors={[from ?? color.accent, to ?? color.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, style]} pointerEvents="none" />
);

/** A small coloured number tile: icon, value and caption. */
export function StatTile({ icon, value, label, tint, onPress }: { icon: IconName; value: string; label: string; tint: string; onPress?: () => void }) {
  return (
    <Press onPress={onPress ?? (() => {})} tick={!!onPress} style={[s.stat, { borderColor: tint + '33' }]} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${label}: ${value}`}>
      <LinearGradient colors={[tint + '2E', tint + '08']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={[s.statIcon, { backgroundColor: tint + '30' }]}>
        <Icon name={icon} size={16} color={tint} />
      </View>
      <Text style={s.statVal} numberOfLines={1}>
        {value}
      </Text>
      <Text style={s.statLbl} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

/** Scrolling screen with safe-area and tab-bar padding. */
export function Screen({ children, header, scroll = true, pad = true, overlay }: { children: React.ReactNode; header?: React.ReactNode; scroll?: boolean; pad?: boolean; overlay?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const tabBar = useContext(BottomTabBarHeightContext);
  const bottom = (tabBar || insets.bottom) + space.x4;
  const content = { paddingHorizontal: pad ? space.lg : 0, paddingTop: header ? space.sm : insets.top + space.lg, paddingBottom: bottom };
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <Backdrop />
      {header ? <View style={{ paddingTop: insets.top }}>{header}</View> : null}
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, content]}>{children}</View>
      )}
      {overlay}
    </View>
  );
}

/** Top bar for pushed screens: back button, title, optional right-side action. */
export function Header({ title, right, onBack }: { title: string; right?: React.ReactNode; onBack?: () => void }) {
  return (
    <View style={s.header}>
      <Press
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={s.iconBtn}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
      >
        <Icon name="chevron-back" size={24} />
      </Press>
      <Text style={[type.h3, { flex: 1, textAlign: 'center' }]} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      <View style={{ minWidth: touch.min, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function IconButton({ name, onPress, label, tint, filled }: { name: IconName; onPress: () => void; label: string; tint?: string; filled?: boolean }) {
  return (
    <Press onPress={onPress} style={[s.iconBtn, filled && { backgroundColor: color.surface2 }]} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <Icon name={name} size={22} color={tint ?? color.text} />
    </Press>
  );
}

export function Card({ children, style, onPress, label, accent }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string; accent?: string }) {
  const inner = (
    <>
      {accent ? <View style={[s.cardStripe, { backgroundColor: accent }]} /> : null}
      {children}
    </>
  );
  if (onPress)
    return (
      <Press onPress={onPress} style={[s.card, style]} accessibilityRole="button" accessibilityLabel={label}>
        {inner}
      </Press>
    );
  return <View style={[s.card, style]}>{inner}</View>;
}

export function SectionTitle({ children, right, style }: { children: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.section, style]}>
      <Text style={type.label} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  small,
  style,
  testID,
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const bg = { primary: 'transparent', secondary: color.surface2, ghost: 'transparent', danger: color.badDim }[variant];
  const fg = { primary: color.onAccent, secondary: color.text, ghost: color.accentText, danger: color.bad }[variant];
  return (
    <Press
      onPress={onPress}
      disabled={disabled || loading}
      style={[s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.45 : 1 }, variant === 'secondary' && { borderWidth: 1, borderColor: color.border }, style]}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      testID={testID}
    >
      {variant === 'primary' ? <GradientFill /> : null}
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={[s.btnText, small && { fontSize: size.small }, { color: fg }]}>{title}</Text>
    </Press>
  );
}

export function Chip({ label, selected, onPress, dot, icon }: { label: string; selected?: boolean; onPress?: () => void; dot?: string; icon?: IconName }) {
  return (
    <Press
      onPress={onPress ?? (() => {})}
      style={[s.chip, selected && { backgroundColor: color.accentDim, borderColor: color.accentEdge }]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
    >
      {dot ? <View style={[s.dot, { backgroundColor: dot }]} /> : null}
      {icon ? <Icon name={icon} size={14} color={selected ? color.accentText : color.muted} /> : null}
      <Text style={[s.chipText, selected && { color: color.accentText }]} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press key={o.value} onPress={() => onChange(o.value)} style={[s.segItem, on && { backgroundColor: color.surface }]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[s.segText, on && { color: color.text }]}>{o.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

export function Field({ label, error, hint, style, inputStyle, ...rest }: TextInputProps & { label: string; error?: string; hint?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={[{ marginBottom: space.md }, style]}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={color.subtle}
        style={[s.input, rest.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: space.md }, error ? { borderColor: color.bad } : null, inputStyle]}
        accessibilityLabel={label}
        {...rest}
      />
      {error ? (
        <Text style={s.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={s.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function ToggleRow({ label, detail, value, onChange }: { label: string; detail?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{label}</Text>
        {detail ? <Text style={type.small}>{detail}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: color.accent, false: color.surface3 }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </View>
  );
}

export function ListRow({ icon, title, detail, onPress, right, tint }: { icon?: IconName; title: string; detail?: string; onPress?: () => void; right?: React.ReactNode; tint?: string }) {
  const body = (
    <>
      {icon ? (
        <View style={[s.rowIcon, tint ? { backgroundColor: tint + '22' } : null]}>
          <Icon name={icon} size={18} color={tint ?? color.accentText} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{title}</Text>
        {detail ? <Text style={type.small}>{detail}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={color.subtle} /> : null)}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} style={s.row} accessibilityRole="button" accessibilityLabel={title}>
      {body}
    </Press>
  ) : (
    <View style={s.row}>{body}</View>
  );
}

export function Stepper({ label, value, onChange, min, max, step = 1, format }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <View style={s.row}>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      <View style={s.stepper}>
        <Press onPress={() => set(value - step)} style={s.stepBtn} accessibilityRole="button" accessibilityLabel={`Less ${label}`} disabled={value <= min}>
          <Icon name="remove" size={18} color={value <= min ? color.subtle : color.text} />
        </Press>
        <Text style={s.stepVal} accessibilityLabel={`${label}: ${format ? format(value) : value}`}>
          {format ? format(value) : value}
        </Text>
        <Press onPress={() => set(value + step)} style={s.stepBtn} accessibilityRole="button" accessibilityLabel={`More ${label}`} disabled={value >= max}>
          <Icon name="add" size={18} color={value >= max ? color.subtle : color.text} />
        </Press>
      </View>
    </View>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Icon name={icon} size={28} color={color.accentText} />
      </View>
      <Text style={[type.h3, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.small, { textAlign: 'center', maxWidth: 300 }]}>{text}</Text>
      {action ? <View style={{ marginTop: space.md }}>{action}</View> : null}
    </View>
  );
}

export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' }) {
  const map = {
    neutral: [color.surface2, color.muted],
    accent: [color.accentDim, color.accentText],
    good: [color.goodDim, color.good],
    warn: [color.warnDim, color.warn],
    bad: [color.badDim, color.bad],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[s.badge, { backgroundColor: bg }]}>
      <Text style={[s.badgeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function ProgressBar({ value, tint, height = 8 }: { value: number; tint?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: color.surface3, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <View style={{ width: `${v * 100}%`, height, borderRadius: height, backgroundColor: tint ?? color.accent, overflow: 'hidden' }}>{tint ? null : <GradientFill />}</View>
    </View>
  );
}

export const Dot = ({ c, sz = 10 }: { c: string; sz?: number }) => <View style={{ width: sz, height: sz, borderRadius: sz / 2, backgroundColor: c }} />;

export function Banner({ icon = 'information-circle', text, tone = 'accent', action }: { icon?: IconName; text: string; tone?: 'accent' | 'warn' | 'bad' | 'good'; action?: React.ReactNode }) {
  const bg = { accent: color.accentDim, warn: color.warnDim, bad: color.badDim, good: color.goodDim }[tone];
  const fg = { accent: color.accentText, warn: color.warn, bad: color.bad, good: color.good }[tone];
  return (
    <View style={[s.banner, { backgroundColor: bg }]}>
      <Icon name={icon} size={18} color={fg} />
      <Text style={[type.small, { flex: 1, color: color.text }]}>{text}</Text>
      {action}
    </View>
  );
}

/** Floating "+" button above the tab bar. */
export function Fab({ onPress, label, icon = 'add' }: { onPress: () => void; label: string; icon?: IconName }) {
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  return (
    <Press onPress={onPress} style={[s.fab, { bottom: tabBar + space.lg }]} accessibilityRole="button" accessibilityLabel={label} testID="fab">
      <View style={s.fabFill}>
        <GradientFill />
      </View>
      <Icon name={icon} size={28} color={color.onAccent} />
    </Press>
  );
}

/** Ask before something that can't be undone. Uses the browser's dialog on web. */
export function confirm(title: string, message: string, yes: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: yes, style: 'destructive', onPress: onYes },
  ]);
}

export function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export const s = themed(() =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: space.xs, minHeight: 52 },
    iconBtn: { width: touch.min, height: touch.min, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    card: { backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: color.line, borderTopColor: color.border, overflow: 'hidden', shadowColor: color.shadow, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
    cardStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
    section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xxl, marginBottom: space.sm },
    btn: { overflow: 'hidden', minHeight: touch.primary, borderRadius: radius.md, paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
    btnSmall: { minHeight: 38, paddingHorizontal: space.md, borderRadius: radius.sm },
    btnText: { fontFamily: font.bodyBold, fontSize: size.body },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, minHeight: 36, borderRadius: radius.pill, backgroundColor: color.surface2, borderWidth: 1, borderColor: 'transparent' },
    chipText: { fontFamily: font.bodySemi, fontSize: size.small, color: color.muted },
    dot: { width: 8, height: 8, borderRadius: 4 },
    seg: { flexDirection: 'row', backgroundColor: color.surface2, borderRadius: radius.md, padding: 3 },
    segItem: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
    segText: { fontFamily: font.bodyBold, fontSize: size.small, color: color.subtle },
    fieldLabel: { fontFamily: font.bodySemi, fontSize: size.small, color: color.muted, marginBottom: 6 },
    input: { minHeight: touch.primary - 4, borderRadius: radius.md, backgroundColor: color.surface2, borderWidth: 1, borderColor: color.border, paddingHorizontal: space.md, color: color.text, fontFamily: font.body, fontSize: size.body },
    error: { fontFamily: font.bodySemi, fontSize: size.small, color: color.bad, marginTop: 4 },
    hint: { fontFamily: font.body, fontSize: size.small, color: color.subtle, marginTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch.primary, paddingVertical: space.sm },
    rowIcon: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: color.accentDim, alignItems: 'center', justifyContent: 'center' },
    stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.surface2, borderRadius: radius.md },
    stepBtn: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
    stepVal: { minWidth: 64, textAlign: 'center', fontFamily: font.bodyBold, fontSize: size.body, color: color.text },
    empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.x4, paddingHorizontal: space.lg },
    emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: color.accentDim, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
    badge: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 3 },
    badgeText: { fontFamily: font.bodyBold, fontSize: size.label },
    banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
    fab: {
      position: 'absolute',
      right: space.lg,
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: color.accent,
      shadowOpacity: 0.5,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    fabFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 30, overflow: 'hidden' },
    stat: { flex: 1, minHeight: 96, borderRadius: radius.lg, padding: space.md, borderWidth: 1, overflow: 'hidden', backgroundColor: color.surface, gap: 2 },
    statIcon: { width: 30, height: 30, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
    statVal: { fontFamily: font.display, fontSize: size.h2, color: color.text, fontVariant: ['tabular-nums'] },
    statLbl: { fontFamily: font.bodySemi, fontSize: size.label, color: color.muted },
  }),
);
