import { router, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Share, StyleSheet, Text, View } from 'react-native';
import { BOSS_INTRO, MODE_INFO, STORY_LINES } from '../game/lore';
import { mapTierFor, threatFor } from '../game/map';
import { TEAM_INFO, Team } from '../game/types';
import { useRaidPresence } from '../hooks/useRaidPresence';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Badge, Body, Button, ChamferPanel, H2, ModeCard, NarratorLine, Screen, TopBar, alpha } from '../ui/kit';
import { CrewBanner, TitleLine, useMyFlair } from '../ui/hud/Flair';
import { FONT, SPACE, T } from '../ui/theme';

const HOW_TO: Record<string, string> = {
  extraction:
    'Walk to glowing chests and tap them to loot. Shoot Scrapbots before they get you. When the Lift Beacon 🚁 lights up, stand next to it for 10 seconds to extract and keep your loot!',
  royale: 'The Ion Storm shrinks in stages — stay inside the ring! Zap other crews, revive your friends, and be the last crew standing.',
  bossHunt: 'Scavenge for 5 minutes, then the herald arrives. Hit its weak points when they glow and stick together!',
  defense: 'Protect the Choir Relay in the middle. Set traps between waves — 5 waves, then a boss.',
  heist: 'Grab Signal Cores from the center and carry them to your camp. Getting downed drops the core!',
};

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
  // Trade invites from the session's trade relay.
  const invites = useSession((s) => s.tradeInvites.length);
  // GPS presence for yard raids only (auto-off for House Raids, where the AR room frame is used).
  useRaidPresence();
  // My campaign cosmetics (other players' unlocks aren't synced, so only mine show).
  const flair = useMyFlair();

  useEffect(() => {
    if (raid?.phase === 'live') router.replace('/raid');
    else if (raid?.phase === 'ended') router.replace('/debrief');
  }, [raid?.phase]);
  const navigation = useNavigation();
  // Android back leaves properly (closes the room / tells the host) instead of just popping the screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Another screen (e.g. Trade Post) is on top: let the navigator pop it.
      if (!navigation.isFocused()) return false;
      useSession.getState().leave();
      router.replace('/');
      return true;
    });
    return () => sub.remove();
  }, []);

  if (!raid) {
    return (
      <Screen>
        <TopBar title="Lobby closed" back={false} />
        <NarratorLine line={error ?? 'The signal dropped. Head back to base.'} color={T.threat} />
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const players = Object.values(raid.players);
  const me = raid.players[myId];
  const mode = raid.settings.mode ?? 'extraction';
  const ffa = !!raid.settings.ffa;
  const pickTeam = (team: Team) => {
    setTeam(team);
    dispatch({ type: 'setTeam', team });
  };
  const doLeave = () => {
    leave();
    router.replace('/');
  };

  const playerCard = (p: (typeof players)[number], color: string) => (
    <ChamferPanel key={p.id} edge={alpha(color, 0.7)} fill={alpha(color, 0.08)} cut={10} padding={SPACE.md} style={{ marginVertical: 4 }}>
      <View style={styles.pRow}>
        <View style={[styles.avatar, { borderColor: color }]}>
          <Text style={[styles.avatarText, { color }]}>{p.name.slice(0, 1).toUpperCase() || '?'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            {p.id === myId && flair.banner ? <CrewBanner color={color} size={18} /> : null}
            <Text style={styles.pName} numberOfLines={1}>
              {p.name}
            </Text>
          </View>
          {p.id === myId && flair.title ? <TitleLine title={flair.title} color={T.amber} /> : null}
        </View>
        {p.id === raid.hostId ? <Badge label="HOST" color={T.amber} /> : null}
        {p.id === myId ? <Badge label="YOU" color={color} solid /> : null}
      </View>
    </ChamferPanel>
  );

  return (
    <Screen
      tint={MODE_INFO[mode]?.color}
      footer={
        <>
          {role === 'host' ? (
            <Button label="Start raid" icon="▶️" large pulse onPress={start} sound="ui_open" />
          ) : (
            <Text style={styles.waiting}>⏳ Waiting for the host to start…</Text>
          )}
          <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
            <Button
              label={invites ? `Trade Post (${invites})` : 'Trade Post'}
              icon="🤝"
              kind={invites ? 'primary' : 'secondary'}
              pulse={invites > 0}
              small
              onPress={() => router.push('/trade')}
              style={{ flex: 1 }}
            />
            <Button label="Leave" kind="danger" small onPress={doLeave} style={{ flex: 1 }} sound="ui_back" />
          </View>
        </>
      }
    >
      <TopBar
        title={online ? 'Lobby' : 'Solo Raid'}
        kicker={`${mapTierFor(raid.settings.radius).name} · ${raid.settings.radius} m · Threat ${threatFor(raid.settings.radius, players.length)}`}
        onBack={doLeave}
      />

      {online && (
        <ChamferPanel edge={T.amber} glow cut={18} corners="all" style={{ alignItems: 'center' }}>
          <Text style={styles.codeLabel}>ROOM CODE</Text>
          <Text style={styles.code} selectable>
            {raid.code}
          </Text>
          <Text style={styles.codeHint}>Friends tap Play → Join and enter this code.</Text>
          <Button
            label="Share code"
            icon="📤"
            kind="secondary"
            small
            onPress={() => void Share.share({ message: `Join my Larp Raiders raid! Room code: ${raid.code}` }).catch(() => {})}
            style={{ marginTop: SPACE.sm, alignSelf: 'stretch' }}
          />
        </ChamferPanel>
      )}

      <ModeCard mode={mode} selected compact style={{ marginTop: SPACE.md }} />
      {mode === 'bossHunt' && raid.settings.bossId && BOSS_INTRO[raid.settings.bossId] ? (
        <Text style={[styles.boss, { color: BOSS_INTRO[raid.settings.bossId].color }]}>
          Target: {BOSS_INTRO[raid.settings.bossId].name}
        </Text>
      ) : null}

      {ffa ? (
        <>
          <H2 color={T.threat}>{`Free-for-all · ${players.length}`}</H2>
          {players.map((p) => playerCard(p, T.threat))}
        </>
      ) : (
        (['ember', 'tide'] as Team[]).map((team) => {
          const color = team === 'ember' ? T.ember : T.tide;
          const crew = players.filter((p) => p.team === team);
          return (
            <View key={team}>
              <H2 color={color} right={<Badge label={`${crew.length}`} color={color} />}>
                {`${TEAM_INFO[team].emoji} ${TEAM_INFO[team].label}`}
              </H2>
              {crew.map((p) => playerCard(p, color))}
              {crew.length === 0 ? <Text style={styles.empty}>No one here yet.</Text> : null}
              {me && me.team !== team && (
                <Button small kind="secondary" label={`Switch to ${TEAM_INFO[team].label}`} onPress={() => pickTeam(team)} />
              )}
            </View>
          );
        })
      )}

      {/* While waiting: CHOIR-7 tells a bit of the story. */}
      <NarratorLine lines={STORY_LINES} everyMs={8000} />

      <H2>How to play</H2>
      <Body dim>{HOW_TO[mode] ?? HOW_TO.extraction}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeLabel: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 4, color: T.edge },
  code: {
    fontFamily: FONT.display,
    color: T.amber,
    fontSize: 60,
    letterSpacing: 14,
    marginVertical: 4,
    paddingLeft: 14,
    textShadowColor: 'rgba(255,181,36,0.6)',
    textShadowRadius: 14,
    textShadowOffset: { width: 0, height: 0 },
  },
  codeHint: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim, textAlign: 'center' },
  boss: { fontFamily: FONT.displayBold, fontSize: 14, letterSpacing: 1, marginTop: 4 },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FONT.displayBold, fontSize: 15 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pName: { flexShrink: 1, fontFamily: FONT.uiBold, fontSize: 18, color: T.text },
  empty: { fontFamily: FONT.uiMed, fontSize: 15, color: T.faint, marginVertical: 4 },
  waiting: { fontFamily: FONT.uiBold, fontSize: 17, color: T.dim, textAlign: 'center', marginVertical: SPACE.sm },
});
