import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BOT_INFO } from '../game/bots';
import { Vec2, bearingDeg, dist } from '../game/geo';
import { RARITY_INFO } from '../game/items';
import { RaidState, TEAM_INFO } from '../game/types';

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
  now: number;
};

export function Radar({ raid, me, myId, heading, size, range, headingUp = true, onTapChest, onTapBot, now }: Props) {
  const half = size / 2;
  const rot = headingUp ? heading : 0;
  const place = (p: Vec2) => {
    const d = dist(me, p);
    const a = ((bearingDeg(me, p) - rot) * Math.PI) / 180;
    const k = Math.min(d, range * 1.05) / range;
    return { left: half + Math.sin(a) * k * half, top: half - Math.cos(a) * k * half, clipped: d > range };
  };
  const dot = (key: string, p: Vec2, color: string, r: number, label?: string, onPress?: () => void, ring?: string) => {
    const pos = place(p);
    const content = (
      <View
        style={{
          width: r * 2,
          height: r * 2,
          borderRadius: r,
          backgroundColor: color,
          opacity: pos.clipped ? 0.45 : 1,
          borderWidth: ring ? 2 : 0,
          borderColor: ring,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {label ? <Text style={{ fontSize: r * 1.1 }}>{label}</Text> : null}
      </View>
    );
    const style = { position: 'absolute' as const, left: pos.left - r, top: pos.top - r };
    return onPress ? (
      <Pressable key={key} onPress={onPress} hitSlop={10} style={style}>
        {content}
      </Pressable>
    ) : (
      <View key={key} style={style} pointerEvents="none">
        {content}
      </View>
    );
  };

  // Map boundary: a circle around the map center (0,0).
  const centerPos = place({ x: 0, y: 0 });
  const boundaryPx = (raid.settings.radius / range) * half;
  const beaconLive = now >= raid.beaconRevealAt;
  const scale = size / 300;

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: half }]}>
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
          borderColor: '#FFB52488',
          borderStyle: 'dashed',
        }}
      />
      <View pointerEvents="none" style={[styles.ring, { width: size / 2, height: size / 2, borderRadius: size / 4, left: size / 4, top: size / 4 }]} />
      {raid.phase !== 'lobby' &&
        (Object.keys(raid.camps) as (keyof typeof raid.camps)[]).map((t) =>
          dot(`camp-${t}`, raid.camps[t], TEAM_INFO[t].color + '55', 9 * scale + 4, '⛺'),
        )}
      {raid.phase !== 'lobby' && beaconLive && dot('beacon', raid.beacon, '#FFFFFF', 10 * scale + 4, '🚁')}
      {raid.chests
        .filter((c) => !c.opened)
        .map((c) =>
          dot(
            c.id,
            c.pos,
            c.kind === 'scrap' ? '#8B6B4A' : RARITY_INFO[c.rarity].color,
            (c.kind === 'vault' ? 9 : 7) * scale + 3,
            undefined,
            onTapChest ? () => onTapChest(c.id) : undefined,
            c.locked ? '#fff' : undefined,
          ),
        )}
      {raid.bots.map((b) =>
        dot(b.id, b.pos, BOT_INFO[b.kind].color, (b.kind === 'warden' ? 9 : 6) * scale + 3, undefined, onTapBot ? () => onTapBot(b.id) : undefined, '#000'),
      )}
      {Object.values(raid.players)
        .filter((p) => p.id !== myId && !p.extracted)
        .map((p) => dot(p.id, p.pos, TEAM_INFO[p.team].color, 6 * scale + 3, p.downed ? '💤' : undefined, undefined, '#fff'))}
      {/* Me, always in the middle; arrow points where the phone points. */}
      <View pointerEvents="none" style={[styles.me, { left: half - 9, top: half - 11, transform: [{ rotate: `${headingUp ? 0 : heading}deg` }] }]}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }}>▲</Text>
      </View>
      {headingUp ? <Text style={[styles.north, { left: half - 6 + Math.sin((-rot * Math.PI) / 180) * (half - 12), top: half - 9 - Math.cos((-rot * Math.PI) / 180) * (half - 12) }]}>N</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#0B1A14E6', borderWidth: 2, borderColor: '#3BE38A66', overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 1, borderColor: '#3BE38A33' },
  me: { position: 'absolute', width: 18, alignItems: 'center' },
  north: { position: 'absolute', color: '#FF5A5F', fontWeight: '900', fontSize: 13 },
});
