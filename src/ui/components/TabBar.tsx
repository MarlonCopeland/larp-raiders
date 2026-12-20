/** Holo tab strip with a sliding glowing underline. */
import { useEffect, useRef, useState } from 'react';
import { Animated, LayoutRectangle, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';

export type TabDef<K extends string> = { key: K; label: string; icon?: string; badge?: string | number };

export function TabBar<K extends string>({
  tabs,
  value,
  onChange,
  color = T.edge,
  style,
}: {
  tabs: readonly TabDef<K>[];
  value: K;
  onChange: (k: K) => void;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [layouts, setLayouts] = useState<Record<string, LayoutRectangle>>({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const first = useRef(true);

  useEffect(() => {
    const l = layouts[value];
    if (!l) return;
    if (first.current) {
      x.setValue(l.x);
      w.setValue(l.width);
      first.current = false;
      return;
    }
    Animated.parallel([
      Animated.spring(x, { toValue: l.x, useNativeDriver: false, speed: 18, bounciness: 4 }),
      Animated.spring(w, { toValue: l.width, useNativeDriver: false, speed: 18, bounciness: 4 }),
    ]).start();
  }, [value, layouts, x, w]);

  return (
    <View style={[styles.bar, style]}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onLayout={(e) => {
              const l = e.nativeEvent.layout;
              setLayouts((prev) => ({ ...prev, [t.key]: l }));
            }}
            onPress={() => {
              if (!on) playSound('tap', 0.5, 60);
              onChange(t.key);
            }}
            style={styles.tab}
          >
            {t.icon ? <Text style={[styles.icon, { opacity: on ? 1 : 0.6 }]}>{t.icon}</Text> : null}
            <Text numberOfLines={1} style={[styles.label, { color: on ? T.text : T.dim }]}>
              {t.label.toUpperCase()}
            </Text>
            {t.badge != null && t.badge !== 0 && t.badge !== '' ? (
              <View style={[styles.dot, { backgroundColor: T.amber }]}>
                <Text style={styles.dotText}>{t.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
      <Animated.View
        pointerEvents="none"
        style={[styles.underline, { left: x, width: w, backgroundColor: color, boxShadow: `0 0 8px ${color}` }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: T.line,
    backgroundColor: 'rgba(6,8,13,0.6)',
    marginBottom: SPACE.md,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: SPACE.md, minHeight: 52 },
  icon: { fontSize: 18, marginBottom: 2 },
  label: { fontFamily: FONT.uiBold, fontSize: 14, letterSpacing: 1.2 },
  underline: { position: 'absolute', bottom: -1, height: 3 },
  dot: { position: 'absolute', top: 4, right: 8, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  dotText: { fontFamily: FONT.uiBold, fontSize: 12, color: '#1A1100' },
});
