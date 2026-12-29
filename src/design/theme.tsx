import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Platform, PlatformColor, StyleSheet, useColorScheme } from 'react-native';
import type { ColorValue, TextStyle } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useFonts } from 'expo-font';

const light = {
  bg: '#F3F6F6',
  paper: '#FFFFFF',
  elevated: '#ECF1F1',
  tint: '#E1ECEC',
  ink: '#0F1718',
  muted: '#556568',
  line: 'rgba(15, 23, 24, 0.08)',
  lineStrong: 'rgba(15, 23, 24, 0.16)',
  glass: 'rgba(255, 255, 255, 0.92)',
  glassDark: 'rgba(12, 20, 22, 0.78)',
  forest: '#104C50',
  primary: '#0F6B71',
  primarySoft: 'rgba(15, 107, 113, 0.11)',
  mint: '#D8F0F0',
  lime: '#0F6B71',
  accent: '#0F6B71',
  selectionInk: '#FFFFFF',
  // Distinct semantic action colors (Petrol + Emerald/Coral decision system)
  gold: '#B87308',
  goldBg: '#FEF4E0',
  goldBorder: '#F6D38B',
  rose: '#FDECEC',
  rust: '#C23244',
  // Buy / Skip signal pair (Emerald vs Coral)
  buy: '#11744B',
  buyBg: '#E6F7F0',
  buyBorder: '#AEE1C9',
  buyActive: '#158657',
  buyActiveInk: '#FFFFFF',
  skip: '#B82D41',
  skipBg: '#FDF0F2',
  skipBorder: '#F2BFC7',
  skipActive: '#C9354B',
  skipActiveInk: '#FFFFFF',
  buyBar: '#1B9A67',
  skipBar: '#DF5065',
  // Comparison VS signal pair (Deep Teal vs Royal Violet)
  first: '#0F6B71',
  firstBg: '#E6F4F5',
  firstBorder: '#A9D8DB',
  firstActive: '#10767D',
  firstActiveInk: '#FFFFFF',
  firstBar: '#148B93',
  second: '#7338D6',
  secondBg: '#F3ECFE',
  secondBorder: '#D3B8FB',
  secondActive: '#7C3AED',
  secondActiveInk: '#FFFFFF',
  secondBar: '#8B5CF6',
  // Feature rating scale
  scoreTrack: 'rgba(15, 23, 24, 0.08)',
  scoreHigh: '#147E52',
  scoreHighBg: '#E6F7EE',
  scoreMid: '#BD780E',
  scoreMidBg: '#FEF4DE',
  scoreLow: '#C83B4E',
  scoreLowBg: '#FDEBED',
  // Tiered & trust badge semantic tokens (WCAG AA >= 4.5:1 across all 5 palettes)
  badgeBronze: '#8C4A19',
  badgeBronzeBg: '#FBF0E6',
  badgeBronzeBorder: '#E6C3A5',
  badgeSilver: '#43505E',
  badgeSilverBg: '#EEF2F6',
  badgeSilverBorder: '#C8D3DF',
  badgeGold: '#8A5600',
  badgeGoldBg: '#FEF5DC',
  badgeGoldBorder: '#EFCF7C',
  badgeBlue: '#1E56B5',
  badgeBlueBg: '#EAF2FE',
  badgeBlueBorder: '#BDD5FB',
  scrim: 'rgba(9, 15, 16, 0.56)',
  action: '#0F6B71' as ColorValue,
  actionInk: '#FFFFFF',
};

export type Palette = typeof light & { googleSans?: boolean };

