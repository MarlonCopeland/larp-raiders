/**
 * House review: top-down map with planned caches (and why each is there), room list with
 * exclude toggles & rename, Save, Re-plan, Forget. Manual tools (SPEC-V2 §8 step 8): drop /
 * remove caches and draw / remove no-go rectangles on the map, with Undo. With no draft and no `id`, lists saved houses.
 *   /house-review            → the draft from house-scan (or the saved-houses list)
 *   /house-review?id=<id>    → a saved house
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { Vec2 } from '../game/geo';
import { HouseMapView, ROOM_COLORS, ZONE_COLORS } from '../house/HouseMapView';
import { houseSeed, planForRaid } from '../house/pipeline';
import { pointInPolygon } from '../house/geom';
import { roomAt } from '../house/planner';
import { useHouseDraft, useHouses } from '../house/store';
import { HouseMap, HouseRoom } from '../house/types';
import { usableArea } from '../house/understand';
import { Body, Button, Card, Chips, H2, Screen, Title } from '../ui/kit';
import { T } from '../ui/theme';

const ZONE_NAME = ['Open', 'Tucked', 'Hidden'];

type EditMode = 'view' | 'caches' | 'nogo';
const MODES: readonly EditMode[] = ['view', 'caches', 'nogo'];
const MODE_LABEL: Record<EditMode, string> = { view: 'View', caches: 'Caches', nogo: 'No-go' };
const MODE_HINT: Record<EditMode, string> = {
  view: 'Tap a pin to see where the cache goes.',
  caches: 'Tap the floor to drop a cache. Tap a pin to remove it.',
  nogo: 'Drag on the map to draw a no-go zone. Tap one you drew to remove it.',
};
/** Smallest no-go rectangle side (m); smaller drags are ignored. */
const MIN_NOGO = 0.3;

/** The part of the map the manual tools change (snapshotted for Undo). */
type ManualEdits = Pick<HouseMap, 'manualCaches' | 'removedCaches' | 'noGo'>;
const near = (a: Vec2, b: Vec2, d: number) => Math.hypot(a.x - b.x, a.y - b.y) < d;

