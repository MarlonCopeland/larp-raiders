import * as Haptics from 'expo-haptics';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ItemStack, RARITY_INFO, getItem, itemLabel } from '../game/items';

export const C = {
  bg: '#12151C',
  panel: '#1D2230',
  panelHi: '#272E40',
  line: '#343D55',
  text: '#F2F4F8',
  dim: '#98A2B8',
  accent: '#FFB524',
  danger: '#FF5A5F',
  good: '#4CC26A',
};

export function Screen({ children, scroll = true, style }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView style={[styles.screen, style]} edges={['top', 'bottom']}>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll}>{children}</ScrollView> : children}
    </SafeAreaView>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={styles.title}>{children}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

export function H2({ children }: { children: ReactNode }) {
  return <Text style={styles.h2}>{children}</Text>;
}

export function Body({ children, dim, style }: { children: ReactNode; dim?: boolean; style?: StyleProp<any> }) {
  return <Text style={[styles.body, dim && { color: C.dim }, style]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  small,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const bg = kind === 'primary' ? C.accent : kind === 'danger' ? C.danger : C.panelHi;
  const fg = kind === 'primary' ? '#1A1300' : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: (v: T) => string;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Pressable key={String(o)} onPress={() => onChange(o)} style={[styles.chip, o === value && styles.chipOn]}>
          <Text style={[styles.chipText, o === value && { color: '#1A1300' }]}>{label(o)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ItemTile({ item, onPress, badge }: { item: ItemStack; onPress?: () => void; badge?: string }) {
  const def = getItem(item.defId);
  const color = RARITY_INFO[item.rarity].color;
  return (
    <Pressable onPress={onPress} style={[styles.tile, { borderColor: color }]}>
      <Text style={styles.tileIcon}>{def.icon}</Text>
      <Text numberOfLines={2} style={styles.tileName}>
        {itemLabel(item)}
      </Text>
      {item.qty > 1 ? <Text style={styles.tileQty}>×{item.qty}</Text> : null}
      {badge ? <Text style={[styles.tileBadge, { backgroundColor: color }]}>{badge}</Text> : null}
    </Pressable>
  );
}

export function Bar({ value, max, color, label }: { value: number; max: number; color: string; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View style={styles.bar}>
      <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: color }]} />
      {label ? <Text style={styles.barLabel}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 20, paddingBottom: 48 },
  title: { color: C.text, fontSize: 32, fontWeight: '900', letterSpacing: 0.5 },
  sub: { color: C.dim, fontSize: 15, marginTop: 4 },
  h2: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  body: { color: C.text, fontSize: 15, lineHeight: 21 },
  button: { paddingVertical: 16, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center', marginVertical: 6 },
  buttonSmall: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, marginVertical: 3 },
  buttonText: { fontSize: 17, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: C.panelHi },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.text, fontWeight: '700' },
  card: { backgroundColor: C.panel, borderRadius: 16, padding: 14, marginVertical: 6 },
  tile: {
    width: 96,
    height: 104,
    borderRadius: 12,
    borderWidth: 2,
    backgroundColor: C.panel,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  tileIcon: { fontSize: 30 },
  tileName: { color: C.text, fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  tileQty: { position: 'absolute', top: 4, right: 6, color: C.text, fontWeight: '800', fontSize: 12 },
  tileBadge: {
    position: 'absolute',
    top: -8,
    left: -4,
    fontSize: 10,
    fontWeight: '900',
    color: '#111',
    paddingHorizontal: 5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  bar: { height: 16, borderRadius: 8, backgroundColor: '#0008', overflow: 'hidden', justifyContent: 'center', marginVertical: 2 },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  barLabel: { color: '#fff', fontSize: 11, fontWeight: '800', marginLeft: 6 },
});
