import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { LatLon, fromLocal, toLocal } from '../game/geo';
import { useProfile } from '../state/profile';

export type PlayerLocation = {
  latlon: LatLon | null;
  accuracy: number | null; // meters
  heading: number; // compass degrees
  permission: 'unknown' | 'granted' | 'denied';
  practice: boolean;
};

const FALLBACK_PRACTICE_ORIGIN: LatLon = { lat: 37.3349, lon: -122.009 };
const SMOOTHING = 0.5; // EMA factor for GPS jitter

/**
 * GPS + compass, smoothed. In practice mode, the position comes from the D-pad
 * (stored in the profile), starting from the last real fix if there is one.
 */
export function usePlayerLocation(): PlayerLocation {
  const practice = useProfile((s) => s.practiceMode);
  const practicePos = useProfile((s) => s.practicePos);
  const setPracticePos = useProfile((s) => s.setPracticePos);
  const [state, setState] = useState<PlayerLocation>({
    latlon: null,
    accuracy: null,
    heading: 0,
    permission: 'unknown',
    practice,
  });
  const smoothed = useRef<LatLon | null>(null);

  useEffect(() => {
    let posSub: Location.LocationSubscription | null = null;
    let headSub: Location.LocationSubscription | null = null;
    let cancelled = false;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setState((s) => ({ ...s, permission: 'denied' }));
        if (practice && !useProfile.getState().practicePos) setPracticePos(FALLBACK_PRACTICE_ORIGIN);
        return;
      }
      setState((s) => ({ ...s, permission: 'granted' }));
      headSub = await Location.watchHeadingAsync((h) => {
        const heading = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        setState((s) => (Math.abs(s.heading - heading) < 1 ? s : { ...s, heading }));
      });
      posSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0.5 },
        (loc) => {
          const raw = { lat: loc.coords.latitude, lon: loc.coords.longitude };
          const prev = smoothed.current;
          // Smooth small jitter; jump straight to big moves.
          if (prev && toLocalDist(prev, raw) < 8) {
            smoothed.current = {
              lat: prev.lat + (raw.lat - prev.lat) * SMOOTHING,
              lon: prev.lon + (raw.lon - prev.lon) * SMOOTHING,
            };
          } else smoothed.current = raw;
          if (practice && !useProfile.getState().practicePos) setPracticePos(raw);
          setState((s) => ({ ...s, latlon: smoothed.current, accuracy: loc.coords.accuracy ?? null }));
        },
      );
    })().catch(() => setState((s) => ({ ...s, permission: 'denied' })));

    return () => {
      cancelled = true;
      posSub?.remove();
      headSub?.remove();
    };
  }, [practice, setPracticePos]);

  if (practice) {
    return { ...state, practice: true, latlon: practicePos ?? state.latlon ?? FALLBACK_PRACTICE_ORIGIN, accuracy: 1 };
  }
  return { ...state, practice: false };
}

function toLocalDist(a: LatLon, b: LatLon) {
  const v = toLocal(a, b);
  return Math.hypot(v.x, v.y);
}

/** Move the practice position by meters east/north. */
export function nudgePractice(east: number, north: number) {
  const { practicePos, setPracticePos } = useProfile.getState();
  const from = practicePos ?? FALLBACK_PRACTICE_ORIGIN;
  setPracticePos(fromLocal(from, { x: east, y: north }));
}
