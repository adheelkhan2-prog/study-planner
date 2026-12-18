// Design tokens: every colour, font, size, spacing and radius the app uses.
// Identity: a calm study desk. Dark = deep ink-navy with layered slate cards; light = warm paper.
// One accent (iris violet) for actions, focus and progress; amber for "soon", red for "late/delete",
// green for "done". Subjects bring their own colours as small dots and stripes.
//
// Theming: `color` is ONE shared object whose values applyScheme() swaps in place. Styles are built
// with themed() so they rebuild after a switch; read `color.x` at render time, never copy it into a
// module-level constant.
const DARK = {
  bg: '#0E1016',
  bgRaised: '#131620',
  surface: '#181B25',
  surface2: '#20242F',
  surface3: '#2B3040',
  line: 'rgba(255,255,255,0.08)',
  border: 'rgba(255,255,255,0.12)',
  text: '#F1F2F7',
  muted: '#C0C4D2',
  subtle: '#9298AB',
  accent: '#8B7CFF',
  accentText: '#ADA3FF',
  accentDim: 'rgba(139,124,255,0.14)',
  accentEdge: 'rgba(139,124,255,0.55)',
  onAccent: '#0E1016',
  good: '#3CCB86',
  goodDim: 'rgba(60,203,134,0.14)',
  warn: '#F5B443',
  warnDim: 'rgba(245,180,67,0.14)',
  bad: '#FF6B6B',
  badDim: 'rgba(255,107,107,0.14)',
  scrim: 'rgba(5,6,10,0.7)',
  shadow: '#000000',
  chartGrid: 'rgba(255,255,255,0.07)',
  fadeFrom: 'rgba(14,16,22,0)',
  // Gradients: primary actions run accent -> accent2; the hero card and backdrop glow use these too.
  accent2: '#C77DFF',
  heroFrom: '#6A55F5',
  heroTo: '#B24FD9',
  onHero: '#FFFFFF',
  glowA: '#7B61FF',
  glowB: '#1FC8B4',
  glowOpacity: '0.32',
  tabBar: 'rgba(24,27,37,0.94)',
};
export type Palette = { [K in keyof typeof DARK]: string };

/** Light: warm paper. Contrast on bg: text 15:1, muted 7.6:1, subtle 4.8:1, accentText 6.2:1. */
const LIGHT: Palette = {
  bg: '#F6F4EF',
  bgRaised: '#FBFAF7',
  surface: '#FFFFFF',
  surface2: '#EFECE5',
  surface3: '#E3DFD6',
  line: 'rgba(30,28,40,0.07)',
  border: 'rgba(30,28,40,0.12)',
  text: '#1C1B24',
  muted: '#4D4B5A',
  subtle: '#69677A',
  accent: '#5B4BE0',
  accentText: '#4B3BCF',
  accentDim: 'rgba(91,75,224,0.10)',
  accentEdge: 'rgba(91,75,224,0.45)',
  onAccent: '#FFFFFF',
  good: '#1E8A55',
  goodDim: 'rgba(30,138,85,0.10)',
  warn: '#9A6400',
  warnDim: 'rgba(176,118,0,0.12)',
  bad: '#C62F3A',
  badDim: 'rgba(198,47,58,0.10)',
  scrim: 'rgba(28,27,36,0.45)',
  shadow: '#5B5040',
  chartGrid: 'rgba(30,28,40,0.08)',
  fadeFrom: 'rgba(246,244,239,0)',
  accent2: '#9B45D6',
  heroFrom: '#5B4BE0',
  heroTo: '#9B45D6',
  onHero: '#FFFFFF',
  glowA: '#8B7CFF',
  glowB: '#3CC7B0',
  glowOpacity: '0.22',
  tabBar: 'rgba(255,255,255,0.96)',
};

/**
 * South African flag colours, tuned to read on both themes. Used for the stat tiles, the public
 * holiday marker, the flag ribbon and the subject colour choices.
 */
export const sa = { green: '#14A866', gold: '#F2A900', red: '#E5484D', blue: '#3D6FE0', black: '#1C1B24', white: '#FFFFFF' } as const;

export type Scheme = 'dark' | 'light';
export const PALETTES: Record<Scheme, Palette> = { dark: { ...DARK }, light: LIGHT };
export const color: Palette = { ...DARK };

let current: Scheme = 'dark';
let version = 0;
export const currentScheme = () => current;

export function applyScheme(scheme: Scheme) {
  if (scheme === current) return false;
  current = scheme;
  Object.assign(color, PALETTES[scheme]);
  version++;
  return true;
}

/** A StyleSheet built from the live colours, rebuilt lazily after a theme switch. */
export function themed<T extends object>(build: () => T): T {
  let built: T | null = null;
  let at = -1;
  const get = () => {
    if (!built || at !== version) {
      built = build();
      at = version;
    }
    return built;
  };
  return new Proxy({} as T, {
    get: (_t, k) => (get() as Record<string | symbol, unknown>)[k],
    has: (_t, k) => k in get(),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_t, k) => ({ ...Object.getOwnPropertyDescriptor(get(), k), configurable: true }),
  });
}

export const font = {
  display: 'Fraunces_700Bold',
  displaySemi: 'Fraunces_600SemiBold',
  body: 'PlusJakartaSans_500Medium',
  bodySemi: 'PlusJakartaSans_600SemiBold',
  bodyBold: 'PlusJakartaSans_700Bold',
  bodyBlack: 'PlusJakartaSans_800ExtraBold',
} as const;

export const size = { mega: 56, numXL: 40, display: 30, title: 24, h2: 20, h3: 17, body: 15, small: 13, label: 11, tiny: 10 } as const;
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, x3: 32, x4: 40, x5: 56 } as const;
export const radius = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 } as const;
export const touch = { min: 44, primary: 52 } as const;

export const type = themed(() => ({
  display: { fontFamily: font.display, fontSize: size.display, lineHeight: 36, letterSpacing: -0.5, color: color.text },
  title: { fontFamily: font.display, fontSize: size.title, lineHeight: 30, letterSpacing: -0.3, color: color.text },
  h2: { fontFamily: font.displaySemi, fontSize: size.h2, lineHeight: 26, color: color.text },
  h3: { fontFamily: font.bodyBold, fontSize: size.h3, lineHeight: 23, color: color.text },
  body: { fontFamily: font.body, fontSize: size.body, lineHeight: 22, color: color.text },
  muted: { fontFamily: font.body, fontSize: size.body, lineHeight: 22, color: color.muted },
  small: { fontFamily: font.body, fontSize: size.small, lineHeight: 18, color: color.muted },
  label: { fontFamily: font.bodyBlack, fontSize: size.label, letterSpacing: 1.4, textTransform: 'uppercase' as const, color: color.subtle },
  num: { fontFamily: font.display, fontVariant: ['tabular-nums' as const], color: color.text },
}));
