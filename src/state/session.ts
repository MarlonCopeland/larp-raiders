/**
 * The live game session. The host device owns the RaidState and runs the simulation;
 * clients send intents and mirror the host's snapshots. Solo play is just a host
 * with a LocalTransport.
 */
import { create } from 'zustand';
import { LatLon, toLocal } from '../game/geo';
import { applyIntent, createLobby, startRaid, tick } from '../game/raid';
import { makeRoomCode, randomSeed } from '../game/rng';
import { Intent, Loadout, RaidSettings, RaidState, Team } from '../game/types';
import { SupabaseTransport, onlineAvailable } from '../net/supabaseTransport';
import { LocalTransport, NetMessage, Transport } from '../net/transport';

const TICK_MS = 250;
const BROADCAST_EVERY = 2; // ticks

type Role = 'host' | 'client';

type SessionState = {
  role: Role | null;
  myId: string;
  raid: RaidState | null;
  online: boolean;
  status: 'idle' | 'connecting' | 'joined' | 'error';
  error: string | null;
  /** Local clock minus host clock, so timers line up on clients. */
  clockOffset: number;
  banked: boolean;
  hostRaid(opts: {
    myId: string;
    name: string;
    team: Team;
    loadout: Loadout;
    center: LatLon;
    settings: RaidSettings;
    online: boolean;
  }): Promise<void>;
  joinRaid(opts: { code: string; myId: string; name: string; team: Team; loadout: Loadout; myPos: () => LatLon | null }): Promise<void>;
  dispatch(intent: Intent): void;
  start(): void;
  markBanked(): void;
  leave(): void;
};

let transport: Transport | null = null;
let unsubscribe: (() => void) | null = null;
let loop: ReturnType<typeof setInterval> | null = null;

function stopNet() {
  if (loop) clearInterval(loop);
  loop = null;
  unsubscribe?.();
  unsubscribe = null;
  transport?.close();
  transport = null;
}

export { onlineAvailable };

export const useSession = create<SessionState>()((set, get) => {
  const broadcast = () => {
    const raid = get().raid;
    if (raid && transport) transport.send({ t: 'snapshot', state: raid });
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
      if (++n % BROADCAST_EVERY === 0) broadcast();
    }, TICK_MS);
  };

  return {
    role: null,
    myId: '',
    raid: null,
    online: false,
    status: 'idle',
    error: null,
    clockOffset: 0,
    banked: false,

    async hostRaid({ myId, name, team, loadout, center, settings, online }) {
      stopNet();
      set({ status: 'connecting', error: null, banked: false });
      const code = online ? makeRoomCode() : 'SOLO';
      try {
        transport = online ? await SupabaseTransport.connect(code) : new LocalTransport();
      } catch (e) {
        set({ status: 'error', error: (e as Error).message });
        return;
      }
      let raid = createLobby({ code, hostId: myId, seed: randomSeed(), center, settings, now: Date.now() });
      raid = applyIntent(raid, myId, { type: 'join', name, team, loadout, pos: { x: 0, y: 0 } }, Date.now());
      set({ role: 'host', myId, raid, online, status: 'joined', clockOffset: 0 });

      unsubscribe = transport.onMessage((msg: NetMessage) => {
        if (msg.t === 'hello') broadcast();
        if (msg.t === 'intent') {
          hostApply(msg.from, msg.intent);
          if (msg.intent.type === 'join' || msg.intent.type === 'setTeam' || msg.intent.type === 'leave') broadcast();
        }
      });
      startHostLoop();
    },

    async joinRaid({ code, myId, name, team, loadout, myPos }) {
      stopNet();
      set({ status: 'connecting', error: null, banked: false, role: 'client', myId, raid: null, online: true });
      try {
        transport = await SupabaseTransport.connect(code.toUpperCase());
      } catch (e) {
        set({ status: 'error', error: (e as Error).message });
        return;
      }
      const t = transport;
      let sentJoin = false;
      unsubscribe = t.onMessage((msg) => {
        if (msg.t === 'snapshot') {
          set({ raid: msg.state, clockOffset: Date.now() - msg.state.clock });
          if (!sentJoin) {
            const here = myPos();
            if (!here) return;
            sentJoin = true;
            t.send({ t: 'intent', from: myId, intent: { type: 'join', name, team, loadout, pos: toLocal(msg.state.center, here) } });
          } else if (msg.state.players[myId] && get().status !== 'joined') {
            set({ status: 'joined' });
          }
        }
        if (msg.t === 'closed') set({ status: 'error', error: msg.reason });
      });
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
      broadcast();
    },

    markBanked() {
      set({ banked: true });
    },

    leave() {
      const { role, myId } = get();
      if (role === 'host') transport?.send({ t: 'closed', reason: 'The host ended the raid.' });
      else if (role === 'client') transport?.send({ t: 'intent', from: myId, intent: { type: 'leave' } });
      stopNet();
      set({ role: null, raid: null, status: 'idle', error: null, clockOffset: 0 });
    },
  };
});