const night: Palette = {
  ...light,
  bg: '#0A0D0E',
  paper: '#121719',
  elevated: '#192124',
  tint: '#202B2F',
  ink: '#F1F5F5',
  muted: '#8FA0A3',
  line: 'rgba(241, 245, 245, 0.09)',
  lineStrong: 'rgba(241, 245, 245, 0.18)',
  glass: 'rgba(18, 23, 25, 0.88)',
  glassDark: 'rgba(8, 12, 13, 0.82)',
  forest: '#104C50',
  primary: '#45D0D8',
  primarySoft: 'rgba(69, 208, 216, 0.15)',
  mint: '#163538',
  lime: '#158890',
  accent: '#45D0D8',
  selectionInk: '#FFFFFF',
  gold: '#FBBF24',
  goldBg: 'rgba(251, 191, 36, 0.15)',
  goldBorder: 'rgba(251, 191, 36, 0.36)',
  buy: '#4FE09E',
  buyBg: 'rgba(34, 184, 122, 0.14)',
  buyBorder: 'rgba(66, 212, 150, 0.34)',
  buyActive: '#1B8A5E',
  buyActiveInk: '#F4FBF7',
  skip: '#F892A2',
  skipBg: 'rgba(224, 78, 102, 0.14)',
  skipBorder: 'rgba(246, 118, 138, 0.34)',
  skipActive: '#BE3449',
  skipActiveInk: '#FFF5F6',
  buyBar: '#34D399',
  skipBar: '#F0667B',
  first: '#4FD4DC',
  firstBg: 'rgba(20, 148, 156, 0.16)',
  firstBorder: 'rgba(79, 212, 220, 0.36)',
  firstActive: '#14848B',
  firstActiveInk: '#FFFFFF',
  firstBar: '#36C5CE',
  second: '#C09BFF',
  secondBg: 'rgba(139, 92, 246, 0.16)',
  secondBorder: 'rgba(167, 139, 250, 0.38)',
  secondActive: '#7C3AED',
  secondActiveInk: '#FFFFFF',
  secondBar: '#A78BFA',
  scoreTrack: 'rgba(241, 245, 245, 0.10)',
  scoreHigh: '#3DD999',
  scoreHighBg: 'rgba(61, 217, 153, 0.15)',
  scoreMid: '#F5BE58',
  scoreMidBg: 'rgba(245, 190, 88, 0.16)',
  scoreLow: '#F57486',
  scoreLowBg: 'rgba(245, 116, 134, 0.16)',
  badgeBronze: '#F0B07E',
  badgeBronzeBg: 'rgba(217, 130, 68, 0.16)',
  badgeBronzeBorder: 'rgba(240, 176, 126, 0.36)',
  badgeSilver: '#CFD9E3',
  badgeSilverBg: 'rgba(180, 198, 214, 0.14)',
  badgeSilverBorder: 'rgba(207, 217, 227, 0.32)',
  badgeGold: '#FCD34D',
  badgeGoldBg: 'rgba(251, 191, 36, 0.15)',
  badgeGoldBorder: 'rgba(252, 211, 77, 0.36)',
  badgeBlue: '#8CB8FF',
  badgeBlueBg: 'rgba(79, 140, 245, 0.16)',
  badgeBlueBorder: 'rgba(140, 184, 255, 0.36)',
  rose: '#361C22',
  rust: '#FFA6B3',
  scrim: 'rgba(0, 0, 0, 0.68)',
  action: '#158890',
  actionInk: '#FFFFFF',
};

export function scoreColors(score: number, color: Palette) {
  if (score <= 0) return { fg: color.muted, bg: color.tint };
  if (score >= 7.5) return { fg: color.scoreHigh, bg: color.scoreHighBg };
  if (score >= 5) return { fg: color.scoreMid, bg: color.scoreMidBg };
  return { fg: color.scoreLow, bg: color.scoreLowBg };
}

const fonts = {
  GoogleSansRegular: require('../../assets/fonts/GoogleSans-Regular.ttf'),
  GoogleSansBold: require('../../assets/fonts/GoogleSans-Bold.ttf'),
};

export const regularFace = (color: Palette): TextStyle => (color.googleSans ? { fontFamily: 'GoogleSansRegular' } : {});
export const strongFace = (color: Palette, fallback: TextStyle['fontWeight'] = '700'): TextStyle =>
  color.googleSans ? { fontFamily: 'GoogleSansBold', fontWeight: 'normal' } : { fontWeight: fallback };

