// Small charts drawn with react-native-svg: bars, a progress ring and a 4-week activity grid.
import React, { useId } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { color, font, type } from '../theme';

export function Bars({ data, height = 140, goal, unit = '' }: { data: { label: string; value: number; color?: string }[]; height?: number; goal?: number; unit?: string }) {
  const W = 320;
  const max = Math.max(1, goal ?? 0, ...data.map((d) => d.value)) * 1.1;
  const bw = W / Math.max(1, data.length);
  const top = 14;
  const base = height - 18;
  const y = (v: number) => base - (v / max) * (base - top);
  const gid = `barGrad${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View accessibilityRole="image" accessibilityLabel={data.map((d) => `${d.label} ${d.value}${unit}`).join(', ')}>
      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.accent2} />
            <Stop offset="1" stopColor={color.accent} />
          </LinearGradient>
        </Defs>
        <Line x1={0} x2={W} y1={base} y2={base} stroke={color.chartGrid} strokeWidth={1} />
        {goal ? <Line x1={0} x2={W} y1={y(goal)} y2={y(goal)} stroke={color.accentEdge} strokeWidth={1} strokeDasharray="4 4" /> : null}
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 3 : 0, base - y(d.value));
          return (
            <React.Fragment key={i}>
              <Rect x={i * bw + bw * 0.2} y={base - h} width={bw * 0.6} height={h} rx={4} fill={d.color ?? `url(#${gid})`} />
              {d.value > 0 ? (
                <SvgText x={i * bw + bw / 2} y={base - h - 4} fontSize={9} fill={color.subtle} textAnchor="middle" fontFamily={font.bodySemi}>
                  {`${Math.round(d.value * 10) / 10}`}
                </SvgText>
              ) : null}
              <SvgText x={i * bw + bw / 2} y={height - 4} fontSize={10} fill={color.subtle} textAnchor="middle" fontFamily={font.bodySemi}>
                {d.label}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

export function Ring({ value, size = 120, stroke = 12, label, sub, tint }: { value: number; size?: number; stroke?: number; label: string; sub?: string; tint?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  const gid = `ringGrad${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="progressbar" accessibilityLabel={`${label}${sub ? ` ${sub}` : ''}`}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={tint ?? color.accent} />
            <Stop offset="1" stopColor={tint ? tint : color.accent2} stopOpacity={tint ? 0.75 : 1} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.surface3} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${gid})`}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - v)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={[type.num, { fontSize: size * 0.24 }]}>{label}</Text>
      {sub ? <Text style={type.small}>{sub}</Text> : null}
    </View>
  );
}

/** 4 weeks x 7 days, darker = more minutes. */
export function ActivityGrid({ days }: { days: { date: string; minutes: number }[] }) {
  const max = Math.max(30, ...days.map((d) => d.minutes));
  const cell = 34;
  const gap = 6;
  const weeks = Math.ceil(days.length / 7);
  return (
    <View accessibilityRole="image" accessibilityLabel={`Study activity for the last ${days.length} days`}>
      <Svg width="100%" height={weeks * (cell + gap)} viewBox={`0 0 ${7 * (cell + gap)} ${weeks * (cell + gap)}`}>
        {days.map((d, i) => {
          const a = d.minutes ? 0.25 + 0.75 * Math.min(1, d.minutes / max) : 0;
          return (
            <Rect key={d.date} x={(i % 7) * (cell + gap)} y={Math.floor(i / 7) * (cell + gap)} width={cell} height={cell} rx={8} fill={a ? color.accent : color.surface3} opacity={a || 1} />
          );
        })}
      </Svg>
    </View>
  );
}
