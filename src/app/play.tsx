/** Play: pick a mode (locked by Signal level), pick Yard or House, then Host or Join. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../fx/sound';
import { CHOIR_LINES, MODE_INFO } from '../game/lore';
import { useHouses } from '../house/store';
import { onlineAvailable } from '../state/session';
import {
  Badge,
  Button,
  ChamferPanel,
  MODE_ORDER,
  ModeCard,
  NarratorLine,
  Screen,
  SectionHeader,
  TopBar,
  alpha,
  modeUnlockLevel,
  useProfileView,
} from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

type Mode = (typeof MODE_ORDER)[number];
type MapKind = 'yard' | 'house';

const MAPS: { key: MapKind; icon: string; name: string; sub: string; color: string }[] = [
  { key: 'yard', icon: '🌳', name: 'YARD', sub: 'Outdoors · GPS play area', color: T.good },
  { key: 'house', icon: '🏠', name: 'HOUSE', sub: 'Indoors · scan your rooms', color: T.xp },
];

export default function Play() {
  const pv = useProfileView();
  const [mode, setMode] = useState<Mode>('extraction');
  const [mapKind, setMapKind] = useState<MapKind>('yard');
  const [nudge, setNudge] = useState<string | null>(null);
  const info = MODE_INFO[mode];
  const canJoin = onlineAvailable();
  const houses = useHouses((s) => s.houses);
  const [houseId, setHouseId] = useState<string | null>(null);
  const house = houses.find((h) => h.id === houseId) ?? houses[0] ?? null;

  const pickMode = (m: Mode) => {
    const need = modeUnlockLevel(m);
    if (pv.level < need) {
      setNudge(`${MODE_INFO[m].name} unlocks at Signal level ${need}. Keep running raids to boost your signal!`);
      return;
    }
    setNudge(null);
    setMode(m);
  };

  const host = () => {
    if (mapKind === 'house') {
      if (house) router.push({ pathname: '/host', params: { mode, mapKind, houseId: house.id } });
      else router.push('/house-scan');
    } else router.push({ pathname: '/host', params: { mode, mapKind } });
  };
  // Joiners in a house line up on the Home Base card first.
  const join = () =>
    mapKind === 'house' ? router.push({ pathname: '/house-align', params: { next: `/join?mode=${mode}&mapKind=house` } }) : router.push({ pathname: '/join', params: { mode, mapKind } });

  return (
    <Screen
      tint={info.color}
      footer={
        <View style={styles.actions}>
          <Button
            label={mapKind === 'house' && !house ? 'Scan & Host' : 'Host'}
            icon="🏴"
            sub="Start a raid here"
            onPress={host}
            style={{ flex: 1 }}
            sound="ui_open"
          />
          <Button
            label="Join"
            icon="📡"
            kind="secondary"
            sub={canJoin ? 'Enter a room code' : 'Needs online setup'}
            onPress={join}
            disabled={!canJoin}
            style={{ flex: 1 }}
            sound="ui_open"
          />
        </View>
      }
    >
      <TopBar title="Signal Run" kicker="Choose your mission" />

      <NarratorLine line={nudge ?? CHOIR_LINES.raidStart[0]} color={nudge ? T.threat : T.edge} />

      <SectionHeader right={<Badge label={`LV ${pv.level}`} color={T.xp} />}>Mode</SectionHeader>
      {MODE_ORDER.map((m) => {
        const need = modeUnlockLevel(m);
        return <ModeCard key={m} mode={m} selected={m === mode} locked={pv.level < need} unlockLevel={need} onPress={() => pickMode(m)} />;
      })}

      <SectionHeader>Battlefield</SectionHeader>
      <View style={styles.maps}>
        {MAPS.map((mk) => {
          const on = mk.key === mapKind;
          return (
            <Pressable
              key={mk.key}
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (!on) playSound('tap', 0.6, 60);
                setMapKind(mk.key);
              }}
            >
              <ChamferPanel
                fill={on ? alpha(mk.color, 0.16) : 'rgba(14,21,32,0.92)'}
                edge={on ? mk.color : T.line}
                edgeWidth={on ? 2 : 1}
                glow={on}
                cut={14}
                style={styles.mapCard}
              >
                <Text style={styles.mapIcon}>{mk.icon}</Text>
                <Text style={[styles.mapName, { color: on ? mk.color : T.text }]}>{mk.name}</Text>
                <Text style={styles.mapSub}>{mk.sub}</Text>
              </ChamferPanel>
            </Pressable>
          );
        })}
      </View>
      {mapKind === 'house' && (
        <>
          <SectionHeader color={T.xp} right={<Badge label={`${houses.length} saved`} color={T.xp} />}>
            Your houses
          </SectionHeader>
          {houses.map((h) => {
            const on = house?.id === h.id;
            return (
              <Pressable
                key={h.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (!on) playSound('tap', 0.6, 60);
                  setHouseId(h.id);
                }}
              >
                <ChamferPanel edge={on ? T.xp : T.line} glow={on} fill={on ? alpha(T.xp, 0.14) : 'rgba(14,21,32,0.92)'} cut={10} padding={SPACE.md} style={{ marginVertical: 4 }}>
                  <View style={styles.houseRow}>
                    <Text style={{ fontSize: 26 }}>🏠</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.houseName} numberOfLines={1}>
                        {h.name}
                      </Text>
                      <Text style={styles.mapSub}>
                        {h.rooms.length} room{h.rooms.length === 1 ? '' : 's'} · {Math.round(h.floorArea)} m²
                      </Text>
                    </View>
                    {on ? <Badge label="SELECTED" color={T.xp} solid /> : null}
                  </View>
                </ChamferPanel>
              </Pressable>
            );
          })}
          <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
            <Button label="Scan a house" icon="📷" kind="secondary" small onPress={() => router.push('/house-scan')} style={{ flex: 1 }} />
            {houses.length > 0 ? (
              <Button label="Manage" icon="🗂️" kind="ghost" small onPress={() => router.push('/house-review')} style={{ flex: 1 }} />
            ) : null}
          </View>
        </>
      )}
      {mapKind === 'house' ? (
        <Text style={styles.note}>
          🏠 House Raids work with iPhone and Android together. The host scans the rooms, prints or shows the Home Base marker, and
          everyone lines up on it.
        </Text>
      ) : (
        <Text style={styles.note}>🌳 Stand in the middle of your yard when you host. Stay away from streets and pools.</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: SPACE.md },
  maps: { flexDirection: 'row', gap: SPACE.md },
  mapCard: { alignItems: 'center', minHeight: 130, justifyContent: 'center' },
  mapIcon: { fontSize: 40 },
  mapName: { fontFamily: FONT.displayBold, fontSize: 18, letterSpacing: 2, marginTop: 4 },
  mapSub: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, textAlign: 'center', marginTop: 2 },
  houseRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  houseName: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  note: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim, marginTop: SPACE.md, lineHeight: 20 },
});
