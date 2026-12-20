/**
 * In-raid backpack: see your gear, use meds/gadgets, swap in weapons, shields and
 * attachments you found, drop things, hand found loot to a crewmate within 3 m, reload,
 * and change sound/haptics/weapon-model options. The "Tinker" tab lists field recipes
 * and what your backpack already holds for them (crafting happens at the Workbench:
 * the backpack is host-owned raid state, so nothing is crafted mid-raid).
 */
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { reloadWeapon } from '../fx/director';
import { playSound } from '../fx/sound';
import { backpackSlots, weaponStats } from '../game/combat';
import { FIELD_RECIPES, costFor } from '../game/crafting';
import { dist } from '../game/geo';
import { countOf, totalPoints } from '../game/inventory';
import { NO_PERKS } from '../game/perks';
import { HANDOFF_RANGE } from '../game/raid';
import { ATTACHMENT_SLOTS, ItemStack, RARITY_INFO, getItem, isAttachment, isWeapon, itemLabel } from '../game/items';
import { PlayerState } from '../game/types';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Bar, C, ItemTile } from './kit';
import { FONT, T } from './theme';
import { useState } from 'react';

type Selected = { item: ItemStack; where: 'pack' | 'quick' | 'stowed' | 'loadout' };

export function RaidInventory({ visible, onClose, me }: { visible: boolean; onClose: () => void; me: PlayerState }) {
  const dispatch = useSession((s) => s.dispatch);
  const prefs = useProfile((s) => s.prefs);
  const setPrefs = useProfile((s) => s.setPrefs);
  const raid = useSession((s) => s.raid);
  const [sel, setSel] = useState<Selected | null>(null);
  const [tab, setTab] = useState<'pack' | 'tinker'>('pack');
  const crew = me.crew ?? me.team;
  const mates = Object.values(raid?.players ?? {}).filter(
    (p) => p.id !== me.id && (p.crew ?? p.team) === crew && !p.downed && !p.out && !p.extracted && dist(p.pos, me.pos) <= HANDOFF_RANGE,
  );

  const weapon = me.loadout.weapon;
  const stats = weaponStats(weapon, me.loadout.attachments);
  const wdef = weapon ? getItem(weapon.defId) : null;
  const pick = (item: ItemStack, where: Selected['where']) => {
    playSound('tap');
    setSel(sel?.item.uid === item.uid ? null : { item, where });
  };
  const act = (fn: () => void) => {
    fn();
    setSel(null);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>BACKPACK</Text>
            <Text style={styles.dim}>
              {me.backpack.length}/{backpackSlots(me)} slots · worth {totalPoints(me.backpack)} pts
            </Text>
            <View style={styles.tabs}>
              {(['pack', 'tinker'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => {
                    playSound('tap');
                    setTab(t);
                  }}
                  style={[styles.tab, tab === t && styles.tabOn]}
                >
                  <Text style={[styles.tabText, tab === t && { color: T.bgDeep }]}>{t === 'pack' ? '🎒 GEAR' : '🔧 TINKER'}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={onClose} style={styles.close} hitSlop={12}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {tab === 'tinker' ? (
            <Tinker me={me} />
          ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            {/* Loadout */}
            <Text style={styles.h2}>Equipped</Text>
            <View style={styles.row}>
              {weapon ? (
                <ItemTile item={weapon} onPress={() => pick(weapon, 'loadout')} badge="WEAPON" />
              ) : (
                <EmptyTile label="Fists" />
              )}
              {me.loadout.shield ? (
                <ItemTile item={me.loadout.shield} onPress={() => pick(me.loadout.shield!, 'loadout')} badge="SHIELD" />
              ) : (
                <EmptyTile label="No shield" />
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.stat}>
                  {stats.damage} dmg · {stats.range} m · {stats.fireRate}/s
                </Text>
                <Text style={styles.stat}>
                  Ammo {me.ammo}/{stats.magSize}
                </Text>
                <Bar value={me.shield} max={Math.max(1, me.maxShield)} color="#3D8BFF" label={`Shield ${Math.ceil(me.shield)}`} />
                <Pressable style={styles.smallBtn} onPress={() => reloadWeapon()}>
                  <Text style={styles.smallBtnText}>🔄 Reload</Text>
                </Pressable>
              </View>
            </View>
            {wdef && isWeapon(wdef) && (
              <View style={[styles.row, { marginTop: 8 }]}>
                {ATTACHMENT_SLOTS.filter((slot) => wdef.slots.includes(slot)).map((slot) => {
                  const att = me.loadout.attachments.find((a) => a.uid === weapon?.attachments?.[slot]);
                  return att ? (
                    <ItemTile key={slot} item={att} onPress={() => pick(att, 'loadout')} badge={slot.toUpperCase()} />
                  ) : (
                    <EmptyTile key={slot} label={`${slot} slot`} />
                  );
                })}
              </View>
            )}

            {me.loadout.quick.length > 0 && (
              <>
                <Text style={styles.h2}>Quick items</Text>
                <View style={styles.row}>
                  {me.loadout.quick.map((q) => (
                    <ItemTile key={q.uid} item={q} onPress={() => pick(q, 'quick')} />
                  ))}
                </View>
              </>
            )}

            <Text style={styles.h2}>Found this raid</Text>
            {me.backpack.length === 0 ? (
              <Text style={styles.dim}>Nothing yet. Open chests to fill your backpack!</Text>
            ) : (
              <View style={styles.row}>
                {me.backpack.map((b) => (
                  <ItemTile key={b.uid} item={b} onPress={() => pick(b, 'pack')} badge={sel?.item.uid === b.uid ? '●' : undefined} />
                ))}
              </View>
            )}
            <Text style={[styles.dim, { marginTop: 6 }]}>Extract at the Lift Beacon to keep these. If you go down you drop half.</Text>

            {me.stowed.length > 0 && (
              <>
                <Text style={styles.h2}>Your gear (safe)</Text>
                <View style={styles.row}>
                  {me.stowed.map((b) => (
                    <ItemTile key={b.uid} item={b} onPress={() => pick(b, 'stowed')} />
                  ))}
                </View>
              </>
            )}

            {/* Selected item actions */}
            {sel && <ItemActions sel={sel} me={me} mates={mates} act={act} dispatch={dispatch} />}

            <Text style={styles.h2}>Options</Text>
            <Toggle label="🔊 Sound effects" value={prefs.sound} onChange={(v) => setPrefs({ sound: v })} />
            {prefs.sound && (
              <View style={[styles.row, { alignItems: 'center' }]}>
                <Text style={styles.stat}>Volume</Text>
                {[0.3, 0.6, 0.9, 1].map((v) => (
                  <Pressable
                    key={v}
                    onPress={() => {
                      setPrefs({ volume: v });
                      setTimeout(() => playSound('hitmarker'), 30);
                    }}
                    style={[styles.chip, Math.abs(prefs.volume - v) < 0.05 && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, Math.abs(prefs.volume - v) < 0.05 && { color: '#1A1300' }]}>{Math.round(v * 100)}%</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Toggle label="📳 Vibration" value={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} />
            <Toggle label="🔫 Show weapon in AR" value={prefs.showWeapon} onChange={(v) => setPrefs({ showWeapon: v })} />
          </ScrollView>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function ItemActions({
  sel,
  me,
  mates,
  act,
  dispatch,
}: {
  sel: Selected;
  me: PlayerState;
  mates: PlayerState[];
  act: (fn: () => void) => void;
  dispatch: ReturnType<typeof useSession.getState>['dispatch'];
}) {
  const { item, where } = sel;
  const def = getItem(item.defId);
  const canUse = (def.category === 'med' || def.category === 'gadget') && where !== 'loadout';
  const weaponDef = me.loadout.weapon ? getItem(me.loadout.weapon.defId) : null;
  const canEquip =
    (where === 'pack' || where === 'stowed') &&
    (isWeapon(def) ||
      def.category === 'shield' ||
      (isAttachment(def) && !!weaponDef && isWeapon(weaponDef) && weaponDef.slots.includes(def.slot)));
  const canDrop = where === 'pack';
  const canGive = where === 'pack' && !me.brought.includes(item.uid);
  const detail =
    def.category === 'med'
      ? [def.heal && `+${def.heal} HP`, def.shield && `+${def.shield} shield`].filter(Boolean).join(' · ')
      : def.category === 'shield'
        ? `${def.shield} shield`
        : isWeapon(def)
          ? `${def.class} · ${def.stats.damage} dmg · ${def.stats.range} m`
          : isAttachment(def)
            ? `${def.slot} attachment${weaponDef && isWeapon(weaponDef) && !weaponDef.slots.includes(def.slot) ? ` (doesn't fit your ${weaponDef.name})` : ''}`
            : def.category === 'gadget'
              ? def.effect
              : def.category === 'valuable'
                ? `${def.points} pts`
                : '';

  return (
    <View style={[styles.actions, { borderColor: RARITY_INFO[item.rarity].color }]}>
      <Text style={styles.actTitle}>
        {def.icon} {itemLabel(item)}
      </Text>
      <Text style={styles.dim}>{def.blurb}</Text>
      {detail ? <Text style={styles.stat}>{detail}</Text> : null}
      <View style={[styles.row, { marginTop: 8 }]}>
        {canUse && (
          <ActBtn label="Use" color={C.good} onPress={() => act(() => dispatch({ type: 'useItem', uid: item.uid }))} />
        )}
        {canEquip && <ActBtn label="Equip" color={C.accent} onPress={() => act(() => dispatch({ type: 'equip', uid: item.uid }))} />}
        {canDrop && <ActBtn label="Drop" color={C.danger} onPress={() => act(() => dispatch({ type: 'drop', uid: item.uid }))} />}
        {canGive &&
          mates.map((m) => (
            <ActBtn
              key={m.id}
              label={`Give → ${m.name}`}
              color={T.edge}
              onPress={() => act(() => dispatch({ type: 'handoff', uid: item.uid, toPlayerId: m.id }))}
            />
          ))}
        {where === 'loadout' && <Text style={styles.dim}>Equipped. Pick something from your backpack to swap it.</Text>}
      </View>
      {canGive && mates.length === 0 && <Text style={[styles.dim, { marginTop: 6 }]}>Stand within {HANDOFF_RANGE} m of a crewmate to hand this over.</Text>}
    </View>
  );
}

/** Field recipes and what the backpack already holds toward them. */
function Tinker({ me }: { me: PlayerState }) {
  const perks = me.perks ?? NO_PERKS;
  const dispatch = useSession((s) => s.dispatch);
  const bag = me.backpack;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 10, paddingTop: 10 }}>
      <Text style={styles.dim}>
        Field blueprints: build these right now from materials in your backpack. Bigger builds wait for the Workbench.
      </Text>
      {FIELD_RECIPES.map((r) => {
        const out = r.output ? getItem(r.output.defId) : null;
        const cost = costFor(r, perks);
        const ready = cost.every((c) => countOf(bag, c.defId) >= c.qty);
        return (
          <View key={r.id} style={[styles.recipe, ready && { borderColor: T.good }]}>
            <Text style={{ fontSize: 26 }}>{out?.icon ?? '🔧'}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.recipeName}>{out?.name ?? r.id}</Text>
              <Text style={styles.dim}>
                {cost.map((c) => `${getItem(c.defId).name} ${Math.min(countOf(bag, c.defId), c.qty)}/${c.qty}`).join(' · ')}
              </Text>
            </View>
            {ready ? (
              <Pressable
                style={[styles.actBtn, { backgroundColor: T.good }]}
                onPress={() => {
                  playSound('craft');
                  dispatch({ type: 'craftField', recipeId: r.id });
                }}
              >
                <Text style={styles.actBtnText}>CRAFT</Text>
              </Pressable>
            ) : (
              <Text style={[styles.recipeTag, { color: T.faint }]}>NEED MATS</Text>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

function ActBtn({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.actBtn, { backgroundColor: color }]}>
      <Text style={styles.actBtnText}>{label}</Text>
    </Pressable>
  );
}

function EmptyTile({ label }: { label: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.dim}>{label}</Text>
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={styles.stat}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.accent }} />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 14 },
  header: { paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  title: { color: T.edge, fontSize: 20, fontFamily: FONT.display, letterSpacing: 2 },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 10 },
  tab: { paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: T.edgeDim },
  tabOn: { backgroundColor: T.edge, borderColor: T.edge },
  tabText: { color: T.edge, fontFamily: FONT.displayBold, fontSize: 11, letterSpacing: 1 },
  recipe: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line },
  recipeName: { color: T.text, fontFamily: FONT.uiBold, fontSize: 16 },
  recipeTag: { fontFamily: FONT.displayBold, fontSize: 10 },
  close: { position: 'absolute', right: 0, top: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: C.panelHi, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: C.text, fontSize: 18, fontWeight: '900' },
  h2: { color: C.text, fontSize: 16, fontWeight: '800', marginTop: 16, marginBottom: 8 },
  dim: { color: C.dim, fontSize: 13 },
  stat: { color: C.text, fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  empty: { width: 96, height: 104, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: C.line, alignItems: 'center', justifyContent: 'center', padding: 6 },
  smallBtn: { backgroundColor: C.panelHi, borderRadius: 10, paddingVertical: 7, alignItems: 'center', marginTop: 4 },
  smallBtnText: { color: C.text, fontWeight: '800' },
  actions: { marginTop: 14, padding: 12, borderRadius: 14, borderWidth: 2, backgroundColor: C.panel, gap: 2 },
  actTitle: { color: C.text, fontSize: 17, fontWeight: '900' },
  actBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12 },
  actBtnText: { color: '#111', fontWeight: '900', fontSize: 15 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, backgroundColor: C.panelHi },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.text, fontWeight: '700', fontSize: 12 },
});