export default function HouseReview() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const houses = useHouses((s) => s.houses);
  const draft = useHouseDraft();

  // Leaving the review (Done, back gesture or Android back) drops the working copy, so the
  // next visit shows the saved list instead of a stale draft.
  useEffect(() => () => useHouseDraft.getState().clear(), []);

  // Load a saved house into the draft when opened by id.
  useEffect(() => {
    if (!id) return;
    const saved = useHouses.getState().get(id);
    if (saved && draft.map?.id !== saved.id) {
      const seed = houseSeed(saved);
      useHouseDraft.getState().setDraft({ map: saved, layout: planForRaid(saved, { seed, players: 4 }), seed, savedId: saved.id });
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft.map) return <SavedList houses={houses} />;
  return <Review map={draft.map} />;
}

function SavedList({ houses }: { houses: HouseMap[] }) {
  return (
    <Screen footer={<Button label="Scan a house" onPress={() => router.push('/house-scan')} large />}>
      <Title kicker="House Raid" sub="Scanned homes are stored on this phone only.">
        Your houses
      </Title>
      {houses.length === 0 ? <Body dim>No houses yet. Scan one to play a House Raid indoors.</Body> : null}
      {houses.map((h) => (
        <Card key={h.id} style={{ marginBottom: 10 }} onPress={() => router.push({ pathname: '/house-review', params: { id: h.id } })}>
          <Text style={styles.houseName}>{h.name}</Text>
          <Text style={styles.small}>
            {h.rooms.length} rooms · {h.floorArea.toFixed(0)} m² · {h.objects.length} objects · scanned on {h.platform}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

function Review({ map }: { map: HouseMap }) {
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<EditMode>('view');
  const [history, setHistory] = useState<ManualEdits[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const draft = useHouseDraft();
  const save = useHouses((s) => s.save);
  const [name, setName] = useState(map.name);
  const [selected, setSelected] = useState<number | null>(null);
  const layout = draft.layout;
  const saved = !!draft.savedId;

  const setRooms = (rooms: HouseRoom[]) => {
    const next = { ...map, rooms };
    useHouseDraft.getState().setDraft({ map: next, layout: planForRaid(next, { seed: draft.seed, players: 4 }) });
    setSelected(null);
  };
  const toggleRoom = (rid: string, excluded: boolean) => setRooms(map.rooms.map((r) => (r.id === rid ? { ...r, excluded } : r)));
  const renameRoom = (rid: string, label: string) => {
    const rooms = map.rooms.map((r) => (r.id === rid ? { ...r, label: label.slice(0, 24) } : r));
    useHouseDraft.getState().setDraft({ map: { ...map, rooms } });
  };
  const replanWithLabels = () => setRooms(map.rooms); // reasons use room labels
  const replan = () => {
    const seed = (draft.seed + 0x9e3779b1) >>> 0;
    useHouseDraft.getState().setDraft({ seed, layout: planForRaid(map, { seed, players: 4 }) });
    setSelected(null);
  };
  // ---- Manual tools ----
  const applyEdits = (patch: Partial<ManualEdits>, record = true) => {
    if (record) setHistory((h) => [...h.slice(-29), { manualCaches: map.manualCaches, removedCaches: map.removedCaches, noGo: map.noGo }]);
    const next = { ...map, ...patch };
    useHouseDraft.getState().setDraft({ map: next, layout: planForRaid(next, { seed: draft.seed, players: 4 }) });
    setSelected(null);
    setNote(null);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    applyEdits(last, false);
  };
  const onMapPress = (p: Vec2, tol: number) => {
    const manual = map.manualCaches ?? [];
    const removed = map.removedCaches ?? [];
    if (mode === 'caches') {
      const hit = layout?.chestSpots.find((c) => near(c.pos, p, tol));
      if (hit) {
        const own = manual.find((m) => near(m, hit.pos, 0.05));
        if (own) applyEdits({ manualCaches: manual.filter((m) => m !== own) });
        else applyEdits({ removedCaches: [...removed, { ...hit.pos }] });
        return;
      }
      const room = roomAt(map, p);
      if (!room || room.excluded || map.noGo.some((z) => pointInPolygon(p, z.outline))) {
        setNote("Caches can only go on playable floor (not in a switched-off room or no-go zone).");
        return;
      }
      const at = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
      applyEdits({ manualCaches: [...manual, at], removedCaches: removed.filter((r) => !near(r, at, 0.6)) });
    } else if (mode === 'nogo') {
      // Topmost (last drawn) host zone under the finger.
      for (let i = map.noGo.length - 1; i >= 0; i--) {
        const z = map.noGo[i];
        if (z.reason === 'user' && pointInPolygon(p, z.outline)) {
          applyEdits({ noGo: map.noGo.filter((_, j) => j !== i) });
          return;
        }
      }
      if (map.noGo.some((z) => pointInPolygon(p, z.outline))) setNote('That zone came from the scan and stays. Switch the room off to block more.');
    }
  };
  const onMapDrag = (a: Vec2, b: Vec2) => {
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    if (x1 - x0 < MIN_NOGO || y1 - y0 < MIN_NOGO) {
      setNote('Too small: drag a bigger box.');
      return;
    }
    const r = (v: number) => Math.round(v * 100) / 100;
    const outline = [
      { x: r(x0), y: r(y0) },
      { x: r(x1), y: r(y0) },
      { x: r(x1), y: r(y1) },
      { x: r(x0), y: r(y1) },
    ];
    applyEdits({ noGo: [...map.noGo, { outline, reason: 'user' }] });
  };

  const onSave = () => {
    const next = { ...map, name: name.trim() || 'Our House' };
    save(next);
    useHouseDraft.getState().setDraft({ map: next, savedId: next.id });
    Alert.alert('Saved', `"${next.name}" is ready for House Raids.`);
  };
  const forget = () =>
    Alert.alert('Forget this house?', `This deletes "${map.name}" from this phone. You can't undo it.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget',
        style: 'destructive',
        onPress: () => {
          useHouses.getState().remove(map.id);
          useHouseDraft.getState().clear();
          router.back();
        },
      },
    ]);

  const sel = selected != null ? layout?.chestSpots[selected] : null;
  const area = useMemo(() => usableArea(map), [map]);

  const editing = mode !== 'view';
  const editor = (
    <View>
      <View style={styles.toolbar}>
        <View style={{ flex: 1 }}>
          <Chips options={MODES} value={mode} onChange={(m) => {
              setMode(m);
              setNote(null);
              setSelected(null);
            }} label={(m) => MODE_LABEL[m]} />
        </View>
        <Button label="Undo" kind="secondary" small disabled={history.length === 0} onPress={undo} />
      </View>
      <Text style={[styles.hint, note ? { color: T.amber } : null]}>{note ?? MODE_HINT[mode]}</Text>
      <HouseMapView
        map={map}
        layout={layout}
        width={width - 40}
        maxHeight={editing ? Math.max(220, height * 0.45) : 520}
        selectedChest={selected}
        onSelectChest={setSelected}
        editMode={mode}
        onMapPress={onMapPress}
        onMapDrag={onMapDrag}
      />
    </View>
  );

  return (
    <Screen
      // While editing, the map is pinned above the scroll area so drags draw instead of scrolling.
      header={editing ? editor : undefined}
      footer={
        <View style={styles.footer}>
          <Button label="Re-plan" kind="secondary" onPress={replan} style={{ flex: 1 }} />
          <Button label={saved ? 'Save changes' : 'Save house'} onPress={onSave} style={{ flex: 1 }} />
        </View>
      }
    >
      <Title kicker="House Raid · review" sub={`${map.rooms.length} rooms · ${area.toFixed(0)} m² playable · ${map.objects.length} objects${map.capture === 'manual' ? ' · no floor scanned: using a 4 × 4 m area' : ''}`}>
        {map.name}
      </Title>

      {editing ? null : editor}
      <View style={styles.legend}>
        {ZONE_NAME.map((z, i) => (
          <View key={z} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: ZONE_COLORS[i] }]} />
            <Text style={styles.small}>{z} cache</Text>
          </View>
        ))}
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: T.threat }]} />
          <Text style={styles.small}>Wall breach</Text>
        </View>
      </View>
      {sel ? (
        <Card style={{ marginTop: 8 }}>
          <Text style={styles.reason}>
            #{(selected ?? 0) + 1} · {sel.reason}
          </Text>
          <Text style={styles.small}>
            {ZONE_NAME[sel.zone]} · {sel.height > 0 ? `${sel.height.toFixed(2)} m up` : 'on the floor'}
          </Text>
        </Card>
      ) : null}

      <H2>Name</H2>
      <TextInput value={name} onChangeText={setName} placeholder="Our House" placeholderTextColor={T.faint} style={styles.input} maxLength={32} />

      <H2>Rooms</H2>
      {map.rooms.map((r, i) => (
        <View key={r.id} style={styles.roomRow}>
          <View style={[styles.swatch, { backgroundColor: ROOM_COLORS[i % ROOM_COLORS.length] }]} />
          <TextInput
            value={r.label}
            onChangeText={(t) => renameRoom(r.id, t)}
            onEndEditing={replanWithLabels}
            style={[styles.input, styles.roomInput]}
            maxLength={24}
          />
          <Text style={styles.small}>{r.area.toFixed(0)} m²</Text>
          <Switch value={!r.excluded} onValueChange={(on) => toggleRoom(r.id, !on)} />
        </View>
      ))}
      <Body dim>Switch a room off to keep raiders out of it. Bathrooms and the area around the stove start excluded.</Body>

      <H2>Caches ({layout?.chestSpots.length ?? 0})</H2>
      {layout?.chestSpots.map((c, i) => (
        <Pressable key={i} onPress={() => setSelected(i)} style={styles.chestRow}>
          <View style={[styles.dot, { backgroundColor: ZONE_COLORS[c.zone] }]} />
          <Text style={[styles.chestText, selected === i && { color: T.amber }]}>
            {i + 1}. {c.reason}
          </Text>
        </Pressable>
      ))}

      {saved ? (
        <Button
          label="Host a raid here"
          icon="▶️"
          onPress={() => router.replace({ pathname: '/host', params: { mode: 'extraction', mapKind: 'house', houseId: draft.savedId! } })}
          style={{ marginTop: 16 }}
          pulse
        />
      ) : null}
      {saved ? <Button label="Forget this house" kind="danger" onPress={forget} style={{ marginTop: 8 }} /> : null}
      <Button
        label="Done"
        kind="ghost"
        onPress={() => {
          useHouseDraft.getState().clear();
          router.back();
        }}
        style={{ marginTop: 8 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: 10 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hint: { color: T.dim, fontSize: 12, marginVertical: 6 },
  houseName: { color: T.text, fontSize: 17, fontWeight: '800' },
  small: { color: T.dim, fontSize: 12 },
  reason: { color: T.text, fontSize: 15, fontWeight: '700' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  input: { color: T.text, backgroundColor: T.panel, borderColor: T.line, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  roomRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  roomInput: { flex: 1 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  chestRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  chestText: { color: T.text, fontSize: 14, flex: 1 },
});
