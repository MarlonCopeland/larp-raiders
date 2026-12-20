/** Small themed pieces: Badge, StatPill, SectionHeader, Kicker, Divider. */
import { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel } from './ChamferPanel';
import { alpha } from './color';

/** Tiny chamfered label, e.g. "LV 5", "EQUIPPED", "NEW". */
export function Badge({
  label,
  color = T.edge,
  solid,
  style,
  textStyle,
}: {
  label: string;
  color?: string;
  /** Filled with the color (dark text) instead of outlined. */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  return (
    <ChamferPanel
      fill={solid ? color : 'rgba(6,8,13,0.85)'}
      edge={color}
      cut={5}
      padding={0}
      sheen={false}
      style={[{ paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' }, style]}
    >
      <Text style={[bits.badge, { color: solid ? '#0B0F17' : color }, textStyle]}>{label}</Text>
    </ChamferPanel>
  );
}

/** Icon + big number + caption, for stats and currencies. */
export function StatPill({
  icon,
  value,
  label,
  color = T.text,
  style,
  compact,
}: {
  icon?: string;
  value: string | number;
  label?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  return (
    <ChamferPanel
      fill="rgba(6,8,13,0.7)"
      edge={T.line}
      cut={7}
      padding={0}
      sheen={false}
      style={[{ paddingHorizontal: SPACE.md, paddingVertical: compact ? 4 : SPACE.sm }, style]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {icon ? <Text style={{ fontSize: compact ? 14 : 16 }}>{icon}</Text> : null}
        <Text style={[bits.pillValue, { color, fontSize: compact ? 15 : 18 }]}>{value}</Text>
      </View>
      {label ? <Text style={bits.pillLabel}>{label}</Text> : null}
    </ChamferPanel>
  );
}

/** Uppercase section label with a trailing holo rule and an optional right accessory. */
export function SectionHeader({
  children,
  right,
  color = T.edge,
  style,
}: {
  children: ReactNode;
  right?: ReactNode;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[bits.section, style]}>
      <View style={[bits.sectionTick, { backgroundColor: color, boxShadow: `0 0 6px ${color}` }]} />
      <Text style={[bits.sectionText, { color }]}>{typeof children === 'string' ? children.toUpperCase() : children}</Text>
      <View style={[bits.sectionRule, { backgroundImage: `linear-gradient(to right, ${alpha(color, 0.55)}, ${alpha(color, 0)})` }]} />
      {right}
    </View>
  );
}

/** Small monospace-ish caption above a title, e.g. "SIGNAL HUB // 01". */
export function Kicker({ children, color = T.edgeDim }: { children: ReactNode; color?: string }) {
  return <Text style={[bits.kicker, { color }]}>{children}</Text>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[bits.divider, style]} />;
}

const bits = StyleSheet.create({
  badge: { fontFamily: FONT.uiBold, fontSize: 12, letterSpacing: 1 },
  pillValue: { fontFamily: FONT.displayBold },
  pillLabel: { fontFamily: FONT.ui, fontSize: 12, letterSpacing: 1, color: T.dim, marginTop: 1, textTransform: 'uppercase' },
  section: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: SPACE.xl, marginBottom: SPACE.sm },
  sectionTick: { width: 4, height: 16 },
  sectionText: { fontFamily: FONT.uiBold, fontSize: 17, letterSpacing: 2 },
  sectionRule: { flex: 1, height: 1 },
  kicker: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3 },
  divider: { height: 1, backgroundColor: T.line, marginVertical: SPACE.md },
});
