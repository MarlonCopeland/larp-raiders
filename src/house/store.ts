/**
 * House Raid state.
 *   useHouses     saved HouseMaps (AsyncStorage, this device only — "Forget this house" deletes)
 *   useRoomFrame  the live room frame from the Home Base card (not persisted: AR space resets per session)
 *   useHouseScan  raw observations collected while scanning (AR space; converted at Finish)
 *   useHouseDraft the map + plan being reviewed
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ExternalLayout } from '../game/layout';
import { RoomFrame, Sighting, Vec3, addSighting, frameFromSightings, markerYawDeg } from './frame';
import type { RawDetection, RawPlaneAnchor } from './observe';
import type { HouseMap, HouseRoom } from './types';

// ---------------------------------------------------------------------------
// Saved houses
// ---------------------------------------------------------------------------

type HousesState = {
  houses: HouseMap[];
  save(map: HouseMap): void;
  rename(id: string, name: string): void;
  setRooms(id: string, rooms: HouseRoom[]): void;
  remove(id: string): void;
  get(id: string): HouseMap | undefined;
};

export const MAX_SAVED_HOUSES = 8;

export const useHouses = create<HousesState>()(
  persist(
    (set, get) => ({
      houses: [],
      save: (map) => {
        const rest = get().houses.filter((h) => h.id !== map.id);
        set({ houses: [map, ...rest].slice(0, MAX_SAVED_HOUSES) });
      },
      rename: (id, name) => set({ houses: get().houses.map((h) => (h.id === id ? { ...h, name: name.slice(0, 32) } : h)) }),
      setRooms: (id, rooms) => set({ houses: get().houses.map((h) => (h.id === id ? { ...h, rooms } : h)) }),
      remove: (id) => set({ houses: get().houses.filter((h) => h.id !== id) }),
      get: (id) => get().houses.find((h) => h.id === id),
    }),
    {
      name: 'larp-raiders-houses',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (s) => ({ houses: s.houses }),
    },
  ),
);

// ---------------------------------------------------------------------------
// Live room frame
// ---------------------------------------------------------------------------

type RoomFrameState = {
  frame: RoomFrame | null;
  sightings: Sighting[];
  /** ms timestamp of the last card sighting (0 = never). */
  lastSeen: number;
  /** Feed a marker anchor pose (from ViroARImageMarker onAnchorFound/Updated). Returns false if rejected (tilted). */
  addPose(position: Vec3, rotation: Vec3, at?: number): boolean;
  reset(): void;
};

export const useRoomFrame = create<RoomFrameState>()((set, get) => ({
  frame: null,
  sightings: [],
  lastSeen: 0,
  addPose: (position, rotation, at = Date.now()) => {
    const yaw = markerYawDeg(rotation);
    if (yaw == null) return false;
    const sightings = addSighting(get().sightings, { position: [...position] as Vec3, yawDeg: yaw, at });
    set({ sightings, frame: frameFromSightings(sightings), lastSeen: at });
    return true;
  },
  reset: () => set({ frame: null, sightings: [], lastSeen: 0 }),
}));

/** Is the phone aligned to the card (frame known)? */
export const isAligned = () => useRoomFrame.getState().frame != null;

// ---------------------------------------------------------------------------
// Scan collection
// ---------------------------------------------------------------------------

export const MAX_DETECTIONS = 1500;

type ScanState = {
  planes: Record<string, RawPlaneAnchor>;
  detections: RawDetection[];
  /** Bumped (throttled) whenever planes/detections change, for UI subscriptions. */
  version: number;
  detectorOn: boolean;
  detectorError: string | null;
  upsertPlane(a: RawPlaneAnchor): void;
  removePlane(id: string): void;
  addDetections(d: RawDetection[]): void;
  setDetector(on: boolean, error?: string | null): void;
  reset(): void;
};

let bumpTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleBump() {
  if (bumpTimer) return;
  bumpTimer = setTimeout(() => {
    bumpTimer = null;
    useHouseScan.setState((s) => ({ version: s.version + 1 }));
  }, 400);
}

export const useHouseScan = create<ScanState>()((set, get) => ({
  planes: {},
  detections: [],
  version: 0,
  detectorOn: true,
  detectorError: null,
  upsertPlane: (a) => {
    // Mutate in place (high-frequency); UI re-renders on the throttled version bump.
    get().planes[a.anchorId] = a;
    scheduleBump();
  },
  removePlane: (id) => {
    delete get().planes[id];
    scheduleBump();
  },
  addDetections: (d) => {
    if (!d.length) return;
    const all = get().detections;
    all.push(...d);
    if (all.length > MAX_DETECTIONS) all.splice(0, all.length - MAX_DETECTIONS);
    scheduleBump();
  },
  setDetector: (on, error = null) => set({ detectorOn: on, detectorError: error }),
  reset: () => set({ planes: {}, detections: [], version: 0, detectorError: null }),
}));

/**
 * The scan scene registers its ViroARScene hit-test here so the detector (a sibling
 * RN view of the navigator) can raycast bbox centres on Android.
 */
type HitTester = (x: number, y: number) => Promise<Vec3 | null>;
let hitTester: HitTester | null = null;
export function setHitTester(fn: HitTester | null) {
  hitTester = fn;
}
export function hitTestScreen(x: number, y: number): Promise<Vec3 | null> {
  return hitTester ? hitTester(x, y) : Promise.resolve(null);
}

// ---------------------------------------------------------------------------
// Draft (scan → review)
// ---------------------------------------------------------------------------

type DraftState = {
  map: HouseMap | null;
  layout: ExternalLayout | null;
  seed: number;
  /** Saved house id this draft came from (null = fresh scan). */
  savedId: string | null;
  setDraft(p: Partial<Omit<DraftState, 'setDraft' | 'clear'>>): void;
  clear(): void;
};

export const useHouseDraft = create<DraftState>()((set) => ({
  map: null,
  layout: null,
  seed: 1,
  savedId: null,
  setDraft: (p) => set(p),
  clear: () => set({ map: null, layout: null, seed: 1, savedId: null }),
}));
