/**
 * Heading-up radar. Shows the play boundary, Ion Storm zone (current + next ring),
 * camps/beacon, chests (within your scan range; Scout perks and Radar Ping extend it),
 * bots (hidden Shades are omitted), the boss, traps (yours vs your crew's), power-ups,
 * hazards, Signal Cores, the Choir Relay, pulsing emergence warnings, and other players
 * in team / crew colors. Standing inside Signal Static (§5.3) scrambles it: blips jitter and
 * drop out, and a noise overlay with a "SIGNAL STATIC" label covers the scope.
 */
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { BOSS_INFO } from '../game/bosses';
import { BOT_INFO } from '../game/bots';
import { Vec2, bearingDeg, dist } from '../game/geo';
import { RARITY_INFO } from '../game/items';
import { NO_PERKS } from '../game/perks';
import { PING_RADIUS } from '../game/powerups';
import { HazardKind, PlayerState, PowerUpKind, RaidState, TEAM_INFO } from '../game/types';
import { FONT, T } from './theme';

type Props = {
  raid: RaidState;
  me: Vec2;
  myId: string;
  heading: number;
  size: number;
  /** Meters from the center of the radar to its edge. */
  range: number;
  /** Rotate so the phone's heading points up. */
  headingUp?: boolean;
  onTapChest?: (id: string) => void;
  onTapBot?: (id: string) => void;
  /** PvP: tap an enemy player to fire at them. */
  onTapPlayer?: (id: string) => void;
  now: number;
};

/** How far the radar picks up chests (before Scout perks / Radar Ping). */
export const CHEST_SCAN_RANGE = 30;

const POWER_COLOR: Record<PowerUpKind, string> = {
  overcharge: '#FFD45C',
  rapid: '#FF7A2F',
  aegis: '#3D8BFF',
  ghost: '#C9D6E8',
  ping: '#36E2F4',
  medkit: '#3EE08F',
};
const HAZARD_COLOR: Record<HazardKind, string> = { static: '#7FE7FF', rift: T.threat, sinkhole: '#B5651D' };

/** How often the scramble pattern changes (ms). */
const STATIC_FRAME_MS = 160;

