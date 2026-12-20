/** Host: raid settings for the chosen mode/map, then set the center and open the lobby. */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../fx/sound';
import { BOSS_INTRO, MODE_INFO } from '../game/lore';
import { mapTierFor, threatFor } from '../game/map';
import {
  BossId,
  DEFAULT_SETTINGS,
  DURATION_OPTIONS,
  Difficulty,
  GameMode,
  MapKind,
  RADIUS_OPTIONS,
  RaidSettings,
  TEAM_INFO,
  Team,
} from '../game/types';
import { usePlayerLocation } from '../hooks/usePlayerLocation';
import { planForRaid } from '../house/pipeline';
import { useHouses } from '../house/store';
import { useProfile } from '../state/profile';
import { onlineAvailable, useSession } from '../state/session';
import {
  Badge,
  Body,
  Button,
  ChamferPanel,
  Chips,
  H2,
  ModeCard,
  Screen,
  ToggleRow,
  TopBar,
  alpha,
  bossUnlockLevel,
  useProfileView,
} from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

const MODES: GameMode[] = ['extraction', 'royale', 'bossHunt', 'defense', 'heist'];
const BOSSES: BossId[] = ['hollow_king', 'maw', 'dead_signal'];
const BOSS_ICON: Record<BossId, string> = { hollow_king: '👑', maw: '🪱', dead_signal: '📡' };

