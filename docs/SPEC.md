# Larp Raiders — Game Spec (v0.1)

> Get off the couch, grab a phone, raid the backyard.

Larp Raiders is an outdoor, location-based AR extraction game. Players mark out a real play
area (a yard, a cul-de-sac, a park), the game scatters loot chests across it in augmented
reality, and teams race to loot, fight roaming robot scavengers, and extract with the goods
before the round ends.

Design goals:

1. **Get kids moving.** Every meaningful action requires walking to a real spot.
2. **Short, readable rounds.** 10–20 minute raids, big colorful rarity beams, no reading walls of text.
3. **Works anywhere.** Solo vs. bots with zero setup; multiplayer with one free backend.
4. **Kid-safe.** No accounts, no chat, no ads, no tracking. Location never leaves the room's players.

---

## 1. Platform & tech

| Concern | Choice | Why |
|---|---|---|
| App framework | Expo SDK 58 (React Native 0.88, TypeScript) | One codebase for iOS + Android, cloud builds via EAS (no Mac needed) |
| AR | ViroReact (`@reactvision/react-viro`) — ARKit / ARCore | Expo config plugin, works in EAS builds |
| Location | `expo-location` (GPS position + compass heading) | |
| Navigation | Expo Router | |
| Multiplayer | Supabase Realtime broadcast channels (host-authoritative) | Free tier, no database tables needed, only URL + anon key |
| Persistence | AsyncStorage (stash, profile) | Offline-first, nothing leaves the device |
| Builds | EAS Build → EAS Submit → TestFlight / Play internal testing | |

## 2. Core loop

```
 Stash (gear up) ─► Lobby (pick area, teams) ─► Raid (loot, fight, extract) ─► Debrief ─► Stash
                                                       │
                                                       └─ downed / no extract → lose backpack loot
```

1. **Gear up** in the Stash: equip a weapon, attachments, shield, and quick-slot items.
2. **Host** stands in the middle of the play area, picks a **radius** and round length, taps *Set Center Here*.
3. Other players **join** with the 4-letter room code. They must physically be inside the area (radius + 20 m) to join.
4. Everyone picks a **team** (Ember or Tide). The host starts the raid.
5. The **map** is generated: chests, bot spawns, team camps and the extraction beacon.
6. Players walk to chests (shown in AR and on the radar), tap to open, and loot goes into their **backpack**.
7. **Scrapbots** (AI opponents) roam the map, loot chests themselves, and attack nearby players.
8. In the last 3 minutes the **Lift Beacon** powers up. Stand near it for 10 seconds to **extract**.
9. Extracted backpack loot moves to the persistent Stash and scores points for the team.

## 3. Play area & map generation

The map is fully deterministic from `(seed, center, radius, playerCount, settings)` so every
device can verify it, and the host only broadcasts the seed plus state changes.

### 3.1 Map tier ("Threat Level")

| Radius | Map name | Base tier |
|---|---|---|
| ≤ 20 m | Backyard Skirmish | 1 |
| ≤ 40 m | Block Party | 2 |
| ≤ 70 m | Park Expedition | 3 |
| ≤ 110 m | Neighborhood Siege | 4 |
| ≤ 150 m (max) | Wasteland Run | 5 |

`threat = clamp(baseTier + floor((players - 1) / 2), 1, 5)` — more players, nastier map, better loot.

### 3.2 Zones

The circle is split into rings, which drive loot rarity:

| Zone | Ring | Loot bias |
|---|---|---|
| Core | 0–35% of radius | +2 rarity rolls, Armored Caches and the Relic Vault spawn here |
| Midlands | 35–70% | +1 |
| Outskirts | 70–100% | baseline; team camps and the Lift Beacon spawn here |

### 3.3 Spawns

- **Chests:** `clamp(6 + 3·players + radius/10, 8, 40)`, at least 6 m apart (GPS accuracy is ~3–5 m).
- **Team camps:** two points on the Outskirts ring, opposite each other. Downed players reboot here.
- **Lift Beacon:** random Outskirts point, revealed at T-3:00.
- **Scrapbots:** `threat + players` bots (max 12), spawned in the Midlands.

## 4. Chests

