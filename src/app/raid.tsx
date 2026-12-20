/**
 * The raid screen: AR camera (or big radar) under a themed HUD.
 *   top     objective (per mode) · scores · level · mini radar · boss bar
 *   middle  crosshair (weak-point aware) · banners · toasts · revive ring · prompts
 *   bottom  HP/shield/ammo panel with quick slots, trap button, ZAP (PvP) and FIRE
 * Yard raids track you with GPS (useRaidPresence); House Raids use the AR camera in the
 * Home Base card's room frame (useHousePresence) and need the card in view to align.
 */
import { ViroARSceneNavigator } from '@reactvision/react-viro';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HEADING_ALIGNED, RaidARScene } from '../ar/RaidARScene';
import { fireWeapon, reloadWeapon, useFxDirector } from '../fx/director';
import { playSound } from '../fx/sound';
import { BOT_INFO } from '../game/bots';
import { PLAYER_MAX_HP, weaponStats } from '../game/combat';
import { dist } from '../game/geo';
import { getItem, itemLabel } from '../game/items';
import { BOSS_INTRO } from '../game/lore';
import { PICKUP_RANGE, POWERUP_INFO } from '../game/powerups';
import { OPEN_RANGE } from '../game/raid';
import { RaidState, TargetKind } from '../game/types';
import { useHousePresence } from '../hooks/useHousePresence';
import { nudgePractice } from '../hooks/usePlayerLocation';
import { useRaidPresence } from '../hooks/useRaidPresence';
import { AlignOverlay } from '../house/AlignOverlay';
import { useRoomFrame } from '../house/store';
import { useLive } from '../state/live';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { CombatOverlay } from '../ui/CombatOverlay';
import { LevelBadge } from '../ui/components/LevelBadge';
import { Banners } from '../ui/hud/Banners';
import { BossBar } from '../ui/hud/BossBar';
import { HUD_BG, HudLabel, HudMeter, HudNum, HudPanel } from '../ui/hud/HudPanel';
import { ObjectiveBar, ScoreChips } from '../ui/hud/ObjectiveBar';
import { BuffsRow, ReviveRing, StatusOverlay, reviveInfo } from '../ui/hud/Status';
import { Toasts, useEventToasts } from '../ui/hud/Toasts';
import { TrapButton } from '../ui/hud/TrapPicker';
import { Coach } from '../ui/hud/Coach';
import { StoryFlash } from '../ui/hud/StoryFlash';
import { Radar } from '../ui/Radar';
import { RaidInventory } from '../ui/RaidInventory';
import { FONT, T } from '../ui/theme';

/** What the Fire button aims at (mirrors useLive.aim). */
type FireTarget = { targetId: string; targetKind: TargetKind; weakPoint: boolean };
/** AR aim older than this is ignored (the AR view isn't running or lost tracking). */
const AIM_FRESH_MS = 1500;

const fireAt = (target?: FireTarget) => fireWeapon(target);

function aimLabel(raid: RaidState, aim: FireTarget): string {
  switch (aim.targetKind) {
    case 'bot': {
      const b = raid.bots.find((x) => x.id === aim.targetId);
      return b ? BOT_INFO[b.kind].label : 'Target';
    }
    case 'boss':
      return raid.boss ? BOSS_INTRO[raid.boss.id]?.name ?? raid.boss.name : 'Herald';
    case 'player':
      return raid.players[aim.targetId]?.name ?? 'Raider';
    case 'hazard':
      return 'Rift';
    case 'trap':
      return 'Boom Barrel';
    case 'relay':
      return 'Relay';
  }
}

function aimPos(raid: RaidState, aim: FireTarget) {
  switch (aim.targetKind) {
    case 'bot':
      return raid.bots.find((x) => x.id === aim.targetId)?.pos;
    case 'boss':
      return raid.boss?.pos;
    case 'player':
      return raid.players[aim.targetId]?.pos;
    case 'hazard':
      return raid.hazards.find((h) => h.id === aim.targetId)?.pos;
    case 'trap':
      return raid.traps.find((t) => t.id === aim.targetId)?.pos;
    case 'relay':
      return raid.relay?.pos;
  }
}

