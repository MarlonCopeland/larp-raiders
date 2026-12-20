/**
 * DEAD SIGNAL UI kit. The classic exports (Screen, Title, H2, Body, Button, Chips, Card,
 * ItemTile, Bar, C) keep their v1 signatures; they now render the "salvaged-tech holo" theme.
 * Richer pieces live in ./components and are re-exported here.
 */
import { ReactNode, useRef } from 'react';
import { Animated, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { playSound } from '../fx/sound';
import { ItemStack, RARITY_INFO, getItem, itemLabel } from '../game/items';
import { Background } from './components/Background';
import { ChamferPanel, CornerPreset } from './components/ChamferPanel';
import { HoloButton, HoloKind } from './components/HoloButton';
import { ProgressBar } from './components/ProgressBar';
import { SectionHeader } from './components/Bits';
import { alpha } from './components/color';
import { FONT, SPACE, T } from './theme';

export * from './components';

/** Legacy color names (mapped onto the theme). Prefer `T` from ./theme in new code. */
export const C = {
  bg: T.bg,
  panel: T.panel,
  panelHi: T.panelHi,
  line: T.line,
  text: T.text,
  dim: T.dim,
  accent: T.amber,
  danger: T.danger,
  good: T.good,
  edge: T.edge,
  threat: T.threat,
};

export function Screen({
  children,
  scroll = true,
  style,
  contentStyle,
  header,
  footer,
  tint,
  still,
  edges = ['top', 'bottom'],
}: {
  children: ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  /** Fixed content above the scroll area (e.g. TopBar + TabBar). */
  header?: ReactNode;
  /** Fixed content pinned to the bottom (e.g. primary actions). */
  footer?: ReactNode;
  /** Faint color wash over the background. */
  tint?: string;
  /** Disable the background scan sweep. */
  still?: boolean;
  edges?: Edge[];
}) {
  return (
    <View style={styles.root}>
      <Background tint={tint} still={still} />
      <SafeAreaView style={[styles.screen, style]} edges={edges}>
        {header ? <View style={styles.header}>{header}</View> : null}
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.scroll, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
        )}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </SafeAreaView>
    </View>
  );
}

export function Title({ children, sub, kicker, color = T.text }: { children: ReactNode; sub?: string; kicker?: string; color?: string }) {
  return (
    <View style={{ marginBottom: SPACE.lg }}>
      {kicker ? <Text style={styles.kicker}>{kicker.toUpperCase()}</Text> : null}
      <Text style={[styles.title, { color }]}>{typeof children === 'string' ? children.toUpperCase() : children}</Text>
      <View style={styles.titleRule}>
        <View style={[styles.titleRuleHot, { backgroundColor: T.amber, boxShadow: `0 0 6px ${T.amber}` }]} />
        <View style={styles.titleRuleCold} />
      </View>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

/** Section heading (holo rule style). */
export function H2({ children, right, color }: { children: ReactNode; right?: ReactNode; color?: string }) {
  return (
    <SectionHeader right={right} color={color}>
      {children}
    </SectionHeader>
  );
}

export function Body({ children, dim, style }: { children: ReactNode; dim?: boolean; style?: StyleProp<any> }) {
  return <Text style={[styles.body, dim && { color: T.dim }, style]}>{children}</Text>;
}

/** Chamfered holo button. `kind`: primary (amber) · secondary (cyan edge) · danger · threat · ghost. */
export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: HoloKind;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  large?: boolean;
  sub?: string;
  icon?: string;
  pulse?: boolean;
  right?: ReactNode;
  sound?: Parameters<typeof HoloButton>[0]['sound'];
}) {
  return <HoloButton {...props} />;
}

/** Holo toggle group. */
export function Chips<V extends string | number>({
  options,
  value,
  onChange,
  label,
  color = T.amber,
  isDisabled,
  sub,
}: {
  options: readonly V[];
  value: V;
  onChange: (v: V) => void;
  label: (v: V) => string;
  color?: string;
  /** Greys out an option (still visible). */
  isDisabled?: (v: V) => boolean;
  /** Small second line under an option. */
  sub?: (v: V) => string | undefined;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = o === value;
        const off = isDisabled?.(o) ?? false;
        const s = sub?.(o);
        return (
          <Pressable
            key={String(o)}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled: off }}
            disabled={off}
            onPress={() => {
              if (!on) playSound('tap', 0.5, 60);
              onChange(o);
            }}
            style={{ opacity: off ? 0.4 : 1 }}
          >
            <ChamferPanel
              fill={on ? alpha(color, 0.2) : 'rgba(14,21,32,0.9)'}
              edge={on ? color : T.line}
              edgeWidth={on ? 1.5 : 1}
              glow={on}
              cut={8}
              padding={0}
              sheen={false}
              style={styles.chip}
            >
              <Text style={[styles.chipText, { color: on ? T.text : T.dim }]}>{label(o)}</Text>
              {s ? <Text style={styles.chipSub}>{s}</Text> : null}
            </ChamferPanel>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chamfered holo panel. */
export function Card({
  children,
  style,
  accent,
  glow,
  corners,
  onPress,
  fill,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Edge color (default dim cyan). */
  accent?: string;
  glow?: boolean;
  corners?: CornerPreset;
  onPress?: () => void;
  fill?: string;
}) {
  const panel = (
    <ChamferPanel edge={accent ?? T.edgeDim} glow={glow} corners={corners} fill={fill} style={[{ marginVertical: 6 }, style]}>
      {children}
    </ChamferPanel>
  );
  if (!onPress) return panel;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      {panel}
    </Pressable>
  );
}

