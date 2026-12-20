/**
 * House Raid presence: the player's position comes from the AR camera pose mapped
 * into the room frame (Home Base card), not GPS. Replaces useRaidPresence when
 * settings.mapKind === 'house'.
 *
 * Writes useLive { myEnu (room-frame meters), heading (0 = room +y), accuracy ≈ 0.2 m }
 * at ~3 Hz and sends `move` intents to the host like useRaidPresence does.
 */
import { useEffect, useRef } from 'react';
import { cam } from '../ar/camera';
import { arToRoom, roomHeadingDeg } from '../house/frame';
import { useRoomFrame } from '../house/store';
import { useLive } from '../state/live';
import { useSession } from '../state/session';

const SAMPLE_MS = 330;
const SEND_EVERY_MS = 350;
const HEARTBEAT_MS = 3000;
/** Card-relative AR tracking is good to roughly this many meters. */
export const HOUSE_ACCURACY = 0.2;

export type HousePresence = { aligned: boolean; lastSeen: number };

export function useHousePresence(enabled: boolean): HousePresence {
  const dispatch = useSession((s) => s.dispatch);
  const aligned = useRoomFrame((s) => s.frame != null);
  const lastSeen = useRoomFrame((s) => s.lastSeen);
  const last = useRef({ at: 0, x: NaN, y: NaN, h: NaN });

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      const frame = useRoomFrame.getState().frame;
      if (!frame || !cam.ready) return;
      const p = arToRoom(frame, cam.pos);
      const pos = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
      const heading = Math.round(roomHeadingDeg(frame, cam.fwd));
      // Only touch the store on a real change: every new myEnu object re-renders its subscribers.
      const live = useLive.getState();
      const prev = live.myEnu;
      if (
        !prev ||
        Math.abs(prev.x - pos.x) > 0.015 ||
        Math.abs(prev.y - pos.y) > 0.015 ||
        live.heading == null ||
        Math.abs(((heading - live.heading + 540) % 360) - 180) >= 1 ||
        live.accuracy !== HOUSE_ACCURACY
      ) {
        live.set({ myEnu: pos, heading, accuracy: HOUSE_ACCURACY });
      }
      const now = Date.now();
      const l = last.current;
      const moved = isNaN(l.x) || Math.hypot(pos.x - l.x, pos.y - l.y) > 0.15 || Math.abs(((heading - l.h + 540) % 360) - 180) > 5;
      if ((moved && now - l.at > SEND_EVERY_MS) || now - l.at > HEARTBEAT_MS) {
        last.current = { at: now, x: pos.x, y: pos.y, h: heading };
        dispatch({ type: 'move', pos, heading });
      }
    }, SAMPLE_MS);
    return () => clearInterval(id);
  }, [enabled, dispatch]);

  return { aligned, lastSeen };
}
