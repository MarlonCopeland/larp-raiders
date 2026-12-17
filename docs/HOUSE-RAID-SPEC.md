# House Raid — caches placed on real-world geometry (spec, not built yet)

**Goal:** scan the play space with the phone, understand it ("this is the dining room floor", "that's a dresser"), and place caches in believable spots: on the dining-room floor, beside the bedroom dresser, under the kitchen table, on the couch. Bots walk around the furniture instead of through it, and the virtual stuff hides behind real things.

This adds a second kind of map. Today's **Yard Raid** places everything from GPS and a radius. A **House Raid** places everything in a *room frame*: meters measured from a fixed point in the house. GPS only checks that everyone is at the same address.

---

## 1. Why the current approach can't do this

| Problem | Why |
| --- | --- |
| GPS indoors is wrong by 5–30 m and doesn't know which floor you're on | A chest "in the dining room" could land in the neighbor's yard. |
| Chests sit on a guessed ground plane (camera height − 1.2 m) | They float above beds and sink into tables. |
| The world has no geometry | Bots walk through walls; caches can't be "under" or "behind" anything. |
| Each phone has its own AR origin | Two players would see a cache in two different places unless they share a frame. |

---

## 2. Pipeline

```
 Scan ─▶ Understand ─▶ Plan caches ─▶ Save ─▶ (later) Relocalize ─▶ Share with players ─▶ Play
```

1. **Scan.** A parent walks the house with the phone for 1–3 minutes, with on-screen coaching ("slowly pan the room", "point at the floor").
2. **Understand.** Build a *HouseMap*: rooms, floor shapes, surfaces (floor, tables, seats, shelves), labeled objects (bed, dresser, sofa…), doors, and no-go zones.
3. **Plan.** A deterministic, seeded placement planner picks cache spots, bot spawns, team camps and the extraction point.
4. **Save.** Store the HouseMap on the device, so the scan happens once per house rather than every raid.
5. **Relocalize.** Later sessions put the saved map back in the right place in the live AR session.
6. **Share.** The host sends the HouseMap and the placements to the other players, and every phone aligns to the same room frame.
7. **Play.** Same game loop as today, but in room-frame meters instead of GPS meters.

---

## 3. Technology options

The phones the family is likely to use span three capability levels, so the design is layered. Better hardware gets better placement, and every phone can still play.

### A. Plane detection (every ARKit / ARCore phone) — baseline

- ARKit and ARCore find horizontal and vertical planes. ViroReact exposes them through `ViroARPlane` / `anchorDetectionTypes` (alignment `Horizontal`, `HorizontalUpward`, `Vertical`).
- ARKit also **classifies planes** as floor, wall, ceiling, table, seat, window or door. ViroReact passes a `classification` through on plane anchors. *Verify on device* which values the native iOS build reports; the web typings list Floor/Ceiling/Wall/Unknown.
- **Gives:** the floor height, table and seat tops, and walls. **Missing:** what the furniture is, and which room you're in.

### B. Object detection (every phone, on-device ML)

- ViroReact 3.5 ships `ViroObjectDetector`, which runs YOLOE models on the device. It has an open-vocabulary "text" mode where you list categories: `["bed", "dresser", "dining table", "chair", "couch", "desk", "bookshelf", "tv", "toilet", "bathtub", "stove", "refrigerator"]`.
- On iOS it returns `worldPosition` (a raycast from the center of the bounding box). On Android we raycast that center ourselves with `performARHitTestWithPoint`.
- Combining several observations from different angles gives a stable estimate of each object's center and footprint. Footprint = bounding-box rays intersected with the floor plane.
- **Gives:** "a dresser is here." **Cost:** the model download (tens of MB, cached after first use), plus heat and battery while scanning. Run it only during the scan.

### C. LiDAR depth and scene mesh (iPhone 12 Pro and later Pro models, iPad Pro)

