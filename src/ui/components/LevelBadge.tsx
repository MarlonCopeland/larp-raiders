/** Signal Strength badge: a glowing diamond with the level number and a breathing outer ring. */
import { useEffect, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { FONT, T } from '../theme';
import { alpha } from './color';

export function LevelBadge({
  level,
  size = 64,
  color = T.xp,
  pulse = true,
  style,
  /** 0–1 progress into the next level, drawn as a fill rising inside the diamond. */
  progress,
}: {
  level: number;
  size?: number;
  color?: string;
  pulse?: boolean;
  style?: StyleProp<ViewStyle>;
  progress?: number;
}) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, a]);

  const d = size * 0.72; // diamond side
  const p = Math.max(0, Math.min(1, progress ?? 0));
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: alpha(color, 0.6),
            opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.9] }),
            transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.04] }) }],
            boxShadow: `0 0 10px ${color}`,
          },
        ]}
      />
      <View
        style={[
          styles.diamond,
          { width: d, height: d, borderColor: color, boxShadow: `0 0 12px ${alpha(color, 0.8)}` },
        ]}
      >
        {progress != null && (
          // Counter-rotated square so the fill rises from the visual bottom of the diamond.
          <View
            style={{
              position: 'absolute',
              width: d * Math.SQRT2,
              height: d * Math.SQRT2,
              left: (d - d * Math.SQRT2) / 2,
              top: (d - d * Math.SQRT2) / 2,
              transform: [{ rotate: '-45deg' }],
            }}
          >
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${p * 100}%`, backgroundColor: alpha(color, 0.3) }} />
          </View>
        )}
      </View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.center}>
          <Text style={[styles.lv, { color: alpha(color, 0.9), fontSize: Math.max(8, size * 0.13) }]}>LV</Text>
          <Text style={[styles.num, { fontSize: size * (level >= 10 ? 0.3 : 0.36) }]}>{level}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 1.5 },
  diamond: {
    borderWidth: 2,
    backgroundColor: 'rgba(20,12,40,0.92)',
    transform: [{ rotate: '45deg' }],
    overflow: 'hidden',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lv: { fontFamily: FONT.displayBold, letterSpacing: 1, marginBottom: -2 },
  num: { fontFamily: FONT.display, color: '#fff', textShadowColor: T.xp, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
});
