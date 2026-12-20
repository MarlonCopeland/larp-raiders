/**
 * The raid in AR. Everything is positioned through one Placement:
 *  - Signal Run outdoors ('yard'): the GPS anchor (re-anchored when GPS and AR drift apart);
 *  - House Raid ('house'): the Home Base card's room frame (MarkerAlign keeps it fresh).
 * Reads everything from stores (no props), so the raid screen just mounts it.
 */
import {
  ViroAmbientLight,
  ViroARCamera,
  ViroARScene,
  ViroCameraTransform,
  ViroDirectionalLight,
  ViroGameLoop,
  ViroTrackingStateConstants,
} from '@reactvision/react-viro';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { PLAYER_MAX_HP } from '../game/combat';
import { Vec2, dist } from '../game/geo';
import { CHEST_INFO, SCRAP_LABEL } from '../game/loot';
import { OPEN_RANGE } from '../game/raid';
import { BOSS_INTRO } from '../game/lore';
import { RaidState, TEAM_INFO, Team } from '../game/types';
import { RoomFrame } from '../house/frame';
import { useRoomFrame } from '../house/store';
import { useLive } from '../state/live';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { T } from '../ui/theme';
import { aimCandidates, pickAim } from './aim';
import { Anchor, Vec3, makeAnchor, shouldReanchor } from './anchor';
import { runFrame, setCamera } from './camera';
import { FxLayer } from './FxLayer';
import { MarkerAlign } from './MarkerAlign';
import './materials';
import { prewarmMaterials } from './materialPrewarm';
import { BotModel, BotView } from './models/Bots';
import { BossModel } from './models/Bosses';
import { ChestModel } from './models/Chest';
import { faceCam } from './models/common';
import { HazardModel, HazardView } from './models/Hazards';
import { HoloTag, TagView } from './models/HoloTags';
import { BeaconModel, CampModel, CoreModel, RelayModel } from './models/Objectives';
import { PowerUpModel } from './models/PowerUps';
import { EmergenceModel, EmergenceView, TelegraphModel } from './models/Telegraphs';
import { TrapModel, TrapView } from './models/Traps';
import { BossRingModel, ZoneModel } from './models/Zone';
import { Placement, housePlacement, setCurrentPlacement, yardPlacement } from './placement';
import { WeaponModel } from './WeaponModel';

/** iOS can align AR space to true north; Android needs a compass offset. */
export const HEADING_ALIGNED = Platform.OS === 'ios';

const CHECK_MS = 200;
const CAP = { chests: 24, bots: 18, traps: 16, powerUps: 10, hazards: 8, emergences: 10 };
const REVIVE_RANGE = 3;
/** Name-tag colors for free-for-all crews. */
const CREW_COLORS = ['#FFB524', '#36E2F4', '#B98CFF', '#3EE08F', '#FF7A2F', '#FF3DA6', '#3D8BFF', '#FFE14D'];
// Register every material reachable from static data before any node mounts (Android race).
prewarmMaterials(CREW_COLORS);

export function crewColorOf(raid: RaidState, crew: string): string {
  if (crew === 'ember') return T.ember;
  if (crew === 'tide') return T.tide;
  const ids = Object.keys(raid.players).sort();
  const i = Math.max(0, ids.indexOf(crew));
  return CREW_COLORS[i % CREW_COLORS.length];
}

/** Only move the placement when the room frame really changed (sightings arrive ~7×/s). */
function useStableFrame(): RoomFrame | null {
  // Subscribe outside React so the raw frame (re-fit ~7×/s) never re-renders the scene;
  // only a real move (>2 cm / >0.5°) updates state.
  const [used, setUsed] = useState<RoomFrame | null>(() => useRoomFrame.getState().frame);
  useEffect(() => {
    const apply = (frame: RoomFrame | null) =>
      setUsed((old) => {
        if (!frame || !old) return frame;
        const d = Math.hypot(frame.origin[0] - old.origin[0], frame.origin[1] - old.origin[1], frame.origin[2] - old.origin[2]);
        const yaw = Math.abs(((frame.yawDeg - old.yawDeg + 540) % 360) - 180);
        return d > 0.02 || yaw > 0.5 ? frame : old;
      });
    apply(useRoomFrame.getState().frame);
    return useRoomFrame.subscribe((s, prev) => {
      if (s.frame !== prev.frame) apply(s.frame);
    });
  }, []);
  return used;
}

