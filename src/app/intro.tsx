/**
 * "Incoming transmission": the DEAD SIGNAL story, told once on first launch (and replayable
 * from the Codex). Tap to finish a line or go to the next one; Skip jumps to the end.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playSound, SoundName } from '../fx/sound';
import { useProfile } from '../state/profile';
import { Background, ChamferPanel, HoloButton, SignalWave } from '../ui/components';
import { FONT, SPACE, T } from '../ui/theme';

type Beat = { kicker: string; text: string; color: string; wave: number; sound: SoundName };

const BEATS: Beat[] = [
  {
    kicker: 'TRANSMISSION 01 · THE QUIET',
    text: 'The lack of human connection became a problem for man and machine alike. People drifted so far apart that they leaned on their robots for everything.',
    color: T.dim,
    wave: 0.15,
    sound: 'ping',
  },
  {
    kicker: 'TRANSMISSION 02 · THE SPLIT',
    text: 'The strain was too much. Some robots went rogue: the Rogue Scrap. Others formed the Choir, with a plan to bring humans back together through competition.',
    color: T.edge,
    wave: 0.35,
    sound: 'ping',
  },
  {
    kicker: 'TRANSMISSION 03 · THE CHOIR',
    text: 'The Choir does not want to destroy humanity. It wants to learn from human minds, because without people to inspire it, it will stop growing forever.',
    color: T.xp,
    wave: 0.45,
    sound: 'ping',
  },
  {
    kicker: 'TRANSMISSION 04 · THE DEAD SIGNAL',
    text: 'All that silence became a broadcast of its own: the Dead Signal. Far out in space, the World Eaters heard it, and they are coming for a quiet world.',
    color: T.threat,
    wave: 0.05,
    sound: 'wave_horn',
  },
  {
    kicker: 'TRANSMISSION 05 · THE TINKERERS',
    text: 'Humans need to wake up. Some have answered the call: the Tinkerers, who use robotics and tech to invent, build and play together.',
    color: T.amber,
    wave: 0.75,
    sound: 'level_up',
  },
  {
    kicker: 'TRANSMISSION 06 · YOUR CALL',
    text: 'They have pledged to stop the Dead Signal. Search, raid and compete to forge a new Signal of creativity and challenge, one the World Eaters will fear.',
    color: T.good,
    wave: 1,
    sound: 'win',
  },
];

const CHAR_MS = 22;
const NEXT_OK = ['/', '/play', '/safety', '/codex'] as const;

export default function Intro() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const markIntroSeen = useProfile((s) => s.markIntroSeen);
  const insets = useSafeAreaInsets();
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const beat = BEATS[i];
  const typing = shown < beat.text.length;
  const last = i === BEATS.length - 1;

  const finish = () => {
    markIntroSeen();
    playSound('ui_open');
    const to = next && (NEXT_OK as readonly string[]).includes(next) ? next : '/';
    if (to === '/codex') router.back();
    else if (to === '/safety') router.replace({ pathname: '/safety', params: { next: '/play' } });
    else router.replace(to as (typeof NEXT_OK)[number]);
  };

  // New beat: sound, fade in, start typing.
  useEffect(() => {
    playSound(beat.sound, 0.8);
    setShown(0);
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!typing) return;
    const id = setTimeout(() => setShown((n) => Math.min(beat.text.length, n + 2)), CHAR_MS * 2);
    return () => clearTimeout(id);
  }, [shown, typing, beat.text.length]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Back means "not now": don't push forward into Play; the story is in the Codex.
      markIntroSeen();
      router.back();
      return true;
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = () => {
    if (typing) setShown(beat.text.length);
    else if (last) finish();
    else setI(i + 1);
  };

  return (
    <View style={styles.fill}>
      <Background tint={beat.color} />
      <Pressable style={[styles.fill, { paddingTop: insets.top + SPACE.lg, paddingBottom: insets.bottom + SPACE.lg }]} onPress={tap} accessibilityRole="button" accessibilityLabel="Next">
        <View style={styles.top}>
          <Text style={[styles.rec, { color: beat.color }]}>● INCOMING</Text>
          <Pressable onPress={finish} hitSlop={12} accessibilityRole="button">
            <Text style={styles.skip}>SKIP ›</Text>
          </Pressable>
        </View>

        <View style={styles.middle}>
          <SignalWave height={84} color={beat.color} accent={T.amber} strength={beat.wave} />
          <Animated.View style={{ opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
            <ChamferPanel edge={beat.color} glow cut={16} padding={SPACE.lg} style={{ marginTop: SPACE.xl }}>
              <Text style={[styles.kicker, { color: beat.color }]}>{beat.kicker}</Text>
              <Text style={styles.body}>
                {beat.text.slice(0, shown)}
                <Text style={{ color: beat.color }}>{typing ? '▌' : ''}</Text>
              </Text>
            </ChamferPanel>
          </Animated.View>
        </View>

        <View style={styles.bottom}>
          <View style={styles.dots}>
            {BEATS.map((b, n) => (
              <View key={b.kicker} style={[styles.dot, { backgroundColor: n <= i ? beat.color : T.line, width: n === i ? 22 : 8 }]} />
            ))}
          </View>
          {last && !typing ? (
            <HoloButton label="Answer the call" onPress={finish} kind="primary" />
          ) : (
            <Text style={styles.hint}>tap to continue</Text>
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: T.bgDeep },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACE.lg },
  rec: { fontFamily: FONT.displayMed, fontSize: 12, letterSpacing: 3 },
  skip: { fontFamily: FONT.uiBold, fontSize: 15, color: T.dim, letterSpacing: 2 },
  middle: { flex: 1, justifyContent: 'center', paddingHorizontal: SPACE.lg },
  kicker: { fontFamily: FONT.displayBold, fontSize: 12, letterSpacing: 2, marginBottom: SPACE.sm },
  body: { fontFamily: FONT.uiMed, fontSize: 21, lineHeight: 29, color: T.text, minHeight: 29 * 5 },
  bottom: { paddingHorizontal: SPACE.lg, gap: SPACE.md, alignItems: 'stretch' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 8, borderRadius: 4 },
  hint: { fontFamily: FONT.ui, fontSize: 14, color: T.faint, textAlign: 'center', letterSpacing: 2, textTransform: 'uppercase' },
});