export default function RaidScreen() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const clockOffset = useSession((s) => s.clockOffset);
  const dispatch = useSession((s) => s.dispatch);
  const leave = useSession((s) => s.leave);
  const practice = useProfile((s) => s.practiceMode);
  const commitQuick = useProfile((s) => s.commitQuick);
  const isHouse = raid?.settings.mapKind === 'house';
  const loc = useRaidPresence(!isHouse);
  const house = useHousePresence(isHouse);
  const myEnu = useLive((s) => s.myEnu);
  const liveHeading = useLive((s) => s.heading);
  const aimedBotId = useLive((s) => s.aimedBotId);
  const liveAim = useLive((s) => (s as { aim?: FireTarget | null }).aim ?? null);
  // aimAt is bumped ~5×/s by the AR scene; read it at render (the 250 ms `now` tick keeps it fresh)
  // instead of subscribing, so it doesn't add its own re-renders.
  const aimAt = (useLive.getState() as { aimAt?: number }).aimAt ?? 0;
  const { width } = useWindowDimensions();
  // House Raids need the AR camera for position, so they always start in AR.
  const [mode, setMode] = useState<'ar' | 'radar'>(practice && !isHouse ? 'radar' : 'ar');
  const [now, setNow] = useState(Date.now());
  const [packOpen, setPackOpen] = useState(false);
  const committed = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const toasts = useEventToasts(raid, myId);
  useFxDirector();
  useEffect(() => () => stopFiring(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Every AR session is new: House Raids must re-align to the Home Base card.
  useEffect(() => {
    if (isHouse) useRoomFrame.getState().reset();
  }, [isHouse]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() - clockOffset), 250);
    return () => clearInterval(id);
  }, [clockOffset]);

  const me = raid?.players[myId];
  // Tips for brand-new Tinkerers (first two raids).
  const firstRaids = useProfile((s) => s.stats.raids) < 2;

  // Quick-slot items you bring in leave your stash (unused ones come back afterwards).
  useEffect(() => {
    if (!committed.current && me && raid?.phase === 'live') {
      committed.current = true;
      // Commit what we brought in, not the live slots (some may already be used).
      const brought = useSession.getState().joinedQuick;
      commitQuick(brought.length ? brought : me.loadout.quick);
    }
  }, [me, raid?.phase, commitQuick]);

  useEffect(() => {
    if (raid?.phase === 'ended') router.replace('/debrief');
  }, [raid?.phase]);

  const arScene = useMemo(
    () => (
      <ViroARSceneNavigator
        style={StyleSheet.absoluteFill}
        autofocus
        worldAlignment={HEADING_ALIGNED ? 'GravityAndHeading' : 'Gravity'}
        hdrEnabled
        bloomEnabled
        occlusionMode={useProfile.getState().prefs.occlusion ? 'depthBased' : 'disabled'}
        initialScene={{ scene: RaidARScene as any }}
      />
    ),
    [],
  );

  // Android back: close the backpack, or ask to leave — never silently pop out of a running raid.
  const backRef = useRef<() => void>(() => {});
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  if (!raid || !me) {
    backRef.current = () => {
      leave();
      router.replace('/');
    };
    return (
      <View style={[styles.fill, styles.center]}>
        <Text style={styles.big}>SIGNAL LOST</Text>
        <Text style={styles.dim}>The connection to the host dropped.</Text>
        <Pressable onPress={() => router.replace('/')} style={styles.homeBtn}>
          <Text style={styles.homeText}>RETURN TO HUB</Text>
        </Pressable>
      </View>
    );
  }

  const heading = isHouse ? liveHeading : loc.heading;
  const stats = weaponStats(me.loadout.weapon, me.loadout.attachments);
  const reloading = now < me.reloadUntil;
  const pos = myEnu ?? me.pos;
  const active = !me.downed && !me.extracted && !me.out;
  const pvp = raid.settings.pvp;
  const nearestChest = raid.chests
    .filter((c) => !c.opened && dist(c.pos, pos) <= OPEN_RANGE)
    .sort((a, b) => dist(a.pos, pos) - dist(b.pos, pos))[0];
  const nearPower = raid.powerUps
    .filter((p) => dist(p.pos, pos) <= PICKUP_RANGE + 0.75)
    .sort((a, b) => dist(a.pos, pos) - dist(b.pos, pos))[0];
  const aimFresh = mode === 'ar' && liveAim && Date.now() - aimAt < AIM_FRESH_MS ? liveAim : null;
  const aim: FireTarget | null =
    aimFresh && (aimFresh.targetKind !== 'player' || pvp)
      ? aimFresh
      : mode === 'ar' && aimedBotId && Date.now() - aimAt < AIM_FRESH_MS
        ? { targetId: aimedBotId, targetKind: 'bot', weakPoint: false }
        : null;
  const aimAtPos = aim ? aimPos(raid, aim) : undefined;
  const aimDist = aimAtPos ? dist(pos, aimAtPos) : null;
  const revive = reviveInfo(raid, me);
  const lowAmmo = me.ammo <= Math.ceil(stats.magSize * 0.25) && !reloading;

  // Hold FIRE for automatic fire; fireWeapon enforces the weapon's fire rate.
  function currentTarget(): FireTarget | undefined {
    const r = useSession.getState().raid;
    const live = useLive.getState();
    if (mode !== 'ar') return undefined;
    const a = live.aim && Date.now() - (live.aimAt ?? 0) < AIM_FRESH_MS ? live.aim : null;
    if (a && (a.targetKind !== 'player' || r?.settings.pvp)) return a;
    return live.aimedBotId && Date.now() - (live.aimAt ?? 0) < AIM_FRESH_MS ? { targetId: live.aimedBotId, targetKind: 'bot', weakPoint: false } : undefined;
  }
  function startFiring() {
    stopFiring();
    fireAt(currentTarget());
    holdTimer.current = setInterval(() => fireAt(currentTarget()), 1000 / Math.min(8, stats.fireRate) + 15);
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
  backRef.current = () => (packOpen ? setPackOpen(false) : confirmLeave());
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
    const h = (heading * Math.PI) / 180;
    nudgePractice(forward * Math.sin(h) + right * Math.cos(h), forward * Math.cos(h) - right * Math.sin(h));
  };
  const quickItems = [...me.loadout.quick, ...me.backpack.filter((b) => ['med', 'gadget'].includes(getItem(b.defId).category))].slice(0, 4);
  const radarRange = Math.max(isHouse ? 8 : 20, raid.settings.radius * 1.1);
  const bigRadar = (
    <Radar
      raid={raid}
      me={pos}
      myId={myId}
      heading={heading}
      size={width - 24}
      range={radarRange}
      now={now}
      onTapChest={(chestId) => dispatch({ type: 'openChest', chestId })}
      onTapBot={(id) => fireAt(id === 'boss' ? { targetId: 'boss', targetKind: 'boss', weakPoint: false } : { targetId: id, targetKind: 'bot', weakPoint: false })}
      onTapPlayer={pvp ? (id) => fireAt({ targetId: id, targetKind: 'player', weakPoint: false }) : undefined}
    />
  );

  return (
    <View style={styles.fill}>
      {mode === 'ar' || isHouse ? arScene : <View style={[StyleSheet.absoluteFill, { backgroundColor: T.bgDeep }]} />}
      <CombatOverlay hp={me.hp} maxHp={PLAYER_MAX_HP} heading={heading} downed={me.downed} />

      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none" edges={['top', 'bottom']}>
        {/* Top: objective + scores on the left, level + mini radar on the right */}
        <View style={styles.topBar} pointerEvents="box-none">
          <View style={{ gap: 6, flexShrink: 1 }} pointerEvents="box-none">
            <ObjectiveBar raid={raid} me={me} pos={pos} now={now} />
            <View style={styles.rowTight} pointerEvents="box-none">
              <ScoreChips raid={raid} me={me} />
              <BuffsRow me={me} now={now} />
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }} pointerEvents="box-none">
            {mode === 'ar' && <Radar raid={raid} me={pos} myId={myId} heading={heading} size={124} range={isHouse ? 8 : 30} now={now} />}
            <View style={styles.rowTight}>
              <LevelBadge level={me.level ?? 1} size={36} pulse={false} />
              <Pressable style={styles.pill} onPress={() => setMode(mode === 'ar' ? 'radar' : 'ar')}>
                <Text style={styles.pillText}>{mode === 'ar' ? 'RADAR' : 'AR'}</Text>
              </Pressable>
              <Pressable style={styles.pill} onPress={confirmLeave}>
                <Text style={styles.pillText}>✕</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {raid.boss && !raid.bossDefeated && (
          <View style={{ marginTop: 6 }} pointerEvents="none">
            <BossBar boss={raid.boss} now={now} />
          </View>
        )}
        {!isHouse && !loc.practice && (loc.accuracy ?? 99) > 12 && (
          <View style={[styles.gps]} pointerEvents="none">
            <Text style={styles.gpsText}>GPS ±{Math.round(loc.accuracy ?? 0)} m</Text>
          </View>
        )}

        {/* Center: crosshair (AR) or big radar */}
        <View style={[styles.center, { flex: 1 }]} pointerEvents="box-none">
          {mode === 'radar' ? (
            bigRadar
          ) : (
            <View pointerEvents="none" style={styles.center}>
              <View style={[styles.reticle, aim && { borderColor: aim.weakPoint ? T.amber : T.danger }]}>
                <View style={[styles.reticleDot, aim && { backgroundColor: aim.weakPoint ? T.amber : T.danger }]} />
              </View>
              {aim?.weakPoint && <Text style={styles.weak}>◆ WEAK POINT ◆</Text>}
              {aim && (
                <Text style={styles.aimText}>
                  {aimLabel(raid, aim)}
                  {aimDist != null ? ` · ${Math.round(aimDist)} m${aimDist > stats.range ? ' (too far)' : ''}` : ''}
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Prompts and status */}
        <StatusOverlay raid={raid} me={me} pos={pos} heading={heading} now={now} />
        {active && (nearestChest || nearPower) && (
          <View style={styles.prompts} pointerEvents="box-none">
            {nearestChest && (
              <Pressable style={styles.prompt} onPress={() => dispatch({ type: 'openChest', chestId: nearestChest.id })}>
                <Text style={styles.promptText}>{nearestChest.locked ? '🔒 OPEN VAULT (KEY)' : '🎁 OPEN CACHE'}</Text>
              </Pressable>
            )}
            {nearPower && (
              <Pressable style={[styles.prompt, { backgroundColor: T.xp }]} onPress={() => dispatch({ type: 'pickup', powerUpId: nearPower.id })}>
                <Text style={styles.promptText}>✦ GRAB {POWERUP_INFO[nearPower.kind].label.toUpperCase()}</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Bottom HUD */}
        <View style={styles.bottom} pointerEvents="box-none">
          <HudPanel style={{ flex: 1, gap: 3 }}>
            <View style={styles.barRow}>
              <HudLabel color={T.good} style={styles.barLabel}>
                HP
              </HudLabel>
              <HudMeter value={me.hp} max={PLAYER_MAX_HP} color={me.hp < 30 ? T.danger : T.good} height={8} segments={10} style={{ flex: 1 }} />
              <HudNum size={12}>{Math.ceil(me.hp)}</HudNum>
            </View>
            {me.maxShield > 0 || me.shield > 0 ? (
              <View style={styles.barRow}>
                <HudLabel color={T.shield} style={styles.barLabel}>
                  SH
                </HudLabel>
                <HudMeter value={me.shield} max={Math.max(me.maxShield, me.shield)} color={T.shield} height={6} style={{ flex: 1 }} />
                <HudNum size={12}>{Math.ceil(me.shield)}</HudNum>
              </View>
            ) : null}
            <Pressable onPress={() => reloadWeapon()} hitSlop={6} style={styles.weaponRow}>
              <Text style={styles.weaponName} numberOfLines={1}>
                {me.loadout.weapon ? itemLabel(me.loadout.weapon) : 'Fists'}
              </Text>
              <HudNum size={15} color={reloading ? T.amber : lowAmmo ? T.danger : T.text}>
                {reloading ? 'RELOAD' : `${me.ammo}/${stats.magSize}`}
              </HudNum>
            </Pressable>
            <View style={styles.quickRow}>
              <Pressable style={[styles.quick, styles.pack]} onPress={openPack} accessibilityLabel="Open backpack">
                <Text style={{ fontSize: 20 }}>🎒</Text>
                <Text style={styles.quickQty}>{me.backpack.length}</Text>
              </Pressable>
              {quickItems.map((q) => (
                <Pressable key={q.uid} style={styles.quick} disabled={!active} onPress={() => dispatch({ type: 'useItem', uid: q.uid })}>
                  <Text style={{ fontSize: 20 }}>{getItem(q.defId).icon}</Text>
                  {q.qty > 1 && <Text style={styles.quickQty}>{q.qty}</Text>}
                </Pressable>
              ))}
            </View>
          </HudPanel>
          <View style={{ gap: 8, alignItems: 'center' }}>
            <TrapButton raid={raid} me={me} myId={myId} pos={pos} disabled={!active} />
            {pvp && (
              <Pressable style={[styles.fire, styles.zap, !active && { opacity: 0.4 }]} disabled={!active} onPress={() => dispatch({ type: 'zap' })}>
                <Text style={styles.zapText}>ZAP</Text>
              </Pressable>
            )}
            <Pressable
              style={[styles.fire, aim?.weakPoint && { borderColor: T.amber }, (!active || reloading) && { opacity: 0.4 }]}
              onPressIn={startFiring}
              onPressOut={stopFiring}
              disabled={!active}
            >
              <Text style={styles.fireText}>{reloading ? '…' : 'FIRE'}</Text>
            </Pressable>
          </View>
        </View>

        {loc.practice && !isHouse && (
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

      <Toasts toasts={toasts} />
      <Coach raid={raid} me={me} now={now} firstRaids={firstRaids} />
      {revive && <ReviveRing info={revive} />}
      <Banners />
      <StoryFlash startedAt={raid.startedAt} />
      {isHouse && <AlignOverlay compact={house.aligned} />}
      <RaidInventory visible={packOpen} onClose={() => setPackOpen(false)} me={me} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  big: { color: T.threat, fontFamily: FONT.display, fontSize: 24, letterSpacing: 3, margin: 8 },
  dim: { color: T.dim, fontFamily: FONT.uiMed, fontSize: 15 },
  homeBtn: { marginTop: 18, borderWidth: 1, borderColor: T.edge, paddingVertical: 10, paddingHorizontal: 22 },
  homeText: { color: T.edge, fontFamily: FONT.displayBold, fontSize: 13, letterSpacing: 2 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 10, paddingTop: 6, gap: 8 },
  rowTight: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  pill: { backgroundColor: HUD_BG, borderWidth: 1, borderColor: T.edge + '88', paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { color: T.edge, fontFamily: FONT.displayBold, fontSize: 11, letterSpacing: 1 },
  gps: { alignSelf: 'center', marginTop: 6, backgroundColor: '#7A3B00CC', paddingHorizontal: 10, paddingVertical: 4 },
  gpsText: { color: T.text, fontFamily: FONT.uiBold, fontSize: 13 },
  reticle: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: '#FFFFFFCC', alignItems: 'center', justifyContent: 'center' },
  reticleDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFFFFFCC' },
  weak: { color: T.amber, fontFamily: FONT.displayBold, fontSize: 12, letterSpacing: 2, marginTop: 6 },
  aimText: { color: T.text, fontFamily: FONT.uiBold, fontSize: 14, marginTop: 4, backgroundColor: '#06080D99', paddingHorizontal: 8 },
  prompts: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  prompt: { backgroundColor: T.amber, paddingHorizontal: 18, paddingVertical: 11 },
  promptText: { color: T.bgDeep, fontFamily: FONT.displayBold, fontSize: 13, letterSpacing: 1 },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 10, paddingBottom: 8 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barLabel: { width: 20 },
  weaponRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 2 },
  weaponName: { color: T.text, fontFamily: FONT.uiBold, fontSize: 14, flexShrink: 1 },
  quickRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  quick: { width: 42, height: 42, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: T.line, alignItems: 'center', justifyContent: 'center' },
  pack: { backgroundColor: T.amber + '33', borderColor: T.amber },
  quickQty: { position: 'absolute', right: 3, bottom: 1, color: T.text, fontFamily: FONT.displayBold, fontSize: 10 },
  fire: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#FF4D5EDD', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: T.text },
  zap: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#A35BFFDD', borderWidth: 2 },
  fireText: { color: T.text, fontFamily: FONT.display, fontSize: 18, letterSpacing: 2 },
  zapText: { color: T.text, fontFamily: FONT.displayBold, fontSize: 13 },
  dpad: { position: 'absolute', left: 12, bottom: 220, alignItems: 'center', gap: 4 },
  dbtn: { width: 44, height: 44, backgroundColor: '#FFFFFF33', alignItems: 'center', justifyContent: 'center' },
  dtext: { color: '#fff', fontSize: 20, fontWeight: '900' },
});