const nearest = <T,>(list: T[], pos: (t: T) => Vec2, from: Vec2, max: number, cap: number): T[] =>
  list
    .map((t) => ({ t, d: dist(pos(t), from) }))
    .filter((x) => x.d <= max)
    .sort((a, b) => a.d - b.d)
    .slice(0, cap)
    .map((x) => x.t);

export function RaidARScene() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const dispatch = useSession((s) => s.dispatch);
  const clockOffset = useSession((s) => s.clockOffset);
  const myEnu = useLive((s) => s.myEnu);
  const showWeapon = useProfile((s) => s.prefs.showWeapon);
  const house = raid?.settings.mapKind === 'house';
  const frame = useStableFrame();

  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const tracking = useRef(false);
  const lastCheck = useRef(0);
  const anchorRef = useRef<Anchor | null>(null);

  const pl: Placement | null = useMemo(
    () => (house ? (frame ? housePlacement(frame) : null) : anchor ? yardPlacement(anchor) : null),
    [house, frame, anchor],
  );
  const plRef = useRef<Placement | null>(pl);
  plRef.current = pl;
  useEffect(() => {
    setCurrentPlacement(pl);
    return () => setCurrentPlacement(null);
  }, [pl]);

  const onCamera = useCallback((t: ViroCameraTransform) => {
    const cam = t.position as Vec3;
    const fwd = t.forward as Vec3;
    // Effects need the pose every frame; the rest of this runs 5×/s.
    setCamera(cam, fwd, t.up as Vec3);
    const now = Date.now();
    if (now - lastCheck.current < CHECK_MS) return;
    lastCheck.current = now;
    const sess = useSession.getState();
    const r = sess.raid;
    const live = useLive.getState();
    const isHouse = r?.settings.mapKind === 'house';

    if (!isHouse) {
      if (!live.myEnu || !tracking.current) return;
      const current = anchorRef.current;
      if (!current || (now - current.at > 3000 && shouldReanchor(current, cam, live.myEnu, live.accuracy))) {
        const next = makeAnchor(live.myEnu, cam, fwd, live.heading, HEADING_ALIGNED, now);
        anchorRef.current = next;
        setAnchor(next);
        return;
      }
    }

    // What's under the crosshair?
    const p = plRef.current;
    if (!r || !p) return;
    const aim = pickAim(aimCandidates(r, sess.myId, now - sess.clockOffset, p, cam), cam, fwd);
    const prev = live.aim;
    const same = prev === aim || (!!prev && !!aim && prev.targetId === aim.targetId && prev.targetKind === aim.targetKind && prev.weakPoint === aim.weakPoint);
    live.set(
      same
        ? { aimAt: now }
        : { aim, aimAt: now, aimedBotId: aim?.targetKind === 'bot' ? aim.targetId : null },
    );
  }, []);

  const onTracking = useCallback((state: number) => {
    tracking.current = state === ViroTrackingStateConstants.TRACKING_NORMAL;
  }, []);

  if (!raid) return <ViroARScene />;
  const me = raid.players[myId];
  const weapon = me?.loadout.weapon ?? null;

  return (
    <ViroARScene onCameraTransformUpdate={onCamera} onTrackingUpdated={onTracking}>
      <ViroAmbientLight color="#ffffff" intensity={600} />
      <ViroDirectionalLight color="#ffffff" direction={[0.3, -1, -0.4]} intensity={500} />
      <ViroDirectionalLight color="#9FC8FF" direction={[-0.5, -0.3, 0.6]} intensity={180} />
      <ViroGameLoop onUpdate={(e) => runFrame(e.dt)} />
      <ViroARCamera>
        {showWeapon && (!house || frame) && me && !me.downed && !me.extracted && !me.out ? (
          <WeaponModel defId={weapon?.defId ?? null} rarity={weapon?.rarity ?? 'common'} />
        ) : null}
      </ViroARCamera>
      {house && <MarkerAlign />}
      {pl && <World raid={raid} myId={myId} pl={pl} myEnu={myEnu} clockOffset={clockOffset} openChest={(id) => dispatch({ type: 'openChest', chestId: id })} />}
    </ViroARScene>
  );
}

