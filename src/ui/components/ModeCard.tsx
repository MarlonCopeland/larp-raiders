/** Game-mode card (from MODE_INFO): big icon, name, tagline, lock state, selected glow. */
import { useRef } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { playSound } from '../../fx/sound';
import { MODE_INFO } from '../../game/lore';
import { FONT, SPACE, T } from '../theme';
import { Badge } from './Bits';
import { ChamferPanel } from './ChamferPanel';
import { alpha } from './color';

export const MODE_ORDER = ['extraction', 'royale', 'bossHunt', 'defense', 'heist'] as const;

/** Short rule summaries for the mode cards (spec §7). */
export const MODE_FACTS: Record<string, string[]> = {
  extraction: ['1–8 players', 'Loot & extract', 'Co-op or crews'],
  royale: ['2–8 players', 'Shrinking Ion Storm', 'Crews or FFA'],
  bossHunt: ['1–8 co-op', '5 min scavenge', 'Boss arena'],
  defense: ['1–8 co-op', '5 waves + boss', 'Traps are king'],
  heist: ['2–8 crews', 'Carry Signal Cores', 'Most cores wins'],
};

export function ModeCard({
  mode,
  selected,
  locked,
  unlockLevel,
  onPress,
  style,
  compact,
}: {
  mode: string;
  selected?: boolean;
  locked?: boolean;
  unlockLevel?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Single-row version for headers (host screen). */
  compact?: boolean;
}) {
  const info = MODE_INFO[mode] ?? MODE_INFO.extraction;
  const scale = useRef(new Animated.Value(1)).current;
  const color = locked ? T.faint : info.color;
  const spring = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();

  const body = (
    <ChamferPanel
      fill={selected ? alpha(info.color, 0.16) : 'rgba(14,21,32,0.92)'}
      edge={selected ? info.color : alpha(color, 0.55)}
      edgeWidth={selected ? 2 : 1}
      glow={selected}
      cut={compact ? 10 : 16}
      padding={compact ? SPACE.md : SPACE.lg}
    >
      <View style={styles.row}>
        <View style={[styles.iconBox, { borderColor: alpha(color, 0.6), backgroundColor: alpha(color, 0.1) }, compact && { width: 48, height: 48 }]}>
          <Text style={[styles.icon, compact && { fontSize: 24 }, locked && { opacity: 0.35 }]}>{info.icon}</Text>
          {locked ? <Text style={styles.lock}>🔒</Text> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: locked ? T.dim : T.text }, compact && { fontSize: 17 }]}>{info.name.toUpperCase()}</Text>
          <Text style={[styles.tag, locked && { color: T.faint }]} numberOfLines={compact ? 1 : 3}>
            {locked ? `Signal too weak — reach level ${unlockLevel ?? '?'}` : info.tagline}
          </Text>
        </View>
        {selected && !compact ? <Badge label="SELECTED" color={info.color} solid /> : null}
      </View>
      {!compact && (
        <View style={styles.facts}>
          {(MODE_FACTS[mode] ?? []).map((f) => (
            <Text key={f} style={[styles.fact, { borderColor: alpha(color, 0.4), color: locked ? T.faint : T.dim }]}>
              {f}
            </Text>
          ))}
          {locked ? <Badge label={`LV ${unlockLevel}`} color={T.faint} /> : null}
        </View>
      )}
    </ChamferPanel>
  );

  if (!onPress) return <View style={[{ marginVertical: SPACE.xs }, style]}>{body}</View>;
  return (
    <Animated.View style={[{ marginVertical: SPACE.xs, transform: [{ scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: !!selected, disabled: !!locked }}
        accessibilityLabel={`${info.name}${locked ? `, locked until level ${unlockLevel}` : ''}`}
        onPressIn={() => spring(0.97)}
        onPressOut={() => spring(1)}
        onPress={() => {
          playSound(locked ? 'ui_back' : 'tap', 0.6, 60);
          onPress();
        }}
      >
        {body}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  iconBox: { width: 60, height: 60, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 32 },
  lock: { position: 'absolute', fontSize: 22 },
  name: { fontFamily: FONT.displayBold, fontSize: 19, letterSpacing: 1 },
  tag: { fontFamily: FONT.uiMed, fontSize: 16, color: T.dim, marginTop: 2, lineHeight: 19 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: SPACE.md, alignItems: 'center' },
  fact: {
    fontFamily: FONT.ui,
    fontSize: 13,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 3,
    overflow: 'hidden',
  },
});
