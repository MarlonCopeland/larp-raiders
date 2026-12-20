# DEAD SIGNAL v2: device test checklist

The game logic has unit tests (`npm test`). Everything below needs real phones: AR, GPS, sound,
networking. Test in this order. Each section notes what to look for and what usually goes wrong.

## 0. Setup
- [ ] Install the TestFlight build on an ARKit iPhone (XS or newer). For cross-platform testing,
      also install the Android build on an ARCore phone.
- [ ] Print **Home Base** at exactly **20 cm wide**: Play → House → Scan a house → "Print card",
      or use `assets/marker/home-base-print.png`.
- [ ] Optional multiplayer: Supabase keys set as EAS env vars (see README).

## 1. Menus (5 min)
- [ ] Fonts load (Orbitron headings, Rajdhani labels). If fonts are missing, the system font
      shows instead.
- [ ] Panels look chamfered, glows render, and the background grid and scanlines appear.
- [ ] Home: waveform animates, CHOIR-7 line types out, the level badge shows XP.
- [ ] Workshop → Skills: learn a skill, then respec. Workbench: craft a Smoke Puff (starter
      materials may be needed).
- [ ] Exchange: buy something cheap, sell something; Scrip changes and the `coin` sound plays.
- [ ] Codex: locked entries show "Signal too weak".

## 2. Solo Signal Run, yard (10 min)
- [ ] Sound plays with the ring/silent switch on.
- [ ] Chests are textured (wood with metal bands, glowing lid) and their beams are visible.
- [ ] Weapon model, tracers, muzzle flash, and the hit flash and numbers on bots.
- [ ] At threat 3 and above (larger radius): Burrowers emerge from the ground (crack telegraph,
      then they rise), and wall rifts appear near the edge.
- [ ] Power-ups spawn and get picked up within 1.5 m; the buff timer shows in the HUD.
- [ ] Place a Snap Trap from the trap button; a bot walking into it snaps.
- [ ] TINKER tab: craft a Snap Trap from backpack materials.
- [ ] Extract → debrief: the XP bar fills, a level-up burst plays, items are "transmitted".
- [ ] First two raids: CHOIR-7 tips appear (cache → fight → backpack → extract) and move on
      as each is done.
- [ ] First launch: the story transmission plays before Safety; Skip works; Codex → Replay.

## 3. Boss Hunt (level 5 needed, or use a test profile)
- [ ] After the scavenge timer, the name card shows, the boss rises, and the boss bar appears.
- [ ] Hollow King: shooting the glowing shoulder reactors shows WEAK POINT; the shield drops when
      a reactor breaks; the slam ring telegraph shows on the ground.
- [ ] Maw: a dust trail while it's burrowed; the target telegraph appears under a player; the
      mouth glows when open.
- [ ] Dead Signal: pylons emerge, the boss is IMMUNE until they're down, then the phase 3 ring
      closes.
- [ ] Dead Signal phase 2+: the beam telegraph sweeps across an arc; stepping out of the arc
      avoids the hit.
- [ ] Standing in Signal Static scrambles the radar.

## 4. Multiplayer (2+ phones, same yard)
- [ ] Host → room code → join. Both crews show in the lobby.
- [ ] **Holo-tags**: each player sees the other's name plate and light column roughly where they
      stand (GPS is ±3–10 m outdoors).
- [ ] **Trade Post** in the lobby:
  - [ ] Add an item.
  - [ ] Lock on both sides. Check that the item leaves the stash while locked (escrow).
  - [ ] Confirm on both. Each side gets the other's item.
  - [ ] Cancel case: the item returns.
  - [ ] One player confirms, then the other leaves the room: the trade cancels and the item returns.
  - [ ] Android back on the Trade Post goes back to the lobby; it does not leave the room.
  - [ ] Known limit: trades go phone-to-phone. If the connection drops in the half second while
        the second player confirms, one side can end up with a copy. The game never deletes items
        in that case.
- [ ] Last Signal (royale):
  - [ ] Storm wall visible, zone shrinks, purple storm damage tint.
  - [ ] Being downed gives a 30 s revive window; a teammate standing close revives.
  - [ ] Last crew standing wins.
- [ ] Hold the Line: waves, relay HP, team scrap buys a field turret.
- [ ] Signal Heist: pick up a core, score it at camp.

## 5. House Raid (iPhone + Android together)
- [ ] Host: Play → House → Scan:
  - [ ] Place the card on the floor and look at it until "Aligned ✓".
  - [ ] Walk each room slowly. The floor area meter rises, walls appear as blue quads, objects
        get labels.
- [ ] Review: rooms are detected, cache pins sit in sensible spots (tap a pin for its reason),
      and bathrooms are excluded.
- [ ] Review → **Caches** mode: tap the map to drop a cache, tap a pin to remove it. **No-go**
      mode: drag to draw a rectangle, tap it to remove it. Undo works, and the preview re-plans.
- [ ] Save the house, then Host (or use "Host a raid here").
- [ ] Each joining player: the house-align screen asks them to look at the card.
- [ ] In the raid, everyone sees caches in the **same physical spots**. A 10–20 cm error is
      expected. If it's off by meters, the card was moved or printed at the wrong size.
- [ ] Wallcrawlers come out of real walls; Burrowers come out of the floor.
- [ ] **Known gap:** furniture detection needs the YOLOE `.onnx` model bundled. Without it,
      scanning uses only planes, and caches go to corners and open floor.

## Things most likely to need tuning on device
1. The Viro Euler order for wall-plane orientation (`src/house/frame.ts`).
2. Particle and bloom intensity, and draw distances (performance on older phones).
3. Sound levels relative to each other (`TRIM` in `src/fx/sound.ts`).
4. Boss HP and damage for a family (`src/game/bosses.ts`), and storm damage
   (`ZONE_STAGES` in `src/game/modes.ts`).
5. Supabase snapshot size and rate with 6–8 players. Each snapshot is about 30 KB, sent every
   0.5 s.
