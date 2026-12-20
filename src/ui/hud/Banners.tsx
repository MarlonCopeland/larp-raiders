/**
 * Full-width banners driven by the fx store: short callouts (`banner`) and the
 * big animated boss name card (`bossIntro`). The fx director owns when they fire;
 * both fields are optional so this renders nothing until they exist.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { BOSS_INTRO } from '../../game/lore';
import { useFx } from '../../fx/store';
import { FONT, T } from '../theme';

type Banner = { text: string; color?: string; at: number };
type BossIntro = { bossId: string; at: number };
type FxExtras = { banner?: Banner | null; bossIntro?: BossIntro | null };

const BANNER_MS = 2600;
const INTRO_MS = 4200;

export function Banners() {
  const banner = useFx((s) => s.banner);
  const intro = useFx((s) => s.bossIntro);
  return (
    <View pointerEvents="none" style={styles.layer}>
      {intro ? <BossCard key={`i${intro.at}`} intro={intro} /> : null}
      {banner ? <Callout key={`b${banner.at}`} banner={banner} /> : null}
    </View>
  );
}

function useLife(at: number, ms: number) {
  const [alive, setAlive] = useState(() => Date.now() - at < ms);
  useEffect(() => {
    const left = ms - (Date.now() - at);
    if (left <= 0) {
      setAlive(false);
      return;
    }
    setAlive(true);
    const id = setTimeout(() => setAlive(false), left);
    return () => clearTimeout(id);
  }, [at, ms]);
  return alive;
}

function Callout({ banner }: { banner: Banner }) {
  const alive = useLife(banner.at, BANNER_MS);
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 220, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
      Animated.delay(BANNER_MS - 600),
      Animated.timing(a, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [a]);
  if (!alive) return null;
  const color = banner.color ?? T.amber;
  return (
    <Animated.View
      style={[
        styles.callout,
        { borderColor: color, opacity: a, transform: [{ scaleX: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
      ]}
    >
      <Text style={[styles.calloutText, { color }]}>{banner.text}</Text>
    </Animated.View>
  );
}

function BossCard({ intro }: { intro: BossIntro }) {
  const alive = useLife(intro.at, INTRO_MS);
  const a = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(INTRO_MS - 1100),
      Animated.timing(a, { toValue: 0, duration: 500, useNativeDriver: true }),
    ]).start();
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a, sweep]);
  if (!alive) return null;
  const info = BOSS_INTRO[intro.bossId] ?? { name: intro.bossId.toUpperCase(), title: 'Herald', line: '', color: T.threat };
  return (
    <Animated.View style={[styles.card, { borderColor: info.color, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }] }]}>
      <Animated.View
        style={[
          styles.sweep,
          { backgroundColor: info.color, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-200, 420] }) }, { rotate: '20deg' }] },
        ]}
      />
      <Text style={[styles.warning, { color: T.threat }]}>⚠ HERALD DETECTED ⚠</Text>
      <Text style={[styles.bossName, { color: info.color, textShadowColor: info.color }]}>{info.name}</Text>
      <Text style={styles.title}>{info.title.toUpperCase()}</Text>
      {info.line ? <Text style={styles.line}>{info.line}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: '22%', alignItems: 'center', gap: 10 },
  callout: { backgroundColor: 'rgba(6,8,13,0.85)', borderTopWidth: 2, borderBottomWidth: 2, paddingVertical: 8, paddingHorizontal: 24, minWidth: '70%', alignItems: 'center' },
  calloutText: { fontFamily: FONT.display, fontSize: 18, letterSpacing: 2, textAlign: 'center' },
  card: { backgroundColor: 'rgba(6,8,13,0.9)', borderTopWidth: 3, borderBottomWidth: 3, width: '100%', paddingVertical: 16, paddingHorizontal: 20, alignItems: 'center', overflow: 'hidden' },
  sweep: { position: 'absolute', top: -40, bottom: -40, width: 40, opacity: 0.12 },
  warning: { fontFamily: FONT.displayBold, fontSize: 11, letterSpacing: 3 },
  bossName: { fontFamily: FONT.display, fontSize: 30, letterSpacing: 3, textAlign: 'center', marginTop: 4, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } },
  title: { color: T.text, fontFamily: FONT.uiBold, fontSize: 14, letterSpacing: 2, marginTop: 2 },
  line: { color: T.dim, fontFamily: FONT.uiMed, fontSize: 14, marginTop: 6, textAlign: 'center' },
});
