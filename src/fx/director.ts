/**
 * Turns raid events into sound, haptics, and visual effects, and gives the
 * local player instant feedback when they fire (before the host confirms).
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { weaponStats } from '../game/combat';
import { Vec2, bearingDeg, dist } from '../game/geo';
import { RARITY_INFO, Rarity, rarityIndex } from '../game/items';
import { bestRarity } from '../game/loot';
import { BotKind, GameEvent, RaidState, TEAM_INFO } from '../game/types';
import { useLive } from '../state/live';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { PLAYER_CHEST, SPEED, botCenter } from './shapes';
import { SoundName, playSound, preloadSounds, shotSound, volumeAt } from './sound';
import { FxPoint, TracerKind, resetFx, useFx } from './store';

const PLAYER_TRACER = '#FFE08A';
const BOT_TRACER = '#FF3B3B';
const BOSS_TRACER = '#D070FF';
const ZAP_COLOR = '#7FE7FF';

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

/** Fire your weapon: instant sound, muzzle flash and tracer, then send the intent to the host. */
export function fireWeapon(botId?: string) {
  const sess = useSession.getState();
  const raid = sess.raid;
  const me = raid?.players[sess.myId];
  if (!raid || !me || raid.phase !== 'live' || me.downed || me.extracted) return;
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
    const target = raid.bots.find((b) => b.id === botId);
    const pos = myPos(raid, sess.myId);
    const to: FxPoint = target ? at(target.pos, botCenter(target.kind)) : 'ahead';
    const meters = target ? dist(pos, target.pos) : stats.range;
    fx.addTracer({ kind, from: 'muzzle', to, color: kind === 'arc' ? ZAP_COLOR : PLAYER_TRACER, dur: travelMs(kind, meters) });
  }
  sess.dispatch({ type: 'fire', botId });
}

export function reloadWeapon() {
  const sess = useSession.getState();
  sess.dispatch({ type: 'reload' });
}