/** Cheap deterministic 0–1 noise from a string key and a frame number. */
function noise(key: string, frame: number, salt = 0): number {
  let h = 2166136261 ^ (frame * 374761393) ^ (salt * 668265263);
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** True while `me` stands inside a Signal Static field. */
export function inSignalStatic(raid: RaidState, me: Vec2): boolean {
  return raid.hazards.some((h) => h.kind === 'static' && dist(me, h.pos) <= h.radius);
}

export function Radar({ raid, me, myId, heading, size, range, headingUp = true, onTapChest, onTapBot, onTapPlayer, now }: Props) {
  const half = size / 2;
  const rot = headingUp ? heading : 0;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const self: PlayerState | undefined = raid.players[myId];
  const myCrew = self ? self.crew ?? self.team : '';
  const perks = self?.perks ?? NO_PERKS;
  const pinging = !!self?.buffs?.some((b) => b.kind === 'ping' && b.until > now);
  const chestRange = Math.max(CHEST_SCAN_RANGE + perks.radarBonus, pinging ? PING_RADIUS : 0);

  // Signal Static: scramble blips while I'm standing in a static field.
  const scrambled = inSignalStatic(raid, me);
  const frame = Math.floor(now / STATIC_FRAME_MS);
  /** Scrambled: some blips drop out each frame. */
  const dropped = (key: string) => scrambled && noise(key, frame) < 0.4;

  const place = (p: Vec2, key?: string) => {
    const d = dist(me, p);
    const a = ((bearingDeg(me, p) - rot) * Math.PI) / 180;
    const k = Math.min(d, range * 1.05) / range;
    let left = half + Math.sin(a) * k * half;
    let top = half - Math.cos(a) * k * half;
    if (scrambled && key) {
      const j = half * 0.22;
      left += (noise(key, frame, 1) - 0.5) * 2 * j;
      top += (noise(key, frame, 2) - 0.5) * 2 * j;
    }
    return { left, top, clipped: d > range };
  };
  /** Unclamped position (for rings that may be partly off-radar). */
  const placeRaw = (p: Vec2) => {
    const d = dist(me, p);
    const a = ((bearingDeg(me, p) - rot) * Math.PI) / 180;
    const k = d / range;
    return { left: half + Math.sin(a) * k * half, top: half - Math.cos(a) * k * half };
  };
  const ring = (key: string, center: Vec2, radiusM: number, color: string, opts: { dashed?: boolean; fill?: string; width?: number } = {}) => {
    const c = placeRaw(center);
    const r = (radiusM / range) * half;
    if (r < 1) return null;
    return (
      <View
        key={key}
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: c.left - r,
          top: c.top - r,
          width: r * 2,
          height: r * 2,
          borderRadius: r,
          borderWidth: opts.width ?? 2,
          borderColor: color,
          borderStyle: opts.dashed ? 'dashed' : 'solid',
          backgroundColor: opts.fill,
        }}
      />
    );
  };
  const dot = (
    key: string,
    p: Vec2,
    color: string,
    r: number,
    o: { label?: string; onPress?: () => void; ring?: string; square?: boolean; faint?: boolean } = {},
  ) => {
    if (dropped(key)) return null;
    const pos = place(p, key);
    const content = (
      <View
        style={{
          width: r * 2,
          height: r * 2,
          borderRadius: o.square ? 2 : r,
          backgroundColor: color,
          opacity: pos.clipped || o.faint ? 0.45 : 1,
          borderWidth: o.ring ? 2 : 0,
          borderColor: o.ring,
          alignItems: 'center',
          justifyContent: 'center',
          transform: o.square ? [{ rotate: '45deg' }] : undefined,
        }}
      >
        {o.label ? <Text style={{ fontSize: r * 1.1, transform: o.square ? [{ rotate: '-45deg' }] : undefined }}>{o.label}</Text> : null}
      </View>
    );
    const style = { position: 'absolute' as const, left: pos.left - r, top: pos.top - r };
    return o.onPress ? (
      <Pressable key={key} onPress={o.onPress} hitSlop={10} style={style}>
        {content}
      </Pressable>
    ) : (
      <View key={key} style={style} pointerEvents="none">
        {content}
      </View>
    );
  };

  const centerPos = placeRaw({ x: 0, y: 0 });
  const boundaryPx = (raid.settings.radius / range) * half;
  const beaconLive = now >= raid.beaconRevealAt;
  const scale = size / 300;
  const live = raid.phase !== 'lobby';
  const zone = raid.zone;

  const playerColor = (p: PlayerState) => {
    if (raid.settings.ffa) return (p.crew ?? p.team) === myCrew ? T.amber : T.threat;
    return TEAM_INFO[p.team].color;
  };

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: half }]}>
      {/* Play boundary */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: centerPos.left - boundaryPx,
          top: centerPos.top - boundaryPx,
          width: boundaryPx * 2,
          height: boundaryPx * 2,
          borderRadius: boundaryPx,
          borderWidth: 2,
          borderColor: T.amber + '88',
          borderStyle: 'dashed',
        }}
      />
      <View pointerEvents="none" style={[styles.ring, { width: size / 2, height: size / 2, borderRadius: size / 4, left: size / 4, top: size / 4 }]} />

      {/* Ion Storm: current ring (solid magenta) and the next safe zone (dashed white). */}
      {zone && ring('zone', zone.center, zone.radius, T.threat, { width: 3, fill: '#FF3DA60D' })}
      {zone?.next && ring('zoneNext', zone.next.center, zone.next.radius, '#FFFFFFCC', { dashed: true })}
      {raid.boss?.ring && ring('bossRing', raid.boss.ring.center, raid.boss.ring.radius, T.threat, { dashed: true })}

      {/* Hazards */}
      {raid.hazards.map((h) => ring(h.id, h.pos, Math.max(0.8, h.radius), HAZARD_COLOR[h.kind], { fill: HAZARD_COLOR[h.kind] + '33', width: 1 }))}

      {live &&
        (Object.keys(raid.camps) as (keyof typeof raid.camps)[]).map((t) =>
          dot(`camp-${t}`, raid.camps[t], TEAM_INFO[t].color + '55', 9 * scale + 4, { label: '⛺' }),
        )}
      {live && beaconLive && raid.beaconRevealAt < 8e15 && dot('beacon', raid.beacon, '#FFFFFF', 10 * scale + 4, { label: '🚁' })}
      {raid.relay && dot('relay', raid.relay.pos, T.edge + '88', 10 * scale + 4, { label: '📡', ring: raid.relay.hp / raid.relay.maxHp < 0.3 ? T.danger : T.edge })}
      {(raid.cores ?? [])
        .filter((c) => !c.scoredBy && !c.carrier)
        .map((c) => dot(c.id, c.pos, T.good + '55', 7 * scale + 3, { label: '💠' }))}

      {raid.chests
        .filter((c) => !c.opened && dist(me, c.pos) <= chestRange)
        .map((c) =>
          dot(c.id, c.pos, c.kind === 'scrap' ? '#8B6B4A' : RARITY_INFO[c.rarity].color, (c.kind === 'vault' ? 9 : 7) * scale + 3, {
            onPress: onTapChest ? () => onTapChest(c.id) : undefined,
            ring: c.locked ? '#fff' : undefined,
          }),
        )}

      {raid.powerUps.map((p) => dot(p.id, p.pos, POWER_COLOR[p.kind], 5 * scale + 3, { square: true, ring: '#fff' }))}

      {/* Traps: yours amber, your crew's cyan; enemy traps stay secret. */}
      {raid.traps
        .filter((t) => t.owner === myId || t.crew === myCrew)
        .map((t) => dot(t.id, t.pos, t.owner === myId ? T.amber : T.edge, 4 * scale + 2, { square: true }))}

      {/* Emergence warnings pulse until whatever it is arrives. */}
      {raid.emergences.map((e) => {
        if (dropped(e.id)) return null;
        const pos = place(e.pos, e.id);
        const r = 9 * scale + 4;
        const color = e.kind === 'cache' ? T.amber : T.threat;
        return (
          <Animated.View
            key={e.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: pos.left - r,
              top: pos.top - r,
              width: r * 2,
              height: r * 2,
              borderRadius: r,
              borderWidth: 2,
              borderColor: color,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.15] }) }],
            }}
          />
        );
      })}

      {raid.bots
        .filter((b) => !b.hidden)
        .map((b) =>
          dot(b.id, b.pos, BOT_INFO[b.kind].color, (b.kind === 'warden' || b.kind === 'bulwark' ? 9 : 6) * scale + 3, {
            onPress: onTapBot && b.mode !== 'burrowed' ? () => onTapBot(b.id) : undefined,
            ring: '#000',
            faint: b.mode === 'burrowed',
          }),
        )}
      {raid.boss &&
        dot('boss', raid.boss.pos, BOSS_INFO[raid.boss.id].color, 14 * scale + 5, {
          label: '👑',
          ring: raid.boss.weakOpen ? T.amber : '#000',
          onPress: onTapBot ? () => onTapBot('boss') : undefined,
        })}

      {Object.values(raid.players)
        .filter((p) => p.id !== myId && !p.extracted && !p.out)
        .map((p) => {
          const enemy = raid.settings.pvp && (p.crew ?? p.team) !== myCrew;
          return dot(p.id, p.pos, playerColor(p), 6 * scale + 3, {
            label: p.downed ? '💤' : p.carryingCore ? '💠' : undefined,
            ring: enemy ? T.threat : '#fff',
            onPress: enemy && onTapPlayer ? () => onTapPlayer(p.id) : undefined,
          });
        })}

      {scrambled && <StaticOverlay size={size} frame={frame} />}

      {/* Me, always in the middle; arrow points where the phone points. */}
      <View pointerEvents="none" style={[styles.me, { left: half - 9, top: half - 11, transform: [{ rotate: `${headingUp ? 0 : heading}deg` }] }]}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }}>▲</Text>
      </View>
      {headingUp ? (
        <Text style={[styles.north, { left: half - 6 + Math.sin((-rot * Math.PI) / 180) * (half - 12), top: half - 9 - Math.cos((-rot * Math.PI) / 180) * (half - 12) }]}>N</Text>
      ) : null}
    </View>
  );
}

