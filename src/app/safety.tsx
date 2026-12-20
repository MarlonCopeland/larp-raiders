import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useProfile } from '../state/profile';
import { Button, ChamferPanel, NarratorLine, Screen, TopBar } from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

const RULES = [
  ['🧑‍🍼', 'A grown-up picks the play area and says OK before every raid.'],
  ['🚗', 'Never chase loot into a street, driveway, pool, or someone else’s yard.'],
  ['👀', 'Look up from your phone when you run. Stop, then look at the screen.'],
  ['🌳', 'Watch out for trees, sprinklers, toys, and pets.'],
  ['🤝', 'Zaps are just for fun. No tackling, no grabbing phones.'],
  ['🔋', 'AR uses a lot of battery. Charge up first!'],
];

const NEXT_OK = ['/host', '/join', '/play'] as const;

export default function Safety() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const markSeen = useProfile((s) => s.markSafetySeen);
  return (
    <Screen
      footer={
        <Button
          label="We got it!"
          icon="✅"
          pulse
          onPress={() => {
            markSeen();
            if (next && (NEXT_OK as readonly string[]).includes(next)) router.replace(next as (typeof NEXT_OK)[number]);
            else if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
        />
      }
    >
      <TopBar title="Safety Rules" kicker="Read together before your first raid" color={T.good} />
      <NarratorLine line="Tinkerers keep each other safe. That is rule zero." color={T.good} />
      {RULES.map(([icon, text], i) => (
        <ChamferPanel key={text} edge={T.edgeDim} cut={12} padding={SPACE.md} style={{ marginVertical: 5 }}>
          <View style={styles.row}>
            <View style={styles.num}>
              <Text style={styles.icon}>{icon}</Text>
              <Text style={styles.idx}>{String(i + 1).padStart(2, '0')}</Text>
            </View>
            <Text style={styles.text}>{text}</Text>
          </View>
        </ChamferPanel>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  num: { width: 52, alignItems: 'center' },
  icon: { fontSize: 30 },
  idx: { fontFamily: FONT.displayBold, fontSize: 10, color: T.good, letterSpacing: 2, marginTop: 2 },
  text: { flex: 1, color: T.text, fontSize: 17, lineHeight: 23 },
});
