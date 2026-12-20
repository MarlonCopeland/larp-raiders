/**
 * Turns raid events into sound, haptics, and visual effects, and gives the
 * local player instant feedback when they fire (before the host confirms).
 *
 * HUD signals it drives (fx store): hurt/shield/zone tints, hit/crit/kill markers,
 * edge warnings when a boss attack or emergence targets you, power-up flashes,
 * screen shake, the `banner` callout and the `bossIntro` name card.
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { BOSS_INFO } from '../game/bosses';
import { weaponStats } from '../game/combat';
import { Vec2, bearingDeg, dist } from '../game/geo';
import { RARITY_INFO, Rarity, rarityIndex } from '../game/items';
import { bestRarity } from '../game/loot';
import { BOSS_INTRO } from '../game/lore';
import { POWERUP_INFO } from '../game/powerups';
import { BossId, BotKind, GameEvent, HitInfo, PowerUpKind, RaidState, TEAM_INFO, Telegraph } from '../game/types';
import { AimTarget, useLive } from '../state/live';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { BARREL_H, BOSS_SHAPES, PLAYER_CHEST, RIFT_GROUND_H, RIFT_WALL_H, SPEED, TRAP_H, bossCenter, botCenter } from './shapes';
import { SoundName, playSound, preloadSounds, shotSound, volumeAt } from './sound';
import { FxPoint, TracerKind, resetFx, useFx } from './store';

const PLAYER_TRACER = '#FFE08A';
const BOT_TRACER = '#FF3B3B';
const BOSS_TRACER = '#D070FF';
const ZAP_COLOR = '#7FE7FF';
const ACID = '#9BE15D';
const STORM = '#C23BFF';
const VANGUARD_TRACER = '#FF3DA6';

/** Screen flash color per power-up. */
export const POWERUP_COLOR: Record<PowerUpKind, string> = {
  overcharge: '#FF5A3C',
  rapid: '#FFD45C',
  aegis: '#3D8BFF',
  ghost: '#B98CFF',
  ping: '#36E2F4',
  medkit: '#3EE08F',
};

type Buzz = 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning';
export function buzz(kind: Buzz) {
  if (!useProfile.getState().prefs.haptics) return;
  const run =
    kind === 'success' || kind === 'error' || kind === 'warning'
      ? Haptics.notificationAsync(
          kind === 'success'
            ? Haptics.NotificationFeedbackType.Success
            : kind === 'error'
              ? Haptics.NotificationFeedbackType.Error
              : Haptics.NotificationFeedbackType.Warning,
        )
      : Haptics.impactAsync(
          kind === 'light'
            ? Haptics.ImpactFeedbackStyle.Light
            : kind === 'medium'
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Heavy,
        );
  void run.catch(() => {});
}

export function tracerFor(defId: string): TracerKind | null {
  switch (defId) {
    case 'fists':
      return null;
    case 'hammerhead':
      return 'pellets';
    case 'thunderjug':
      return 'grenade';
    case 'zapstaff':
      return 'arc';
    default:
      return 'bullet';
  }
}

const travelMs = (kind: TracerKind, meters: number) => Math.max(90, Math.min(1200, (meters / SPEED[kind]) * 1000));

function myPos(raid: RaidState, myId: string): Vec2 {
  return useLive.getState().myEnu ?? raid.players[myId]?.pos ?? { x: 0, y: 0 };
}

function botKindOf(raid: RaidState, botId?: string): BotKind | undefined {
  return raid.bots.find((b) => b.id === botId)?.kind;
}

const at = (p: Vec2, height: number): FxPoint => ({ at: { ...p }, height });

/** Where shots at a target land (height above the floor). */
function targetHeight(raid: RaidState, kind: string | undefined, id: string | undefined, weak?: boolean): number {
  switch (kind) {
    case 'boss': {
      const b = raid.boss;
      if (!b) return 2;
      return weak ? BOSS_SHAPES[b.id].weak[0].h : bossCenter(b.id);
    }
    case 'hazard': {
      const h = raid.hazards?.find((x) => x.id === id);
      return h?.surface === 'wall' ? RIFT_WALL_H : RIFT_GROUND_H;
    }
    case 'trap':
      return raid.traps?.find((t) => t.id === id)?.kind === 'barrel' ? BARREL_H : TRAP_H;
    case 'player':
    case 'relay':
      return PLAYER_CHEST;
    default:
      return botCenter(botKindOf(raid, id));
  }
}

function targetPos(raid: RaidState, t: AimTarget): Vec2 | undefined {
  switch (t.targetKind) {
    case 'bot':
      return raid.bots.find((b) => b.id === t.targetId)?.pos;
    case 'boss':
      return raid.boss?.pos;
    case 'hazard':
      return raid.hazards?.find((h) => h.id === t.targetId)?.pos;
    case 'trap':
      return raid.traps?.find((x) => x.id === t.targetId)?.pos;
    case 'player':
      return raid.players[t.targetId]?.pos;
    case 'relay':
      return raid.relay?.pos;
  }
}

const AIM_FRESH_MS = 1500;

/**
 * Fire your weapon: instant sound, muzzle flash and tracer, then send the intent to the host.
 * `target` may be a bot id (v1), an AimTarget, or omitted (uses the AR crosshair aim if fresh).
 */
export function fireWeapon(target?: string | AimTarget | null) {
  const sess = useSession.getState();
  const raid = sess.raid;
  const me = raid?.players[sess.myId];
  if (!raid || !me || raid.phase !== 'live' || me.downed || me.extracted || me.out) return;
  let aim: AimTarget | undefined = typeof target === 'string' ? { targetId: target, targetKind: 'bot', weakPoint: false } : target ?? undefined;
  if (!aim) {
    const live = useLive.getState();
    if (live.aim && Date.now() - live.aimAt < AIM_FRESH_MS) aim = live.aim;
  }
  const fx = useFx.getState();
  const now = Date.now();
  const hostNow = now - sess.clockOffset;
  const stats = weaponStats(me.loadout.weapon, me.loadout.attachments);
  if (hostNow < me.reloadUntil || now < fx.reloadUntil) {
    playSound('dry_fire', 0.8, 150);
    return;
  }
  if (now - fx.lastLocalShot < 1000 / stats.fireRate - 25) return;

  const defId = me.loadout.weapon?.defId ?? 'fists';
  const suppressed = me.loadout.attachments.some(
    (a) => a.defId === 'hush_cap' && Object.values(me.loadout.weapon?.attachments ?? {}).includes(a.uid),
  );
  playSound(shotSound(defId, suppressed), 1, 0);
  buzz(defId === 'thunderjug' || defId === 'hammerhead' || defId === 'longwick' ? 'medium' : 'light');
  fx.set({ muzzleAt: now, lastLocalShot: now });

  const kind = tracerFor(defId);
  if (kind) {
    const tp = aim ? targetPos(raid, aim) : undefined;
    const pos = myPos(raid, sess.myId);
    const to: FxPoint = aim && tp ? at(tp, targetHeight(raid, aim.targetKind, aim.targetId, aim.weakPoint)) : 'ahead';
    const meters = tp ? dist(pos, tp) : stats.range;
    fx.addTracer({ kind, from: 'muzzle', to, color: kind === 'arc' ? ZAP_COLOR : PLAYER_TRACER, dur: travelMs(kind, meters) });
  }
  sess.dispatch({
    type: 'fire',
    botId: aim?.targetKind === 'bot' ? aim.targetId : undefined,
    targetId: aim?.targetId,
    targetKind: aim?.targetKind,
    weakPoint: aim?.weakPoint || undefined,
  });
}

