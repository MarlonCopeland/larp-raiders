import { AppState } from 'react-native';
import { resetLive } from './live';
import { addItems } from '../game/inventory';
/**
 * The live game session. The host device owns the RaidState and runs the simulation;
 * clients send intents and mirror the host's snapshots. Solo play is just a host
 * with a LocalTransport.
 *
 * ─── API (for screens) ────────────────────────────────────────────────────────
 *
 * State (read with useSession((s) => s.x)):
 *   role: 'host' | 'client' | null      myId: string       online: boolean
 *   status: 'idle' | 'connecting' | 'joined' | 'error'      error: string | null
 *   raid: RaidState | null              mirrored state; for House Raids `raid.layout` is merged
 *                                       back in on clients (it is not in snapshots)
 *   house: HouseMap | null              House Raid map (host: what it passed; clients: from the
 *                                       `house` message). null for yard raids.
 *   clockOffset: number                 local clock − host clock (ms)
 *   trade: TradeSession | null          the open Trade Post session (null = none)
 *   tradeInvites: { from: string; name: string }[]   players who opened a trade with me
 *   tradeError: string | null           last rejected trade action (validation / protocol)
 *   tradeResult: { id: string; ok: boolean; error?: string } | null
 *                                       set once when a trade completes (stash already updated)
 *
 * Actions:
 *   hostRaid({ myId, name, team, loadout, center, settings, online, layout?, house? }): Promise<void>
 *       House Raid: pass layout = planForRaid(house, { seed, players }) and house = the HouseMap.
 *       mapKind becomes 'house' automatically when layout is given.
 *   joinRaid({ code, myId, name, team, loadout, myPos }): Promise<void>
 *       myPos(): LatLon (GPS) | Vec2 (room-frame meters) | null. Yard raids need a LatLon inside
 *       the play area. House raids join at the given Vec2 (or the card, 0,0); if a LatLon is
 *       given the player must be within 60 m of the host's GPS center.
 *   dispatch(intent)  start()  markBanked()  leave()
 *   openTrade(partnerId)          open (or accept, if they invited me) a trade with a player
 *                                 on the same room code. Works in the lobby and after the raid.
 *   tradeAction(action): { ok: true } | { ok: false; error: string }
 *                                 add/remove/setScrip/lock/unlock/confirm/cancel; validates my
 *                                 offer against my stash before add/setScrip/lock/confirm.
 *                                 When both confirm, each device applies the swap to its own
 *                                 profile exactly once (useProfile.applyTrade, which also counts
 *                                 the campaign 'trade' event — don't record it again).
 *   declineTrade(fromId)          dismiss an invite (cancels their pending session)
 *   closeTrade()                  cancel if still open, then clear `trade`
 */
import type { ItemStack } from '../game/items';
import { create } from 'zustand';
import { LatLon, Vec2, haversine, toLocal } from '../game/geo';
import type { ExternalLayout } from '../game/layout';
import { applyIntent, createLobby, startRaid, tick } from '../game/raid';
import { makeRoomCode, randomSeed, uid } from '../game/rng';
import { TradeAction, TradeSession, applyTradeAction, createTradeSession, otherParty, validateOffer } from '../game/trading';
import { Intent, Loadout, RaidSettings, RaidState, Team } from '../game/types';
import { packHouse, packLayout, unpackHouse, unpackLayout } from '../house/pipeline';
import type { HouseMap } from '../house/types';
import { SupabaseTransport, onlineAvailable } from '../net/supabaseTransport';
import { LocalTransport, NetMessage, Transport } from '../net/transport';
import { selectEquippedUids, selectLevel, useProfile } from './profile';

const TICK_MS = 250;
const BROADCAST_EVERY = 2; // ticks
/** House Raid: GPS (when available) must put you this close to the host to join. */
export const HOUSE_JOIN_RANGE_M = 60;
const HOUSE_RESEND_MS = 3000;

type Role = 'host' | 'client';
export type TradeInvite = { from: string; name: string };
export type TradeResult = { id: string; ok: boolean; error?: string };
type Result = { ok: true } | { ok: false; error: string };

export type HostRaidOpts = {
  myId: string;
  name: string;
  team: Team;
  loadout: Loadout;
  center: LatLon;
  settings: RaidSettings;
  online: boolean;
  /** House Raid: the planned layout (planForRaid). */
  layout?: ExternalLayout;
  /** House Raid: the scanned map (sent to clients for rendering). */
  house?: HouseMap;
};

