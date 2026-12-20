# 🏴 Larp Raiders: DEAD SIGNAL

> *The lack of human connection became a problem for man and machine alike…* The silence
> broadcast a **Dead Signal**, and the World Eaters heard it. The **Tinkerers** have answered the
> call: they build, scavenge and play together to forge a **New Signal**.

**An AR extraction game for families, played in your yard or your house.** Team up, walk to
glowing caches, fight robots and alien invaders that burst out of the ground and walls, set traps,
take down giant bosses, and extract with your loot.

Built to get kids off the couch and moving. 🌳

- 📍 **Yard Raids** (GPS, 15–150 m) and 🏠 **House Raids**: scan a home and caches land on real
  floors, in corners and along walls (furniture detection needs an optional on-device model). iPhone and Android play together using a printed Home Base card.
- 🎮 **5 modes**: Signal Run (extraction), **Last Signal** (battle royale with a shrinking Ion
  Storm), Boss Hunt, Hold the Line (defense waves), Signal Heist (capture)
- 👑 **3 bosses**: The Hollow King, Maw of the Deep, The Dead Signal, each with phases, weak
  points and telegraphed attacks
- 👾 **World Eater vanguard**: Burrowers (from the ground), Wallcrawlers (from walls), Spore Pods,
  Leech Drones, Shades; plus hazards (Signal Static, Rifts, Sinkholes) and power-ups
- 🧠 **Progression**: Signal Strength levels 1–30, a 15-skill tree (Engineer · Raider · Scout),
  a 5-chapter campaign
- 🛠️ **Workshop**: craft gadgets, traps (Snap Trap, Shock Mat, Tar Pit, Boom Barrel, Sentry
  Turret, Signal Lure), meds and attachments; upgrade weapons Mk I–IV
- 💱 **The Exchange** (shop with daily deals; in-game Scrip only, never real money) and the
  **Trade Post** for swapping items with your crew
- 📷 **AR**: player holo-tags, emergence effects, boss models, a 3D weapon, tracers, particles,
  textured materials; plus a Radar view and Practice mode
- 🔒 **Kid-safe**: no accounts, chat, ads, purchases, or analytics; scans stay on the phone

See **[docs/SPEC-V2.md](docs/SPEC-V2.md)** for the v2 design (story, systems, modes, bosses),
**[docs/SPEC.md](docs/SPEC.md)** for the v1 base game, and
**[docs/HOUSE-RAID-SPEC.md](docs/HOUSE-RAID-SPEC.md)** for the original indoor-mode research.
Before a device test, use **[docs/TESTING-V2.md](docs/TESTING-V2.md)**.

## Tech

Expo SDK 58 · React Native 0.88 · TypeScript · Expo Router · ViroReact (ARKit/ARCore) ·
expo-location · Zustand · Supabase Realtime (optional multiplayer) · EAS Build/Submit

```
src/
  app/        screens (Expo Router): home, host, join, lobby, raid, debrief, stash, safety
  ar/         AR scene, GPS↔AR anchoring, weapon model, projectiles/particles
  fx/         sound, effect events → sounds/visuals, local fire prediction
  game/       pure game logic: items, loot, map gen, combat, bots, raid simulation (unit tested)
  hooks/      location + presence
  net/        transports: local (solo) and Supabase broadcast (multiplayer)
  state/      profile (persisted stash/loadout) and live session stores
  ui/         UI kit, radar, combat overlay, in-raid backpack
scripts/      gen-sfx.py (synthesizes assets/sfx/*.wav), gen-fx-images.py (HUD/particle textures)
```

## Run it

AR needs native code, so use a **development build** (Expo Go won't work).

```bash
npm install
npm test               # game logic tests
npm run typecheck
npx eas-cli build --profile development --platform ios   # install on your phone, then:
npx expo start --dev-client
```

## Multiplayer setup (optional)

Solo raids work with no setup. To let several phones play together:

1. Create a free project at [supabase.com](https://supabase.com) (no tables needed — the game only uses Realtime broadcast).
2. Copy `.env.example` to `.env.local` and fill in the Project URL and anon key.
3. For cloud builds, add the same two variables in EAS:
   ```bash
   npx eas-cli env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://xxxx.supabase.co --environment production --visibility plaintext
   npx eas-cli env:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --environment production --visibility plaintext
   ```

## Ship to TestFlight

```bash
npx eas-cli build --platform ios --profile production    # first run asks for your Apple ID to set up signing
npx eas-cli submit --platform ios --latest                # uploads to App Store Connect → TestFlight
```

Android internal testing: `npx eas-cli build -p android --profile production` then `npx eas-cli submit -p android --latest`.

## License

MIT. All item, enemy, and place names are original to this project.