export function reloadWeapon() {
  const sess = useSession.getState();
  sess.dispatch({ type: 'reload' });
}

/** Distance from p to the segment starting at o going `length` m along compass `angle`. */
function distToLine(p: Vec2, o: Vec2, angle: number, length: number): number {
  const a = (angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  const t = Math.max(0, Math.min(length, (p.x - o.x) * dx + (p.y - o.y) * dy));
  return Math.hypot(p.x - (o.x + dx * t), p.y - (o.y + dy * t));
}

/** Will this telegraph hit someone standing at p (with a little margin)? */
export function telegraphCovers(t: Telegraph, p: Vec2, margin = 0.6): boolean {
  if (t.kind === 'line') return distToLine(p, t.pos, t.angle ?? 0, t.length ?? 14) <= (t.width ?? 1.6) / 2 + margin;
  const spots = t.kind === 'target' && t.targets?.length ? t.targets : [t.pos];
  return spots.some((s) => dist(s, p) <= (t.radius ?? 2) + margin);
}

const BOSS_VOICE: Record<BossId, SoundName> = { hollow_king: 'boss_king', maw: 'boss_maw', dead_signal: 'boss_signal' };
const bossColor = (id?: BossId) => (id ? BOSS_INTRO[id]?.color ?? BOSS_INFO[id].color : '#FF3DA6');

/** Watches the raid and plays effects for each new event. Mount once on the raid screen. */
/** Delayed effects scheduled by the director; cleared when the raid screen unmounts. */
const timers = new Set<ReturnType<typeof setTimeout>>();
function after(fn: () => void, ms: number) {
  const id = setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
}
function clearTimers() {
  for (const id of timers) clearTimeout(id);
  timers.clear();
}

export function useFxDirector() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const clockOffset = useSession((s) => s.clockOffset);
  const seen = useRef<number | null>(null);
  const phase = useRef(raid?.phase);
  const hp = useRef<number | null>(null);
  const level = useRef<number | null>(null);
  /** Damage already shown by an event handler: skip the generic HP-drop flash until then. */
  const hurtShownUntil = useRef(0);
  const lastTelegraph = useRef<Record<string, Telegraph>>({});
  const relayWarnAt = useRef(0);

  // Load sounds and clear old effects when the raid screen opens.
  useEffect(() => {
    preloadSounds();
    resetFx();
    const r = useSession.getState().raid;
    if (r && r.phase === 'live' && Date.now() - clockOffset - r.startedAt < 8000) playSound('raid_start');
    const id = setInterval(() => useFx.getState().prune(Date.now()), 200);
    return () => {
      clearInterval(id);
      clearTimers();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Raid over.
  useEffect(() => {
    if (raid?.phase === 'ended' && phase.current === 'live') playSound('raid_end');
    phase.current = raid?.phase;
  }, [raid?.phase]);

  // Damage no event explained (e.g. a PvP zap) still flashes the screen.
  const me = raid?.players[myId];
  useEffect(() => {
    if (!me) return;
    const prev = hp.current;
    hp.current = me.hp + me.shield;
    if (prev == null || me.hp + me.shield >= prev - 0.5) return;
    if (Date.now() < hurtShownUntil.current) return;
    hurtMe(prev - (me.hp + me.shield), null, false);
  }, [me?.hp, me?.shield]); // eslint-disable-line react-hooks/exhaustive-deps

  // Level up mid-raid.
  useEffect(() => {
    if (!me) return;
    const prev = level.current;
    level.current = me.level ?? null;
    if (prev != null && me.level > prev) {
      playSound('level_up');
      buzz('success');
      useFx.getState().showBanner(`SIGNAL LEVEL ${me.level}`, '#B98CFF', { sub: 'Your Signal grows stronger' });
      useFx.getState().screenFlash('#B98CFF', 0.3, 700);
    }
  }, [me?.level]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!raid) return;
    if (seen.current == null) {
      seen.current = raid.eventSeq; // don't replay history from before we arrived
      return;
    }
    const fresh = raid.events.filter((e) => e.seq > seen.current!);
    if (!fresh.length) return;
    seen.current = fresh[fresh.length - 1].seq;
    const hostNow = Date.now() - clockOffset;
    const first = fresh[0].at;
    for (const e of fresh) {
      if (hostNow - e.at > 4000) continue; // stale (e.g. reconnect)
      // Arrival animations must start with the snapshot that adds the enemy.
      if (e.kind === 'spawn' && e.botId) useFx.getState().markSpawn(e.botId, { surface: e.surface ?? 'ground', normal: e.normal });
      // Spread a batch out the way it happened on the host (snapshots arrive every ~0.5 s).
      const delay = Math.min(900, Math.max(0, e.at - first));
      if (delay > 0) after(() => playEvent(e), delay);
      else playEvent(e);
    }
  }, [raid?.eventSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  function hurtMe(amount: number, from: Vec2 | null, shieldOnly: boolean, sound = true) {
    const r = useSession.getState().raid;
    if (!r) return;
    const pos = myPos(r, myId);
    const fx = useFx.getState();
    fx.set({
      hurtAt: shieldOnly ? fx.hurtAt : Date.now(),
      hurtAmount: amount,
      hurtBearing: from ? bearingDeg(pos, from) : null,
      shieldHitAt: shieldOnly ? Date.now() : fx.shieldHitAt,
    });
    if (sound) playSound(shieldOnly ? 'shield_hit' : 'hurt', 1, 60);
    buzz(amount >= 10 ? 'heavy' : 'medium');
  }
  const shownHurt = (ms = 1500) => {
    hurtShownUntil.current = Date.now() + ms;
  };

  /** Sparks, numbers and flashes for hits from a shot / blast / turret. */
  function showHits(r: RaidState, hits: HitInfo[], delay: number, mine: boolean, color: string) {
    const fx = useFx.getState();
    hits.forEach((h, i) => {
      const d = delay + i * 40;
      if (h.targetKind === 'player' && h.botId === myId) return; // playerHit handles you
      const height = targetHeight(r, h.targetKind ?? 'bot', h.botId, h.weak);
      const spot = at(h.pos, height);
      if (h.immune) {
        fx.addBurst({ kind: 'shield', at: spot, color: '#8DA2BD', dur: 400 }, d);
        if (mine) fx.addText({ at: at(h.pos, height + 0.6), text: 'IMMUNE', color: '#8DA2BD' }, d);
        if (mine && i === 0) after(() => playSound('shield_hit', 0.6, 250), d);
        return;
      }
      const shielded = (h.shield ?? 0) > 0 && (h.shield ?? 0) >= h.amount;
      fx.addBurst({ kind: shielded ? 'shield' : 'spark', at: spot, color: shielded ? '#3D8BFF' : h.weak ? '#FFE14D' : color, dur: 500 }, d);
      if (mine) {
        fx.addText(
          {
            at: at(h.pos, height + 0.5),
            text: h.weak ? `✦${h.amount}` : `${h.amount}`,
            color: h.killed ? '#FF5A5F' : h.weak ? '#FFE14D' : shielded ? '#7FB2FF' : '#FFFFFF',
            big: h.weak,
          },
          d,
        );
      }
      after(() => {
        const f = useFx.getState();
        if (h.targetKind === 'boss') {
          f.set({ bossFlash: f.bossFlash + 1, ...(h.weak ? { bossWeakAt: Date.now() } : {}) });
        } else if (!h.targetKind || h.targetKind === 'bot') f.flashBot(h.botId);
        if (i === 0) playSound('hit_bot', mine ? 0.9 : volAt(h.pos) * 0.7);
        if (mine && i === 0) {
          playSound('hitmarker', 1, 0);
          f.set(h.weak ? { hitAt: Date.now(), critAt: Date.now() } : { hitAt: Date.now() });
          if (h.weak) buzz('medium');
        }
      }, d);
    });
  }

  function volAt(p?: Vec2) {
    const r = useSession.getState().raid;
    if (!r || !p) return 1;
    return volumeAt(dist(myPos(r, myId), p));
  }

  function playEvent(e: GameEvent) {
    const r = useSession.getState().raid;
    if (!r) return;
    const fx = useFx.getState();
    const mine = e.playerId === myId;
    const pos = myPos(r, myId);
    const vol = (p?: Vec2) => (p ? volumeAt(dist(pos, p)) : 1);
    const hostNow = Date.now() - clockOffset;
    const meNow = r.players[myId];
    const myCrew = meNow ? meNow.crew || meNow.team : '';
    const involved = (ids?: string[]) => !!ids && ids.includes(myId);

    switch (e.kind) {
      case 'shot': {
        const defId = e.defId ?? 'teapot';
        const kind = tracerFor(defId);
        const meters = e.from && e.to ? dist(e.from, e.to) : 10;
        const travel = kind ? travelMs(kind, meters) : 60;
        const atMe = e.targetKind === 'player' && e.targetId === myId;
        if (!mine) {
          // Someone else's shot: we hear it and see their tracer.
          playSound(shotSound(defId, e.suppressed), atMe ? 1 : vol(e.from) * 0.8, 0);
          const shooter = r.players[e.playerId ?? ''];
          if (kind && e.from && e.to) {
            fx.addTracer({
              kind,
              from: at(e.from, PLAYER_CHEST),
              to: atMe ? 'me' : at(e.to, targetHeight(r, e.targetKind ?? 'bot', e.targetId ?? e.botId, e.weak)),
              color: kind === 'arc' ? ZAP_COLOR : shooter ? TEAM_INFO[shooter.team].color : PLAYER_TRACER,
              dur: travel,
            });
          }
        }
        const hits = e.hits ?? [];
        if (defId === 'thunderjug' && e.to) {
          fx.addBurst({ kind: 'explosion', at: at(e.to, 0.3), color: '#FF9A3C', dur: 1100 }, travel);
          after(() => playSound('explosion', vol(e.to)), travel);
        }
        showHits(r, hits, travel, mine, defId === 'zapstaff' ? ZAP_COLOR : '#FFD36B');
        // Zapstaff chains: arcs from the first target to the others.
        if (defId === 'zapstaff' && hits.length > 1) {
          for (const h of hits.slice(1)) {
            fx.addTracer({ kind: 'arc', from: at(hits[0].pos, 0.5), to: at(h.pos, 0.5), color: ZAP_COLOR, dur: 120 }, travel);
          }
        }
        break;
      }
      case 'takedown': {
        const kind = e.botKind;
        const p = e.to;
        if (p) {
          const big = kind === 'warden' || kind === 'bulwark' || kind === 'pylon';
          const vanguard = kind === 'burrower' || kind === 'wallcrawler' || kind === 'spore' || kind === 'leech' || kind === 'shade' || kind === 'pylon';
          fx.addBurst({ kind: kind === 'spore' ? 'spore' : 'explosion', at: at(p, botCenter(kind)), color: vanguard ? '#FF3DA6' : big ? '#FF7A2F' : '#FFB524', dur: big ? 1400 : 1000 }, 120);
          fx.addBurst({ kind: 'debris', at: at(p, botCenter(kind)), color: vanguard ? '#5B2A86' : '#59606E', dur: 1200 }, 120);
          after(() => playSound('bot_destroyed', vol(p)), 120);
        }
        if (mine) {
          after(() => {
            useFx.getState().set({ killAt: Date.now() });
            buzz('success');
          }, 120);
          if (e.effect === 'trap' && p) fx.addText({ at: at(p, 1.6), text: 'TRAP KILL!', color: '#FFB524', big: true }, 150);
        }
        break;
      }
      case 'botShot': {
        const bk = e.botKind;
        const melee = bk === 'burrower' || bk === 'shade';
        const kind: TracerKind | null =
          bk === 'gnat' ? 'arc' : bk === 'bulwark' || bk === 'warden' ? 'heavy' : bk === 'wallcrawler' ? 'acid' : melee || bk === 'spore' ? null : 'laser';
        const sound: SoundName = kind === 'arc' || melee ? 'bot_melee' : kind === 'heavy' ? 'bot_heavy_shot' : bk === 'spore' ? 'smoke' : 'bot_shot';
        const atMe = e.playerId === myId;
        const meters = e.from && e.to ? dist(e.from, e.to) : 4;
        const travel = kind ? travelMs(kind, meters) : 80;
        playSound(sound, atMe ? 1 : vol(e.from) * 0.8, 0);
        const toPoint: FxPoint = atMe ? 'me' : at(e.to ?? e.from ?? pos, e.targetKind === 'trap' ? TRAP_H : PLAYER_CHEST);
        if (e.from && kind) {
          fx.addTracer({
            kind,
            from: at(e.from, botCenter(bk)),
            to: toPoint,
            color: bk === 'warden' ? BOSS_TRACER : bk === 'wallcrawler' ? ACID : bk === 'shade' ? VANGUARD_TRACER : BOT_TRACER,
            dur: travel,
          });
        }
        if (bk === 'spore' && e.from) fx.addBurst({ kind: 'spore', at: at(e.from, 0.4), color: ACID, dur: 1300 });
        if (melee && !atMe && e.to) fx.addBurst({ kind: 'spark', at: at(e.to, PLAYER_CHEST), color: '#FF3DA6', dur: 400 });
        if (atMe) {
          shownHurt();
          const shieldOnly = (e.shieldHit ?? 0) >= (e.amount ?? 0) && (e.amount ?? 0) > 0;
          after(() => {
            hurtMe(e.amount ?? 5, e.from ?? null, shieldOnly);
            if (e.shieldBroke) playSound('shield_break');
            useFx.getState().addBurst({
              kind: shieldOnly ? 'shield' : bk === 'wallcrawler' || bk === 'spore' ? 'spore' : 'spark',
              at: 'me',
              color: shieldOnly ? '#3D8BFF' : bk === 'wallcrawler' || bk === 'spore' ? ACID : '#FF3B3B',
              dur: 400,
            });
            if (bk === 'spore' || bk === 'wallcrawler') useFx.getState().screenFlash(ACID, 0.25, 600);
          }, travel);
        } else if (e.targetKind === 'trap' && e.to) {
          fx.addBurst({ kind: 'spark', at: at(e.to, TRAP_H), color: '#FF7A2F', dur: 400 }, travel);
        }
        break;
      }
      case 'botAlert': {
        if (e.botId) fx.alertBot(e.botId);
        if (e.playerId === myId) {
          playSound(e.botKind === 'warden' ? 'boss_alert' : 'bot_alert', 1, 400);
          buzz('warning');
        }
        break;
      }
      case 'reload':
        if (mine) {
          const m = r.players[myId];
          const stats = m ? weaponStats(m.loadout.weapon, m.loadout.attachments) : null;
          fx.set({ reloadUntil: Date.now() + (stats?.reload ?? 1.5) * 1000 });
          playSound('reload');
        }
        break;
      case 'loot': {
        const rarity: Rarity = e.items?.length ? bestRarity(e.items) : 'common';
        playSound('chest_open', mine ? 1 : vol(e.to) * 0.7);
        if (e.to) fx.addBurst({ kind: 'loot', at: at(e.to, 0.5), color: RARITY_INFO[rarity].color, dur: 1500 }, 250);
        if (mine) {
          const ri = rarityIndex(rarity);
          after(() => playSound(ri >= 3 ? 'loot_legendary' : ri >= 1 ? 'loot_rare' : 'loot_common'), 380);
          buzz('success');
          if (ri >= 3) fx.screenFlash(RARITY_INFO[rarity].color, 0.25, 600);
        }
        break;
      }
      case 'botLoot':
        if (e.to) fx.addBurst({ kind: 'snare', at: at(e.to, 0.5), color: '#7FE7FF', dur: 700 });
        playSound('vault_locked', vol(e.to) * 0.6, 300);
        break;
      case 'locked':
        if (mine) {
          playSound('vault_locked');
          buzz('error');
        }
        break;
      case 'item': {
        const effect = e.effect;
        const v = mine ? 1 : vol(e.from) * 0.7;
        if (effect === 'heal') {
          playSound('heal', v);
          fx.addBurst({ kind: 'heal', at: mine ? 'me' : at(e.from ?? pos, 1), color: '#4CC26A', dur: 1200 });
          if (mine) fx.screenFlash('#3EE08F', 0.18, 500);
        } else if (effect === 'blast' || effect === 'snare') {
          playSound('throw', v);
          const target = e.to ?? e.from ?? pos;
          const meters = e.from ? dist(e.from, target) : 4;
          const travel = travelMs('throw', meters);
          fx.addTracer({ kind: 'throw', from: mine ? 'muzzle' : at(e.from ?? pos, PLAYER_CHEST), to: at(target, 0.4), color: effect === 'blast' ? '#FF7A2F' : '#9BE36B', dur: travel });
          after(() => {
            playSound(effect === 'blast' ? 'explosion' : 'snare', vol(target));
            useFx.getState().addBurst({ kind: effect === 'blast' ? 'explosion' : 'snare', at: at(target, 0.4), color: effect === 'blast' ? '#FF7A2F' : '#9BE36B', dur: 1100 });
            for (const h of e.hits ?? []) {
              if (h.targetKind === 'boss') useFx.getState().set({ bossFlash: useFx.getState().bossFlash + 1 });
              else useFx.getState().flashBot(h.botId);
            }
            if (mine && e.hits?.length) useFx.getState().set({ hitAt: Date.now() });
          }, travel);
        } else if (effect === 'decoy') {
          playSound('decoy', v);
          fx.addBurst({ kind: 'decoy', at: at(e.from ?? pos, 0.3), color: '#FFE14D', dur: 900 });
        } else if (effect === 'smoke') {
          playSound('smoke', v);
          fx.addBurst({ kind: 'smoke', at: at(e.from ?? pos, 0.5), color: '#C9CED8', dur: 3000 });
        } else if (effect) {
          // Other gadgets (mine, holo twin, overclock…): a placement pop.
          playSound('trap_place', v);
          fx.addBurst({ kind: 'shock', at: mine ? 'me' : at(e.from ?? pos, 0.5), color: '#36E2F4', dur: 500 });
        }
        break;
      }
      case 'zap': {
        const atMe = e.targetId === myId;
        playSound('shot_zap', mine || atMe ? 1 : vol(e.from));
        if (e.from && e.to) fx.addTracer({ kind: 'arc', from: mine ? 'muzzle' : at(e.from, PLAYER_CHEST), to: atMe ? 'me' : at(e.to, PLAYER_CHEST), color: '#C58BFF', dur: 120 });
        if (atMe) fx.screenFlash('#C58BFF', 0.3, 300);
        if (mine) fx.set({ hitAt: Date.now() });
        break;
      }
      case 'downed':
        playSound('downed', mine ? 1 : vol(e.to) * 0.8);
        if (mine) {
          buzz('error');
          fx.showBanner('YOU ARE DOWN', '#FF4D5E', { sub: r.mode === 'royale' ? 'A teammate has 30 s to revive you' : 'Get revived or walk back to camp' });
        }
        break;
      case 'reboot':
        if (mine) {
          playSound('reboot');
          buzz('success');
          fx.screenFlash('#3EE08F', 0.3, 600);
        }
        break;
      case 'extract':
        playSound('extract', mine ? 1 : 0.5);
        if (mine) {
          buzz('success');
          fx.showBanner('EXTRACTED', '#FFB524', { sub: 'Your haul is safe' });
        }
        break;
      case 'beacon':
        playSound('beacon');
        buzz('warning');
        fx.showBanner('LIFT BEACON LIVE', '#FFB524', { sub: 'Get there to extract' });
        break;
      case 'drop':
      case 'equip':
        if (mine) playSound('pickup');
        break;
      case 'handoff':
        if (mine || e.targetId === myId) {
          playSound('pickup');
          buzz('light');
        }
        break;

      // ---------------------------------------------------------------- traps
      case 'trapPlaced': {
        playSound('trap_place', mine ? 1 : vol(e.to) * 0.7);
        const color = e.team ? TEAM_INFO[e.team].color : '#FFB524';
        if (e.to) fx.addBurst({ kind: 'shock', at: at(e.to, 0.2), color, dur: 500 });
        if (mine) buzz('light');
        break;
      }
      case 'trapTriggered': {
        const p = e.to;
        const trap = r.traps?.find((t) => t.id === e.id);
        const color = trap ? TEAM_INFO[trap.team].color : '#FFB524';
        const ownMine = mine;
        switch (e.stage) {
          case 'snap':
          case 'slow':
            playSound('trap_snap', ownMine ? 1 : vol(p));
            if (p) fx.addBurst({ kind: 'snare', at: at(p, 0.3), color: e.stage === 'slow' ? '#B98CFF' : '#FFD36B', dur: 700 });
            showHits(r, e.hits ?? [], 0, ownMine, '#FFD36B');
            if (e.stage === 'slow' && e.targetId === myId) {
              fx.screenFlash('#B98CFF', 0.3, 600);
              buzz('warning');
            }
            break;
          case 'pulse':
            if (e.id) fx.pulseTrap(e.id);
            playSound('shot_zap', (ownMine ? 0.6 : vol(p) * 0.5), 200);
            if (p) fx.addBurst({ kind: 'shock', at: at(p, 0.15), color: '#7FE7FF', dur: 400 });
            for (const h of e.hits ?? []) if (p) fx.addTracer({ kind: 'arc', from: at(p, 0.1), to: at(h.pos, targetHeight(r, h.targetKind, h.botId)), color: '#7FE7FF', dur: 120 });
            showHits(r, e.hits ?? [], 60, ownMine, '#7FE7FF');
            if (involved(e.playerIds)) fx.screenFlash('#7FE7FF', 0.25, 300);
            break;
          case 'shot': {
            if (e.id) fx.pulseTrap(e.id);
            playSound('turret_fire', ownMine ? 0.8 : vol(e.from) * 0.6, 60);
            if (e.from && e.to) {
              const meters = dist(e.from, e.to);
              const travel = travelMs('bullet', meters);
              fx.addTracer({ kind: 'bullet', from: at(e.from, 0.64), to: at(e.to, targetHeight(r, e.targetKind, e.targetId)), color, dur: travel });
              showHits(r, e.hits ?? [], travel, ownMine, color);
            }
            break;
          }
          case 'explode':
            playSound('explosion', ownMine ? 1 : vol(p));
            if (p) {
              fx.addBurst({ kind: 'explosion', at: at(p, 0.4), color: '#FF7A2F', dur: 1200 });
              fx.addBurst({ kind: 'debris', at: at(p, 0.4), color: '#3A3F4A', dur: 1100 });
              if (dist(p, pos) < (e.radius ?? 3) + 3) fx.shake(10);
            }
            showHits(r, e.hits ?? [], 80, ownMine, '#FF9A3C');
            buzz(dist(p ?? pos, pos) < 8 ? 'heavy' : 'light');
            break;
          case 'damaged':
            if (p) fx.addBurst({ kind: 'spark', at: at(p, TRAP_H), color: '#FF7A2F', dur: 400 });
            break;
          case 'destroyed':
            playSound('bot_destroyed', vol(p) * 0.8);
            if (p) {
              fx.addBurst({ kind: 'explosion', at: at(p, TRAP_H), color: '#FFB524', dur: 900 });
              fx.addBurst({ kind: 'debris', at: at(p, TRAP_H), color: '#59606E', dur: 900 });
            }
            break;
          case 'expired':
            if (p) fx.addBurst({ kind: 'decoy', at: at(p, 0.2), color: '#8DA2BD', dur: 600 });
            break;
        }
        break;
      }

      // ---------------------------------------------------------------- power-ups
      case 'powerSpawn': {
        const k = e.powerUpKind;
        playSound('powerup_spawn', vol(e.to) * 0.8, 300);
        if (e.to) fx.addBurst({ kind: 'beam', at: at(e.to, 0.2), color: k ? POWERUP_COLOR[k] : '#36E2F4', dur: 900 });
        break;
      }
      case 'powerUp': {
        const k = e.powerUpKind;
        const color = k ? POWERUP_COLOR[k] : '#36E2F4';
        if (mine) {
          playSound('powerup_get');
          if (k === 'ping') after(() => playSound('ping'), 250);
          buzz('success');
          fx.screenFlash(color, 0.4, 650);
          if (k) fx.showBanner(POWERUP_INFO[k].label.toUpperCase(), color, { sub: POWERUP_INFO[k].blurb, ms: 2000 });
          fx.addBurst({ kind: k === 'aegis' ? 'shield' : k === 'medkit' ? 'heal' : 'spark', at: 'me', color, dur: 700 });
          if (k === 'aegis') fx.set({ shieldHitAt: Date.now() });
        } else if (k === 'medkit' && involved(e.playerIds)) {
          playSound('heal');
          fx.screenFlash('#3EE08F', 0.3, 600);
          fx.addBurst({ kind: 'heal', at: 'me', color: '#3EE08F', dur: 1200 });
        } else {
          playSound('powerup_get', vol(e.to) * 0.5, 200);
        }
        if (e.to) fx.addBurst({ kind: 'loot', at: at(e.to, 0.9), color, dur: 900 });
        break;
      }

      // ---------------------------------------------------------------- hazards
      case 'hazard': {
        const p = e.to;
        const near = !!p && dist(p, pos) <= (e.radius ?? 2) + 2;
        const h = e.surface === 'wall' ? RIFT_WALL_H : RIFT_GROUND_H;
        if (e.stage === 'spawn') {
          if (e.hazardKind === 'rift') {
            playSound('emerge_wall', vol(p));
            if (p) fx.addBurst({ kind: 'rift', at: at(p, h), color: '#FF3DA6', dur: 900 });
          } else if (e.hazardKind === 'static') {
            playSound('shot_zap', vol(p) * 0.7);
            if (p) fx.addBurst({ kind: 'shock', at: at(p, 1), color: '#36E2F4', dur: 600 });
          } else {
            playSound('telegraph', near ? 1 : vol(p) * 0.6);
            if (near) {
              fx.warn('#B5651D', Math.max(600, (e.untilAt ?? hostNow + 1500) - hostNow));
              buzz('warning');
            }
          }
        } else if (e.stage === 'open') {
          playSound('emerge_ground', vol(p));
          if (p) fx.addBurst({ kind: 'dust', at: at(p, 0.1), color: '#8A7258', dur: 1500 });
          if (near) fx.shake(6);
        } else if (e.stage === 'damage') {
          if (involved(e.playerIds)) {
            playSound('shot_zap', 0.5, 400);
            fx.screenFlash('#36E2F4', 0.22, 350);
          }
        } else if (e.stage === 'closed') {
          playSound('bot_destroyed', vol(p));
          if (p) {
            fx.addBurst({ kind: 'rift', at: at(p, h), color: '#FF3DA6', dur: 1100 });
            fx.addBurst({ kind: 'explosion', at: at(p, h), color: '#B04BFF', dur: 1100 });
          }
        }
        break;
      }

      // ---------------------------------------------------------------- emergence
      case 'emerge': {
        const p = e.to;
        if (!p) break;
        const close = dist(p, pos) < 5;
        if (e.stage === 'dive') {
          playSound('emerge_ground', vol(e.from ?? p) * 0.7, 200);
          if (e.from) fx.addBurst({ kind: 'dust', at: at(e.from, 0.1), color: '#8A7258', dur: 1300 });
          break;
        }
        if (e.surface === 'wall') {
          playSound('emerge_wall', vol(p));
          fx.addBurst({ kind: 'rift', at: at(p, RIFT_WALL_H), color: '#FF3DA6', dur: 900 });
        } else if (e.surface === 'sky') {
          playSound('emerge_sky', vol(p));
          fx.addBurst({ kind: 'beam', at: at(p, 0.1), color: e.emergeKind === 'cache' ? '#FFD45C' : '#7FE7FF', dur: 1400 });
        } else {
          playSound('emerge_ground', vol(p));
          fx.addBurst({ kind: 'dust', at: at(p, 0.1), color: '#8A7258', dur: 1500 });
          if (close) fx.shake(4);
        }
        if (close && e.emergeKind !== 'cache') {
          fx.warn('#FF3DA6', Math.max(600, (e.untilAt ?? hostNow + 1500) - hostNow));
          buzz('warning');
        }
        break;
      }
      case 'spawn': {
        const p = e.to;
        if (!p) break;
        if (e.emergeKind === 'cache') {
          playSound('loot_rare', vol(p));
          fx.addBurst({ kind: 'loot', at: at(p, 0.5), color: '#FFD45C', dur: 1500 });
          fx.addBurst({ kind: 'explosion', at: at(p, 0.3), color: '#FFD45C', dur: 800 });
          break;
        }
        const h = botCenter(e.botKind);
        if (e.surface === 'wall') fx.addBurst({ kind: 'rift', at: at(p, RIFT_WALL_H), color: '#FF3DA6', dur: 700 });
        else if (e.surface === 'sky') fx.addBurst({ kind: 'shock', at: at(p, h), color: '#7FE7FF', dur: 600 });
        else {
          fx.addBurst({ kind: 'debris', at: at(p, 0.2), color: '#6B4A2E', dur: 1000 });
          fx.addBurst({ kind: 'dust', at: at(p, 0.1), color: '#8A7258', dur: 1100 });
        }
        playSound('bot_alert', vol(p) * 0.6, 300);
        break;
      }

      // ---------------------------------------------------------------- bosses
      case 'bossIntro': {
        const id = e.bossId;
        if (!id) break;
        const untilLocal = (e.untilAt ?? hostNow + 4000) + clockOffset;
        fx.set({ bossIntro: { bossId: id, at: Date.now(), untilAt: untilLocal } });
        playSound(BOSS_VOICE[id]);
        after(() => playSound('boss_alert'), 600);
        buzz('heavy');
        fx.shake(12);
        fx.warn(bossColor(id), 2500);
        if (e.to) fx.addBurst({ kind: id === 'maw' ? 'slam' : 'beam', at: at(e.to, 0.2), color: bossColor(id), dur: 1800 });
        break;
      }
      case 'bossPhase': {
        const id = e.bossId;
        if (e.stage === 'exposed') {
          playSound('shield_break');
          fx.showBanner('PYLONS DOWN — HIT IT NOW!', '#FFE14D', { ms: 2400 });
          buzz('success');
        } else {
          if (id) playSound(BOSS_VOICE[id]);
          fx.showBanner(`PHASE ${e.phase ?? '?'}`, bossColor(id), { sub: e.text || undefined, ms: 2400 });
          fx.shake(8);
          buzz('heavy');
        }
        fx.set({ bossFlash: fx.bossFlash + 1 });
        if (e.to) fx.addBurst({ kind: 'rift', at: at(e.to, id ? bossCenter(id) : 2), color: bossColor(id), dur: 1200 });
        break;
      }
      case 'bossAttack':
        bossAttack(e, r, pos, hostNow);
        break;
      case 'bossHit': {
        const p = e.to;
        if (e.stage === 'reactor') {
          playSound('shield_break');
          playSound('explosion', 0.9);
          if (p) {
            fx.addBurst({ kind: 'explosion', at: at(p, BOSS_SHAPES.hollow_king.weak[0].h), color: '#FFB524', dur: 1300 });
            fx.addBurst({ kind: 'debris', at: at(p, BOSS_SHAPES.hollow_king.weak[0].h), color: '#3A3F4A', dur: 1200 });
          }
          fx.showBanner('REACTOR DESTROYED!', '#FFB524', { sub: 'Its shield is weaker', ms: 2200 });
          buzz('success');
          if (mine) fx.set({ killAt: Date.now() });
        } else if (e.stage !== 'immune' && e.effect === 'trap') {
          fx.set({ bossFlash: fx.bossFlash + 1 });
        }
        break;
      }
      case 'bossDown': {
        const id = e.bossId;
        const p = e.to;
        playSound('boss_down');
        after(() => playSound('explosion'), 250);
        buzz('success');
        fx.shake(16);
        fx.screenFlash('#FFFFFF', 0.55, 900);
        if (p && id) {
          const c = bossCenter(id);
          [0, 250, 500, 800].forEach((d, i) => {
            fx.addBurst({ kind: 'explosion', at: at(p, c + (i % 2) * 0.8), color: i % 2 ? '#FFE14D' : bossColor(id), dur: 1400 }, d);
            fx.addBurst({ kind: 'debris', at: at(p, c), color: '#3A3F4A', dur: 1300 }, d);
          });
          fx.addBurst({ kind: 'loot', at: at(p, 0.5), color: '#FFD45C', dur: 1800 }, 900);
        }
        fx.showBanner(`${(id ? BOSS_INTRO[id]?.name : 'BOSS') ?? 'BOSS'} DEFEATED`, '#FFD45C', { sub: 'The New Signal grows louder', ms: 3500 });
        fx.set({ killAt: Date.now() });
        break;
      }

      // ---------------------------------------------------------------- Battle Royale / modes
      case 'zoneStage': {
        playSound('zone_warning');
        buzz('warning');
        if (e.stage === 'closing') fx.showBanner('STORM CLOSING', STORM, { sub: 'Get inside the next circle' });
        else if (e.stage === 'final') fx.showBanner('FINAL ZONE', STORM, { sub: 'Last crew standing wins' });
        else fx.showBanner(`ZONE ${e.stage}`, STORM, { sub: 'The next circle is marked' });
        break;
      }
      case 'zoneDamage': {
        if (involved(e.playerIds)) {
          shownHurt(1200);
          playSound('storm_tick', 1, 300);
          fx.set({ zoneHurtAt: Date.now() });
          buzz('light');
        }
        break;
      }
      case 'revive': {
        const p = e.to;
        const victim = e.playerId === myId;
        const helper = e.targetId === myId;
        const victimName = r.players[e.playerId ?? '']?.name ?? 'Teammate';
        if (e.stage === 'start') {
          if (victim || helper) {
            playSound('revive', 0.5, 800);
            fx.showBanner(victim ? 'BEING REVIVED…' : `REVIVING ${victimName.toUpperCase()}…`, '#36E2F4', { sub: 'Stay close', ms: 1800 });
          }
        } else if (e.stage === 'done') {
          playSound('revive', victim || helper ? 1 : vol(p) * 0.7);
          if (p) fx.addBurst({ kind: 'heal', at: at(p, 1), color: '#3EE08F', dur: 1200 });
          if (victim) {
            fx.screenFlash('#3EE08F', 0.4, 800);
            fx.showBanner('BACK IN THE FIGHT!', '#3EE08F');
            buzz('success');
          } else if (helper) {
            fx.showBanner(`REVIVED ${victimName.toUpperCase()}!`, '#3EE08F');
            buzz('success');
          }
        } else if (e.stage === 'lastStand') {
          if (victim) {
            playSound('reboot');
            fx.screenFlash('#FFB524', 0.45, 800);
            fx.showBanner('LAST STAND!', '#FFB524', { sub: 'Saved at 1 HP — get to cover' });
            buzz('heavy');
          }
          if (p) fx.addBurst({ kind: 'heal', at: at(p, 1), color: '#FFB524', dur: 1000 });
        }
        break;
      }
      case 'out':
        if (mine) {
          playSound('lose');
          buzz('error');
          fx.showBanner("YOU'RE OUT", '#FF4D5E', { sub: 'Spectate your crew', ms: 3500 });
        } else {
          playSound('downed', vol(e.to) * 0.7);
          if (e.to) fx.addBurst({ kind: 'smoke', at: at(e.to, 0.5), color: '#8DA2BD', dur: 1500 });
        }
        break;
      case 'wave':
        playSound('wave_horn');
        buzz('warning');
        if (e.stage === 'boss') fx.showBanner('BOSS WAVE', '#FF3DA6', { sub: 'Protect the Relay!', ms: 3000 });
        else fx.showBanner(`WAVE ${e.wave ?? ''}`, '#36E2F4', { sub: e.amount ? `${e.amount} enemies incoming` : undefined });
        break;
      case 'coreTaken':
        playSound('core_pickup', mine ? 1 : vol(e.to) * 0.8);
        if (e.to) fx.addBurst({ kind: 'loot', at: at(e.to, 1), color: '#3EE08F', dur: 1000 });
        if (mine) {
          buzz('success');
          fx.showBanner('SIGNAL CORE ACQUIRED', '#3EE08F', { sub: 'Carry it to your camp' });
          fx.screenFlash('#3EE08F', 0.25, 500);
        }
        break;
      case 'coreScored': {
        const ours = (e.crew ?? '') === myCrew;
        playSound(ours ? 'coin' : 'lose', ours ? 1 : 0.6);
        if (ours) after(() => playSound('extract', 0.7), 200);
        if (e.to) fx.addBurst({ kind: 'beam', at: at(e.to, 0.1), color: '#3EE08F', dur: 1200 });
        fx.showBanner(ours ? '+1 CORE DELIVERED' : 'ENEMY SCORED A CORE', ours ? '#3EE08F' : '#FF4D5E', { ms: 2000 });
        buzz(ours ? 'success' : 'warning');
        break;
      }
      case 'coreDropped':
        playSound('pickup', vol(e.to) * 0.8);
        if (e.to) fx.addBurst({ kind: 'shock', at: at(e.to, 0.8), color: '#3EE08F', dur: 600 });
        break;
      case 'relayHit': {
        const p = e.to;
        const travel = e.from && p ? travelMs('laser', dist(e.from, p)) : 100;
        if (e.from && p) fx.addTracer({ kind: 'laser', from: at(e.from, botCenter(e.botKind)), to: at(p, 1.2), color: BOT_TRACER, dur: travel });
        if (p) fx.addBurst({ kind: 'shield', at: at(p, 1.4), color: '#36E2F4', dur: 400 }, travel);
        playSound('shield_hit', vol(p) * 0.6, 300);
        const relay = r.relay;
        if (relay && relay.hp / relay.maxHp < 0.3 && Date.now() - relayWarnAt.current > 10_000) {
          relayWarnAt.current = Date.now();
          fx.showBanner('RELAY CRITICAL!', '#FF4D5E', { sub: 'Defend the Choir Relay' });
          fx.warn('#FF4D5E', 1500);
          buzz('warning');
        }
        break;
      }
      case 'playerHit': {
        const victim = e.playerId === myId;
        const shooter = e.targetId === myId;
        if (victim) {
          shownHurt();
          const shieldOnly = (e.shieldHit ?? 0) >= (e.amount ?? 0) && (e.amount ?? 0) > 0;
          hurtMe(e.amount ?? 5, e.from ?? null, shieldOnly);
          if (e.shieldBroke) playSound('shield_break');
          fx.addBurst({ kind: shieldOnly ? 'shield' : 'spark', at: 'me', color: shieldOnly ? '#3D8BFF' : '#FF3B3B', dur: 400 });
        }
        if (shooter && e.to) {
          if (e.shieldBroke) playSound('shield_break', 0.8);
          fx.addText({ at: at(e.to, PLAYER_CHEST + 0.6), text: `${e.amount ?? 0}`, color: (e.shieldHit ?? 0) > 0 ? '#7FB2FF' : '#FFFFFF' });
        }
        break;
      }
      case 'win': {
        const won = e.crew === myCrew || e.crew === 'team';
        playSound(won ? 'win' : 'lose');
        buzz(won ? 'success' : 'error');
        fx.showBanner(won ? 'VICTORY' : 'DEFEAT', won ? '#FFD45C' : '#FF4D5E', { sub: e.text || undefined, ms: 4000 });
        if (won) fx.screenFlash('#FFD45C', 0.35, 900);
        break;
      }
      default:
        break;
    }
  }

  function bossAttack(e: GameEvent, r: RaidState, pos: Vec2, hostNow: number) {
    const fx = useFx.getState();
    const id = e.bossId;
    const color = bossColor(id);
    const boss = r.boss;
    const vol = (p?: Vec2) => (p ? volumeAt(dist(pos, p)) : 1);
    switch (e.stage) {
      case 'telegraph': {
        const t = e.telegraph;
        if (!t || !id) break;
        lastTelegraph.current[id] = t;
        const onMe = telegraphCovers(t, pos);
        playSound('telegraph', onMe ? 1 : 0.5, 200);
        if (onMe) {
          fx.warn(color, Math.max(500, t.at - hostNow));
          buzz('warning');
        }
        // Junk Volley: arcing junk flies toward every target, landing when the attack does.
        if (e.attack === 'volley' && boss) {
          const dur = Math.max(400, t.at - hostNow);
          for (const target of t.targets ?? [t.pos]) {
            fx.addTracer({ kind: 'grenade', from: at(boss.pos, BOSS_SHAPES[boss.id].top - 0.8), to: at(target, 0.2), color: '#FF9A3C', dur });
          }
          playSound('throw', vol(boss.pos));
        }
        if (e.attack === 'beam') playSound('boss_beam', vol(t.pos) * 0.5, 300);
        if (e.attack === 'surface') playSound('emerge_ground', vol(t.pos), 200);
        break;
      }
      case 'hit': {
        const hitMe = !!e.playerIds?.includes(myId);
        const t = id ? lastTelegraph.current[id] : undefined;
        const p = e.to;
        switch (e.attack) {
          case 'slam':
            playSound('boss_slam', vol(p));
            if (p) {
              fx.addBurst({ kind: 'slam', at: at(p, 0.1), color: color, dur: 1300 });
              fx.addBurst({ kind: 'debris', at: at(p, 0.2), color: '#59606E', dur: 1200 });
              if (dist(p, pos) < 9) fx.shake(12);
            }
            break;
          case 'volley':
            playSound('explosion', vol(p));
            for (const target of t?.targets ?? (p ? [p] : [])) fx.addBurst({ kind: 'explosion', at: at(target, 0.3), color: '#FF9A3C', dur: 1000 });
            break;
          case 'beam':
            playSound('boss_beam', vol(p));
            if (t && boss) {
              const a = ((t.angle ?? 0) * Math.PI) / 180;
              const L = t.length ?? 14;
              const end = { x: t.pos.x + Math.sin(a) * L, y: t.pos.y + Math.cos(a) * L };
              fx.addTracer({ kind: 'beam', from: at(t.pos, BOSS_SHAPES[boss.id].center), to: at(end, 0.2), color, dur: 700 });
              for (let i = 1; i <= 3; i++) {
                const k = i / 3;
                fx.addBurst({ kind: 'spark', at: at({ x: t.pos.x + Math.sin(a) * L * k, y: t.pos.y + Math.cos(a) * L * k }, 0.2), color, dur: 600 }, i * 60);
              }
            }
            break;
          case 'surface':
            playSound('boss_maw', vol(p));
            if (p) {
              fx.addBurst({ kind: 'slam', at: at(p, 0.2), color: '#8A7258', dur: 1400 });
              fx.addBurst({ kind: 'debris', at: at(p, 0.3), color: '#5E4C3A', dur: 1300 });
              if (dist(p, pos) < 10) fx.shake(hitMe ? 18 : 10);
            }
            break;
          case 'rally':
            playSound('boss_alert', vol(p));
            fx.showBanner('THE KING CALLS FOR HELP', color, { ms: 1800 });
            break;
          case 'static':
            playSound('shot_zap', vol(p));
            if (p) fx.addBurst({ kind: 'shock', at: at(p, 2.5), color: '#36E2F4', dur: 700 });
            break;
        }
        if (hitMe) {
          shownHurt();
          hurtMe(e.amount ?? 10, boss?.pos ?? p ?? null, false);
          if (e.effect === 'knockup') fx.screenFlash('#B5651D', 0.35, 500);
        }
        break;
      }
      case 'weakOpen':
        playSound('ping', 0.9, 400);
        fx.showBanner(id === 'maw' ? 'THE MAW IS OPEN!' : 'CORE EXPOSED!', '#FFE14D', { sub: 'Aim for the glowing weak point', ms: 1800 });
        fx.set({ bossWeakAt: Date.now() });
        if (e.effect === 'tarred') after(() => useFx.getState().showBanner('STUCK IN TAR!', '#FFB524', { sub: '+3 s exposed', ms: 1600 }), 1900);
        break;
      case 'start':
        if (e.attack === 'pylons') {
          playSound('wave_horn');
          fx.showBanner('RELAY PYLONS!', color, { sub: 'Destroy all four to break its shield', ms: 3000 });
        } else if (e.attack === 'burrow') {
          playSound('emerge_ground', vol(e.to) * 0.8, 300);
          if (e.to) fx.addBurst({ kind: 'dust', at: at(e.to, 0.2), color: '#8A7258', dur: 1400 });
        }
        break;
      case 'ring':
        playSound('zone_warning');
        fx.showBanner('SILENCE', color, { sub: 'The ring is closing — stay inside it!', ms: 3000 });
        fx.warn(color, 2000);
        buzz('warning');
        break;
    }
  }
}
