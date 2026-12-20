/** Join: type the host's 4-letter room code. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TEAM_INFO, Team } from '../game/types';
import { usePlayerLocation } from '../hooks/usePlayerLocation';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Body, Button, ChamferPanel, Chips, H2, NarratorLine, Screen, TopBar } from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

export default function Join() {
  const params = useLocalSearchParams<{ mapKind?: string }>();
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

  const letters = [0, 1, 2, 3].map((i) => code[i] ?? '');

  return (
    <Screen
      footer={
        <>
          {error ? <Body style={{ color: T.danger, textAlign: 'center' }}>{error}</Body> : null}
          <Button
            label={status === 'connecting' ? 'Tuning in…' : 'Join raid'}
            icon="📡"
            onPress={join}
            disabled={code.length !== 4 || (!loc.latlon && params.mapKind !== 'house') || status === 'connecting'}
            pulse={code.length === 4 && (!!loc.latlon || params.mapKind === 'house')}
            sound="ui_open"
          />
        </>
      }
    >
      <TopBar title="Join a Raid" kicker="Tune into a crew signal" />
      <NarratorLine
        line={
          params.mapKind === 'house'
            ? 'Ask the host for the room code, then line up on the Home Base marker.'
            : 'Ask the host for the room code. You need to be inside their play area.'
        }
      />

      <H2>Room code</H2>
      {/* Four big slots over one hidden input. */}
      <View>
        <View style={styles.slots} pointerEvents="none">
          {letters.map((ch, i) => {
            const active = i === Math.min(code.length, 3);
            return (
              <ChamferPanel
                key={i}
                cut={10}
                padding={0}
                edge={ch ? T.amber : active ? T.edge : T.line}
                glow={!!ch || active}
                fill={ch ? 'rgba(255,181,36,0.1)' : 'rgba(6,8,13,0.8)'}
                style={styles.slot}
              >
                <Text style={styles.slotText}>{ch || (active ? '_' : '')}</Text>
              </ChamferPanel>
            );
          })}
        </View>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          maxLength={4}
          caretHidden
          accessibilityLabel="Room code"
          style={styles.hiddenInput}
        />
      </View>

      <H2>Your crew</H2>
      <Chips
        options={['ember', 'tide'] as Team[]}
        value={profile.team}
        onChange={profile.setTeam}
        color={TEAM_INFO[profile.team].color}
        label={(t) => `${TEAM_INFO[t].emoji} ${TEAM_INFO[t].label}`}
      />

      <ChamferPanel edge={loc.latlon ? T.good : T.amber} cut={10} padding={SPACE.md} style={{ marginTop: SPACE.lg }}>
        <Text style={styles.gps}>{loc.latlon ? `🛰️ GPS ±${Math.round(loc.accuracy ?? 0)} m` : '🛰️ Finding GPS…'}</Text>
      </ChamferPanel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  slots: { flexDirection: 'row', gap: SPACE.md, justifyContent: 'center' },
  slot: { width: 66, height: 84, alignItems: 'center', justifyContent: 'center' },
  slotText: { fontFamily: FONT.display, fontSize: 40, color: T.amber },
  hiddenInput: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent', fontSize: 40 },
  gps: { fontFamily: FONT.uiBold, fontSize: 16, color: T.text },
});
