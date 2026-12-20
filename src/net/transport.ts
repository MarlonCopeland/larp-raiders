import type { Intent, RaidState } from '../game/types';
import type { TradeAction, TradeSession } from '../game/trading';
import type { PackedHouse, packLayout } from '../house/pipeline';

export type PackedLayout = ReturnType<typeof packLayout>;

/**
 * Everything sent over a room channel. Broadcast reaches every other device on
 * the room code (not the sender).
 *
 *   hello     a client asks the host for the current state (host answers with snapshot + house)
 *   intent    a client action for the host simulation
 *   snapshot  the host's RaidState, WITHOUT the heavy house layout (see `house`)
 *   house     House Raid map + planned layout, packed (RLE grids). Sent on hello, join and start.
 *   trade     a Trade Post session (peer to peer; the higher `rev` wins). `action` is the
 *             action that produced it, so a peer that edited at the same time can replay theirs.
 *   tradeReq  "I opened a trade with you" (shows an invite on the partner's device)
 *   closed    the host ended the room
 */
export type NetMessage =
  | { t: 'hello'; from: string }
  | { t: 'intent'; from: string; intent: Intent }
  | { t: 'snapshot'; state: RaidState }
  | { t: 'house'; house?: PackedHouse; layout: PackedLayout }
  | { t: 'trade'; session: TradeSession; by: string; action?: TradeAction }
  | { t: 'tradeReq'; from: string; to: string; name: string }
  | { t: 'closed'; reason: string };

export interface Transport {
  readonly kind: 'local' | 'online';
  send(msg: NetMessage): void;
  onMessage(cb: (msg: NetMessage) => void): () => void;
  close(): void;
}

/** Solo play: nobody else is listening. */
export class LocalTransport implements Transport {
  readonly kind = 'local' as const;
  send() {}
  onMessage() {
    return () => {};
  }
  close() {}
}
