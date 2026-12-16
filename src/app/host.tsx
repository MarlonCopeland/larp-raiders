import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { mapTierFor, threatFor } from '../game/map';
import { DEFAULT_SETTINGS, DURATION_OPTIONS, Difficulty, RADIUS_OPTIONS, RaidSettings, TEAM_INFO, Team } from '../game/types';
import { usePlayerLocation } from '../hooks/usePlayerLocation';
import { useProfile } from '../state/profile';
import { onlineAvailable, useSession } from '../state/session';
import { Body, Button, C, Card, Chips, H2, Screen, Title } from '../ui/kit';

export default function Host() {
  const loc = usePlayerLocation();
  const profile = useProfile();
  const hostRaid = useSession((s) => s.hostRaid);
  const status = useSession((s) => s.status);
  const error = useSession((s) => s.error);
  const [settings, setSettings] = useState<RaidSettings>(DEFAULT_SETTINGS);
  const [online, setOnline] = useState(onlineAvailable());
  const tier = mapTierFor(settings.radius);
  const gpsOk = !!loc.latlon && (loc.accuracy ?? 99) <= 20;

  const create = async () => {
    if (!loc.latlon) return;
    await hostRaid({
      myId: profile.playerId,
      name: profile.name,
      team: profile.team,
      loadout: profile.buildLoadout(),
      center: loc.latlon,
      settings,
      online,
    });
    if (useSession.getState().status === 'joined') router.replace('/lobby');
  };

  return (
    <Screen>
      <Title sub="Stand in the middle of your play area.">Host a Raid</Title>

      <H2>Play area radius</H2>
      <Chips
        options={RADIUS_OPTIONS}
        value={settings.radius}
        onChange={(radius) => setSettings({ ...settings, radius })}
        label={(r) => `${r} m`}
      />
      <Body dim style={{ marginTop: 6 }}>
        {tier.name} · Threat {threatFor(settings.radius, 1)}+ (goes up with more players)
      </Body>

      <H2>Round length</H2>
      <Chips
        options={DURATION_OPTIONS}
        value={settings.durationSec}
        onChange={(durationSec) => setSettings({ ...settings, durationSec })}
        label={(s) => `${s / 60} min`}
      />

      <H2>Bot difficulty</H2>
      <Chips
        options={['chill', 'normal', 'spicy'] as Difficulty[]}
        value={settings.difficulty}
        onChange={(difficulty) => setSettings({ ...settings, difficulty })}
        label={(d) => ({ chill: '😌 Chill', normal: '🙂 Normal', spicy: '🌶️ Spicy' })[d]}
      />

      <H2>Your team</H2>
      <Chips
        options={['ember', 'tide'] as Team[]}
        value={profile.team}
        onChange={profile.setTeam}
        label={(t) => `${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label}`}
      />

      <Card style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}>
        <View style={{ flex: 1 }}>
          <Body>Friendly zaps (players vs players)</Body>
          <Body dim style={{ fontSize: 13 }}>Point your phone at someone on the other team and tap Zap.</Body>
        </View>
        <Switch value={settings.pvp} onValueChange={(pvp) => setSettings({ ...settings, pvp })} />
      </Card>
      <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Body>Let other phones join</Body>
          <Body dim style={{ fontSize: 13 }}>
            {onlineAvailable() ? 'Others join with a 4-letter code.' : 'Multiplayer needs Supabase keys (see README). Solo works now.'}
          </Body>
        </View>
        <Switch value={online} onValueChange={setOnline} disabled={!onlineAvailable()} />
      </Card>

      <Card>
        <Body>
          {loc.practice
            ? '🧪 Practice mode: fake GPS'
            : loc.permission === 'denied'
              ? '❌ Location permission is off. Turn it on in Settings, or use Practice mode.'
              : !loc.latlon
                ? '🛰️ Finding GPS…'
                : `🛰️ GPS accuracy ±${Math.round(loc.accuracy ?? 0)} m ${gpsOk ? '✅' : '(walk outside for a better fix)'}`}
        </Body>
      </Card>

      {error ? <Body style={{ color: C.danger }}>{error}</Body> : null}
      <Button
        label={status === 'connecting' ? 'Setting up…' : '📍 Set center here & open lobby'}
        onPress={create}
        disabled={!loc.latlon || status === 'connecting'}
      />
      <Button label="Back" kind="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
