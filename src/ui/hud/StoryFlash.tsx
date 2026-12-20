/**
 * §0 transition story line: a short CHOIR-7 line that fades in over the HUD for the first
 * few seconds of a raid. Seeded by the raid start time so the whole crew sees the same line;
 * re-entering the raid screen later shows nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { STORY_LINES, pick } from '../../game/lore';
import { FONT, T } from '../theme';

const SHOW_MS = 5000;

export function StoryFlash({ startedAt }: { startedAt: number }) {
  const [alive, setAlive] = useState(() => Date.now() - startedAt < SHOW_MS);
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const left = SHOW_MS - (Date.now() - startedAt);
    if (left <= 0) {
      setAlive(false);
      return;
    }
    setAlive(true);
    const anim = Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.delay(Math.max(0, left - 900)),
      Animated.timing(a, { toValue: 0, duration: 500, useNativeDriver: true }),
    ]);
    anim.start();
    const id = setTimeout(() => setAlive(false), left);
    return () => {
      anim.stop();
      clearTimeout(id);
    };
  }, [a, startedAt]);
  if (!alive) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { opacity: a }]}>
      <Text style={styles.speaker}>CHOIR-7 ● LIVE</Text>
      <Text style={styles.line}>{pick(STORY_LINES, startedAt)}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: '58%',
    backgroundColor: 'rgba(8,20,30,0.85)',
    borderLeftWidth: 3,
    borderLeftColor: T.edge,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  speaker: { fontFamily: FONT.displayBold, fontSize: 10, letterSpacing: 2, color: T.edge, marginBottom: 2 },
  line: { fontFamily: FONT.uiMed, fontSize: 16, lineHeight: 20, color: T.text },
});
