/**
 * CHOIR-7 narrator strip: a pulsing avatar and a typewriter line. Pass one `line` or a list of
 * `lines` to rotate through every `everyMs`.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel } from './ChamferPanel';

export function NarratorLine({
  line,
  lines,
  everyMs = 7000,
  speaker = 'CHOIR-7',
  color = T.edge,
  style,
}: {
  line?: string;
  lines?: readonly string[];
  everyMs?: number;
  speaker?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const list = lines && lines.length ? lines : [line ?? ''];
  const [idx, setIdx] = useState(() => (lines && lines.length ? Math.floor(Math.random() * lines.length) : 0));
  const [shown, setShown] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;
  const text = list[idx % list.length] ?? '';

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // Typewriter.
  useEffect(() => {
    setShown(0);
    const id = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          clearInterval(id);
          return n;
        }
        return n + 2;
      });
    }, 28);
    return () => clearInterval(id);
  }, [text]);

  // Rotation.
  useEffect(() => {
    if (list.length < 2) return;
    const id = setInterval(() => setIdx((i) => (i + 1) % list.length), everyMs);
    return () => clearInterval(id);
  }, [list.length, everyMs]);

  return (
    <ChamferPanel fill="rgba(8,20,30,0.85)" edge={color} cut={10} padding={SPACE.md} style={[{ marginVertical: SPACE.sm }, style]}>
      <View style={styles.row}>
        <View style={[styles.avatar, { borderColor: color }]}>
          <Animated.View
            style={[
              styles.eye,
              {
                backgroundColor: color,
                boxShadow: `0 0 8px ${color}`,
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.1] }) }],
              },
            ]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.speaker, { color }]}>
            {speaker} <Text style={styles.live}>● LIVE</Text>
          </Text>
          <View>
            {/* Invisible full text reserves the height so the panel doesn't jump while typing. */}
            <Text style={[styles.text, { opacity: 0 }]}>{text}</Text>
            <Text style={[styles.text, StyleSheet.absoluteFill]}>
              {text.slice(0, shown)}
              {shown < text.length ? <Text style={{ color }}>▌</Text> : null}
            </Text>
          </View>
        </View>
      </View>
    </ChamferPanel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  avatar: {
    width: 40,
    height: 40,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(54,226,244,0.08)',
  },
  eye: { width: 14, height: 14, borderRadius: 7 },
  speaker: { fontFamily: FONT.displayBold, fontSize: 11, letterSpacing: 2, marginBottom: 2 },
  live: { color: T.danger, fontFamily: FONT.uiBold, fontSize: 11 },
  text: { color: T.text, fontFamily: FONT.uiMed, fontSize: 16, lineHeight: 20 },
});