type SessionState = {
  role: Role | null;
  myId: string;
  raid: RaidState | null;
  house: HouseMap | null;
  /** Quick-slot items I brought (they leave the stash once the raid goes live). */
  joinedQuick: ItemStack[];
  online: boolean;
  status: 'idle' | 'connecting' | 'joined' | 'error';
  error: string | null;
  /** Local clock minus host clock, so timers line up on clients. */
  clockOffset: number;
  banked: boolean;
  trade: TradeSession | null;
  tradeInvites: TradeInvite[];
  tradeError: string | null;
  tradeResult: TradeResult | null;
  hostRaid(opts: HostRaidOpts): Promise<void>;
  joinRaid(opts: { code: string; myId: string; name: string; team: Team; loadout: Loadout; myPos: () => LatLon | Vec2 | null }): Promise<void>;
  dispatch(intent: Intent): void;
  start(): void;
  markBanked(): void;
  leave(): void;
  openTrade(partnerId: string): void;
  tradeAction(action: TradeAction): Result;
  declineTrade(fromId: string): void;
  closeTrade(): void;
};

let transport: Transport | null = null;
let unsubscribe: (() => void) | null = null;
let loop: ReturnType<typeof setInterval> | null = null;
let myName = '';
/** House Raid wire message (host), packed once. */
let houseMsg: NetMessage | null = null;
/** Client: layout received from the host, merged into every snapshot. */
let clientLayout: ExternalLayout | null = null;
let lastHouseAsk = 0;
/** Client: when the last snapshot arrived (host watchdog). */
let lastSnapshotAt = 0;
const HOST_SILENCE_MS = 15_000;
const LOBBY_SILENCE_MS = 120_000;
// Coming back from the background: give the socket time to deliver a fresh snapshot.
AppState.addEventListener('change', (st) => {
  if (st === 'active') lastSnapshotAt = Date.now();
});
/** Trade sessions partners opened with me that I haven't accepted yet (by partner id). */
const pendingTrades = new Map<string, TradeSession>();
/** Trade ids already applied to my profile (never apply twice). */
const appliedTrades = new Set<string>();
/** The last trade action I applied, for replay when both sides edit at once. */
let lastMine: { id: string; rev: number; action: TradeAction } | null = null;

function stopNet() {
  resetLive();
  if (loop) clearInterval(loop);
  loop = null;
  unsubscribe?.();
  unsubscribe = null;
  transport?.close();
  transport = null;
  houseMsg = null;
  clientLayout = null;
  lastHouseAsk = 0;
  pendingTrades.clear();
  lastMine = null;
}

const isLatLon = (p: LatLon | Vec2): p is LatLon => 'lat' in p && 'lon' in p;

/** Snapshots leave the (heavy, static) house layout out; it travels once in a `house` message. */
const wire = (raid: RaidState): RaidState => (raid.layout ? { ...raid, layout: undefined } : raid);

const sameTrade = (a: TradeSession, b: TradeSession) =>
  JSON.stringify([a.offers, a.locked, a.confirmed, a.status]) === JSON.stringify([b.offers, b.locked, b.confirmed, b.status]);

export { onlineAvailable };

