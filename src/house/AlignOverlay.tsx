/**
 * RN overlay for any AR screen in House mode: "Look at the Home Base card" until the
 * room frame is known, then a small "Aligned ✓" chip (tap to re-align hint).
 * Every ViroARSceneNavigator mount is a NEW AR session, so the raid screen must align
 * again even if the player already used the house-align screen in the lobby.
 */
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { T } from '../ui/theme';
import { MARKER_IMAGE } from './marker';
import { useRoomFrame } from './store';

/** After this long without seeing the card, suggest a re-align (drift builds up). */
export const STALE_MS = 4 * 60_000;

export function AlignOverlay({ compact = false }: { compact?: boolean }) {
  const frame = useRoomFrame((s) => s.frame);
  const lastSeen = useRoomFrame((s) => s.lastSeen);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(id);
  }, []);

  if (!frame) {
    return (
      <View pointerEvents="none" style={styles.center}>
        <View style={styles.panel}>
          <Image source={MARKER_IMAGE} style={styles.thumb} />
          <Text style={styles.big}>Look at the Home Base card</Text>
          <Text style={styles.small}>Point your camera at the card on the floor until it glows. Everyone shares its position.</Text>
        </View>
      </View>
    );
  }
  const stale = now - lastSeen > STALE_MS;
  return (
    <View pointerEvents="none" style={[styles.chip, stale && { borderColor: T.amber }]}>
      <Text style={[styles.chipText, { color: stale ? T.amber : T.good }]}>
        {stale ? 'Re-align: look at the card' : compact ? '✓ Aligned' : `✓ Aligned to Home Base (${frame.samples})`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  panel: { backgroundColor: 'rgba(6,8,13,0.82)', borderColor: T.edge, borderWidth: 1, padding: 16, maxWidth: 320, alignItems: 'center', borderRadius: 10 },
  thumb: { width: 96, height: 96, marginBottom: 10, borderRadius: 4 },
  big: { color: T.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  small: { color: T.dim, fontSize: 13, marginTop: 6, textAlign: 'center' },
  chip: { position: 'absolute', top: 8, alignSelf: 'center', backgroundColor: 'rgba(6,8,13,0.7)', borderColor: T.good, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, fontWeight: '700' },
});