| Chest | Zone | Rolls | Rarity floor | Notes |
|---|---|---|---|---|
| Supply Crate | any | 2 | Common | most common |
| Tool Locker | Mid/Core | 2 | Common | attachment-heavy |
| Med Cooler | any | 2 | Common | healing and shields |
| Armored Cache | Core | 3 | Uncommon | weapon-heavy |
| Relic Vault | Core, threat ≥ 3, one per map | 4 | Rare | Locked: needs the Vault Key. Legendary chance |
| Scrap Pile | where a bot or player went down | their loot | — | temporary |

A chest opens when the player is within **6 m (GPS)** and taps it in AR (or on the radar).
Opened chests are gone for everyone. Bots can open chests too.

## 5. Loot & items

### 5.1 Rarity

| Rarity | Color | Base weight |
|---|---|---|
| Common | Gray `#9AA4AE` | 60 |
| Uncommon | Green `#4CC26A` | 25 |
| Rare | Blue `#3D8BFF` | 10 |
| Epic | Purple `#A35BFF` | 4 |
| Legendary | Gold `#FFB524` | 1 |

Each step of zone bias and threat tier shifts weight up the table (see `src/game/loot.ts`).

### 5.2 Categories

- **Weapons** — Mk I–IV. Stats: damage, range (m), fire rate, mag size, reload time.
  Each has attachment slots (muzzle, optic, mag, grip).
- **Attachments** — tier I–III; slot-specific stat modifiers.
- **Shields** — absorb damage before HP.
- **Med** — restore HP or shield.
- **Gadgets** — throwables and tricks (Pop Rocket, Decoy Duck, Zip Snare, Smoke Puff).
- **Valuables** — score points; used to upgrade weapons in the Stash.
- **Keys** — Relic Vaults are locked; every map hides one Vault Key in a random chest.

### 5.3 Weapons

| Weapon | Class | Base rarity | Dmg | Range | Rate | Mag | Slots |
|---|---|---|---|---|---|---|---|
| Teapot | Pistol | Common | 12 | 12 m | 2.0/s | 8 | mag |
| Hatpin | Precision pistol | Uncommon | 22 | 18 m | 1.0/s | 6 | optic, mag |
| Rumbler | SMG | Uncommon | 7 | 10 m | 5.0/s | 24 | muzzle, mag, grip |
| Stapler | Burst rifle | Rare | 10 | 16 m | 3.0/s | 18 | muzzle, optic, mag, grip |
| Squall | Assault rifle | Rare | 11 | 20 m | 4.0/s | 30 | muzzle, optic, mag, grip |
| Hammerhead | Shotgun | Rare | 40 | 7 m | 0.8/s | 5 | muzzle, mag, grip |
| Longwick | Marksman rifle | Epic | 45 | 35 m | 0.6/s | 5 | muzzle, optic, mag |
| Thunderjug | Launcher | Legendary | 70 (splash 4 m) | 22 m | 0.4/s | 2 | optic, grip |
| Zapstaff | Arc projector | Legendary | 9 (chains 2) | 14 m | 6.0/s | 40 | optic, grip |

Mk tier multiplies damage by `1 + 0.15·(mk-1)` and mag by `1 + 0.1·(mk-1)`.

### 5.4 Attachments (tier I / II / III)

| Attachment | Slot | Effect per tier |
|---|---|---|
| Hush Cap | muzzle | +8% range |
| Flare Brake | muzzle | +6% damage |
| Pinhole Sight | optic | +10% range |
| Hawk Glass | optic | +18% range, −5% fire rate |
| Fat Mag | mag | +25% mag size |
| Drum Mag | mag | +50% mag size, +10% reload time |
| Grippy Tape | grip | +6% fire rate |
| Steady Stock | grip | −12% reload time |

### 5.5 Shields, med, gadgets, valuables

