/** Square-ish menu tile for the Signal Hub grid: icon, label, caption, optional badge. */
import { useRef } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';
import { Badge } from './Bits';
import { ChamferPanel } from './ChamferPanel';
import { alpha } from './color';

export function HubTile({
  icon,
  label,
  caption,
  color = T.edge,
  badge,
  onPress,
  disabled,
  style,
}: {
  icon: string;
  label: string;
  caption?: string;
  color?: string;
  badge?: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const spring = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Animated.View style={[{ transform: [{ scale }], opacity: disabled ? 0.45 : 1 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPressIn={() => spring(0.95)}
        onPressOut={() => spring(1)}
        onPress={() => {
          playSound('ui_open', 0.55, 80);
          void Haptics.selectionAsync().catch(() => {});
          onPress();
        }}
      >
        <ChamferPanel fill="rgba(14,21,32,0.92)" edge={alpha(color, 0.7)} cut={14} corners="diag" padding={SPACE.md} style={styles.tile}>
          <View style={[styles.iconWrap, { backgroundColor: alpha(color, 0.12), borderColor: alpha(color, 0.45) }]}>
            <Text style={styles.icon}>{icon}</Text>
          </View>
          <Text style={[styles.label, { color }]} numberOfLines={1} adjustsFontSizeToFit>
            {label.toUpperCase()}
          </Text>
          {caption ? (
            <Text style={styles.caption} numberOfLines={2}>
              {caption}
            </Text>
          ) : null}
          {badge ? <Badge label={badge} color={T.amber} solid style={styles.badge} /> : null}
        </ChamferPanel>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: { minHeight: 128 },
  iconWrap: { width: 46, height: 46, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: SPACE.sm },
  icon: { fontSize: 26 },
  label: { fontFamily: FONT.displayBold, fontSize: 14, letterSpacing: 1.2 },
  caption: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, marginTop: 2, lineHeight: 17 },
  badge: { position: 'absolute', top: 10, right: 10 },
});