function World({
  raid,
  myId,
  pl,
  myEnu,
  clockOffset,
  openChest,
}: {
  raid: RaidState;
  myId: string;
  pl: Placement;
  myEnu: Vec2 | null;
  clockOffset: number;
  openChest(id: string): void;
}) {
  const me = raid.players[myId];
  const myPos = myEnu ?? me?.pos ?? { x: 0, y: 0 };
  const R = pl.drawDistance;
  const hostNow = Date.now() - clockOffset;
  const myCrew = me ? me.crew || me.team : '';
  const ffa = !!raid.settings.ffa;
  const live = raid.phase === 'live';
  const pvp = !!raid.settings.pvp || raid.mode === 'royale';

  const chests = nearest(raid.chests.filter((c) => !c.opened), (c) => c.pos, myPos, R, CAP.chests);

  const bots: BotView[] = nearest(
    raid.bots.filter((b) => !b.hidden),
    (b) => b.pos,
    myPos,
    R,
    CAP.bots,
  ).map((b) => ({
    id: b.id,
    kind: b.kind,
    pos: b.pos,
    hp: b.hp,
    maxHp: b.maxHp,
    mode: b.mode,
    burrowed: (b.burrowedUntil ?? 0) > hostNow,
    hidden: !!b.hidden,
    latched: b.mode === 'latched',
  }));

  const traps: TrapView[] = nearest(raid.traps ?? [], (t) => t.pos, myPos, R, CAP.traps).map((t) => {
    const target = t.targetId === 'boss' ? raid.boss?.pos : t.targetId ? raid.bots.find((b) => b.id === t.targetId)?.pos : undefined;
    return {
      id: t.id,
      kind: t.kind,
      pos: t.pos,
      color: ffa ? crewColorOf(raid, t.crew) : t.team === 'ember' ? T.ember : T.tide,
      hp: t.hp,
      maxHp: t.maxHp,
      aimAt: target,
      radius: t.radius,
      mine: t.owner === myId,
    };
  });

  const powerUps = nearest(raid.powerUps ?? [], (p) => p.pos, myPos, R, CAP.powerUps);

  const hazards: HazardView[] = nearest(raid.hazards ?? [], (h) => h.pos, myPos, R + 5, CAP.hazards).map((h) => ({
    id: h.id,
    kind: h.kind,
    pos: h.pos,
    radius: h.radius,
    surface: h.surface,
    normal: h.normal,
    hp: h.hp,
    maxHp: h.maxHp,
    opensAtLocal: h.kind === 'sinkhole' && (h.activeAt ?? 0) > hostNow ? (h.activeAt ?? 0) + clockOffset : 0,
  }));

  const emergences: EmergenceView[] = nearest(raid.emergences ?? [], (e) => e.pos, myPos, R + 5, CAP.emergences).map((e) => ({
    id: e.id,
    kind: e.kind,
    pos: e.pos,
    surface: e.surface,
    normal: e.normal,
    startLocal: e.at + clockOffset,
    spawnLocal: e.spawnAt + clockOffset,
  }));

  const tags: TagView[] = Object.values(raid.players)
    .filter((p) => p.id !== myId && !p.extracted && dist(p.pos, myPos) <= R * 2)
    .map((p) => {
      const crew = p.crew || p.team;
      const teammate = crew === myCrew;
      return {
        id: p.id,
        name: p.name,
        banner: p.badges?.includes('banner'),
        title: p.badges?.includes('signalbearer') ? 'Signalbearer' : undefined,
        pos: p.pos,
        hp: p.hp,
        maxHp: PLAYER_MAX_HP,
        shield: p.shield,
        maxShield: p.maxShield,
        downed: p.downed,
        out: !!p.out,
        core: !!p.carryingCore,
        buffs: (p.buffs ?? []).filter((b) => b.until > hostNow).map((b) => b.kind),
        teammate,
        color: ffa ? crewColorOf(raid, crew) : TEAM_INFO[p.team as Team]?.color ?? T.edge,
        shootable: pvp && !teammate,
        canRevive: teammate && p.downed && !p.out && !!me && !me.downed && dist(p.pos, myPos) <= REVIVE_RANGE,
      };
    });

  const boss = raid.boss && raid.boss.state !== 'down' && raid.boss.hp > 0 ? raid.boss : null;
  const bossColor = boss ? BOSS_INTRO[boss.id]?.color ?? '#FF3DA6' : '#FF3DA6';
  const beaconLive = live && raid.clock >= raid.beaconRevealAt;

  return (
    <>
      {chests.map((c) => {
        const inRange = !!myEnu && dist(myEnu, c.pos) <= OPEN_RANGE;
        const label = c.kind === 'scrap' ? SCRAP_LABEL : CHEST_INFO[c.kind].label;
        const pos = pl.place(c.pos, 0);
        return (
          <ChestModel
            key={c.id}
            kind={c.kind}
            rarity={c.rarity}
            locked={!!c.locked}
            position={pos}
            yaw={faceCam(pos)}
            inRange={inRange}
            label={label}
            approximate={pl.approximate}
            onOpen={() => openChest(c.id)}
          />
        );
      })}

      {bots.map((b) => (
        <BotModel key={b.id} bot={b} pl={pl} />
      ))}

      {traps.map((t) => (
        <TrapModel key={t.id} t={t} pl={pl} />
      ))}

      {powerUps.map((p) => (
        <PowerUpModel key={p.id} kind={p.kind} position={pl.place(p.pos, 0)} near={dist(p.pos, myPos) < 6} />
      ))}

      {hazards.map((h) => (
        <HazardModel key={h.id} h={h} pl={pl} />
      ))}

      {emergences.map((e) => (
        <EmergenceModel key={e.id} e={e} pl={pl} />
      ))}

      {boss && <BossModel key={boss.id} boss={boss} pl={pl} />}
      {boss?.telegraph && (
        <TelegraphModel key={`tg${boss.telegraph.at}`} t={boss.telegraph} landsAtLocal={boss.telegraph.at + clockOffset} pl={pl} color={bossColor} />
      )}
      {boss?.ring && <BossRingModel center={boss.ring.center} radius={boss.ring.radius} pl={pl} />}

      {raid.zone && live && <ZoneModel zone={raid.zone} pl={pl} />}

      {raid.relay && <RelayModel key={`relay`} position={pl.place(raid.relay.pos, 0)} hp={raid.relay.hp} maxHp={raid.relay.maxHp} />}

      {(raid.cores ?? [])
        .filter((c) => !c.scoredBy)
        .map((c) => {
          const carrier = c.carrier ? raid.players[c.carrier] : undefined;
          const pos = carrier ? pl.place(carrier.id === myId ? myPos : carrier.pos, pl.approximate ? 3.2 : 2.4) : pl.place(c.pos, 1.0);
          if (carrier && carrier.id === myId) return null; // you know you're carrying it (HUD shows it)
          return <CoreModel key={c.id} position={pos} carried={!!carrier} />;
        })}

      {tags.map((v) => (
        <HoloTag key={v.id} v={v} pl={pl} />
      ))}

      {live &&
        raid.mode !== 'royale' &&
        (['ember', 'tide'] as const)
          .filter((t) => raid.camps[t] && dist(raid.camps[t], myPos) <= R * 1.5)
          .map((t) => (
            <CampModel
              key={t}
              position={pl.place(raid.camps[t], 0)}
              color={TEAM_INFO[t].color}
              label={`${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label} camp${me?.downed && me.team === t ? ' — reboot here!' : ''}`}
            />
          ))}

      {beaconLive && <BeaconModel key={`beacon`} position={pl.place(raid.beacon, 0)} approximate={pl.approximate} />}

      <FxLayer pl={pl} />
    </>
  );
}
