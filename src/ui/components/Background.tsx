/**
 * Menu backdrop: the navy grid texture, scanlines, a top/bottom vignette and a slow cyan scan
 * sweep so screens feel alive. Everything is pointer-transparent.
 */
import { memo, useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, Image, StyleSheet, View } from 'react-native';
import { T } from '../theme';

const BG = require('../../../assets/textures/ui_bg.png');
const SCAN = require('../../../assets/textures/ui_scanline.png');

export type BackgroundProps = {
  /** Tint over the grid (e.g. a mode color) at low strength. */
  tint?: string;
  /** Turn off the moving scan sweep (e.g. on busy screens). */
  still?: boolean;
};

function BackgroundImpl({ tint, still }: BackgroundProps) {
  const sweep = useRef(new Animated.Value(0)).current;
  const H = Dimensions.get('window').height;

  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: 1, duration: 7000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(2500),
        Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, sweep]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: T.bg }]} pointerEvents="none">
      <Image source={BG} style={StyleSheet.absoluteFill} resizeMode="cover" />
      {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.06 }]} /> : null}
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(54,226,244,0.10), rgba(11,15,23,0) 60%)' },
        ]}
      />
      {!still && (
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: 140,
            top: -140,
            transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, H + 140] }) }],
            backgroundImage: 'linear-gradient(to bottom, rgba(54,226,244,0), rgba(54,226,244,0.05) 85%, rgba(54,226,244,0.14))',
          }}
        />
      )}
      <Image source={SCAN} style={[StyleSheet.absoluteFill, { width: undefined, height: undefined }]} resizeMode="repeat" />
      <View style={[styles.vignetteTop]} />
      <View style={[styles.vignetteBottom]} />
    </View>
  );
}

const styles = StyleSheet.create({
  vignetteTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 120,
    backgroundImage: 'linear-gradient(to bottom, rgba(6,8,13,0.85), rgba(6,8,13,0))',
  },
  vignetteBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 160,
    backgroundImage: 'linear-gradient(to top, rgba(6,8,13,0.9), rgba(6,8,13,0))',
  },
});

export const Background = memo(BackgroundImpl);
