import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { weaponStats } from '../game/combat';
import { countOf } from '../game/inventory';
import {
  AttachmentSlot,
  Category,
  ItemStack,
  RARITY_INFO,
  UPGRADE_COSTS,
  getItem,
  isAttachment,
  isWeapon,
  itemLabel,
} from '../game/items';
import { useProfile } from '../state/profile';
import { Body, Button, C, Card, H2, ItemTile, Screen, Title } from '../ui/kit';

const ORDER: Category[] = ['weapon', 'attachment', 'shield', 'med', 'gadget', 'valuable', 'key'];
const CAT_LABEL: Record<Category, string> = {
  weapon: 'Weapons',
  attachment: 'Attachments',
  shield: 'Shields',
  med: 'Med',
  gadget: 'Gadgets',
  valuable: 'Valuables',
  key: 'Keys',
};

export default function Stash() {
  const p = useProfile();
  const [selected, setSelected] = useState<ItemStack | null>(null);
  const find = (u?: string) => p.stash.find((s) => s.uid === u) ?? null;
  const weapon = find(p.equipped.weapon);
  const shield = find(p.equipped.shield);
  const stats = weaponStats(weapon, p.stash);

  const badge = (s: ItemStack) =>
    s.uid === p.equipped.weapon || s.uid === p.equipped.shield || p.equipped.quick.includes(s.uid)
      ? 'EQUIPPED'
      : p.stash.some((w) => Object.values(w.attachments ?? {}).includes(s.uid))
        ? 'ON GUN'
        : undefined;

  return (
    <Screen>
      <Title sub="What you equip comes with you. Equipped gear is never lost.">Stash & Loadout</Title>

      <Card>
        <Body>
          🔫 {weapon ? itemLabel(weapon) : 'No weapon (fists!)'}
          {weapon ? `  ·  ${stats.damage} dmg · ${stats.range} m · ${stats.fireRate}/s · mag ${stats.magSize}` : ''}
        </Body>
        {weapon && isWeapon(getItem(weapon.defId)) && (
          <Body dim style={{ marginTop: 4 }}>
            Slots:{' '}
            {(getItem(weapon.defId) as any).slots
              .map((slot: AttachmentSlot) => `${slot} ${weapon.attachments?.[slot] ? '✅ ' + itemLabel(find(weapon.attachments[slot])!) : '—'}`)
              .join(' · ')}
          </Body>
        )}
        <Body style={{ marginTop: 6 }}>🛡️ {shield ? itemLabel(shield) : 'No shield'}</Body>
        <Body style={{ marginTop: 6 }}>
          ⚡ Quick slots: {p.equipped.quick.map((u) => find(u)).filter(Boolean).map((s) => itemLabel(s!)).join(', ') || 'empty'} ({p.equipped.quick.length}/4)
        </Body>
      </Card>

      {ORDER.map((cat) => {
        const items = p.stash.filter((s) => getItem(s.defId).category === cat);
        if (!items.length) return null;
        return (
          <View key={cat}>
            <H2>{CAT_LABEL[cat]}</H2>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {items.map((s) => (
                <ItemTile key={s.uid} item={s} badge={badge(s)} onPress={() => setSelected(s)} />
              ))}
            </View>
          </View>
        );
      })}

      <Button label="Done" style={{ marginTop: 24 }} onPress={() => router.back()} />

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <Pressable style={{ flex: 1, backgroundColor: '#000A' }} onPress={() => setSelected(null)} />
        {selected && <ItemSheet item={find(selected.uid) ?? selected} close={() => setSelected(null)} />}
      </Modal>
    </Screen>
  );
}

function ItemSheet({ item, close }: { item: ItemStack; close: () => void }) {
  const p = useProfile();
  const def = getItem(item.defId);
  const equippedWeapon = p.stash.find((s) => s.uid === p.equipped.weapon);
  const isEquipped = item.uid === p.equipped.weapon || item.uid === p.equipped.shield || p.equipped.quick.includes(item.uid);
  const canEquip = ['weapon', 'shield', 'med', 'gadget'].includes(def.category);
  const nextCost = isWeapon(def) && item.tier < 4 ? UPGRADE_COSTS[item.tier + 1] : null;
  const canAfford = nextCost?.every((c) => countOf(p.stash, c.defId) >= c.qty);

  return (
    <View style={{ backgroundColor: C.panel, padding: 20, paddingBottom: 40, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
      <Body style={{ fontSize: 26, fontWeight: '900', color: RARITY_INFO[item.rarity].color }}>
        {def.icon} {itemLabel(item)}
      </Body>
      <Body dim>
        {RARITY_INFO[item.rarity].label} {isWeapon(def) ? def.class : def.category}
        {item.qty > 1 ? ` · ×${item.qty}` : ''}
      </Body>
      <Body style={{ marginVertical: 10 }}>{def.blurb}</Body>
      {isWeapon(def) && (
        <Body dim>
          {(() => {
            const s = weaponStats(item, p.stash);
            return `${s.damage} dmg · ${s.range} m range · ${s.fireRate} shots/s · mag ${s.magSize} · reload ${s.reload}s`;
          })()}
        </Body>
      )}
      {isAttachment(def) && (
        <Body dim>
          {def.slot} slot ·{' '}
          {Object.entries(def.perTier)
            .map(([k, v]) => `${v! > 0 ? '+' : ''}${Math.round(v! * item.tier * 100)}% ${k}`)
            .join(', ')}
        </Body>
      )}

      {canEquip && (
        <Button
          label={isEquipped ? 'Unequip' : 'Equip'}
          kind={isEquipped ? 'secondary' : 'primary'}
          onPress={() => (isEquipped ? p.unequip(item.uid) : p.equip(item.uid))}
        />
      )}
      {isAttachment(def) &&
        equippedWeapon &&
        (() => {
          const wd = getItem(equippedWeapon.defId);
          if (!isWeapon(wd) || !wd.slots.includes(def.slot)) return <Body dim>Your equipped weapon has no {def.slot} slot.</Body>;
          const on = equippedWeapon.attachments?.[def.slot] === item.uid;
          return (
            <Button
              label={on ? `Remove from ${wd.name}` : `Attach to ${wd.name}`}
              onPress={() => (on ? p.detach(equippedWeapon.uid, def.slot) : p.attach(equippedWeapon.uid, item.uid))}
            />
          );
        })()}
      {nextCost && (
        <Button
          kind="secondary"
          disabled={!canAfford}
          label={`Upgrade to Mk ${['I', 'II', 'III', 'IV'][item.tier]}: ${nextCost.map((c) => `${c.qty}× ${getItem(c.defId).name}`).join(' + ')}`}
          onPress={() => p.upgradeWeapon(item.uid)}
        />
      )}
      <Button label="Close" kind="secondary" onPress={close} />
    </View>
  );
}
