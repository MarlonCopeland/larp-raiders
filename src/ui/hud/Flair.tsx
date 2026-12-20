/**
 * Campaign cosmetics (§10): the Ch3 crew banner (a small pennant in team color next to a
 * name) and the Ch5 "Signalbearer" title line. Only known for the local player — other
 * players' unlocks aren't synced.
 */
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { selectHasCrewBanner, selectTitle, useProfile } from '../../state/profile';
import { FONT, T } from '../theme';

/** My own cosmetics, from the profile. */
export function useMyFlair() {
  const banner = useProfile(selectHasCrewBanner);
  const title = useProfile(selectTitle);
  return { banner, title };
}

/** A small pennant (flag on a pole) in the team color, with a light stripe. */
export function CrewBanner({ color, size = 18, style }: { color: string; size?: number; style?: StyleProp<ViewStyle> }) {
  const w = size * 0.8;
  const h = size * 0.7;
  return (
    <View style={[{ width: w + 2, height: size, flexDirection: 'row' }, style]} accessibilityLabel="Crew banner">
      <View style={{ width: 2, height: size, backgroundColor: T.text, opacity: 0.85 }} />
      <View>
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: w,
            borderLeftColor: color,
            borderTopWidth: h / 2,
            borderBottomWidth: h / 2,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
        <View style={[styles.stripe, { top: h / 2 - 1, width: w * 0.55 }]} />
      </View>
    </View>
  );
}

/** "✦ SIGNALBEARER" under a name. */
export function TitleLine({ title, color = T.amber, size = 11 }: { title: string; color?: string; size?: number }) {
  return <Text style={[styles.title, { color, fontSize: size }]}>✦ {title.toUpperCase()}</Text>;
}

const styles = StyleSheet.create({
  stripe: { position: 'absolute', left: 0, height: 2, backgroundColor: 'rgba(255,255,255,0.75)' },
  title: { fontFamily: FONT.displayBold, letterSpacing: 2, marginTop: 1 },
});
