/**
 * First-raid coach: CHOIR-7 walks a new Tinkerer through the basics, one tip at a time, and
 * moves on as soon as they've done it. Only shown on the player's very first raids.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { PlayerState, RaidState } from '../../game/types';
import { playSound } from '../../fx/sound';
import { FONT, T } from '../theme';

type Step = { id: string; text: string; done: (raid: RaidState, me: PlayerState, now: number) => boolean };

const STEPS: Step[] = [
  { id: 'walk', text: 'Follow the radar to a glowing cache and walk right up to it.', done: (_r, me) => me.chestsOpened > 0 },
  { id: 'fight', text: 'Rogue Scrap! Point your phone at a robot and hold FIRE.', done: (_r, me) => me.takedowns > 0 },
  { id: 'pack', text: 'Loot goes in your 🎒 backpack. Bring it home to keep it!', done: (_r, me) => me.backpack.length >= 3 },
  { id: 'out', text: 'When the Lift Beacon lights up, stand in it to extract with your loot.', done: (_r, me) => me.extracted },
];

export function Coach({ raid, me, now, firstRaids }: { raid: RaidState; me: PlayerState; now: number; firstRaids: boolean }) {
  const [i, setI] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const steps = raid.settings.mode === 'extraction' || raid.settings.mode === undefined ? STEPS : STEPS.slice(0, 2);
  const step = steps[i];

  useEffect(() => {
    if (!firstRaids || !step) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    if (!me.downed && !me.extracted && !me.out) playSound('ping', 0.5);
  }, [i, firstRaids]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (firstRaids && step && step.done(raid, me, now)) setI((n) => n + 1);
  }, [raid, me, now, firstRaids, step]);

  if (!firstRaids || !step || me.downed || me.extracted || me.out) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { opacity: fade }]}>
      <View style={styles.box}>
        <Text style={styles.who}>CHOIR-7 · TIP {i + 1}/{steps.length}</Text>
        <Text style={styles.text}>{step.text}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, bottom: 190, alignItems: 'center' },
  box: { backgroundColor: 'rgba(6,8,13,0.82)', borderColor: T.edge, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, maxWidth: 420 },
  who: { fontFamily: FONT.displayMed, fontSize: 10, letterSpacing: 2, color: T.edge, marginBottom: 2 },
  text: { fontFamily: FONT.uiBold, fontSize: 17, lineHeight: 22, color: T.text },
});
