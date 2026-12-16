import { RealtimeChannel, SupabaseClient, createClient } from '@supabase/supabase-js';
import { NetMessage, Transport } from './transport';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const onlineAvailable = () => URL.length > 0 && KEY.length > 0;

let client: SupabaseClient | null = null;
function getClient(): SupabaseClient {
  if (!onlineAvailable()) throw new Error('Multiplayer is not set up (missing Supabase keys).');
  client ??= createClient(URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  return client;
}

/**
 * Supabase Realtime broadcast channel per room. Nothing is stored server-side:
 * messages are relayed to whoever is subscribed to `larp-raiders:<CODE>` right now.
 */
export class SupabaseTransport implements Transport {
  readonly kind = 'online' as const;
  private channel: RealtimeChannel;
  private listeners = new Set<(m: NetMessage) => void>();
  private queue: NetMessage[] = [];
  private ready = false;

  private constructor(code: string) {
    this.channel = getClient().channel(`larp-raiders:${code}`, { config: { broadcast: { self: false, ack: false } } });
    this.channel.on('broadcast', { event: 'msg' }, ({ payload }) => {
      this.listeners.forEach((cb) => cb(payload as NetMessage));
    });
  }

  static connect(code: string, timeoutMs = 8000): Promise<SupabaseTransport> {
    const t = new SupabaseTransport(code);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Could not reach the game server.')), timeoutMs);
      t.channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          t.ready = true;
          t.queue.splice(0).forEach((m) => t.send(m));
          resolve(t);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          reject(new Error('Could not join the room channel.'));
        }
      });
    });
  }

  send(msg: NetMessage) {
    if (!this.ready) {
      this.queue.push(msg);
      return;
    }
    void this.channel.send({ type: 'broadcast', event: 'msg', payload: msg });
  }

  onMessage(cb: (m: NetMessage) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  close() {
    this.listeners.clear();
    void this.channel.unsubscribe();
  }
}
