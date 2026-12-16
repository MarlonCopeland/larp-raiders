import { router, useLocalSearchParams } from 'expo-router';
import { useProfile } from '../state/profile';
import { Body, Button, Card, Screen, Title } from '../ui/kit';

const RULES = [
  ['🧑‍🍼', 'A grown-up picks the play area and says OK before every raid.'],
  ['🚗', 'Never chase loot into a street, driveway, pool, or someone else’s yard.'],
  ['👀', 'Look up from your phone when you run. Stop, then look at the screen.'],
  ['🌳', 'Watch out for trees, sprinklers, toys, and pets.'],
  ['🤝', 'Zaps are just for fun. No tackling, no grabbing phones.'],
  ['🔋', 'AR uses a lot of battery. Charge up first!'],
];

export default function Safety() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const markSeen = useProfile((s) => s.markSafetySeen);
  return (
    <Screen>
      <Title sub="Read these together before your first raid.">Raider Safety Rules</Title>
      {RULES.map(([icon, text]) => (
        <Card key={text}>
          <Body style={{ fontSize: 17 }}>
            {icon} {text}
          </Body>
        </Card>
      ))}
      <Button
        label="We got it!"
        onPress={() => {
          markSeen();
          if (next === '/host' || next === '/join') router.replace(next);
          else router.back();
        }}
      />
    </Screen>
  );
}
