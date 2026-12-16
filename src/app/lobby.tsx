import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { mapTierFor, threatFor } from '../game/map';
import { TEAM_INFO, Team } from '../game/types';
import { useRaidPresence } from '../hooks/useRaidPresence';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Body, Button, C, Card, H2, Screen, Title } from '../ui/kit';

export default function Lobby() {
  const raid = useSession((s) => s.raid);
  const role = useSession((s) => s.role);
  const myId = useSession((s) => s.myId);
  const online = useSession((s) => s.online);
  const error = useSession((s) => s.error);
  const dispatch = useSession((s) => s.dispatch);
  const start = useSession((s) => s.start);
  const leave = useSession((s) => s.leave);
  const setTeam = useProfile((s) => s.setTeam);
  useRaidPresence();

  useEffect(() => {
    if (raid?.phase === 'live') router.replace('/raid');
  }, [raid?.phase]);

  if (!raid) {
    return (
      <Screen>
        <Title>Lobby closed</Title>
        {error ? <Body>{error}</Body> : null}
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const players = Object.values(raid.players);
  const me = raid.players[myId];
  const pickTeam = (team: Team) => {
    setTeam(team);
    dispatch({ type: 'setTeam', team });
  };

  return (
    <Screen>
      <Title sub={`${mapTierFor(raid.settings.radius).name} · ${raid.settings.radius} m · Threat ${threatFor(raid.settings.radius, players.length)}`}>
        {online ? 'Lobby' : 'Solo Raid'}
      </Title>
      {online && (
        <Card style={{ alignItems: 'center' }}>
          <Body dim>Room code</Body>
          <Text style={styles.code}>{raid.code}</Text>
          <Body dim>Friends tap “Join a Raid” and enter this code.</Body>
        </Card>
      )}

      {(['ember', 'tide'] as Team[]).map((team) => (
        <View key={team}>
          <H2>
            {TEAM_INFO[team].emoji} {TEAM_INFO[team].label}
          </H2>
          {players
            .filter((p) => p.team === team)
            .map((p) => (
              <Card key={p.id} style={{ borderLeftWidth: 4, borderLeftColor: TEAM_INFO[team].color }}>
                <Body>
                  {p.name}
                  {p.id === raid.hostId ? ' 👑' : ''}
                  {p.id === myId ? ' (you)' : ''}
                </Body>
              </Card>
            ))}
          {me && me.team !== team && <Button small kind="secondary" label={`Switch to ${TEAM_INFO[team].label}`} onPress={() => pickTeam(team)} />}
        </View>
      ))}

      <H2>How to play</H2>
      <Body dim>
        Walk to glowing chests and tap them to loot. Shoot Scrapbots before they get you. When the Lift Beacon 🚁 lights up, stand
        next to it for 10 seconds to extract and keep your loot!
      </Body>

      {role === 'host' ? (
        <Button label="▶️ Start Raid" onPress={start} style={{ marginTop: 20 }} />
      ) : (
        <Body style={{ marginTop: 20, textAlign: 'center' }}>Waiting for the host to start…</Body>
      )}
      <Button
        label="Leave"
        kind="secondary"
        onPress={() => {
          leave();
          router.replace('/');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: { color: C.accent, fontSize: 56, fontWeight: '900', letterSpacing: 14, marginVertical: 6 },
});