const createLayout = (color: Palette, dark: boolean) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    flex: { flex: 1 },
    stack: { gap: 14 },
    title: { fontSize: 25, lineHeight: 31, letterSpacing: -0.75, color: color.ink, ...strongFace(color, '800') },
    section: { fontSize: 18, lineHeight: 24, letterSpacing: -0.4, color: color.ink, ...strongFace(color, '800') },
    heading: { fontSize: 15, lineHeight: 21, color: color.ink, ...strongFace(color) },
    body: { fontSize: 15, lineHeight: 22, color: color.ink, ...regularFace(color) },
    muted: { fontSize: 14, lineHeight: 20, color: color.muted, ...regularFace(color) },
    small: { fontSize: 12, lineHeight: 17, color: color.muted, ...regularFace(color) },
    green: { color: color.primary, ...strongFace(color) },
    panel: {
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: 18,
      backgroundColor: color.paper,
      padding: 16,
      gap: 12,
      ...(!dark && Platform.OS === 'web'
        ? { boxShadow: '0 1px 2px rgba(17,20,24,0.04), 0 4px 12px rgba(17,20,24,0.03)' }
        : !dark
          ? { shadowColor: '#111418', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 }
          : {}),
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  });

export type AppearanceMode = 'system' | 'light' | 'dark';
// Tuple: [forest, primary, primarySoft, mint, lime, action, accent, actionInk, selectionInk]
export const palettes = {
  teal: {
    label: 'Petrol',
    light: ['#104C50', '#0F6B71', 'rgba(15, 107, 113, 0.11)', '#D8F0F0', '#0F6B71', '#0F6B71', '#0F6B71', '#FFFFFF', '#FFFFFF'],
    dark: ['#104C50', '#45D0D8', 'rgba(69, 208, 216, 0.16)', '#163538', '#158890', '#158890', '#45D0D8', '#FFFFFF', '#FFFFFF'],
  },
  pastel: {
    label: 'Canlı Mavi',
    light: ['#1D6CF2', '#1D6CF2', 'rgba(29, 108, 242, 0.11)', '#DBEAFE', '#1D6CF2', '#1D6CF2', '#1D6CF2', '#FFFFFF', '#FFFFFF'],
    dark: ['#243C66', '#589EFF', 'rgba(88, 158, 255, 0.16)', '#1D3354', '#2E7CF6', '#2E7CF6', '#589EFF', '#FFFFFF', '#FFFFFF'],
  },
  blue: {
    label: 'Nötr',
    light: ['#181A1B', '#181A1B', 'rgba(24, 26, 27, 0.09)', '#E5E7EB', '#181A1B', '#181A1B', '#181A1B', '#FFFFFF', '#FFFFFF'],
    dark: ['#23272A', '#F0F2F5', 'rgba(240, 242, 245, 0.13)', '#2C3136', '#F0F2F5', '#F0F2F5', '#D7DCE0', '#111315', '#111315'],
  },
  violet: {
    label: 'Lavanta',
    light: ['#7338D6', '#7338D6', 'rgba(115, 56, 214, 0.11)', '#F1E8FE', '#7338D6', '#7338D6', '#7338D6', '#FFFFFF', '#FFFFFF'],
    dark: ['#492D6E', '#B78CFF', 'rgba(183, 140, 255, 0.16)', '#2F2047', '#7C3AED', '#7C3AED', '#B78CFF', '#FFFFFF', '#FFFFFF'],
  },
  amber: {
    label: 'Mercan',
    light: ['#D94826', '#D94826', 'rgba(217, 72, 38, 0.11)', '#FEEBE6', '#D94826', '#D94826', '#D94826', '#FFFFFF', '#FFFFFF'],
    dark: ['#66291A', '#FF7854', 'rgba(255, 120, 84, 0.16)', '#3D1E16', '#E04D28', '#E04D28', '#FF7854', '#FFFFFF', '#FFFFFF'],
  },
} as const;

