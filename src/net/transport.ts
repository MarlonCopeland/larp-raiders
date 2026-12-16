import type { Intent, RaidState } from '../game/types';

export type NetMessage =
  | { t: 'hello'; from: string }
  | { t: 'intent'; from: string; intent: Intent }
  | { t: 'snapshot'; state: RaidState }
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
