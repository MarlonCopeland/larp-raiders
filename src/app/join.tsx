import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { TEAM_INFO, Team } from '../game/types';
import { usePlayerLocation } from '../hooks/usePlayerLocation';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Body, Button, C, Card, Chips, H2, Screen, Title } from '../ui/kit';

export default function Join() {
  const loc = usePlayerLocation();
  const locRef = useRef(loc);
  locRef.current = loc;
  const profile = useProfile();
  const joinRaid = useSession((s) => s.joinRaid);
  const status = useSession((s) => s.status);
  const error = useSession((s) => s.error);
  const [code, setCode] = useState('');

  const join = async () => {
    await joinRaid({
      code,
      myId: profile.playerId,
      name: profile.name,
      team: profile.team,
      loadout: profile.buildLoadout(),
      myPos: () => locRef.current.latlon,
    });
    if (useSession.getState().status === 'joined') router.replace('/lobby');
  };

  return (
    <Screen>
      <Title sub="Ask the host for the room code. You need to be inside their play area.">Join a Raid</Title>
      <Card>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
          placeholder="ABCD"
          placeholderTextColor={C.dim}
          autoCapitalize="characters"
          autoCorrect={false}
          style={styles.code}
        />
      </Card>
      <H2>Your team</H2>
      <Chips
        options={['ember', 'tide'] as Team[]}
        value={profile.team}
        onChange={profile.setTeam}
        label={(t) => `${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label}`}
      />
      <Card style={{ marginTop: 16 }}>
        <Body dim>{loc.latlon ? `🛰️ GPS ±${Math.round(loc.accuracy ?? 0)} m` : '🛰️ Finding GPS…'}</Body>
      </Card>
      {error ? <Body style={{ color: C.danger }}>{error}</Body> : null}
      <Button
        label={status === 'connecting' ? 'Joining…' : 'Join'}
        onPress={join}
        disabled={code.length !== 4 || !loc.latlon || status === 'connecting'}
      />
      <Button label="Back" kind="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: { color: C.accent, fontSize: 48, fontWeight: '900', letterSpacing: 12, textAlign: 'center' },
});