export const useSession = create<SessionState>()((set, get) => {
  // Snapshots only carry events since the last broadcast (plus a few older ones in case a
  // packet was dropped), instead of the whole recent history every 500 ms.
  let lastSentSeq = 0;
  const RESEND_EVENTS = 6;
  const broadcast = () => {
    const raid = get().raid;
    if (!raid || !transport) return;
    const w = wire(raid);
    const fresh = w.events.filter((e) => e.seq > lastSentSeq);
    const keep = Math.max(fresh.length, Math.min(RESEND_EVENTS, w.events.length));
    lastSentSeq = raid.eventSeq;
    transport.send({ t: 'snapshot', state: { ...w, events: w.events.slice(-keep) } });
  };
  const sendHouse = () => {
    if (houseMsg && transport) transport.send(houseMsg);
  };

  const hostApply = (from: string, intent: Intent) => {
    const raid = get().raid;
    if (!raid) return;
    const next = applyIntent(raid, from, intent, Date.now());
    if (next !== raid) set({ raid: next });
  };

  const startHostLoop = () => {
    let n = 0;
    loop = setInterval(() => {
      const raid = get().raid;
      if (!raid) return;
      const next = raid.phase === 'live' ? tick(raid, Date.now()) : raid;
      if (next !== raid) set({ raid: next });
      if (++n % BROADCAST_EVERY === 0) {
        broadcast();
        checkTradePartner();
      }
    }, TICK_MS);
  };

  /**
   * Client lost the host (it closed the room, or went silent). After the raid ended, keep the
   * final state so the debrief still works; otherwise drop the raid so screens show SIGNAL LOST.
   */
  const lostHost = (reason: string) => {
    const raid = get().raid;
    stopNet();
    // Keep an escrow I already confirmed (the partner may have completed the trade); it comes back on restart.
    const tr = get().trade;
    const esc = useProfile.getState().tradeEscrow;
    if (esc && tr && esc.id === tr.id && tr.status === 'open' && !tr.confirmed[get().myId]) useProfile.getState().releaseEscrow();
    set({ status: 'error', error: reason, raid: raid?.phase === 'ended' ? raid : null, online: false, trade: null, tradeInvites: [] });
  };

  /** The trade partner left the room: the trade can't finish, so cancel it here and return my offer. */
  const checkTradePartner = () => {
    const { trade, raid, myId } = get();
    if (!trade || trade.status !== 'open' || !raid) return;
    if (raid.players[otherParty(trade, myId)]) return;
    const cancelled: TradeSession = { ...trade, status: 'cancelled', cancelledBy: otherParty(trade, myId), rev: trade.rev + 1 };
    if (useProfile.getState().tradeEscrow?.id === trade.id) useProfile.getState().releaseEscrow();
    set({ trade: cancelled, tradeError: 'Your trade partner left the room.' });
  };

  // ---- Trade Post ----

  const sendTrade = (session: TradeSession, action?: TradeAction) => {
    transport?.send({ t: 'trade', session, by: get().myId, action });
  };

  /**
   * Keep my escrow in step with the session: hold my offer while I'm locked, give it back
   * when I'm unlocked or the trade is cancelled, and swap in their offer when it's done.
   * Because offered items leave the stash on Lock, neither side can duplicate them.
   */
  const syncEscrow = (s: TradeSession) => {
    const me = get().myId;
    const prof = useProfile.getState();
    const held = prof.tradeEscrow?.id === s.id;
    if (s.status === 'done') {
      if (appliedTrades.has(s.id)) return;
      appliedTrades.add(s.id);
      const res = held
        ? prof.settleEscrow(s.id, s.offers[otherParty(s, me)])
        : prof.applyTrade(s.offers[me], s.offers[otherParty(s, me)]);
      set({ tradeResult: res.ok ? { id: s.id, ok: true } : { id: s.id, ok: false, error: res.error } });
      return;
    }
    const lockedMine = s.status === 'open' && !!s.locked[me];
    if (lockedMine && !held && !prof.tradeEscrow) {
      const res = prof.escrowOffer(s.id, s.offers[me]);
      if (!res.ok) set({ tradeError: res.error });
    } else if (!lockedMine && held) {
      prof.releaseEscrow();
    }
  };
  const finishIfDone = syncEscrow;

  const adoptTrade = (s: TradeSession) => {
    const partner = otherParty(s, get().myId);
    set((st) => ({
      trade: s,
      tradeInvites: s.status === 'open' ? st.tradeInvites : st.tradeInvites.filter((i) => i.from !== partner),
    }));
    finishIfDone(s);
  };

  const onTradeMessage = (msg: NetMessage) => {
    const me = get().myId;
    if (msg.t === 'tradeReq') {
      if (msg.to !== me || msg.from === me) return;
      set((st) => ({ tradeInvites: [...st.tradeInvites.filter((i) => i.from !== msg.from), { from: msg.from, name: msg.name }] }));
      return;
    }
    if (msg.t !== 'trade') return;
    const remote = msg.session;
    if (remote.a !== me && remote.b !== me) return;
    const partner = otherParty(remote, me);
    const cur = get().trade;

    const esc = useProfile.getState().tradeEscrow;
    if (esc && esc.id === remote.id && remote.status !== 'open' && (!cur || cur.id !== remote.id)) {
      if (remote.status === 'done') syncEscrow(remote);
      else useProfile.getState().releaseEscrow();
      return;
    }
    if (!cur || cur.id !== remote.id) {
      // Both opened a trade with each other at once: keep the session with the smaller id.
      if (cur && cur.status === 'open' && otherParty(cur, me) === partner && remote.status === 'open' && remote.id < cur.id) {
        if (useProfile.getState().tradeEscrow?.id === cur.id) useProfile.getState().releaseEscrow();
        adoptTrade(remote);
        return;
      }
      if (remote.status === 'open') pendingTrades.set(partner, remote);
      else {
        pendingTrades.delete(partner);
        set((st) => ({ tradeInvites: st.tradeInvites.filter((i) => i.from !== partner) }));
      }
      return;
    }
    // A finished trade is final on both phones, whatever the rev order.
    if (remote.status === 'done' && cur.status !== 'done') {
      adoptTrade(remote);
      return;
    }
    if (cur.status === 'done') {
      if (remote.status !== 'done') sendTrade(cur);
      return;
    }
    if (cur.status === 'cancelled') return;
    if (remote.rev > cur.rev) {
      adoptTrade(remote);
      return;
    }
    if (remote.rev === cur.rev && !sameTrade(remote, cur)) {
      // Concurrent edits: player `a`'s version wins; `b` replays its own last action on top.
      if (me === cur.b) {
        const mine = lastMine && lastMine.id === cur.id && lastMine.rev === cur.rev ? lastMine : null;
        const replay = mine ? applyTradeAction(remote, me, mine.action) : null;
        if (mine && replay && !replay.error) {
          lastMine = { id: cur.id, rev: replay.session.rev, action: mine.action };
          adoptTrade(replay.session);
          sendTrade(replay.session, mine.action);
        } else adoptTrade(remote);
      }
    }
  };

  /** Subscribe to the room; role-specific handling plus the shared trade relay. */
  const listen = (t: Transport, handler: (msg: NetMessage) => void) => {
    unsubscribe = t.onMessage((msg) => {
      if (msg.t === 'trade' || msg.t === 'tradeReq') onTradeMessage(msg);
      else handler(msg);
    });
  };

  const freshTrade = { trade: null, tradeInvites: [], tradeError: null, tradeResult: null } as const;

  return {
    role: null,
    myId: '',
    raid: null,
    house: null,
    joinedQuick: [],
    online: false,
    status: 'idle',
    error: null,
    clockOffset: 0,
    banked: false,
    trade: null,
    tradeInvites: [],
    tradeError: null,
    tradeResult: null,

    async hostRaid({ myId, name, team, loadout, center, settings, online, layout, house }) {
      lastSentSeq = 0;
      set({ joinedQuick: loadout.quick.map((q) => ({ ...q })) });
      stopNet();
      myName = name;
      set({ status: 'connecting', error: null, banked: false, ...freshTrade, tradeInvites: [] });
      const code = online ? makeRoomCode() : 'SOLO';
      try {
        transport = online ? await SupabaseTransport.connect(code) : new LocalTransport();
      } catch (e) {
        set({ status: 'error', error: (e as Error).message });
        return;
      }
      const lobbySettings: RaidSettings = layout
        ? { ...settings, mapKind: 'house', radius: Math.max(5, Math.ceil(layout.radius)) }
        : settings;
      let raid = createLobby({ code, hostId: myId, seed: randomSeed(), center, settings: lobbySettings, now: Date.now(), layout });
      const level = selectLevel(useProfile.getState());
      raid = applyIntent(raid, myId, { type: 'join', name, team, loadout, pos: { x: 0, y: 0 }, level }, Date.now());
      houseMsg = layout ? { t: 'house', house: house ? packHouse(house) : undefined, layout: packLayout(layout) } : null;
      set({ role: 'host', myId, raid, house: layout ? house ?? null : null, online, status: 'joined', clockOffset: 0 });

      listen(transport, (msg) => {
        if (msg.t === 'hello') {
          broadcast();
          sendHouse();
        }
        if (msg.t === 'intent') {
          hostApply(msg.from, msg.intent);
          if (msg.intent.type === 'join' || msg.intent.type === 'setTeam' || msg.intent.type === 'leave') broadcast();
          if (msg.intent.type === 'join') sendHouse();
        }
      });
      startHostLoop();
    },

    async joinRaid({ code, myId, name, team, loadout, myPos }) {
      set({ joinedQuick: loadout.quick.map((q) => ({ ...q })) });
      stopNet();
      myName = name;
      set({ status: 'connecting', error: null, banked: false, role: 'client', myId, raid: null, house: null, online: true, ...freshTrade, tradeInvites: [] });
      try {
        transport = await SupabaseTransport.connect(code.toUpperCase());
      } catch (e) {
        set({ status: 'error', error: (e as Error).message });
        return;
      }
      const t = transport;
      let sentJoin = false;
      let rejected: string | null = null;
      listen(t, (msg) => {
        if (msg.t === 'house') {
          const layout = unpackLayout(msg.layout);
          clientLayout = layout;
          const raid = get().raid;
          set({ house: msg.house ? unpackHouse(msg.house) : get().house, raid: raid ? { ...raid, layout } : raid });
          return;
        }
        if (msg.t === 'snapshot') {
          lastSnapshotAt = Date.now();
          const state = clientLayout && !msg.state.layout ? { ...msg.state, layout: clientLayout } : msg.state;
          set({ raid: state, clockOffset: Date.now() - msg.state.clock });
          checkTradePartner();
          const isHouse = state.settings.mapKind === 'house';
          // Missed the house message? Ask again (the host answers hello with snapshot + house).
          if (isHouse && !clientLayout && Date.now() - lastHouseAsk > HOUSE_RESEND_MS) {
            lastHouseAsk = Date.now();
            t.send({ t: 'hello', from: myId });
          }
          if (!sentJoin) {
            const here = myPos();
            let pos: Vec2;
            if (isHouse) {
              const hostHadFix = state.center.lat !== 0 || state.center.lon !== 0;
              if (hostHadFix && here && isLatLon(here) && haversine(state.center, here) > HOUSE_JOIN_RANGE_M) {
                rejected = `You need to be at the host's house (within ${HOUSE_JOIN_RANGE_M} m).`;
                return;
              }
              pos = here && !isLatLon(here) ? here : { x: 0, y: 0 };
            } else {
              if (!here) return;
              pos = isLatLon(here) ? toLocal(state.center, here) : here;
            }
            rejected = null;
            sentJoin = true;
            const level = selectLevel(useProfile.getState());
            t.send({ t: 'intent', from: myId, intent: { type: 'join', name, team, loadout, pos, level } });
          } else if (state.players[myId] && get().status !== 'joined') {
            set({ status: 'joined' });
          }
        }
        if (msg.t === 'closed') lostHost(msg.reason);
      });
      // Watchdog: the host broadcasts every 500 ms, so a long silence means it's gone.
      lastSnapshotAt = Date.now();
      let lastTick = Date.now();
      loop = setInterval(() => {
        const nowT = Date.now();
        const paused = nowT - lastTick > 5000;
        lastTick = nowT;
        if (paused || AppState.currentState !== 'active') {
          lastSnapshotAt = nowT; // we were asleep, not the host
          return;
        }
        const st = get();
        if (!st.raid || st.status !== 'joined') return;
        // In the lobby the host may be sharing the code from another app (JS suspended), so wait longer.
        const limit = st.raid.phase === 'lobby' ? LOBBY_SILENCE_MS : HOST_SILENCE_MS;
        if (Date.now() - lastSnapshotAt > limit) lostHost('Lost the host’s signal.');
      }, 2000);
      t.send({ t: 'hello', from: myId });

      // Give the host a few seconds to answer and accept us.
      for (let waited = 0; waited < 8000 && get().status !== 'joined'; waited += 250) {
        await new Promise((r) => setTimeout(r, 250));
        // Re-announce once in case the first hello raced the host's subscription.
        if (waited === 2000 && !get().raid) t.send({ t: 'hello', from: myId });
      }
      const s = get();
      if (s.status === 'joined') return;
      if (!s.raid) set({ status: 'error', error: `No raid found with code ${code.toUpperCase()}.` });
      else if (s.raid.phase !== 'lobby') set({ status: 'error', error: 'That raid already started.' });
      else if (rejected) set({ status: 'error', error: rejected });
      else set({ status: 'error', error: 'Could not join. Are you inside the play area?' });
      stopNet();
    },

    dispatch(intent) {
      const { role, myId } = get();
      if (role === 'host') hostApply(myId, intent);
      else if (role === 'client') transport?.send({ t: 'intent', from: myId, intent });
    },

    start() {
      const { role, raid } = get();
      if (role !== 'host' || !raid || raid.phase !== 'lobby') return;
      set({ raid: startRaid(raid, Date.now()) });
      sendHouse();
      broadcast();
    },

    markBanked() {
      set({ banked: true });
    },

    leave() {
      const { role, myId, trade } = get();
      if (trade && trade.status === 'open') get().closeTrade();
      if (role === 'host') transport?.send({ t: 'closed', reason: 'The host ended the raid.' });
      else if (role === 'client') transport?.send({ t: 'intent', from: myId, intent: { type: 'leave' } });
      stopNet();
      set({ role: null, raid: null, house: null, status: 'idle', error: null, clockOffset: 0, ...freshTrade, tradeInvites: [] });
    },

    openTrade(partnerId) {
      const { myId, trade } = get();
      if (!transport || !partnerId || partnerId === myId) return;
      if (trade && trade.status === 'open') {
        if (otherParty(trade, myId) === partnerId) return; // already trading with them
        get().closeTrade();
      }
      const pending = pendingTrades.get(partnerId);
      pendingTrades.delete(partnerId);
      const session = pending && pending.status === 'open' ? pending : createTradeSession(uid('tr'), myId, partnerId);
      if (session !== pending) transport.send({ t: 'tradeReq', from: myId, to: partnerId, name: myName || 'Tinkerer' });
      lastMine = null;
      set((st) => ({
        trade: session,
        tradeError: null,
        tradeResult: null,
        tradeInvites: st.tradeInvites.filter((i) => i.from !== partnerId),
      }));
      sendTrade(session);
    },

    tradeAction(action) {
      const { trade, myId } = get();
      const fail = (error: string): Result => {
        set({ tradeError: error });
        return { ok: false, error };
      };
      if (!trade) return fail('No trade is open.');
      // Items held in escrow still count as mine while re-checking an edit.
      const held = useProfile.getState().tradeEscrow;
      const heldHere = held?.id === trade.id ? held.offer : null;
      const prof0 = useProfile.getState();
      const prof = heldHere
        ? { ...prof0, stash: addItems(prof0.stash, heldHere.items).list, scrip: prof0.scrip + heldHere.scrip }
        : prof0;
      const equipped = selectEquippedUids(prof);
      const mine = trade.offers[myId];
      if (!mine) return fail('Not part of this trade.');
      let check: string | null = null;
      if (action.type === 'add') {
        const items = [...mine.items.filter((x) => x.uid !== action.item.uid), action.item];
        check = validateOffer(prof.stash, prof.scrip, { ...mine, items }, equipped);
      } else if (action.type === 'setScrip') {
        check = validateOffer(prof.stash, prof.scrip, { ...mine, scrip: action.scrip }, equipped);
      } else if (action.type === 'lock' && held && !heldHere) {
        check = 'Your last trade is still settling. Reopen the app if this doesn’t clear.';
      } else if (action.type === 'lock' && !heldHere) {
        check = validateOffer(prof.stash, prof.scrip, mine, equipped);
      } else if (action.type === 'confirm' && !heldHere) {
        check = 'Lock your offer first.';
      }
      if (check) return fail(check);
      const out = applyTradeAction(trade, myId, action);
      if (out.error) return fail(out.error);
      // The edit is valid: give back what was held (syncEscrow re-holds it on the next lock).
      if (heldHere && action.type !== 'confirm' && action.type !== 'lock') useProfile.getState().releaseEscrow();
      lastMine = { id: out.session.id, rev: out.session.rev, action };
      set({ tradeError: null });
      adoptTrade(out.session);
      sendTrade(out.session, action);
      return { ok: true };
    },

    declineTrade(fromId) {
      const pending = pendingTrades.get(fromId);
      pendingTrades.delete(fromId);
      if (pending && pending.status === 'open') {
        const out = applyTradeAction(pending, get().myId, { type: 'cancel' });
        if (!out.error) sendTrade(out.session, { type: 'cancel' });
      }
      set((st) => ({ tradeInvites: st.tradeInvites.filter((i) => i.from !== fromId) }));
    },

    closeTrade() {
      const { trade, myId } = get();
      if (trade && trade.status === 'open') {
        const out = applyTradeAction(trade, myId, { type: 'cancel' });
        if (!out.error) sendTrade(out.session, { type: 'cancel' });
      }
      // After I confirm, the partner may already have completed the trade, so keep holding my offer
      // (it is returned on the next app start if the trade never finishes).
      if (trade && trade.status !== 'done' && !trade.confirmed[myId] && useProfile.getState().tradeEscrow?.id === trade.id) useProfile.getState().releaseEscrow();
      lastMine = null;
      set({ trade: null, tradeError: null });
    },
  };
});
