import { ViroARSceneNavigator } from '@reactvision/react-viro';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HEADING_ALIGNED, RaidARScene } from '../ar/RaidARScene';
import { fireWeapon, reloadWeapon, useFxDirector } from '../fx/director';
import { playSound } from '../fx/sound';
import { BOT_INFO } from '../game/bots';
import { weaponStats } from '../game/combat';
import { bearingDeg, dist } from '../game/geo';
import { RARITY_INFO, getItem, itemLabel } from '../game/items';
import { bestRarity } from '../game/loot';
import { CAMP_RANGE, EXTRACT_SECONDS, OPEN_RANGE, describeLoot, teamScores } from '../game/raid';
import { GameEvent, TEAM_INFO } from '../game/types';
import { nudgePractice } from '../hooks/usePlayerLocation';
import { useRaidPresence } from '../hooks/useRaidPresence';
import { useLive } from '../state/live';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { CombatOverlay } from '../ui/CombatOverlay';
import { Bar, C } from '../ui/kit';
import { Radar } from '../ui/Radar';
import { RaidInventory } from '../ui/RaidInventory';

type Toast = { seq: number; text: string; color: string; until: number };

export default function RaidScreen() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const clockOffset = useSession((s) => s.clockOffset);
  const dispatch = useSession((s) => s.dispatch);
  const leave = useSession((s) => s.leave);
  const practice = useProfile((s) => s.practiceMode);
  const commitQuick = useProfile((s) => s.commitQuick);
  const loc = useRaidPresence();
  const myEnu = useLive((s) => s.myEnu);
  const aimedBotId = useLive((s) => s.aimedBotId);
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<'ar' | 'radar'>(practice ? 'radar' : 'ar');
  const [now, setNow] = useState(Date.now());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [packOpen, setPackOpen] = useState(false);
  const seenSeq = useRef<number>(raid?.eventSeq ?? 0);
  const committed = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useFxDirector();
  useEffect(() => () => stopFiring(), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() - clockOffset), 250);
    return () => clearInterval(id);
  }, [clockOffset]);

  const me = raid?.players[myId];

  // Quick-slot items you bring in leave your stash (unused ones come back afterwards).
  useEffect(() => {
    if (!committed.current && me && raid?.phase === 'live') {
      committed.current = true;
      commitQuick(me.loadout.quick);
    }
  }, [me, raid?.phase, commitQuick]);

  // Event toasts (sounds and haptics come from useFxDirector).
  useEffect(() => {
    if (!raid) return;
    const fresh = raid.events.filter((e) => e.seq > seenSeq.current);
    if (!fresh.length) return;
    seenSeq.current = raid.events[raid.events.length - 1].seq;
    const t = Date.now();
    const mine = (e: GameEvent) => e.playerId === myId;
    const personal = ['item', 'drop', 'equip', 'locked'];
    const next = fresh
      .filter((e) => !!e.text && (!personal.includes(e.kind) || mine(e)))
      .map<Toast>((e) => ({
        seq: e.seq,
        text: e.kind === 'loot' && mine(e) && e.items ? `🎁 ${describeLoot(e.items)}` : e.text,
        color:
          e.kind === 'loot' && e.items && mine(e)
            ? RARITY_INFO[bestRarity(e.items)].color
            : e.kind === 'downed'
              ? C.danger
              : e.kind === 'beacon' || e.kind === 'extract'
                ? C.accent
                : C.text,
        until: t + 3500,
      }));
    setToasts((old) => [...old.filter((o) => o.until > t), ...next].slice(-4));
  }, [raid?.eventSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (raid?.phase === 'ended') router.replace('/debrief');
  }, [raid?.phase]);

  const arScene = useMemo(
    () => (
      <ViroARSceneNavigator
        style={StyleSheet.absoluteFill}
        autofocus
        worldAlignment={HEADING_ALIGNED ? 'GravityAndHeading' : 'Gravity'}
        initialScene={{ scene: RaidARScene as any }}
      />
    ),
    [],
  );

  if (!raid || !me) {
    return (
      <View style={[styles.fill, styles.center]}>
        <Text style={styles.big}>Connection lost</Text>
        <Pressable onPress={() => router.replace('/')}>
          <Text style={[styles.big, { color: C.accent }]}>Home</Text>
        </Pressable>
      </View>
    );
  }

  const stats = weaponStats(me.loadout.weapon, me.loadout.attachments);
  const reloading = now < me.reloadUntil;
  const remaining = Math.max(0, raid.endsAt - now);
  const beaconLive = now >= raid.beaconRevealAt;
  const scores = teamScores(raid);
  const pos = myEnu ?? me.pos;
  const nearestChest = raid.chests
    .filter((c) => !c.opened && dist(c.pos, pos) <= OPEN_RANGE)
    .sort((a, b) => dist(a.pos, pos) - dist(b.pos, pos))[0];
  const aimed = raid.bots.find((b) => b.id === aimedBotId);
  const campDist = dist(pos, raid.camps[me.team]);
  const beaconDist = dist(pos, raid.beacon);
  const arrowTo = (target: { x: number; y: number }) => (bearingDeg(pos, target) - loc.heading + 360) % 360;

  // Hold FIRE for automatic fire; fireWeapon enforces the weapon's fire rate.
  function fireOnce() {
    fireWeapon(mode === 'ar' ? useLive.getState().aimedBotId ?? undefined : undefined);
  }
  function startFiring() {
    stopFiring();
    fireOnce();
    holdTimer.current = setInterval(fireOnce, 1000 / Math.min(8, stats.fireRate) + 15);
  }
  function stopFiring() {
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = null;
  }
  const openPack = () => {
    playSound('tap');
    stopFiring();
    setPackOpen(true);
  };
  const confirmLeave = () =>
    Alert.alert('Leave raid?', 'Your backpack loot will be lost.', [
      { text: 'Stay', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () => {
          leave();
          router.replace('/');
        },
      },
    ]);
  const step = (forward: number, right: number) => {
    const h = (loc.heading * Math.PI) / 180;
    nudgePractice(forward * Math.sin(h) + right * Math.cos(h), forward * Math.cos(h) - right * Math.sin(h));
  };

  return (
    <View style={styles.fill}>
      {mode === 'ar' ? arScene : <View style={[StyleSheet.absoluteFill, { backgroundColor: '#07110D' }]} />}
      <CombatOverlay hp={me.hp} maxHp={100} heading={loc.heading} downed={me.downed} />

      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none" edges={['top', 'bottom']}>
        {/* Top bar */}
        <View style={styles.topBar} pointerEvents="box-none">
          <View style={styles.panel}>
            <Text style={styles.timer}>
              {Math.floor(remaining / 60000)}:{String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0')}
            </Text>
            <Text style={[styles.small, { color: TEAM_INFO.ember.color }]}>🔥 {scores.ember}</Text>
            <Text style={[styles.small, { color: TEAM_INFO.tide.color }]}>🌊 {scores.tide}</Text>
            <Text style={styles.small}>{beaconLive ? `🚁 ${Math.round(beaconDist)} m` : `🚁 in ${Math.ceil((raid.beaconRevealAt - now) / 60000)}m`}</Text>
          </View>
          {mode === 'ar' && (
            <Radar raid={raid} me={pos} myId={myId} heading={loc.heading} size={130} range={30} now={now} />
          )}
        </View>

        <View style={styles.row} pointerEvents="box-none">
          <Pressable style={styles.pill} onPress={() => setMode(mode === 'ar' ? 'radar' : 'ar')}>
            <Text style={styles.pillText}>{mode === 'ar' ? '🗺️ Radar' : '📷 AR'}</Text>
          </Pressable>
          <Pressable style={styles.pill} onPress={confirmLeave}>
            <Text style={styles.pillText}>✖ Leave</Text>
          </Pressable>
          {!loc.practice && (loc.accuracy ?? 99) > 12 && (
            <View style={[styles.pill, { backgroundColor: '#7A3B00CC' }]}>
              <Text style={styles.pillText}>GPS ±{Math.round(loc.accuracy ?? 0)} m</Text>
            </View>
          )}
        </View>

        {/* Toasts */}
        <View style={styles.toasts} pointerEvents="none">
          {toasts
            .filter((t) => t.until > Date.now())
            .map((t) => (
              <Text key={t.seq} style={[styles.toast, { color: t.color }]}>
                {t.text}
              </Text>
            ))}
        </View>

        {/* Center: crosshair (AR) or big radar */}
        <View style={[styles.center, { flex: 1 }]} pointerEvents="box-none">
          {mode === 'radar' ? (
            <Radar
              raid={raid}
              me={pos}
              myId={myId}
              heading={loc.heading}
              size={width - 24}
              range={Math.max(20, raid.settings.radius * 1.1)}
              now={now}
              onTapChest={(chestId) => dispatch({ type: 'openChest', chestId })}
              onTapBot={(botId) => fireWeapon(botId)}
            />
          ) : (
            <View pointerEvents="none" style={styles.center}>
              <Text style={[styles.crosshair, aimed && { color: C.danger }]}>⊕</Text>
              {aimed && (
                <Text style={styles.small}>
                  {BOT_INFO[aimed.kind].label} · {Math.round(dist(pos, aimed.pos))} m {dist(pos, aimed.pos) > stats.range ? '(too far)' : ''}
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Status overlays */}
        {me.downed && (
          <View style={[styles.banner, { backgroundColor: '#7A0010DD' }]}>
            <Text style={styles.bannerText}>💤 You're down! Walk back to your camp to reboot.</Text>
            <View style={[styles.center, { flexDirection: 'row', gap: 8 }]}>
              <Text style={[styles.bannerText, { fontSize: 28, transform: [{ rotate: `${arrowTo(raid.camps[me.team])}deg` }] }]}>⬆</Text>
              <Text style={styles.bannerText}>
                {Math.round(campDist)} m (get within {CAMP_RANGE} m)
              </Text>
            </View>
          </View>
        )}
        {me.extracted && (
          <View style={[styles.banner, { backgroundColor: '#0B5D2ADD' }]}>
            <Text style={styles.bannerText}>🚁 Extracted! Your loot is safe. Cheer on your team!</Text>
          </View>
        )}
        {!me.downed && !me.extracted && me.extractProgress > 0 && (
          <View style={[styles.banner, { backgroundColor: '#00000099' }]}>
            <Text style={styles.bannerText}>Extracting… hold still!</Text>
            <Bar value={me.extractProgress} max={EXTRACT_SECONDS} color={C.accent} />
          </View>
        )}
        {nearestChest && !me.downed && (
          <Pressable style={styles.openBtn} onPress={() => dispatch({ type: 'openChest', chestId: nearestChest.id })}>
            <Text style={styles.openText}>{nearestChest.locked ? '🔒 Open Vault (needs key)' : '🎁 Open chest'}</Text>
          </Pressable>
        )}

        {/* Bottom HUD */}
        <View style={styles.bottom} pointerEvents="box-none">
          <View style={[styles.panel, { flex: 1 }]}>
            <Bar value={me.hp} max={100} color="#4CC26A" label={`HP ${Math.ceil(me.hp)}`} />
            {me.maxShield > 0 || me.shield > 0 ? (
              <Bar value={me.shield} max={Math.max(me.maxShield, me.shield)} color="#3D8BFF" label={`Shield ${Math.ceil(me.shield)}`} />
            ) : null}
            <Pressable onPress={() => reloadWeapon()} hitSlop={6}>
              <Text style={styles.small}>
                {me.loadout.weapon ? itemLabel(me.loadout.weapon) : 'Fists'} ·{' '}
                <Text style={me.ammo <= Math.ceil(stats.magSize * 0.25) && !reloading ? { color: C.danger } : undefined}>
                  {reloading ? 'Reloading…' : `${me.ammo}/${stats.magSize}`}
                </Text>{' '}
                · {stats.range} m {!reloading && me.ammo < stats.magSize ? '· tap to reload' : ''}
              </Text>
            </Pressable>
            <View style={styles.quickRow}>
              <Pressable style={[styles.quick, styles.pack]} onPress={openPack} accessibilityLabel="Open backpack">
                <Text style={{ fontSize: 22 }}>🎒</Text>
                <Text style={styles.quickQty}>{me.backpack.length}</Text>
              </Pressable>
              {[...me.loadout.quick, ...me.backpack.filter((b) => ['med', 'gadget'].includes(getItem(b.defId).category))]
                .slice(0, 4)
                .map((q) => (
                  <Pressable key={q.uid} style={styles.quick} onPress={() => dispatch({ type: 'useItem', uid: q.uid })}>
                    <Text style={{ fontSize: 22 }}>{getItem(q.defId).icon}</Text>
                    {q.qty > 1 && <Text style={styles.quickQty}>{q.qty}</Text>}
                  </Pressable>
                ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            {raid.settings.pvp && (
              <Pressable style={[styles.fire, styles.zap]} onPress={() => dispatch({ type: 'zap' })}>
                <Text style={styles.fireText}>ZAP</Text>
              </Pressable>
            )}
            <Pressable
              style={[styles.fire, (me.downed || reloading) && { opacity: 0.4 }]}
              onPressIn={startFiring}
              onPressOut={stopFiring}
              disabled={me.downed}
            >
              <Text style={styles.fireText}>{reloading ? '…' : 'FIRE'}</Text>
            </Pressable>
          </View>
        </View>

        {loc.practice && (
          <View style={styles.dpad}>
            <Pressable style={styles.dbtn} onPress={() => step(2, 0)}>
              <Text style={styles.dtext}>▲</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable style={styles.dbtn} onPress={() => step(0, -2)}>
                <Text style={styles.dtext}>◀</Text>
              </Pressable>
              <Pressable style={styles.dbtn} onPress={() => step(-2, 0)}>
                <Text style={styles.dtext}>▼</Text>
              </Pressable>
              <Pressable style={styles.dbtn} onPress={() => step(0, 2)}>
                <Text style={styles.dtext}>▶</Text>
              </Pressable>
            </View>
          </View>
        )}
      </SafeAreaView>
      <RaidInventory visible={packOpen} onClose={() => setPackOpen(false)} me={me} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  big: { color: '#fff', fontSize: 24, fontWeight: '800', margin: 12 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 10, paddingTop: 6 },
  panel: { backgroundColor: '#000000AA', borderRadius: 12, padding: 8, gap: 2 },
  timer: { color: '#fff', fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#fff', fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 10, marginTop: 6 },
  pill: { backgroundColor: '#000000AA', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  pillText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  toasts: { position: 'absolute', top: 190, left: 12, right: 12, alignItems: 'center', gap: 4 },
  toast: { backgroundColor: '#000000CC', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, fontWeight: '800', fontSize: 14, overflow: 'hidden' },
  crosshair: { color: '#fff', fontSize: 54, opacity: 0.85 },
  banner: { marginHorizontal: 12, padding: 12, borderRadius: 14, gap: 6, marginBottom: 8 },
  bannerText: { color: '#fff', fontWeight: '800', fontSize: 16, textAlign: 'center' },
  openBtn: { alignSelf: 'center', backgroundColor: C.accent, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, marginBottom: 8 },
  openText: { color: '#1A1300', fontWeight: '900', fontSize: 17 },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 10, paddingBottom: 8 },
  quickRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  quick: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#FFFFFF22', alignItems: 'center', justifyContent: 'center' },
  pack: { backgroundColor: '#FFB52455', borderWidth: 1, borderColor: C.accent },
  quickQty: { position: 'absolute', right: 3, bottom: 1, color: '#fff', fontSize: 11, fontWeight: '900' },
  fire: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#FF5A5FDD', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' },
  zap: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#A35BFFDD', alignSelf: 'center' },
  fireText: { color: '#fff', fontWeight: '900', fontSize: 20 },
  dpad: { position: 'absolute', left: 12, bottom: 200, alignItems: 'center', gap: 4 },
  dbtn: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#FFFFFF33', alignItems: 'center', justifyContent: 'center' },
  dtext: { color: '#fff', fontSize: 20, fontWeight: '900' },
});
