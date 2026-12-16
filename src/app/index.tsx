import { router } from 'expo-router';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { onlineAvailable } from '../state/session';
import { useProfile } from '../state/profile';
import { Body, Button, C, Card, Screen } from '../ui/kit';

export default function Home() {
  const name = useProfile((s) => s.name);
  const setName = useProfile((s) => s.setName);
  const stats = useProfile((s) => s.stats);
  const practice = useProfile((s) => s.practiceMode);
  const setPractice = useProfile((s) => s.setPracticeMode);
  const seenSafety = useProfile((s) => s.seenSafety);

  const go = (path: '/host' | '/join') => {
    if (!seenSafety) router.push({ pathname: '/safety', params: { next: path } });
    else router.push(path);
  };

  return (
    <Screen>
      <View style={styles.hero}>
        <Text style={styles.logo}>LARP{'\n'}RAIDERS</Text>
        <Text style={styles.tag}>Loot the yard. Beat the bots. Extract!</Text>
      </View>

      <Card>
        <Body dim>Raider name</Body>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Pick a nickname"
          placeholderTextColor={C.dim}
          style={styles.input}
          maxLength={16}
          autoCorrect={false}
        />
      </Card>

      <Button label="🏴 Host a Raid" onPress={() => go('/host')} disabled={!name.trim()} />
      <Button
        label={onlineAvailable() ? '📡 Join a Raid' : '📡 Join a Raid (needs setup)'}
        kind="secondary"
        onPress={() => go('/join')}
        disabled={!name.trim() || !onlineAvailable()}
      />
      <Button label="🎒 Stash & Loadout" kind="secondary" onPress={() => router.push('/stash')} />
      <Button label="🦺 Safety Rules" kind="secondary" onPress={() => router.push('/safety')} />

      <Card style={styles.row}>
        <View style={{ flex: 1 }}>
          <Body>Practice mode</Body>
          <Body dim style={{ fontSize: 13 }}>
            Fake GPS with arrow buttons. Great for testing indoors.
          </Body>
        </View>
        <Switch value={practice} onValueChange={setPractice} />
      </Card>

      <Card>
        <Body dim>
          Raids {stats.raids} · Extracts {stats.extractions} · Bot takedowns {stats.takedowns} · Best score {stats.bestScore}
        </Body>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginVertical: 24 },
  logo: { color: C.accent, fontSize: 52, fontWeight: '900', textAlign: 'center', lineHeight: 54, letterSpacing: 2 },
  tag: { color: C.dim, marginTop: 10, fontSize: 15 },
  input: { color: C.text, fontSize: 20, fontWeight: '700', paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
