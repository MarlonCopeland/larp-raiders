/**
 * Top-down House Raid map drawn with plain RN Views (no SVG): room floors as
 * row-run strips, walls and furniture as rotated boxes, planned caches as pins.
 * Map x → right, map y (room +Z, toward the card's "down" edge) → down the screen.
 */
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ExternalLayout } from '../game/layout';
import { T } from '../ui/theme';
import { HouseMap, roomIndexFromChar } from './types';

export const ROOM_COLORS = ['#36E2F4', '#FFB524', '#3EE08F', '#B98CFF', '#FF7A2F', '#3D8BFF', '#FFD45C', '#20C7C7', '#FF3DA6'];
export const ZONE_COLORS = ['#8DA2BD', '#36E2F4', '#FFB524'];

type Props = {
  map: HouseMap;
  layout?: ExternalLayout | null;
  /** Rendered width in px (height follows the map's aspect, capped). */
  width: number;
  maxHeight?: number;
  selectedChest?: number | null;
  onSelectChest?: (i: number | null) => void;
};

export function HouseMapView({ map, layout, width, maxHeight = 520, selectedChest, onSelectChest }: Props) {
  const g = map.grid;
  const worldW = g.w * g.cell;
  const worldH = g.h * g.cell;
  const k = Math.min(width / worldW, maxHeight / worldH);
  const W = worldW * k;
  const H = worldH * k;
  const sx = (x: number) => (x - g.origin.x) * k;
  const sy = (y: number) => (y - g.origin.y) * k;

  // Row runs of same-room cells (far fewer Views than one per cell).
  const strips = useMemo(() => {
    const out: { x: number; y: number; n: number; room: number }[] = [];
    for (let gy = 0; gy < g.h; gy++) {
      let start = 0;
      let cur = -1;
      for (let gx = 0; gx <= g.w; gx++) {
        const r = gx < g.w ? roomIndexFromChar(map.roomCells[gy * g.w + gx] ?? '.') : -1;
        if (r !== cur) {
          if (cur >= 0) out.push({ x: start, y: gy, n: gx - start, room: cur });
          cur = r;
          start = gx;
        }
      }
    }
    return out;
  }, [map.roomCells, g.w, g.h]);

  const cellPx = g.cell * k;

  return (
    <View style={[styles.frame, { width: W, height: H }]}>
      {strips.map((s, i) => {
        const room = map.rooms[s.room];
        const color = ROOM_COLORS[s.room % ROOM_COLORS.length];
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: s.x * cellPx,
              top: s.y * cellPx,
              width: s.n * cellPx + 0.5,
              height: cellPx + 0.5,
              backgroundColor: color,
              opacity: room?.excluded ? 0.07 : 0.18,
            }}
          />
        );
      })}

      {map.noGo.map((z, i) => {
        const xs = z.outline.map((p) => p.x);
        const ys = z.outline.map((p) => p.y);
        const x0 = Math.min(...xs);
        const y0 = Math.min(...ys);
        return (
          <View
            key={`ng${i}`}
            style={[styles.noGo, { left: sx(x0), top: sy(y0), width: (Math.max(...xs) - x0) * k, height: (Math.max(...ys) - y0) * k }]}
          />
        );
      })}

      {map.walls.map((w) => {
        const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) * k;
        const cx = sx((w.a.x + w.b.x) / 2);
        const cy = sy((w.a.y + w.b.y) / 2);
        const ang = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
        return (
          <View
            key={w.id}
            style={[styles.wall, { left: cx - len / 2, top: cy - 1.5, width: len, transform: [{ rotate: `${ang}deg` }] }]}
          />
        );
      })}

      {map.objects.map((o) => {
        const w = o.size.w * k;
        const d = o.size.d * k;
        return (
          <View
            key={o.id}
            style={[
              styles.object,
              { left: sx(o.center.x) - w / 2, top: sy(o.center.y) - d / 2, width: w, height: d, transform: [{ rotate: `${o.yaw}deg` }] },
            ]}
          >
            {w > 34 ? (
              <Text numberOfLines={1} style={styles.objectLabel}>
                {o.label}
              </Text>
            ) : null}
          </View>
        );
      })}

      {map.rooms.map((r, i) => (
        <Text
          key={r.id}
          numberOfLines={1}
          style={[styles.roomLabel, { left: sx(r.centroid.x) - 60, top: sy(r.centroid.y) - 8, color: ROOM_COLORS[i % ROOM_COLORS.length], opacity: r.excluded ? 0.5 : 1 }]}
        >
          {r.excluded ? `${r.label} ⦸` : r.label}
        </Text>
      ))}

      {/* Home Base card at the origin, with its +y arrow. */}
      <View style={[styles.card, { left: sx(0) - 5, top: sy(0) - 5 }]} />
      <View style={[styles.cardArrow, { left: sx(0) - 1, top: sy(0) + 5 }]} />

      {layout ? (
        <>
          {(['ember', 'tide'] as const).map((t) => (
            <View key={t} style={[styles.camp, { left: sx(layout.camps[t].x) - 8, top: sy(layout.camps[t].y) - 8, borderColor: t === 'ember' ? T.ember : T.tide }]}>
              <Text style={styles.campText}>{t === 'ember' ? 'E' : 'T'}</Text>
            </View>
          ))}
          <View style={[styles.beacon, { left: sx(layout.beacon.x) - 7, top: sy(layout.beacon.y) - 7 }]} />
          {layout.wallSpawns.map((w, i) => (
            <View key={`ws${i}`} style={[styles.spawn, { left: sx(w.pos.x) - 3, top: sy(w.pos.y) - 3, backgroundColor: T.threat }]} />
          ))}
          {layout.chestSpots.map((c, i) => (
            <Pressable
              key={`c${i}`}
              hitSlop={8}
              onPress={() => onSelectChest?.(selectedChest === i ? null : i)}
              style={[
                styles.pin,
                {
                  left: sx(c.pos.x) - 7,
                  top: sy(c.pos.y) - 7,
                  backgroundColor: ZONE_COLORS[c.zone] ?? T.amber,
                  transform: [{ scale: selectedChest === i ? 1.5 : 1 }],
                },
              ]}
            >
              <Text style={styles.pinText}>{i + 1}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: T.bgDeep, borderWidth: 1, borderColor: T.line, overflow: 'hidden', alignSelf: 'center' },
  wall: { position: 'absolute', height: 3, backgroundColor: '#3D8BFF' },
  noGo: { position: 'absolute', borderWidth: 1, borderColor: T.danger, backgroundColor: 'rgba(255,77,94,0.15)', borderStyle: 'dashed' },
  object: { position: 'absolute', backgroundColor: 'rgba(234,244,255,0.16)', borderWidth: 1, borderColor: T.dim, justifyContent: 'center', alignItems: 'center' },
  objectLabel: { color: T.text, fontSize: 9, fontWeight: '600' },
  roomLabel: { position: 'absolute', width: 120, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  card: { position: 'absolute', width: 10, height: 10, backgroundColor: T.text, borderWidth: 1, borderColor: T.bg },
  cardArrow: { position: 'absolute', width: 2, height: 10, backgroundColor: T.text },
  camp: { position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 2, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center' },
  campText: { color: T.text, fontSize: 9, fontWeight: '800' },
  beacon: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: T.text, backgroundColor: 'rgba(255,255,255,0.25)' },
  spawn: { position: 'absolute', width: 6, height: 6, borderRadius: 3, opacity: 0.8 },
  pin: { position: 'absolute', width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.bg },
  pinText: { color: T.bg, fontSize: 8, fontWeight: '800' },
});
