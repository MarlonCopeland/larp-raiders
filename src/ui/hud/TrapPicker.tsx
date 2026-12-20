/**
 * Trap button + picker. Lists traps in your quick slots and backpack, shows how
 * many you have out vs. your limit (Trap Savvy raises it), and places the chosen
 * one where you stand (the host checks range, walkability and the limit).
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../../fx/sound';
import { Vec2 } from '../../game/geo';
import { ItemStack, TRAP_INFO, getItem, isTrap } from '../../game/items';
import { NO_PERKS } from '../../game/perks';
import { activeTrapsOf } from '../../game/traps';
import { PlayerState, RaidState } from '../../game/types';
import { useSession } from '../../state/session';
import { FONT, T } from '../theme';
import { HUD_BG, HudLabel, HudNum, HudPanel } from './HudPanel';

export function trapStacks(me: PlayerState): ItemStack[] {
  return [...me.loadout.quick, ...me.backpack].filter((s) => isTrap(getItem(s.defId)));
}

export function TrapButton({ raid, me, myId, pos, disabled }: { raid: RaidState; me: PlayerState; myId: string; pos: Vec2; disabled?: boolean }) {
  const dispatch = useSession((s) => s.dispatch);
  const [open, setOpen] = useState(false);
  const stacks = trapStacks(me);
  const count = stacks.reduce((n, s) => n + s.qty, 0);
  const active = activeTrapsOf(raid, myId).length;
  const limit = (me.perks ?? NO_PERKS).trapLimit;
  if (!count && !active) return null;

  const place = (s: ItemStack) => {
    playSound('tap');
    dispatch({ type: 'placeTrap', uid: s.uid, pos: { x: pos.x, y: pos.y } });
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          playSound('tap');
          setOpen(true);
        }}
        disabled={disabled}
        style={[styles.btn, disabled && { opacity: 0.4 }]}
        accessibilityLabel="Place a trap"
      >
        <Text style={{ fontSize: 20 }}>🪤</Text>
        <Text style={[styles.count, active >= limit && { color: T.danger }]}>
          {active}/{limit}
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable onPress={() => {}}>
            <HudPanel style={styles.sheet} edge={T.amber}>
              <View style={styles.head}>
                <Text style={styles.title}>SET A TRAP</Text>
                <HudNum size={14} color={active >= limit ? T.danger : T.text}>
                  {active}/{limit} ACTIVE
                </HudNum>
              </View>
              <HudLabel>Placed where you stand. Traps never hurt players.</HudLabel>
              {active >= limit && <HudLabel color={T.danger}>Trap limit reached — wait for one to trigger or expire.</HudLabel>}
              <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
                {stacks.length === 0 && <HudLabel>No traps left. Craft more at the Workbench.</HudLabel>}
                {stacks.map((s) => {
                  const def = getItem(s.defId);
                  const info = isTrap(def) ? TRAP_INFO[def.trap] : null;
                  return (
                    <Pressable key={s.uid} onPress={() => place(s)} disabled={active >= limit} style={[styles.item, active >= limit && { opacity: 0.4 }]}>
                      <Text style={{ fontSize: 26 }}>{def.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>
                          {def.name} {s.qty > 1 ? `×${s.qty}` : ''}
                        </Text>
                        <Text style={styles.blurb} numberOfLines={2}>
                          {info ? `${info.damage ? `${info.damage} dmg · ` : ''}${info.radius} m · ${Math.round(info.durationMs / 1000)} s` : def.blurb}
                        </Text>
                      </View>
                      <Text style={styles.go}>PLACE</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </HudPanel>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  btn: { width: 52, height: 52, backgroundColor: HUD_BG, borderWidth: 1, borderColor: T.amber, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', bottom: 1, right: 3, color: T.text, fontFamily: FONT.displayBold, fontSize: 10 },
  backdrop: { flex: 1, backgroundColor: '#000A', justifyContent: 'center', padding: 20 },
  sheet: { padding: 14, gap: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: T.amber, fontFamily: FONT.display, fontSize: 16, letterSpacing: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line },
  name: { color: T.text, fontFamily: FONT.uiBold, fontSize: 16 },
  blurb: { color: T.dim, fontFamily: FONT.uiMed, fontSize: 13 },
  go: { color: T.amber, fontFamily: FONT.displayBold, fontSize: 12 },
});
