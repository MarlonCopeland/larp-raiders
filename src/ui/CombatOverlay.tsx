/**
 * Screen-space combat feedback drawn over the camera:
 * red rim when hurt (pulsing when low), a red arc pointing at the attacker,
 * a blue flash when your shield soaks a hit, hit/kill markers on the crosshair,
 * and a muzzle glow when you fire.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { playSound } from '../fx/sound';
import { useFx } from '../fx/store';

const VIGNETTE = require('../../assets/fx/vignette.png');
const ARC = require('../../assets/fx/damage_arc.png');

function useFlash(trigger: number, peak: number, ms: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!trigger) return;
    v.setValue(peak);
    Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [trigger]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

export function CombatOverlay({ hp, maxHp, heading, downed }: { hp: number; maxHp: number; heading: number; downed: boolean }) {
  const { width, height } = useWindowDimensions();
  const hurtAt = useFx((s) => s.hurtAt);
  const hurtAmount = useFx((s) => s.hurtAmount);
  const hurtBearing = useFx((s) => s.hurtBearing);
  const shieldHitAt = useFx((s) => s.shieldHitAt);
  const hitAt = useFx((s) => s.hitAt);
  const killAt = useFx((s) => s.killAt);
  const muzzleAt = useFx((s) => s.muzzleAt);

  const hurt = useFlash(hurtAt, Math.min(1, 0.45 + hurtAmount / 25), 700);
  const arc = useFlash(hurtBearing == null ? 0 : hurtAt, 1, 1400);
  const shield = useFlash(shieldHitAt, 0.6, 450);
  const hit = useFlash(hitAt, 1, 260);
  const kill = useFlash(killAt, 1, 650);
  const muzzle = useFlash(muzzleAt, 0.55, 120);

  // Shake the overlay a little on hits.
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!hurtAt) return;
    shake.setValue(0);
    Animated.sequence(
      [8, -7, 5, -3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 40, useNativeDriver: true })),
    ).start();
  }, [hurtAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Low health: pulsing rim and a heartbeat.
  const low = !downed && hp > 0 && hp / maxHp <= 0.3;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!low) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 350, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.2, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    playSound('low_hp', 1, 0);
    const beat = setInterval(() => playSound('low_hp', 1, 0), 1200);
    return () => {
      loop.stop();
      clearInterval(beat);
    };
  }, [low]); // eslint-disable-line react-hooks/exhaustive-deps

  const arcSize = Math.min(width, height) * 0.95;
  const arcAngle = hurtBearing == null ? 0 : hurtBearing - heading;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: shake }] }]}>
      {/* Muzzle glow from the lower right, where the weapon is. */}
      <Animated.View style={[styles.muzzle, { opacity: muzzle }]} />
      <Animated.Image source={VIGNETTE} resizeMode="stretch" style={[StyleSheet.absoluteFill, { opacity: pulse, width, height }]} />
      <Animated.Image source={VIGNETTE} resizeMode="stretch" style={[StyleSheet.absoluteFill, { opacity: hurt, width, height }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#3D8BFF', opacity: Animated.multiply(shield, 0.35) }]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.shieldRim, { opacity: shield }]} />
      <Animated.View
        style={{
          position: 'absolute',
          left: (width - arcSize) / 2,
          top: (height - arcSize) / 2,
          width: arcSize,
          height: arcSize,
          opacity: arc,
          transform: [{ rotate: `${arcAngle}deg` }],
        }}
      >
        <Image source={ARC} style={{ width: arcSize, height: arcSize }} />
      </Animated.View>
      {/* Hit and kill markers around the crosshair. */}
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Animated.Text style={[styles.marker, { opacity: hit, transform: [{ scale: hit.interpolate({ inputRange: [0, 1], outputRange: [1.4, 1] }) }] }]}>
          ✕
        </Animated.Text>
        <Animated.Text
          style={[styles.marker, styles.kill, { opacity: kill, transform: [{ scale: kill.interpolate({ inputRange: [0, 1], outputRange: [2, 1.2] }) }] }]}
        >
          ✕
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  marker: { position: 'absolute', color: '#FFFFFF', fontSize: 46, fontWeight: '900', textShadowColor: '#000', textShadowRadius: 4 },
  kill: { color: '#FF3B3B', fontSize: 58 },
  shieldRim: { borderWidth: 10, borderColor: '#3D8BFFCC', borderRadius: 24 },
  muzzle: {
    position: 'absolute',
    right: -80,
    bottom: 120,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#FFD27A',
  },
});
