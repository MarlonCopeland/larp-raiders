/**
 * Animated "New Signal" waveform: a scrolling waveform texture behind a row of equalizer
 * bars that breathe on the native driver. `strength` (0–1) scales the amplitude.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { T } from '../theme';

const WAVE = require('../../../assets/textures/signal_wave.png');

function SignalWaveImpl({
  height = 64,
  bars = 28,
  color = T.edge,
  accent = T.amber,
  strength = 0.7,
  style,
}: {
  height?: number;
  bars?: number;
  color?: string;
  accent?: string;
  strength?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useRef(new Animated.Value(0)).current;
  const scroll = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);

  useEffect(() => {
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true }));
    const b = Animated.loop(Animated.timing(scroll, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [t, scroll]);

  // Each bar gets its own phase-shifted sine, sampled at 9 points over one loop.
  const scales = useMemo(
    () =>
      Array.from({ length: bars }, (_, i) => {
        const env = 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / bars); // taller in the middle
        const phase = (i * 0.37) % 1;
        const input = Array.from({ length: 9 }, (_, k) => k / 8);
        const output = input.map((x) => {
          const s = 0.5 + 0.5 * Math.sin(2 * Math.PI * (x + phase)) * Math.cos(2 * Math.PI * (2 * x + phase * 1.7));
          return Math.max(0.08, env * strength * (0.25 + 0.75 * Math.abs(s)));
        });
        return t.interpolate({ inputRange: input, outputRange: output });
      }),
    [bars, strength, t],
  );

  return (
    <View style={[{ height, overflow: 'hidden' }, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View
          style={[
            styles.waveRow,
            { width: w * 2, opacity: 0.45, transform: [{ translateX: scroll.interpolate({ inputRange: [0, 1], outputRange: [0, -w] }) }] },
          ]}
        >
          <Image source={WAVE} style={{ width: w, height }} resizeMode="stretch" tintColor={color} />
          <Image source={WAVE} style={{ width: w, height }} resizeMode="stretch" tintColor={color} />
        </Animated.View>
      )}
      <View style={styles.barRow}>
        {scales.map((sc, i) => {
          const mid = Math.abs(i - (bars - 1) / 2) < bars / 8;
          const c = mid ? accent : color;
          return (
            <Animated.View
              key={i}
              style={[
                styles.bar,
                { height: height * 0.9, backgroundColor: c, boxShadow: `0 0 6px ${c}`, transform: [{ scaleY: sc }] },
              ]}
            />
          );
        })}
      </View>
      <View style={[styles.midline, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  waveRow: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row' },
  barRow: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  bar: { width: 3, borderRadius: 1.5, opacity: 0.9 },
  midline: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, opacity: 0.35 },
});

export const SignalWave = memo(SignalWaveImpl);
