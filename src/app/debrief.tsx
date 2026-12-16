import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { raidResults, teamScores } from '../game/raid';
import { TEAM_INFO, Team } from '../game/types';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Body, Button, C, Card, H2, ItemTile, Screen, Title } from '../ui/kit';

export default function Debrief() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const banked = useSession((s) => s.banked);
  const markBanked = useSession((s) => s.markBanked);
  const leave = useSession((s) => s.leave);
  const bankResult = useProfile((s) => s.bankResult);

  const results = raid ? raidResults(raid) : [];
  const mine = results.find((r) => r.playerId === myId);

  useEffect(() => {
    if (mine && !banked) {
      bankResult(mine);
      markBanked();
    }
  }, [mine, banked, bankResult, markBanked]);

  if (!raid) {
    return (
      <Screen>
        <Title>Raid over</Title>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const scores = teamScores(raid);
  const winner: Team | null = scores.ember === scores.tide ? null : scores.ember > scores.tide ? 'ember' : 'tide';
  const multiTeam = new Set(results.map((r) => r.team)).size > 1;

  return (
    <Screen>
      <Title sub={raid.mapName}>{mine?.extracted ? '🚁 Extracted!' : '💥 Didn’t make it out'}</Title>

      {multiTeam && (
        <Card style={{ alignItems: 'center' }}>
          <Body style={{ fontSize: 22, fontWeight: '900', color: winner ? TEAM_INFO[winner].color : C.text }}>
            {winner ? `${TEAM_INFO[winner].emoji} ${TEAM_INFO[winner].label} wins!` : 'It’s a tie!'}
          </Body>
          <Body dim>
            Ember {scores.ember} · Tide {scores.tide}
          </Body>
        </Card>
      )}

      <H2>Raiders</H2>
      {results.map((r, i) => (
        <Card key={r.playerId} style={{ borderLeftWidth: 4, borderLeftColor: TEAM_INFO[r.team].color }}>
          <Body>
            {i === 0 ? '🏆 ' : ''}
            {r.name}
            {r.playerId === myId ? ' (you)' : ''} — {r.score} pts · {r.takedowns} bots · {r.extracted ? 'extracted' : 'lost backpack'}
          </Body>
        </Card>
      ))}

      <H2>{mine?.extracted ? 'Loot added to your stash' : 'Loot lost'}</H2>
      {mine && mine.banked.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {mine.banked.map((it) => (
            <ItemTile key={it.uid} item={it} />
          ))}
        </View>
      ) : (
        <Body dim>{mine?.extracted ? 'Empty backpack this time.' : 'Reach the Lift Beacon next time to keep your loot!'}</Body>
      )}

      <Button
        label="Back to base"
        style={{ marginTop: 24 }}
        onPress={() => {
          leave();
          router.replace('/');
        }}
      />
    </Screen>
  );
}
