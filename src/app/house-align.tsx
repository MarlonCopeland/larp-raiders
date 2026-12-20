/**
 * House align check (every player, before a House Raid): look at the Home Base card
 * until it shows "Aligned ✓". This proves the card is visible/printed right on this phone.
 * Note: the raid screen opens a new AR session, so it aligns once more there (quickly,
 * via <MarkerAlign/> + <AlignOverlay/>), but this check catches problems in the lobby.
 *   /house-align?next=/raid   → go there when aligned and the player taps Continue
 */
import { ViroARSceneNavigator } from '@reactvision/react-viro';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HouseAlignScene } from '../ar/HouseScanScene';
import { AlignOverlay } from '../house/AlignOverlay';
import { useRoomFrame } from '../house/store';
import { Button } from '../ui/kit';
import { T } from '../ui/theme';

export default function HouseAlign() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const frame = useRoomFrame((s) => s.frame);

  useEffect(() => {
    useRoomFrame.getState().reset();
  }, []);

  const navigator = useMemo(
    () => <ViroARSceneNavigator style={StyleSheet.absoluteFill} autofocus worldAlignment="Gravity" initialScene={{ scene: HouseAlignScene as any }} />,
    [],
  );

  const done = () => {
    if (next) router.replace(next as any);
    else router.back();
  };

  return (
    <View style={styles.fill}>
      {navigator}
      <AlignOverlay />
      <SafeAreaView style={styles.overlay} edges={['bottom']} pointerEvents="box-none">
        <View style={styles.panel}>
          <Text style={[styles.status, { color: frame ? T.good : T.edge }]}>{frame ? 'Aligned ✓' : 'Searching for the card…'}</Text>
          <Text style={styles.small}>
            {frame
              ? 'This phone can see the Home Base card. You are ready for the House Raid.'
              : 'Stand over the card and point the camera straight down at it, in good light.'}
          </Text>
          <View style={styles.row}>
            <Pressable onPress={() => router.back()} style={styles.ghost}>
              <Text style={styles.ghostText}>Back</Text>
            </Pressable>
            <Button label="Continue" onPress={done} disabled={!frame} style={{ flex: 1 }} />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' },
  panel: { margin: 12, padding: 14, backgroundColor: 'rgba(6,8,13,0.8)', borderColor: T.edgeDim, borderWidth: 1, borderRadius: 10, gap: 8 },
  status: { fontSize: 20, fontWeight: '800' },
  small: { color: T.dim, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ghost: { paddingHorizontal: 14, paddingVertical: 12 },
  ghostText: { color: T.dim, fontSize: 15, fontWeight: '700' },
});