/** Inventory tile: rarity edge glow, tier pips, quantity, optional badge. */
export function ItemTile({
  item,
  onPress,
  badge,
  selected,
  size = 96,
}: {
  item: ItemStack;
  onPress?: () => void;
  badge?: string;
  selected?: boolean;
  size?: number;
}) {
  const def = getItem(item.defId);
  const color = RARITY_INFO[item.rarity].color;
  const scale = useRef(new Animated.Value(1)).current;
  const spring = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  const tiers = Math.max(0, Math.min(4, item.tier ?? 0));
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={
          onPress
            ? () => {
                playSound('tap', 0.45, 60);
                onPress();
              }
            : undefined
        }
        onPressIn={onPress ? () => spring(0.94) : undefined}
        onPressOut={onPress ? () => spring(1) : undefined}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${itemLabel(item)}${item.qty > 1 ? `, ${item.qty}` : ''}${badge ? `, ${badge}` : ''}`}
      >
        <ChamferPanel
          fill={selected ? alpha(color, 0.22) : 'rgba(14,21,32,0.95)'}
          edge={color}
          edgeWidth={selected ? 2 : 1.25}
          glow={selected || item.rarity === 'epic' || item.rarity === 'legendary'}
          cut={10}
          padding={6}
          sheen={false}
          style={{ width: size, height: size + 12, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={[styles.tileHalo, { backgroundColor: alpha(color, 0.12), width: size * 0.6, height: size * 0.6, borderRadius: size * 0.3 }]} />
          <Text style={[styles.tileIcon, { fontSize: size * 0.32 }]}>{def.icon}</Text>
          <Text numberOfLines={2} style={styles.tileName}>
            {itemLabel(item)}
          </Text>
          {tiers > 0 && (
            <View style={styles.pips}>
              {[1, 2, 3, 4].map((n) => (
                <View key={n} style={[styles.pip, n <= tiers ? { backgroundColor: color } : { borderColor: alpha(color, 0.4), borderWidth: 1 }]} />
              ))}
            </View>
          )}
          {item.qty > 1 ? <Text style={styles.tileQty}>×{item.qty}</Text> : null}
          <View style={[styles.rarityStrip, { backgroundColor: color }]} />
        </ChamferPanel>
        {badge ? (
          <View style={[styles.tileBadge, { backgroundColor: color }]}>
            <Text style={styles.tileBadgeText}>{badge}</Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/** Segmented holo bar (static). For animated fills use <ProgressBar animate />. */
export function Bar({ value, max, color, label, segments, height }: { value: number; max: number; color: string; label?: string; segments?: number; height?: number }) {
  return <ProgressBar value={value} max={max} color={color} label={label} segments={segments ?? 10} height={height ?? 16} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  screen: { flex: 1 },
  header: { paddingHorizontal: SPACE.xl - 4, paddingTop: SPACE.sm },
  footer: { paddingHorizontal: SPACE.xl - 4, paddingTop: SPACE.sm, paddingBottom: SPACE.sm, backgroundColor: 'rgba(6,8,13,0.7)', borderTopWidth: 1, borderTopColor: T.line },
  scroll: { padding: SPACE.xl - 4, paddingBottom: 48 },
  kicker: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3, color: T.edge, marginBottom: 4 },
  title: { fontFamily: FONT.display, fontSize: 28, letterSpacing: 1.5, lineHeight: 34 },
  titleRule: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  titleRuleHot: { width: 36, height: 3 },
  titleRuleCold: { flex: 1, height: 1, marginLeft: 6, backgroundColor: T.line },
  sub: { fontFamily: FONT.uiMed, color: T.dim, fontSize: 16, marginTop: 8, lineHeight: 20 },
  body: { color: T.text, fontSize: 16, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  chip: { paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  chipText: { fontFamily: FONT.uiBold, fontSize: 16, letterSpacing: 0.5 },
  chipSub: { fontFamily: FONT.ui, fontSize: 12, color: T.faint },
  tileHalo: { position: 'absolute', top: 10 },
  tileIcon: { marginTop: -4 },
  tileName: { color: T.text, fontFamily: FONT.uiBold, fontSize: 13, lineHeight: 14, textAlign: 'center', marginTop: 4 },
  tileQty: { position: 'absolute', top: 5, right: 8, color: T.text, fontFamily: FONT.displayBold, fontSize: 12 },
  pips: { flexDirection: 'row', gap: 3, position: 'absolute', bottom: 7 },
  pip: { width: 9, height: 4 },
  rarityStrip: { position: 'absolute', left: 14, right: 14, top: 0, height: 2, opacity: 0.9 },
  tileBadge: { position: 'absolute', top: -7, left: -3, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3 },
  tileBadgeText: { fontFamily: FONT.uiBold, fontSize: 11, color: '#0B0F17', letterSpacing: 0.5 },
});
