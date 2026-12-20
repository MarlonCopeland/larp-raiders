/** HoloButton: chamfered button with press-scale, glow, haptic tick and a UI click sound. */
import * as Haptics from 'expo-haptics';
import { ReactNode, useEffect, useRef } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { SoundName, playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel, CornerPreset } from './ChamferPanel';

export type HoloKind = 'primary' | 'secondary' | 'danger' | 'ghost' | 'threat';

export const KIND_STYLE: Record<HoloKind, { fill: string; edge: string; fg: string; sub: string }> = {
  primary: { fill: T.amber, edge: '#FFE08A', fg: '#1A1100', sub: '#3A2A00' },
  secondary: { fill: 'rgba(26,37,54,0.96)', edge: T.edge, fg: T.text, sub: T.dim },
  danger: { fill: 'rgba(70,16,24,0.96)', edge: T.danger, fg: '#FFD9DD', sub: '#FF9AA5' },
  threat: { fill: 'rgba(60,10,44,0.96)', edge: T.threat, fg: '#FFE0F2', sub: '#FF9AD3' },
  ghost: { fill: 'rgba(11,15,23,0.4)', edge: T.edgeDim, fg: T.dim, sub: T.faint },
};

export type HoloButtonProps = {
  label: string;
  onPress: () => void;
  kind?: HoloKind;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  /** Big hero button (e.g. PLAY). */
  large?: boolean;
  /** Second line under the label. */
  sub?: string;
  /** Emoji/icon shown at the left. */
  icon?: string;
  /** Right-side accessory (e.g. a lock badge). */
  right?: ReactNode;
  /** Sound to play on press; false for none. Default 'tap'. */
  sound?: SoundName | false;
  /** Slow breathing glow to draw the eye. */
  pulse?: boolean;
  corners?: CornerPreset;
  accessibilityLabel?: string;
};

export function HoloButton({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  small,
  large,
  sub,
  icon,
  right,
  sound = 'tap',
  pulse,
  corners = 'diag',
  accessibilityLabel,
}: HoloButtonProps) {
  const k = KIND_STYLE[kind];
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!pulse || disabled) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, disabled, glow]);

  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  const cut = small ? 8 : large ? 16 : 12;
  const padV = small ? 9 : large ? 20 : 15;
  const fontSize = small ? 15 : large ? 24 : 18;

  return (
    <Animated.View style={[styles.wrap, small && { marginVertical: 3 }, { transform: [{ scale }], opacity: disabled ? 0.4 : 1 }, style]}>
      {pulse && !disabled && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.6] }),
              boxShadow: `0 0 22px ${k.edge}`,
              borderRadius: cut,
            },
          ]}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        hitSlop={small ? 6 : 2}
        onPressIn={() => to(0.95)}
        onPressOut={() => to(1)}
        onPress={() => {
          if (sound) playSound(sound, 0.7, 60);
          void Haptics.selectionAsync().catch(() => {});
          onPress();
        }}
      >
        <ChamferPanel
          fill={k.fill}
          edge={k.edge}
          edgeWidth={kind === 'primary' ? 1 : 1.25}
          glow={kind !== 'ghost'}
          cut={cut}
          corners={corners}
          padding={0}
          style={{ paddingVertical: padV, paddingHorizontal: small ? SPACE.md : SPACE.lg, minHeight: small ? 40 : 52 }}
        >
          <View style={styles.row}>
            {icon ? <Text style={[styles.icon, { fontSize: fontSize + 2 }]}>{icon}</Text> : null}
            <View style={{ flexShrink: 1, alignItems: icon || right ? 'flex-start' : 'center', flexGrow: icon || right ? 1 : 0 }}>
              <Text
                numberOfLines={2}
                style={[
                  styles.label,
                  { color: k.fg, fontSize, letterSpacing: large ? 3 : 1.2, fontFamily: large ? FONT.display : FONT.uiBold },
                  !(icon || right) && { textAlign: 'center' },
                ]}
              >
                {large ? label.toUpperCase() : label}
              </Text>
              {sub ? <Text style={[styles.sub, { color: k.sub }]}>{sub}</Text> : null}
            </View>
            {right}
          </View>
        </ChamferPanel>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.sm },
  icon: { textAlign: 'center' },
  label: { fontFamily: FONT.uiBold },
  sub: { fontFamily: FONT.uiMed, fontSize: 14, marginTop: 1 },
});
