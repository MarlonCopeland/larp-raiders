/**
 * Segmented holo progress bar. `animate` tweens the fill when the value changes (or from
 * `from` on mount), which the debrief uses for the XP count-up.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { FONT, T } from '../theme';
import { alpha } from './color';

export type ProgressBarProps = {
  value: number;
  max: number;
  color?: string;
  label?: string;
  /** Right-aligned text (e.g. "120 / 300"). */
  right?: string;
  /** Number of segments (0 for a smooth bar). */
  segments?: number;
  height?: number;
  animate?: boolean;
  /** Starting fraction 0–1 for the first animation. */
  from?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  onDone?: () => void;
};

function ProgressBarImpl({
  value,
  max,
  color = T.edge,
  label,
  right,
  segments = 10,
  height = 16,
  animate,
  from,
  duration = 900,
  style,
  onDone,
}: ProgressBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const anim = useRef(new Animated.Value(animate ? (from ?? 0) : pct)).current;
  const [w, setW] = useState(0);

  useEffect(() => {
    if (!animate) {
      anim.setValue(pct);
      return;
    }
    Animated.timing(anim, { toValue: pct, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(({ finished }) => {
      if (finished) onDone?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pct, animate]);

  const segs = segments > 1 && w > 0 ? Array.from({ length: segments - 1 }, (_, i) => ((i + 1) * w) / segments) : [];

  return (
    <View style={[{ marginVertical: 3 }, style]}>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[styles.track, { height, borderColor: alpha(color, 0.35) }]}
      >
        <Animated.View
          style={[
            styles.fill,
            {
              width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
              backgroundColor: color,
              boxShadow: `0 0 8px ${color}`,
            },
          ]}
        >
          <View style={[styles.fillSheen]} />
        </Animated.View>
        {segs.map((x) => (
          <View key={x} style={[styles.seg, { left: x - 1 }]} />
        ))}
        {label || right ? (
          <View style={styles.labels}>
            <Text style={styles.label} numberOfLines={1}>
              {label ?? ''}
            </Text>
            {right ? <Text style={styles.label}>{right}</Text> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: 'rgba(6,8,13,0.85)',
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
    transform: [{ skewX: '-12deg' }],
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  fillSheen: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '50%',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  seg: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(6,8,13,0.9)' },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    transform: [{ skewX: '12deg' }],
  },
  label: {
    color: '#fff',
    fontFamily: FONT.uiBold,
    fontSize: 12,
    letterSpacing: 0.5,
    textShadowColor: '#000',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 0 },
  },
});

export const ProgressBar = memo(ProgressBarImpl);
