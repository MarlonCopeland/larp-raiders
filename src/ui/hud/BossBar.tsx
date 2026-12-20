/** Top-center boss health: name, HP + shield, phase pips and state callouts. */
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { BOSS_INFO } from '../../game/bosses';
import { BOSS_INTRO } from '../../game/lore';
import { Boss } from '../../game/types';
import { FONT, T } from '../theme';
import { HudMeter, HudPanel } from './HudPanel';

export function BossBar({ boss, now }: { boss: Boss; now: number }) {
  const intro = BOSS_INTRO[boss.id];
  const color = intro?.color ?? BOSS_INFO[boss.id].color;
  const phases = BOSS_INFO[boss.id].phases.length + 1;
  const flash = useRef(new Animated.Value(0)).current;
  const lastHp = useRef(boss.hp + boss.shield);

  // Flash the bar when it takes damage.
  useEffect(() => {
    const total = boss.hp + boss.shield;
    if (total < lastHp.current - 0.5) {
      flash.setValue(1);
      Animated.timing(flash, { toValue: 0, duration: 350, useNativeDriver: true }).start();
    }
    lastHp.current = total;
  }, [boss.hp, boss.shield, flash]);

  const callout = boss.invulnerable
    ? boss.state === 'intro'
      ? 'INCOMING'
      : 'IMMUNE — BREAK ITS DEFENSES'
    : boss.weakOpen && (boss.weakUntil ?? 0) > now
      ? 'WEAK POINT OPEN!'
      : null;
  const reactorsUp = boss.reactors?.filter((r) => r > 0).length;

  return (
    <HudPanel style={styles.wrap} edge={color} pointerEvents="none">
      <View style={styles.head}>
        <Text style={[styles.name, { color }]} numberOfLines={1}>
          {intro?.name ?? boss.name.toUpperCase()}
        </Text>
        <View style={styles.pips}>
          {Array.from({ length: phases }, (_, i) => (
            <View key={i} style={[styles.pip, { borderColor: color, backgroundColor: i < boss.phase ? color : 'transparent' }]} />
          ))}
        </View>
      </View>
      <View>
        <HudMeter value={boss.hp} max={boss.maxHp} color={color} height={9} segments={phases} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      </View>
      {boss.maxShield > 0 && <HudMeter value={boss.shield} max={boss.maxShield} color={T.shield} height={4} style={{ marginTop: 2 }} />}
      <View style={styles.head}>
        <Text style={styles.small}>
          {Math.ceil(boss.hp)}/{boss.maxHp}
          {reactorsUp != null ? `  ·  reactors ${reactorsUp}` : ''}
        </Text>
        {callout ? <Text style={[styles.callout, { color: callout.startsWith('WEAK') ? T.amber : T.threat }]}>{callout}</Text> : null}
      </View>
    </HudPanel>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center', width: '92%', maxWidth: 420, gap: 3 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontFamily: FONT.display, fontSize: 13, letterSpacing: 1.5, flexShrink: 1 },
  pips: { flexDirection: 'row', gap: 4 },
  pip: { width: 8, height: 8, borderWidth: 1, transform: [{ rotate: '45deg' }] },
  small: { color: T.dim, fontFamily: FONT.uiBold, fontSize: 11 },
  callout: { fontFamily: FONT.displayBold, fontSize: 10, letterSpacing: 1 },
});