| Item | Type | Rarity | Effect |
|---|---|---|---|
| Cardboard Plate | Shield | Common | 25 shield |
| Trash-Can Lid | Shield | Uncommon | 40 shield |
| Riot Lid | Shield | Rare | 60 shield |
| Aegis Weave | Shield | Epic | 80 shield |
| Halo Shell | Shield | Legendary | 100 shield |
| Juice Box | Med | Common | +15 HP |
| Bandage Roll | Med | Uncommon | +35 HP |
| Patch Kit | Med | Rare | +70 HP |
| Cell Charger | Med | Uncommon | +40 shield |
| Pop Rocket | Gadget | Uncommon | 45 dmg to bots within 5 m of you |
| Zip Snare | Gadget | Uncommon | Freezes nearest bot 8 s |
| Decoy Duck | Gadget | Rare | Bots chase the duck for 15 s |
| Smoke Puff | Gadget | Common | Bots lose track of you for 6 s |
| Rusty Gear | Valuable | Common | 10 pts |
| Copper Coil | Valuable | Uncommon | 25 pts |
| Glow Shard | Valuable | Rare | 60 pts |
| Ancient Battery | Valuable | Epic | 150 pts |
| Golden Spork | Valuable | Legendary | 400 pts |
| Star Core | Valuable | Legendary | 500 pts |
| Vault Key | Key | Rare | Opens a Relic Vault |

### 5.6 Loadout & inventory

- Equipped: 1 weapon (+ attachments), 1 shield, 4 quick slots.
- Backpack: 12 slots during a raid. **At risk**: lose half if downed, all if you fail to extract.
- Stash: unlimited, persistent. Equipped gear is never lost, to keep it kid-friendly.
- **In-raid backpack** (🎒 button on the HUD): use meds/gadgets, **equip** found weapons, shields
  and attachments (attachments that fit move to the new weapon), **drop** items as a scrap pile for
  a teammate, reload, and change options. Gear you brought from the stash is never at risk: if you
  swap it out it goes to "Your gear (safe)". Found gear you equip is banked when you extract.
- Upgrades: Mk II = 4 Rusty Gear + 1 Copper Coil; Mk III = 3 Copper Coil + 2 Glow Shard;
  Mk IV = 2 Glow Shard + 1 Ancient Battery.

## 6. Teams & players

- Two teams: **Ember** (orange) and **Tide** (teal). Solo play = you plus bots.
- 100 HP + shield. At 0 HP you are **downed**: half your backpack drops as a Scrap Pile, and you
  must walk back to your team camp to reboot (full HP, no shield).
- **Friendly-fire zaps (PvP, host toggle):** tap *Zap* to hit the nearest opponent within 8 m who is
  within 30° of where your phone points (uses the compass). Low damage, for laughs.

## 7. Scrapbots (AI opponents)

| Bot | HP | Speed | Behavior | Damage |
|---|---|---|---|---|
| Gnat | 30 | 1.4 m/s | Swarms players | 4/s within 3 m |
| Skitter | 45 | 1.2 m/s | Loot goblin: beelines for chests | 3/s within 3 m |
| Hopper | 60 | 1.0 m/s | Wanders, pounces when close | 8/s within 4 m |
| Bulwark | 140 | 0.6 m/s | Guards the Core | 10/s within 5 m |
| Warden | 300 | 0.7 m/s | Boss, threat ≥ 4, one per map | 14/s within 6 m |

State machine: `wander → seekChest → chase → attack`, with `stunned` / `decoyed` overrides.
Bots carry what they loot; defeating a bot drops a Scrap Pile with its haul.
Speeds are walking-pace on purpose: kids should be able to run away.
Bot difficulty (Chill / Normal / Spicy) scales HP and damage by 0.6 / 1.0 / 1.4.

## 8. Scoring

- Extracted valuables: listed points. Other extracted items: 5 / 10 / 20 / 40 / 80 by rarity.
- Bot takedown: 25 (Warden 200). PvP zap takedown: 50.
- Team score = sum of its members. MVP = top individual.

## 9. AR presentation

- `worldAlignment = GravityAndHeading` on iOS (−Z = true north). Android uses `Gravity` and
  a compass-derived yaw offset captured when tracking starts.
- **GPS ↔ AR anchoring:** at anchor time we store `(playerENU, cameraPos, yawOffset)`. Objects are
  placed at `cameraPos₀ + rotate(objectENU − playerENU₀)`. AR odometry handles short-range
  accuracy; when GPS and AR odometry disagree by more than 5 m (with good GPS) we re-anchor.
- Chests: a box with a lid, colored by rarity, with a vertical light beam visible from far away.
  Only chests within 45 m are drawn.