/** Noise bars + a flickering "SIGNAL STATIC" label over the scope. */
function StaticOverlay({ size, frame }: { size: number; frame: number }) {
  const bars = Array.from({ length: 9 }, (_, i) => {
    const y = noise('bar', frame, i) * size;
    const h = 1 + noise('barH', frame, i) * 4;
    const x = noise('barX', frame, i) * size * 0.4;
    const w = size * (0.3 + noise('barW', frame, i) * 0.7);
    return <View key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h, backgroundColor: '#7FE7FF', opacity: 0.15 + noise('barO', frame, i) * 0.35 }} />;
  });
  const flicker = noise('label', frame) > 0.15;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.static]}>
      {bars}
      <View style={styles.staticLabelWrap}>
        <Text style={[styles.staticLabel, { fontSize: Math.max(9, size / 14), opacity: flicker ? 1 : 0.35 }]}>SIGNAL STATIC</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  static: { backgroundColor: 'rgba(127,231,255,0.08)' },
  staticLabelWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingTop: '38%' },
  staticLabel: {
    fontFamily: FONT.displayBold,
    letterSpacing: 2,
    color: '#7FE7FF',
    backgroundColor: 'rgba(6,10,18,0.75)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    textShadowColor: '#7FE7FF',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 0 },
  },
  wrap: { backgroundColor: 'rgba(6,10,18,0.86)', borderWidth: 2, borderColor: T.edge + '88', overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 1, borderColor: T.edge + '33' },
  me: { position: 'absolute', width: 18, alignItems: 'center' },
  north: { position: 'absolute', color: T.danger, fontFamily: FONT.displayBold, fontSize: 12 },
});