- ViroReact's `worldMeshEnabled` builds a collision mesh from depth: LiDAR, monocular estimation, or ARCore's Depth API. `occlusionMode="depthBased"` makes real objects hide virtual ones, which is what makes "under the table" and "behind the couch" read correctly.
- ARKit's own scene reconstruction also classifies the mesh into floor, wall, ceiling, table, seat, window and door. ViroReact doesn't expose that classification today; getting it needs a small native module or a Viro patch.
- **Gives:** real collision geometry (bots can't pass through the couch, grenades bounce) and occlusion.

### D. Apple RoomPlan (LiDAR iPhones/iPads, iOS 16+) — best results

- One API call returns a parametric model of the room:
  - walls, doors, windows and openings;
  - objects as 3D boxes with a category: `bed`, `sofa`, `table`, `chair`, `storage` (dressers and cabinets), `refrigerator`, `stove`, `oven`, `sink`, `toilet`, `bathtub`, `fireplace`, `television`, `stairs`, `washerDryer`, `dishwasher`.
- iOS 17 adds multi-room capture and room labels: bedroom, bathroom, kitchen, living room, dining room.
- That is close to exactly the "dining room floor / next to the dresser" data this feature needs.
- **Needs a custom Expo native module (Swift).** ViroReact doesn't wrap RoomPlan, and RoomPlan runs its own AR session, so it can't run at the same time as Viro. The capture is a separate screen before the raid; section 5 covers how its coordinates are brought into the game session. *Verify:* iOS 17 lets RoomPlan run on a caller-supplied ARSession, which could make that hand-off easier.
- iOS + LiDAR only. Android has no equivalent; it falls back to A+B(+C with ARCore Depth).

### E. Manual placement (everyone) — always available

The parent taps spots in AR ("put a cache here"), or nudges or removes the auto-picked ones. It covers the cases where scanning fails, and lets a parent hide the Legendary cache somewhere special.

### Device tiers

| Tier | Hardware | Room understanding |
| --- | --- | --- |
| **Room+** | LiDAR iPhone/iPad, iOS 17+ | RoomPlan (D), plus mesh and occlusion (C) |
| **Standard** | Any ARKit/ARCore phone | Planes (A), plus object detection (B), plus monocular depth occlusion where supported |
| **Manual** | Anything | Parent places caches (E) |

---

## 4. The HouseMap (data model)

Everything is in **room-frame meters**: origin at the alignment point (section 5), +Y up, and the floor of the main level at y = 0. This is the same 2D-plus-height model the game logic already uses, so `raid.ts`, `bots.ts` and the loot tables carry over with few changes.

```ts
type HouseMap = {
  id: string;                 // per house, local only
  version: 1;
  createdAt: number;
  capture: 'roomplan' | 'standard' | 'manual';
  frame: { kind: 'marker'; markerId: string } | { kind: 'worldMap'; file: string };
  rooms: {
    id: string;
    kind: 'bedroom' | 'living' | 'dining' | 'kitchen' | 'bathroom' | 'hall' | 'office' | 'unknown';
    label: string;            // editable: "Max's room"
    floor: Vec2[];            // floor polygon (x, z)
    floorY: number;
    excluded: boolean;        // parent toggled "no raiding in here"
  }[];
  surfaces: { id: string; roomId: string; kind: 'floor' | 'table' | 'seat' | 'shelf' | 'bed'; outline: Vec2[]; y: number }[];
  objects: {
    id: string;
    roomId: string;
    kind: 'bed' | 'dresser' | 'sofa' | 'table' | 'chair' | 'desk' | 'tv' | 'stove' | 'fridge' | 'toilet' | 'tub' | 'stairs' | 'other';
    center: Vec3;
    size: Vec3;
    yaw: number;              // degrees
    confidence: number;
  }[];
  doors: { id: string; a: Vec2; b: Vec2; rooms: [string, string?] }[];
  noGo: { outline: Vec2[]; reason: 'stairs' | 'stove' | 'fireplace' | 'bathroom' | 'parent' }[];
  walkable: { cell: number; origin: Vec2; w: number; h: number; bits: string }; // occupancy grid, 0.25 m
};
```

How room labels are worked out:
- **Room+:** RoomPlan's section labels.
- **Standard:** inferred from the objects in the room:
  - bed → bedroom;
  - dining table plus several chairs → dining room;
  - stove or fridge → kitchen;
  - toilet or tub → bathroom;
  - sofa plus TV → living room.

Parents can rename any room or exclude it. **Bathrooms, and anything near the stove or fireplace, are excluded by default.**

---

## 5. Alignment: everyone must agree where "the dining room floor" is

| Option | Platforms | Pros | Cons |
| --- | --- | --- | --- |
| **Home Base marker** (recommended for v1) | iOS + Android | Works across platforms and offline; the frame is the same every time; simple | Needs a printed card (we ship a PDF) or a sticker on a known spot |
| ARKit `ARWorldMap` save/load | iOS only | No marker needed; relocalizes automatically | ViroReact doesn't expose world-map save/load, so it needs a patch or native module; can't be shared with Android |
| ReactVision cloud anchors / colocation | iOS + Android | No marker | Sends feature data to a third-party cloud: not great for a map of a family's home; needs an account and keys |

**v1:** a "Home Base" image marker. During the scan the parent places the card flat on the floor somewhere permanent; the house map's origin is the marker, and its axes give X and Z. Each player's phone looks at the card once when joining (`ViroARImageMarker`), which pins their session to the room frame. Re-align by looking at the card again if drift builds up (useful for big houses). **Later:** add ARWorldMap on iOS so returning to the same house skips the card.

---

## 6. Cache placement planner

A pure TypeScript module, deterministic from a seed and unit-tested like `map.ts`: `planHouseRaid(houseMap, settings, players, seed)`.

1. **Candidate spots**, each tagged with a *hiddenness* score from 0 to 1:
   - *next to* an object: floor points 0.3–0.6 m outside its footprint, along each side → "beside the dresser";
   - *under* a table, desk or bed: floor inside the footprint, only if the height clears 0.25 m → hidden; needs occlusion to read well;
   - *on* a surface: the top of a table, dresser or bed; small caches only, never above 1.2 m;
   - *corners*: concave corners of the floor polygon;
   - *behind* a sofa or chair: floor on the side facing away from the room's centroid or door.
2. **Filters**:
   - keep spots on walkable cells;
   - keep 0.8 m clear of door paths and room thresholds;
   - nothing in excluded rooms or no-go zones;
   - nothing on stairs;
   - for Standard captures, nothing that depends on low-confidence objects.
3. **Scoring**:
   - spread caches across rooms (round-robin over rooms weighted by floor area);
   - a minimum spacing of 1.5 m;
   - rarer caches go to more hidden spots (hiddenness ↔ loot rarity), which keeps the Yard Raid rule that the Core zone has the best loot;
   - the Relic Vault goes in the room farthest from the camps, and the Vault Key in a different room.
4. **Camps and extraction**: team camps in two different rooms, as far apart as possible; the Lift Beacon in a hallway or the largest open floor area.
5. **Map tier by size**: count of playable rooms instead of radius (1 room → T1 … 6+ rooms or two floors → T4). The threat formula stays the same.

Each placement keeps a human-readable reason, such as "beside the dresser in Max's room". Toasts and the radar can show it, and so can a "hint" gadget: "Psst… try under the dining table."

---

## 7. Bots indoors

- **Navigation:** A* over the 0.25 m occupancy grid (floor minus object footprints, with doors connecting rooms). This replaces straight-line `moveToward`. Steps stay on the host and stay pure (`stepBot(bot, world, dt, now, rng, nav)`).
- **Line of sight:** a raycast on the grid against tall objects and walls. Bots only "spot" you with line of sight, so hiding behind the couch is a real tactic.
- **Indoor tuning:** slower speeds, smaller aggro radius, no Warden in houses under three rooms, and "hover" bots (Gnats) can cross furniture.
- **Rendering:** with `occlusionMode="depthBased"`, bots disappear correctly behind real furniture. With the world mesh, Thunderjug grenades and Pop Rockets bounce off real surfaces (Viro physics on the mesh).

---

## 8. Multiplayer changes

- The host owns the HouseMap and sends it once in the lobby, as compressed JSON. It's a few KB: geometry and labels only, never images.
- Positions in `move` intents change from GPS ENU to room-frame (x, z, floorY), computed from the AR camera pose after marker alignment, so there is no GPS jitter indoors.
- Join rule: GPS within ~50 m of the house center (same address check), **and** the player has aligned to the marker.
- Everything else (intents, ticks, snapshots, events, effects) is unchanged.

---

## 9. Privacy and safety

- **Camera frames never leave the phone.** Scans, meshes and the HouseMap are stored on the device only, with a "Forget this house" button.
- What goes to other players is abstract (polygons, boxes, labels). It passes through the multiplayer relay (Supabase Realtime) only while sent, and is never stored by the game. A local-only mode (one phone, or the host's phone as a hot-seat) avoids the network entirely.
- Defaults are built for kids:
  - bathrooms, stairs, stove/oven and fireplace areas are excluded;
  - nothing is placed above 1.2 m or on stairs;
  - door paths stay clear;
  - indoor bots are slower;
  - the app shows a "walk, don't run indoors" reminder.
- The parent reviews placements before the first raid in a new house: a top-down map with pins, which can be dragged or deleted.

---

## 10. Build plan (when we're ready)

| Milestone | Scope | Rough effort |
| --- | --- | --- |
| **M1 Manual house mode** | Home Base marker alignment; parent taps cache spots; room-frame positions; reuse game loop | ~1 week |
| **M2 Standard auto-scan** | Guided scan; plane collection; `ViroObjectDetector` furniture; room inference; placement planner and tests; placement review screen | ~2 weeks |
| **M3 Occlusion and mesh** | `occlusionMode="depthBased"`, world mesh physics, indoor bot A*, line of sight | ~1–2 weeks |
| **M4 RoomPlan (iOS LiDAR)** | Expo native module wrapping RoomCaptureSession → HouseMap; align its frame to the marker | ~2–3 weeks |
| **M5 Persistence** | Save/load HouseMaps; ARWorldMap relocalization on iOS (Viro patch or module) | ~1–2 weeks |

### Open questions / risks
- Exactly what ViroReact 3.5 reports for plane `classification` on iOS and Android. Prototype first.
- RoomPlan → Viro session hand-off (two separate AR sessions). The marker sidesteps this, but test how accurate it is (target: under 10 cm).
- YOLOE accuracy on cluttered kids' rooms and in low light; model download size; heat during a three-minute scan.
- Multi-floor houses: a single floor per raid at first.
- App Review: indoor scanning is fine under the existing camera purpose string, but the string should mention "scan your room to hide treasure".
