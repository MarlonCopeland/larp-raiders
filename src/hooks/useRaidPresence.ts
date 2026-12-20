import { useEffect, useRef } from 'react';
import { toLocal } from '../game/geo';
import { useLive } from '../state/live';
import { useSession } from '../state/session';
import { PlayerLocation, usePlayerLocation } from './usePlayerLocation';

const SEND_EVERY_MS = 700;

/**
 * Tracks the player's GPS map position and reports it to the host.
 * Returns the raw location for UI (GPS accuracy etc.).
 *
 * `enabled` = false (House Raids, where useHousePresence owns the position) keeps GPS
 * running for the UI but never writes useLive.myEnu or sends moves. Omitted → enabled
 * unless the current raid is a House Raid.
 */
export function useRaidPresence(enabled?: boolean): PlayerLocation {
  const loc = usePlayerLocation();
  const center = useSession((s) => s.raid?.center);
  const isHouse = useSession((s) => s.raid?.settings.mapKind === 'house');
  const dispatch = useSession((s) => s.dispatch);
  const on = enabled ?? !isHouse;
  const last = useRef({ at: 0, x: NaN, y: NaN, h: NaN });

  useEffect(() => {
    if (!on || !center || !loc.latlon) return;
    const enu = toLocal(center, loc.latlon);
    useLive.getState().set({ myEnu: enu, heading: loc.heading, accuracy: loc.accuracy });
    const now = Date.now();
    const l = last.current;
    const moved = Math.hypot(enu.x - l.x, enu.y - l.y) > 0.3 || Math.abs(loc.heading - l.h) > 5 || isNaN(l.x);
    if (moved && now - l.at > SEND_EVERY_MS) {
      last.current = { at: now, x: enu.x, y: enu.y, h: loc.heading };
      dispatch({ type: 'move', pos: enu, heading: loc.heading });
    }
  }, [on, center, loc.latlon, loc.heading, loc.accuracy, dispatch]);

  // Heartbeat so the host keeps an up-to-date position even when standing still.
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => {
      const { myEnu, heading } = useLive.getState();
      if (myEnu) dispatch({ type: 'move', pos: myEnu, heading });
    }, 3000);
    return () => clearInterval(id);
  }, [on, dispatch]);

  return loc;
}