- Bots: chunky primitive robots (sphere body, eye, antenna), tap to shoot.
- HUD: crosshair, HP/shield bars, ammo, timer, team score, radar (top-right), Fire/Zap/Use buttons.
- **Radar mode** (no camera) is always available: same game, 2D top-down view. Used when AR is
  unsupported, in bright sun, or for testing.
- **Practice mode:** fake GPS with a D-pad, so you can test indoors or in a simulator.

### 9.1 Feedback: sound, effects, and feel

- **Sound** (expo-audio; clips synthesized by `scripts/gen-sfx.py`, plays even with the silent
  switch on): a gunshot per weapon class (suppressed with a Hush Cap), dry fire, reload, hit pings,
  hitmarker ticks, bot alert beeps (boss horn for the Warden), bot blasters, bot explosions, hurt,
  shield hit/break, heartbeat at low HP, chest creak + rarity chimes, gadgets, beacon horn,
  extraction fanfare, raid start/end. Other players and bots get quieter with distance.
- **Bots fire discrete shots** (wind up 0.5 s after spotting you, then one shot per interval), so
  every hit has a projectile, a sound, and a direction.
- **AR:** a 3D weapon model in the lower right (per weapon class, rarity-colored, toggle in
  Options) with recoil, muzzle flash, reload dip and idle sway; tracers for bullets, pellets,
  launcher grenades (arcing) and Zapstaff lightning chains; red/purple bot lasers and heavy plasma
  balls flying at you; spark bursts, white hit-flash and floating damage numbers on bots; explosion
  + debris on takedowns; "!" over a bot when it spots someone; bots turn to face you; loot
  fountains when chests open; heal sparkles, smoke clouds, snares and decoys.
- **Screen:** red rim vignette on damage (stronger for bigger hits) with a red arc pointing at the
  attacker, blue rim when your shield soaks a hit, pulsing rim + heartbeat under 30% HP, hit (✕)
  and kill (red ✕) markers, HUD shake, muzzle glow.
- **Controls:** hold FIRE for automatic fire at the weapon's rate; tap the ammo line to reload.
- Effects are driven by host events (`shot`, `botShot`, `botAlert`, `reload`, `takedown`…); your
  own shots play instantly on your phone and the host confirms hits.
- Options (backpack → Options): sound on/off + volume, vibration, show weapon in AR.

### 9.2 House Raid (future)

Scanning a house and placing caches on real furniture (dining-room floor, beside the dresser,
under the table) is specced in **[HOUSE-RAID-SPEC.md](HOUSE-RAID-SPEC.md)**.

## 10. Multiplayer protocol

Host-authoritative. The host's device owns `RaidState` and runs the bot simulation.

- Channel: `larp-raiders:<ROOMCODE>` (Supabase Realtime broadcast).
- Client → host: `intent` messages (`join`, `pickTeam`, `move`, `openChest`, `fire`, `zap`,
  `useItem`, `extract`).
- Host → clients: `snapshot` (full `RaidState`, ~2–6 KB) at 2 Hz plus immediately after events,
  and `lobby` while in the lobby.
- Solo mode uses an in-memory transport with the exact same code path.
- No personal data is sent: display name (first name or nickname), team, and coordinates
  that only the room's players receive. Nothing is stored server-side.

## 11. Safety & privacy

- No accounts, chat, ads, analytics, or third-party trackers. AR library telemetry is disabled.
- A "Play area check" screen reminds players about streets, water, and asking a grown-up.
- The maximum radius is 150 m. A warning appears when a chest would be placed while GPS accuracy is poor.
- Screen-dimming warning: "Look up from your phone when you're running!"

## 12. Milestones

| Milestone | Contents | Status |
|---|---|---|
| M1 — Core | Item catalog, loot tables, map generation, combat, bot AI, raid reducer, tests | ✅ v0.1 |
| M2 — Play | AR scene, radar, HUD, lobby, stash, practice mode, solo | ✅ v0.1 |
| M3 — Multiplayer | Supabase transport, join validation, snapshots | ✅ v0.1 (needs Supabase keys) |
| M4 — Ship | EAS config, TestFlight build | ✅ v0.1 |
| M5 — Polish | 3D models (glTF chests/bots), sounds, haptics tuning, interpolation, Android ARCore tuning | Next |
| M6 — More | Plane-detected ground placement, cloud anchors for shared AR, quests, seasonal loot | Later |
