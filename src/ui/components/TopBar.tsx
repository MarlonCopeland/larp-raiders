/** Screen header: back chevron, Orbitron title with kicker, optional right accessory. */
import { router } from 'expo-router';
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel } from './ChamferPanel';

export function TopBar({
  title,
  kicker,
  right,
  onBack,
  back = true,
  color = T.edge,
}: {
  title: string;
  kicker?: string;
  right?: ReactNode;
  /** Custom back action (default router.back, or home if there's no history). */
  onBack?: () => void;
  back?: boolean;
  color?: string;
}) {
  const goBack = () => {
    playSound('ui_back', 0.6, 100);
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <View style={styles.row}>
      {back ? (
        <Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          {({ pressed }) => (
            <ChamferPanel
              cut={8}
              padding={0}
              fill={pressed ? 'rgba(54,226,244,0.18)' : 'rgba(6,8,13,0.7)'}
              edge={color}
              style={styles.back}
            >
              <Text style={[styles.chev, { color }]}>‹</Text>
            </ChamferPanel>
          )}
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        {kicker ? <Text style={[styles.kicker, { color }]}>{kicker.toUpperCase()}</Text> : null}
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
          {title.toUpperCase()}
        </Text>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, marginBottom: SPACE.lg },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chev: { fontSize: 32, lineHeight: 34, fontFamily: FONT.uiBold, marginTop: -3 },
  kicker: { fontFamily: FONT.displayMed, fontSize: 10, letterSpacing: 3, opacity: 0.85 },
  title: { fontFamily: FONT.display, fontSize: 24, color: T.text, letterSpacing: 1.5 },
});