/** Watches the raid and plays effects for each new event. Mount once on the raid screen. */
export function useFxDirector() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const clockOffset = useSession((s) => s.clockOffset);
  const seen = useRef<number | null>(null);
  const phase = useRef(raid?.phase);
  const hp = useRef<number | null>(null);
  const lastBotShotAtMe = useRef(0);

  // Load sounds and clear old effects when the raid screen opens.
  useEffect(() => {
    preloadSounds();
    resetFx();
    const r = useSession.getState().raid;
    if (r && r.phase === 'live' && Date.now() - clockOffset - r.startedAt < 8000) playSound('raid_start');
    const id = setInterval(() => useFx.getState().prune(Date.now()), 200);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Raid over.
  useEffect(() => {
    if (raid?.phase === 'ended' && phase.current === 'live') playSound('raid_end');
    phase.current = raid?.phase;
  }, [raid?.phase]);

  // Damage that didn't come from a bot shot (e.g. a PvP zap) still flashes the screen.
  const me = raid?.players[myId];
  useEffect(() => {
    if (!me) return;
    const prev = hp.current;
    hp.current = me.hp + me.shield;
    if (prev == null || me.hp + me.shield >= prev - 0.5) return;
    if (Date.now() - lastBotShotAtMe.current < 1500) return; // already handled by the botShot event
    hurtMe(prev - (me.hp + me.shield), null, false);
  }, [me?.hp, me?.shield]); // eslint-disable-line react-hooks/exhaustive-deps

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
      // Spread a batch out the way it happened on the host (snapshots arrive every ~0.5 s).
      const delay = Math.min(900, Math.max(0, e.at - first));
      if (delay > 0) setTimeout(() => playEvent(e), delay);
      else playEvent(e);
    }
  }, [raid?.eventSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  function hurtMe(amount: number, from: Vec2 | null, shieldOnly: boolean) {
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
    playSound(shieldOnly ? 'shield_hit' : 'hurt', 1, 60);
    buzz(amount >= 10 ? 'heavy' : 'medium');
  }

  function playEvent(e: GameEvent) {
    const r = useSession.getState().raid;
    if (!r) return;
    const fx = useFx.getState();
    const mine = e.playerId === myId;
    const pos = myPos(r, myId);
    const vol = (p?: Vec2) => (p ? volumeAt(dist(pos, p)) : 1);

    switch (e.kind) {
      case 'shot': {
        const defId = e.defId ?? 'teapot';
        const kind = tracerFor(defId);
        const meters = e.from && e.to ? dist(e.from, e.to) : 10;
        const travel = kind ? travelMs(kind, meters) : 60;
        if (!mine) {
          // Someone else's shot: we hear it and see their tracer.
          playSound(shotSound(defId, e.suppressed), vol(e.from) * 0.8, 0);
          const shooter = r.players[e.playerId ?? ''];
          if (kind && e.from && e.to) {
            fx.addTracer({
              kind,
              from: at(e.from, PLAYER_CHEST),
              to: at(e.to, botCenter(botKindOf(r, e.botId))),
              color: kind === 'arc' ? ZAP_COLOR : shooter ? TEAM_INFO[shooter.team].color : PLAYER_TRACER,
              dur: travel,
            });
          }
        }
        const hits = e.hits ?? [];
        if (defId === 'thunderjug' && e.to) {
          fx.addBurst({ kind: 'explosion', at: at(e.to, 0.3), color: '#FF9A3C', dur: 1100 }, travel);
          setTimeout(() => playSound('explosion', vol(e.to)), travel);
        }
        hits.forEach((h, i) => {
          const d = travel + i * 40;
          const kindOfBot = botKindOf(r, h.botId);
          fx.addBurst({ kind: 'spark', at: at(h.pos, botCenter(kindOfBot)), color: defId === 'zapstaff' ? ZAP_COLOR : '#FFD36B', dur: 500 }, d);
          if (mine) {
            fx.addText({ at: at(h.pos, botCenter(kindOfBot) + 0.5), text: `${h.amount}`, color: h.killed ? '#FF5A5F' : '#FFFFFF' }, d);
          }
          setTimeout(() => {
            useFx.getState().flashBot(h.botId);
            if (i === 0) playSound('hit_bot', mine ? 0.9 : vol(h.pos) * 0.7);
            if (mine && i === 0) {
              playSound('hitmarker', 1, 0);
              useFx.getState().set({ hitAt: Date.now() });
            }
          }, d);
        });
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
          const big = kind === 'warden' || kind === 'bulwark';
          fx.addBurst({ kind: 'explosion', at: at(p, botCenter(kind)), color: big ? '#FF7A2F' : '#FFB524', dur: big ? 1400 : 1000 }, 120);
          fx.addBurst({ kind: 'debris', at: at(p, botCenter(kind)), color: '#59606E', dur: 1200 }, 120);
          setTimeout(() => playSound('bot_destroyed', vol(p)), 120);
        }
        if (mine) {
          setTimeout(() => {
            useFx.getState().set({ killAt: Date.now() });
            buzz('success');
          }, 120);
        }
        break;
      }
      case 'botShot': {
        const kind: TracerKind = e.botKind === 'gnat' ? 'arc' : e.botKind === 'bulwark' || e.botKind === 'warden' ? 'heavy' : 'laser';
        const sound: SoundName = kind === 'arc' ? 'bot_melee' : kind === 'heavy' ? 'bot_heavy_shot' : 'bot_shot';
        const atMe = e.playerId === myId;
        const meters = e.from && e.to ? dist(e.from, e.to) : 4;
        const travel = travelMs(kind, meters);
        playSound(sound, atMe ? 1 : vol(e.from) * 0.8, 0);
        if (e.from) {
          fx.addTracer({
            kind,
            from: at(e.from, botCenter(e.botKind)),
            to: atMe ? 'me' : at(e.to ?? e.from, PLAYER_CHEST),
            color: e.botKind === 'warden' ? BOSS_TRACER : BOT_TRACER,
            dur: travel,
          });
        }
        if (atMe) {
          lastBotShotAtMe.current = Date.now();
          const shieldOnly = (e.shieldHit ?? 0) >= (e.amount ?? 0) && (e.amount ?? 0) > 0;
          setTimeout(() => {
            hurtMe(e.amount ?? 5, e.from ?? null, shieldOnly);
            if (e.shieldBroke) playSound('shield_break');
            useFx.getState().addBurst({ kind: shieldOnly ? 'shield' : 'spark', at: 'me', color: shieldOnly ? '#3D8BFF' : '#FF3B3B', dur: 400 });
          }, travel);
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
          const me = r.players[myId];
          const stats = me ? weaponStats(me.loadout.weapon, me.loadout.attachments) : null;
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
          setTimeout(() => playSound(ri >= 3 ? 'loot_legendary' : ri >= 1 ? 'loot_rare' : 'loot_common'), 380);
          buzz('success');
        }
        break;
      }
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
        } else if (effect === 'blast' || effect === 'snare') {
          playSound('throw', v);
          const target = e.to ?? e.from ?? pos;
          const meters = e.from ? dist(e.from, target) : 4;
          const travel = travelMs('throw', meters);
          fx.addTracer({ kind: 'throw', from: mine ? 'muzzle' : at(e.from ?? pos, PLAYER_CHEST), to: at(target, 0.4), color: effect === 'blast' ? '#FF7A2F' : '#9BE36B', dur: travel });
          setTimeout(() => {
            playSound(effect === 'blast' ? 'explosion' : 'snare', vol(target));
            useFx.getState().addBurst({ kind: effect === 'blast' ? 'explosion' : 'snare', at: at(target, 0.4), color: effect === 'blast' ? '#FF7A2F' : '#9BE36B', dur: 1100 });
            for (const h of e.hits ?? []) useFx.getState().flashBot(h.botId);
            if (mine && e.hits?.length) useFx.getState().set({ hitAt: Date.now() });
          }, travel);
        } else if (effect === 'decoy') {
          playSound('decoy', v);
          fx.addBurst({ kind: 'decoy', at: at(e.from ?? pos, 0.3), color: '#FFE14D', dur: 900 });
        } else if (effect === 'smoke') {
          playSound('smoke', v);
          fx.addBurst({ kind: 'smoke', at: at(e.from ?? pos, 0.5), color: '#C9CED8', dur: 3000 });
        }
        break;
      }
      case 'zap':
        playSound('shot_zap', mine ? 1 : vol(e.from));
        if (e.from && e.to) fx.addTracer({ kind: 'arc', from: mine ? 'muzzle' : at(e.from, PLAYER_CHEST), to: at(e.to, PLAYER_CHEST), color: '#C58BFF', dur: 120 });
        break;
      case 'downed':
        playSound('downed', mine ? 1 : vol(e.to) * 0.8);
        if (mine) buzz('error');
        break;
      case 'reboot':
        if (mine) {
          playSound('reboot');
          buzz('success');
        }
        break;
      case 'extract':
        playSound('extract', mine ? 1 : 0.5);
        if (mine) buzz('success');
        break;
      case 'beacon':
        playSound('beacon');
        buzz('warning');
        break;
      case 'drop':
      case 'equip':
        if (mine) playSound('pickup');
        break;
      default:
        break;
    }
  }
}