export const motions = { fade: 'Yumuşak geçiş', slide: 'Kayarak geçiş', none: 'Animasyon kapalı' } as const;
type Settings = {
  mode: AppearanceMode;
  accent: boolean;
  palette: keyof typeof palettes;
  motion: keyof typeof motions;
  feedView: 'cards' | 'list';
};
const defaults: Settings = { mode: 'system', accent: false, palette: 'teal', motion: 'fade', feedView: 'list' };
const key = 'alinir-mi.appearance';
export const deviceAccentAvailable = Platform.OS === 'android' && Number(Platform.Version) >= 31;

const Theme = createContext({
  color: light as Palette,
  layout: createLayout(light, false),
  dark: false,
  modalAnimation: 'fade' as 'fade' | 'slide' | 'none',
  settings: defaults,
  change: (_: Settings) => {},
});
export const useTheme = () => useContext(Theme);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [fontsLoaded] = useFonts(fonts);
  const [settings, setSettings] = useState(defaults);
  const changed = useRef(false);
  const saving = useRef(Promise.resolve());
  const system = useColorScheme();
  const [reducedMotion, setReducedMotion] = useState(false);
  const dark = settings.mode === 'dark' || (settings.mode === 'system' && system === 'dark');

  useEffect(() => {
    let mounted = true;
    async function restore() {
      const raw =
        Platform.OS === 'web' ? globalThis.localStorage.getItem(key) : await SecureStore.getItemAsync(key);
      if (!mounted || changed.current || !raw) return;
      const data = JSON.parse(raw);
      const palette = data.palette === 'pastel' && data.paletteRevision !== 2 ? defaults.palette : data.palette;
      if (['light', 'dark', 'system'].includes(data.mode)) {
        setSettings({
          mode: data.mode,
          accent: data.accent === true,
          palette: Object.hasOwn(palettes, palette) ? palette : defaults.palette,
          motion: Object.hasOwn(motions, data.motion) ? data.motion : defaults.motion,
          feedView: data.feedViewRevision === 2 ? (data.feedView === 'cards' ? 'cards' : 'list') : defaults.feedView,
        });
      }
    }
    void restore().catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(media.matches);
      const update = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(value => {
        if (active) setReducedMotion(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const value = useMemo(() => {
    const [forest, primary, primarySoft, mint, lime, action, accent, actionInk, selectionInk] =
      palettes[settings.palette][dark ? 'dark' : 'light'];
    const base: Palette = {
      ...(dark ? night : light),
      forest,
      primary,
      primarySoft,
      mint,
      lime,
      action,
      actionInk,
      selectionInk,
      accent,
      googleSans: fontsLoaded,
    };
    const color: Palette =
      settings.accent && deviceAccentAvailable
        ? { ...base, action: PlatformColor('@android:color/system_accent1_700'), actionInk: '#FFFFFF' }
        : base;
    return {
      color,
      layout: createLayout(color, dark),
      dark,
      modalAnimation: (reducedMotion ? 'none' : settings.motion) as Settings['motion'],
      settings,
      change: (next: Settings) => {
        changed.current = true;
        setSettings(next);
        saving.current = saving.current
          .then(async () => {
            const raw = JSON.stringify({ ...next, paletteRevision: 2, feedViewRevision: 2 });
            if (Platform.OS === 'web') globalThis.localStorage.setItem(key, raw);
            else await SecureStore.setItemAsync(key, raw);
          })
          .catch(() => {});
      },
    };
  }, [dark, settings, reducedMotion, fontsLoaded]);

  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}

export function useThemedStyles<T>(makeStyles: (color: Palette) => T) {
  const { color } = useTheme();
  return useMemo(() => makeStyles(color), [makeStyles, color]);
}
