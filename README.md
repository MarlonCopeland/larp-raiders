# 🏴 Larp Raiders

**An outdoor AR extraction game for families.** Mark out your yard (or park), and Larp Raiders
scatters glowing loot chests around it in augmented reality. Team up, walk to the chests, fight
off roaming Scrapbots, and reach the Lift Beacon to extract with your loot before time runs out.

Built to get kids off the couch and into the yard. 🌳

- 📍 **GPS play areas**: 15–150 m radius, centered wherever the host stands
- 📦 **Tiered loot**: 5 rarities, chest types, and zones that get better toward the center
- 🔫 **Weapons, attachments, shields, gadgets** with Mk I–IV upgrades
- 🤖 **AI opponents** that roam, chase, and steal loot from chests
- 👨‍👧 **Teams** (Ember vs Tide), up to 8 phones, everyone must be in the same area
- 📷 **AR or Radar** view, plus a **Practice mode** with fake GPS for indoor testing
- 🔊 **Sound & effects**: weapon sounds, bot alerts, hit markers, tracers, explosions, a 3D weapon
  model, damage vignette with attacker direction
- 🎒 **In-raid backpack**: use, equip, and drop what you find mid-raid
- 🔒 **Kid-safe**: no accounts, chat, ads, or analytics

See **[docs/SPEC.md](docs/SPEC.md)** for the full game design, and
**[docs/HOUSE-RAID-SPEC.md](docs/HOUSE-RAID-SPEC.md)** for the planned indoor mode that places caches
on real furniture.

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
