/**
 * HUD primitives in the DEAD SIGNAL style: dark glass panels with cyan corner
 * brackets (the "chamfer" read over a live camera feed), Orbitron numbers and
 * Rajdhani labels.
 */
import { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { FONT, T } from '../theme';

export const HUD_BG = 'rgba(6,8,13,0.78)';

export function HudPanel({
  children,
  style,
  edge = T.edge,
  pointerEvents,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  edge?: string;
  pointerEvents?: 'box-none' | 'none' | 'auto' | 'box-only';
}) {
  return (
    <View style={[styles.panel, { borderColor: edge + '55' }, style]} pointerEvents={pointerEvents}>
      <View pointerEvents="none" style={[styles.corner, styles.tl, { borderColor: edge }]} />
      <View pointerEvents="none" style={[styles.corner, styles.br, { borderColor: edge }]} />
      <View pointerEvents="none" style={[styles.cut, styles.cutTR, { backgroundColor: edge + '88' }]} />
      <View pointerEvents="none" style={[styles.cut, styles.cutBL, { backgroundColor: edge + '88' }]} />
      {children}
    </View>
  );
}

export function HudLabel({ children, style, color = T.dim }: { children: ReactNode; style?: StyleProp<TextStyle>; color?: string }) {
  return <Text style={[styles.label, { color }, style]}>{children}</Text>;
}

export function HudNum({ children, style, color = T.text, size = 18 }: { children: ReactNode; style?: StyleProp<TextStyle>; color?: string; size?: number }) {
  return <Text style={[styles.num, { color, fontSize: size }, style]}>{children}</Text>;
}

/** Thin segmented meter. */
export function HudMeter({ value, max, color, height = 6, segments = 0, style }: { value: number; max: number; color: string; height?: number; segments?: number; style?: StyleProp<ViewStyle> }) {
  const f = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View style={[{ height, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: color + '44', overflow: 'hidden' }, style]}>
      <View style={{ width: `${f * 100}%`, height: '100%', backgroundColor: color }} />
      {segments > 1 &&
        Array.from({ length: segments - 1 }, (_, i) => (
          <View key={i} style={{ position: 'absolute', left: `${((i + 1) / segments) * 100}%`, top: 0, bottom: 0, width: 1, backgroundColor: '#06080DAA' }} />
        ))}
    </View>
  );
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  panel: { backgroundColor: HUD_BG, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  corner: { position: 'absolute', width: 10, height: 10 },
  tl: { left: -1, top: -1, borderLeftWidth: 2, borderTopWidth: 2 },
  br: { right: -1, bottom: -1, borderRightWidth: 2, borderBottomWidth: 2 },
  cut: { position: 'absolute', width: 12, height: 2, transform: [{ rotate: '45deg' }] },
  cutTR: { right: -3, top: 3 },
  cutBL: { left: -3, bottom: 3 },
  label: { fontFamily: FONT.uiBold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' },
  num: { fontFamily: FONT.display, fontVariant: ['tabular-nums'] },
});
