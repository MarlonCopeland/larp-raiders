/**
 * House review: top-down map with planned caches (and why each is there), room list with
 * exclude toggles & rename, Save, Re-plan, Forget. With no draft and no `id`, lists saved houses.
 *   /house-review            → the draft from house-scan (or the saved-houses list)
 *   /house-review?id=<id>    → a saved house
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { HouseMapView, ROOM_COLORS, ZONE_COLORS } from '../house/HouseMapView';
import { houseSeed, planForRaid } from '../house/pipeline';
import { useHouseDraft, useHouses } from '../house/store';
import { HouseMap, HouseRoom } from '../house/types';
import { usableArea } from '../house/understand';
import { Body, Button, Card, H2, Screen, Title } from '../ui/kit';
import { T } from '../ui/theme';

const ZONE_NAME = ['Open', 'Tucked', 'Hidden'];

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
  const { width } = useWindowDimensions();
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

  return (
    <Screen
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

      <HouseMapView map={map} layout={layout} width={width - 40} selectedChest={selected} onSelectChest={setSelected} />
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
      ) : (
        <Body dim style={{ marginTop: 8 }}>
          Tap a pin to see where the cache goes.
        </Body>
      )}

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
