/**
 * Screen-space combat feedback drawn over the camera:
 * red rim when hurt (pulsing when low), a red arc pointing at the attacker,
 * a blue flash when your shield soaks a hit, purple storm tint (and a steady purple rim while
 * you're outside the zone), pulsing colored edges when an attack is about to land on you,
 * full-screen flashes (power-ups, revives, boss down), buff rims (overcharge, ghost, slowed,
 * static), screen shake, hit / crit / kill markers on the crosshair, and a muzzle glow.
 *
 * Props are unchanged from v1; everything new is read from the fx / session / live stores.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { playSound } from '../fx/sound';
import { useFx } from '../fx/store';
import { dist } from '../game/geo';
import { BuffKind } from '../game/types';
import { useLive } from '../state/live';
import { useSession } from '../state/session';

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

/** A looping pulse between lo and hi while `on`. */
function usePulse(on: boolean, lo: number, hi: number, ms: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) {
      v.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: hi, duration: ms / 2, useNativeDriver: true }),
        Animated.timing(v, { toValue: lo, duration: ms / 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

const BUFF_RIM: Partial<Record<BuffKind, string>> = {
  overcharge: '#FF5A3C',
  rapid: '#FFD45C',
  ghost: '#B98CFF',
  slowed: '#5BA8FF',
};

/** Which persistent states tint the screen edges right now (re-evaluated ~2×/s). */
function useAmbient() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const clockOffset = useSession((s) => s.clockOffset);
  const myEnu = useLive((s) => s.myEnu);
  const me = raid?.players[myId];
  if (!raid || !me) return { outside: false, inStatic: false, buff: null as string | null };
  const pos = myEnu ?? me.pos;
  const hostNow = Date.now() - clockOffset;
  const z = raid.zone;
  let outside = !!z && raid.phase === 'live' && dist(pos, z.center) > z.radius;
  const ring = raid.boss?.ring;
  if (ring && dist(pos, ring.center) > ring.radius) outside = true;
  const inStatic = (raid.hazards ?? []).some((h) => h.kind === 'static' && dist(pos, h.pos) <= h.radius);
  const active = (me.buffs ?? []).filter((b) => b.until > hostNow && BUFF_RIM[b.kind]);
  const buff = active.length ? BUFF_RIM[active[active.length - 1].kind] ?? null : null;
  return { outside: outside && !me.downed && !me.out, inStatic, buff };
}

export function CombatOverlay({ hp, maxHp, heading, downed }: { hp: number; maxHp: number; heading: number; downed: boolean }) {
  const { width, height } = useWindowDimensions();
  const hurtAt = useFx((s) => s.hurtAt);
  const hurtAmount = useFx((s) => s.hurtAmount);
  const hurtBearing = useFx((s) => s.hurtBearing);
  const shieldHitAt = useFx((s) => s.shieldHitAt);
  const hitAt = useFx((s) => s.hitAt);
  const critAt = useFx((s) => s.critAt);
  const killAt = useFx((s) => s.killAt);
  const muzzleAt = useFx((s) => s.muzzleAt);
  const zoneHurtAt = useFx((s) => s.zoneHurtAt);
  const warnAt = useFx((s) => s.warnAt);
  const warnUntil = useFx((s) => s.warnUntil);
  const warnColor = useFx((s) => s.warnColor);
  const flash = useFx((s) => s.flash);
  const shakeAt = useFx((s) => s.shakeAt);
  const shakeMag = useFx((s) => s.shakeMag);
  const ambient = useAmbient();

  const hurt = useFlash(hurtAt, Math.min(1, 0.45 + hurtAmount / 25), 700);
  const arc = useFlash(hurtBearing == null ? 0 : hurtAt, 1, 1400);
  const shield = useFlash(shieldHitAt, 0.6, 450);
  const hit = useFlash(hitAt, 1, 260);
  const crit = useFlash(critAt, 1, 420);
  const kill = useFlash(killAt, 1, 650);
  const muzzle = useFlash(muzzleAt, 0.55, 120);
  const zoneHurt = useFlash(zoneHurtAt, 0.55, 800);
  const screen = useFlash(flash?.at ?? 0, flash?.peak ?? 0.3, flash?.ms ?? 500);

  // Warning edges pulse until the attack lands.
  const warnOn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!warnAt) return;
    const ms = Math.max(300, warnUntil - Date.now());
    const beats = Math.max(1, Math.round(ms / 320));
    warnOn.setValue(0);
    Animated.sequence([
      ...Array.from({ length: beats }, () =>
        Animated.sequence([
          Animated.timing(warnOn, { toValue: 1, duration: 140, useNativeDriver: true }),
          Animated.timing(warnOn, { toValue: 0.35, duration: 180, useNativeDriver: true }),
        ]),
      ),
      Animated.timing(warnOn, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [warnAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Shake on hits and big impacts.
  const shake = useRef(new Animated.Value(0)).current;
  const runShake = (mag: number) => {
    shake.setValue(0);
    Animated.sequence(
      [mag, -mag * 0.85, mag * 0.6, -mag * 0.4, mag * 0.2, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 40, useNativeDriver: true })),
    ).start();
  };
  useEffect(() => {
    if (hurtAt) runShake(8);
  }, [hurtAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (shakeAt) runShake(shakeMag || 8);
  }, [shakeAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Low health: pulsing rim and a heartbeat.
  const low = !downed && hp > 0 && hp / maxHp <= 0.3;
  const pulse = usePulse(low, 0.2, 0.55, 1200);
  useEffect(() => {
    if (!low) return;
    playSound('low_hp', 1, 0);
    const beat = setInterval(() => playSound('low_hp', 1, 0), 1200);
    return () => clearInterval(beat);
  }, [low]);

  const storm = usePulse(ambient.outside, 0.35, 0.7, 1600);
  const stat = usePulse(ambient.inStatic, 0.1, 0.45, 260);
  const buffRim = usePulse(!!ambient.buff, 0.25, 0.6, 1400);

  // Derived animated nodes: build once (all inputs are stable Animated.Values), not every render.
  const derived = useMemo(
    () => ({
      stormTint: Animated.multiply(storm, 0.18),
      zoneTint: Animated.multiply(zoneHurt, 0.4),
      shieldTint: Animated.multiply(shield, 0.35),
      warnEdge: Animated.multiply(warnOn, 0.5),
      hitScale: hit.interpolate({ inputRange: [0, 1], outputRange: [1.4, 1] }),
      critScale: crit.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1.1] }),
      killScale: kill.interpolate({ inputRange: [0, 1], outputRange: [2, 1.2] }),
    }),
    [storm, zoneHurt, shield, warnOn, hit, crit, kill],
  );

  const arcSize = Math.min(width, height) * 0.95;
  const arcAngle = hurtBearing == null ? 0 : hurtBearing - heading;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: shake }] }]}>
      {/* Muzzle glow from the lower right, where the weapon is. */}
      <Animated.View style={[styles.muzzle, { opacity: muzzle }]} />
      {/* Persistent states */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: '#C23BFFCC', borderWidth: 18, opacity: storm }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#5A1A8A', opacity: derived.stormTint }]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: '#36E2F4', borderWidth: 6, opacity: stat }]} />
      {ambient.buff ? <Animated.View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: ambient.buff, borderWidth: 8, opacity: buffRim }]} /> : null}
      {/* Damage */}
      <Animated.Image source={VIGNETTE} resizeMode="stretch" style={[StyleSheet.absoluteFill, { opacity: pulse, width, height }]} />
      <Animated.Image source={VIGNETTE} resizeMode="stretch" style={[StyleSheet.absoluteFill, { opacity: hurt, width, height }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#B03BFF', opacity: derived.zoneTint }]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: '#C23BFF', borderWidth: 22, opacity: zoneHurt }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#3D8BFF', opacity: derived.shieldTint }]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.shieldRim, { opacity: shield }]} />
      {/* Incoming attack warning: pulsing edges in the threat color. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: warnColor, borderWidth: 14, opacity: warnOn }]} />
      <Animated.View style={[styles.edgeTop, { backgroundColor: warnColor, opacity: derived.warnEdge }]} />
      <Animated.View style={[styles.edgeBottom, { backgroundColor: warnColor, opacity: derived.warnEdge }]} />
      {/* Full-screen flash */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: flash?.color ?? '#FFFFFF', opacity: screen }]} />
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
      {/* Hit, crit and kill markers around the crosshair. */}
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Animated.Text style={[styles.marker, { opacity: hit, transform: [{ scale: derived.hitScale }] }]}>
          ✕
        </Animated.Text>
        <Animated.Text
          style={[styles.marker, styles.crit, { opacity: crit, transform: [{ scale: derived.critScale }, { rotate: '45deg' }] }]}
        >
          ✕
        </Animated.Text>
        <Animated.Text
          style={[styles.marker, styles.kill, { opacity: kill, transform: [{ scale: derived.killScale }] }]}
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
  crit: { color: '#FFE14D', fontSize: 40 },
  kill: { color: '#FF3B3B', fontSize: 58 },
  rim: { borderRadius: 28 },
  shieldRim: { borderWidth: 10, borderColor: '#3D8BFFCC', borderRadius: 24 },
  edgeTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 60 },
  edgeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 60 },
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
