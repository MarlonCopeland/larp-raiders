/** Themed bottom sheet (Modal) with a dimmed backdrop, chamfered top and a title row. */
import { ReactNode, useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel } from './ChamferPanel';

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  accent = T.edge,
  icon,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  accent?: string;
  icon?: string;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (visible) playSound('ui_open', 0.6, 100);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <ChamferPanel
          corners="top"
          cut={18}
          fill="rgba(14,21,32,0.98)"
          edge={accent}
          edgeWidth={1.5}
          glow
          padding={0}
          style={{ maxHeight: '86%' }}
        >
          <View style={[styles.grip, { backgroundColor: accent }]} />
          <ScrollView contentContainerStyle={{ padding: SPACE.xl, paddingTop: SPACE.md, paddingBottom: SPACE.xl + insets.bottom }}>
            {title ? (
              <View style={styles.head}>
                {icon ? <Text style={styles.icon}>{icon}</Text> : null}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: accent }]}>{title}</Text>
                  {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
                </View>
              </View>
            ) : null}
            {children}
          </ScrollView>
        </ChamferPanel>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(3,5,9,0.72)' },
  grip: { alignSelf: 'center', width: 48, height: 4, borderRadius: 2, marginTop: SPACE.sm, opacity: 0.7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, marginBottom: SPACE.sm },
  icon: { fontSize: 40 },
  title: { fontFamily: FONT.displayBold, fontSize: 20, letterSpacing: 1 },
  sub: { fontFamily: FONT.ui, fontSize: 15, color: T.dim, marginTop: 2 },
});