export default function Host() {
  const params = useLocalSearchParams<{ mode?: string; mapKind?: string; houseId?: string }>();
  const mode: GameMode = MODES.includes(params.mode as GameMode) ? (params.mode as GameMode) : 'extraction';
  const mapKind: MapKind = params.mapKind === 'house' ? 'house' : 'yard';
  const loc = usePlayerLocation();
  const house = useHouses((s) => (params.houseId ? s.houses.find((h) => h.id === params.houseId) : undefined));
  const isHouse = mapKind === 'house' && !!house;
  const profile = useProfile();
  const pv = useProfileView();
  const hostRaid = useSession((s) => s.hostRaid);
  const status = useSession((s) => s.status);
  const error = useSession((s) => s.error);
  const [settings, setSettings] = useState<RaidSettings>(() => ({
    ...DEFAULT_SETTINGS,
    mode,
    mapKind,
    // Last Signal is PvP by design (gentle damage); Boss Hunt starts on the first herald.
    pvp: mode === 'royale' ? true : DEFAULT_SETTINGS.pvp,
    ffa: mode === 'royale' ? false : undefined,
    bossId: mode === 'bossHunt' ? 'hollow_king' : undefined,
  }));
  const [online, setOnline] = useState(onlineAvailable());
  const tier = mapTierFor(settings.radius);
  const gpsOk = !!loc.latlon && (loc.accuracy ?? 99) <= 20;
  const info = MODE_INFO[mode];
  const set = (p: Partial<RaidSettings>) => setSettings((s) => ({ ...s, ...p }));

  // Indoors GPS is unreliable; a House Raid is positioned by the Home Base card, so any fix (or none) will do.
  const center = loc.latlon ?? (isHouse ? { lat: 0, lon: 0 } : null);

  const create = async () => {
    if (!center) return;
    // House Raid: plan chests/spawns from the saved scan. Player count isn't known yet, so plan for a small crew.
    const houseExtras = isHouse && house ? { layout: planForRaid(house, { players: 4 }), house } : {};
    // TODO(session): drop the cast once hostRaid's opts include { layout?, house? }.
    await (hostRaid as (o: Parameters<typeof hostRaid>[0] & Record<string, unknown>) => Promise<void>)({
      myId: profile.playerId,
      name: profile.name,
      team: profile.team,
      loadout: profile.buildLoadout(),
      center,
      settings,
      online,
      ...houseExtras,
    });
    if (useSession.getState().status === 'joined') router.replace('/lobby');
  };

  const gpsText = loc.practice
    ? '🧪 Practice mode: fake GPS'
    : loc.permission === 'denied'
      ? '❌ Location permission is off. Turn it on in Settings, or use Practice mode.'
      : !loc.latlon
        ? '🛰️ Finding GPS…'
        : `🛰️ GPS accuracy ±${Math.round(loc.accuracy ?? 0)} m ${gpsOk ? '✅' : '(walk outside for a better fix)'}`;
  const gpsColor = loc.practice || gpsOk ? T.good : loc.permission === 'denied' ? T.danger : T.amber;

  return (
    <Screen
      tint={info.color}
      footer={
        <>
          {error ? <Body style={{ color: T.danger, textAlign: 'center' }}>{error}</Body> : null}
          <Button
            label={status === 'connecting' ? 'Setting up…' : isHouse ? 'Open the lobby' : 'Set center here & open lobby'}
            icon="📍"
            onPress={create}
            disabled={!center || status === 'connecting'}
            pulse={!!center}
            sound="ui_open"
          />
        </>
      }
    >
      <TopBar title="Host a Raid" kicker={`${mapKind === 'house' ? 'House' : 'Yard'} · mission setup`} />
      <ModeCard mode={mode} selected compact />
      <Text style={styles.hint}>
        {mapKind === 'house' ? 'Stand at the Home Base card in your house.' : 'Stand in the middle of your play area.'}
      </Text>
      {mapKind === 'house' && (
        <ChamferPanel edge={house ? T.xp : T.danger} cut={10} padding={SPACE.md} style={{ marginTop: SPACE.sm }}>
          <Text style={styles.gps}>
            {house
              ? `🏠 ${house.name} · ${house.rooms.length} room${house.rooms.length === 1 ? '' : 's'} · ${Math.round(house.floorArea)} m²`
              : '⚠️ No saved house picked. Go back and scan or pick a house.'}
          </Text>
        </ChamferPanel>
      )}

      {mode === 'bossHunt' && (
        <>
          <H2 color={T.threat}>Herald target</H2>
          {BOSSES.map((b) => {
            const intro = BOSS_INTRO[b];
            const need = bossUnlockLevel(b);
            const locked = pv.level < need;
            const on = settings.bossId === b;
            return (
              <Pressable
                key={b}
                disabled={locked}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: locked }}
                onPress={() => {
                  if (!on) playSound('tap', 0.6, 60);
                  set({ bossId: b });
                }}
              >
                <ChamferPanel
                  fill={on ? alpha(intro.color, 0.16) : 'rgba(14,21,32,0.92)'}
                  edge={on ? intro.color : alpha(locked ? T.faint : intro.color, 0.45)}
                  edgeWidth={on ? 2 : 1}
                  glow={on}
                  cut={14}
                  style={{ marginVertical: 5, opacity: locked ? 0.55 : 1 }}
                >
                  <View style={styles.bossRow}>
                    <Text style={styles.bossIcon}>{locked ? '🔒' : BOSS_ICON[b]}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.bossName, { color: locked ? T.dim : intro.color }]}>{intro.name}</Text>
                      <Text style={styles.bossTitle}>{intro.title}</Text>
                      <Text style={styles.bossLine}>{locked ? `Signal too weak — reach level ${need}` : intro.line}</Text>
                    </View>
                    {locked ? <Badge label={`LV ${need}`} color={T.faint} /> : on ? <Badge label="TARGET" color={intro.color} solid /> : null}
                  </View>
                </ChamferPanel>
              </Pressable>
            );
          })}
        </>
      )}

      {!isHouse && (
        <>
          <H2>Play area radius</H2>
          <Chips options={RADIUS_OPTIONS} value={settings.radius} onChange={(radius) => set({ radius })} label={(r) => `${r} m`} />
          <Body dim style={{ marginTop: 6, fontSize: 15 }}>
            {tier.name} · Threat {threatFor(settings.radius, 1)}+ (goes up with more players)
          </Body>
        </>
      )}

      <H2>Round length</H2>
      <Chips options={DURATION_OPTIONS} value={settings.durationSec} onChange={(durationSec) => set({ durationSec })} label={(s) => `${s / 60} min`} />

      <H2>Bot difficulty</H2>
      <Chips
        options={['chill', 'normal', 'spicy'] as Difficulty[]}
        value={settings.difficulty}
        onChange={(difficulty) => set({ difficulty })}
        label={(d) => ({ chill: '😌 Chill', normal: '🙂 Normal', spicy: '🌶️ Spicy' })[d]}
      />

      {!settings.ffa && (
        <>
          <H2>Your crew</H2>
          <Chips
            options={['ember', 'tide'] as Team[]}
            value={profile.team}
            onChange={profile.setTeam}
            color={TEAM_INFO[profile.team].color}
            label={(t) => `${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label}`}
          />
        </>
      )}

      <H2>Rules</H2>
      {mode === 'royale' && (
        <ToggleRow
          icon="🎯"
          label="Free-for-all"
          sub="Everyone is their own crew. Last Tinkerer standing wins."
          value={!!settings.ffa}
          onChange={(ffa) => set({ ffa })}
          color={T.threat}
        />
      )}
      <ToggleRow
        icon="⚡"
        label="Friendly zaps (players vs players)"
        sub={mode === 'royale' ? 'Always on in Last Signal (gentle damage).' : 'Point your phone at someone on the other team and tap Zap.'}
        value={settings.pvp}
        onChange={(pvp) => set({ pvp })}
        disabled={mode === 'royale'}
      />
      <ToggleRow
        icon="📶"
        label="Let other phones join"
        sub={onlineAvailable() ? 'Others join with a 4-letter code.' : 'Multiplayer needs Supabase keys (see README). Solo works now.'}
        value={online}
        onChange={setOnline}
        disabled={!onlineAvailable()}
        color={T.edge}
      />

      {!isHouse && (
        <ChamferPanel edge={gpsColor} cut={10} padding={SPACE.md} style={{ marginTop: SPACE.md }}>
          <Text style={[styles.gps, { color: gpsColor === T.good ? T.text : gpsColor }]}>{gpsText}</Text>
        </ChamferPanel>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim, marginTop: SPACE.sm },
  bossRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  bossIcon: { fontSize: 34 },
  bossName: { fontFamily: FONT.displayBold, fontSize: 16, letterSpacing: 1 },
  bossTitle: { fontFamily: FONT.uiBold, fontSize: 14, color: T.dim, letterSpacing: 0.5 },
  bossLine: { fontFamily: FONT.uiMed, fontSize: 15, color: T.text, marginTop: 3, lineHeight: 19 },
  gps: { fontFamily: FONT.uiBold, fontSize: 16 },
});
