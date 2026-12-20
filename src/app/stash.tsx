/** The Workshop: Loadout · Stash · Workbench (crafting) · Skills. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../fx/sound';
import { weaponStats } from '../game/combat';
import { CraftCheck, Recipe, RecipeKind, benchTierFor, canCraft, getRecipe, workbench } from '../game/crafting';
import { QUICK_SLOTS, countOf } from '../game/inventory';
import { ATTACHMENT_SLOTS, AttachmentSlot, Category, ItemStack, RARITY_INFO, getItem, isAttachment, isWeapon, itemLabel } from '../game/items';
import { BRANCH_INFO, RESPEC_COST, SKILLS, SkillBranch, SkillDef, learnBlocker, rankOf } from '../game/progression';
import { selectCraftContext, selectSkillPoints, useProfile } from '../state/profile';
import {
  Badge,
  Body,
  Button,
  ChamferPanel,
  Chips,
  H2,
  ItemTile,
  NarratorLine,
  Screen,
  Sheet,
  StatPill,
  TabBar,
  TopBar,
  alpha,
} from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

type Tab = 'loadout' | 'stash' | 'bench' | 'skills';
const TABS: Tab[] = ['loadout', 'stash', 'bench', 'skills'];

const ORDER: Category[] = ['weapon', 'attachment', 'shield', 'med', 'gadget', 'trap', 'material', 'valuable', 'key'];
const CAT_LABEL: Record<Category, string> = {
  weapon: 'Weapons',
  attachment: 'Attachments',
  shield: 'Shields',
  med: 'Med',
  gadget: 'Gadgets',
  trap: 'Traps',
  material: 'Materials',
  valuable: 'Valuables',
  key: 'Keys',
};
const CAT_ICON: Record<Category, string> = {
  weapon: '🔫',
  attachment: '🔧',
  shield: '🛡️',
  med: '🧃',
  gadget: '💨',
  trap: '🪤',
  material: '🔩',
  valuable: '💎',
  key: '🗝️',
};
const SLOT_ICON: Record<AttachmentSlot, string> = { muzzle: '🔇', optic: '🔭', mag: '🥫', grip: '✊' };
const MK = ['I', 'II', 'III', 'IV'];

export default function Workshop() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.includes(params.tab as Tab) ? (params.tab as Tab) : 'loadout');
  const [selected, setSelected] = useState<string | null>(null);
  const p = useProfile();
  const sp = selectSkillPoints(p);
  const selItem = selected ? p.stash.find((s) => s.uid === selected) ?? null : null;

  return (
    <Screen
      tint={T.amber}
      header={
        <>
          <TopBar
            title="Workshop"
            kicker="Tinkerer base"
            right={<StatPill icon="🪙" value={p.scrip} color={T.scrip} compact />}
          />
          <TabBar<Tab>
            tabs={[
              { key: 'loadout', label: 'Loadout', icon: '🎽' },
              { key: 'stash', label: 'Stash', icon: '📦' },
              { key: 'bench', label: 'Bench', icon: '🛠️' },
              { key: 'skills', label: 'Skills', icon: '✨', badge: sp > 0 ? sp : undefined },
            ]}
            value={tab}
            onChange={setTab}
            color={T.amber}
          />
        </>
      }
    >
      {tab === 'loadout' && <LoadoutTab onSelect={setSelected} goStash={() => setTab('stash')} />}
      {tab === 'stash' && <StashTab onSelect={setSelected} />}
      {tab === 'bench' && <BenchTab onSelect={setSelected} />}
      {tab === 'skills' && <SkillsTab />}

      <Sheet
        visible={!!selItem}
        onClose={() => setSelected(null)}
        title={selItem ? itemLabel(selItem) : ''}
        subtitle={selItem ? subtitleFor(selItem) : undefined}
        icon={selItem ? getItem(selItem.defId).icon : undefined}
        accent={selItem ? RARITY_INFO[selItem.rarity].color : T.edge}
      >
        {selItem && <ItemSheet item={selItem} close={() => setSelected(null)} />}
      </Sheet>
    </Screen>
  );
}

function subtitleFor(item: ItemStack) {
  const def = getItem(item.defId);
  return `${RARITY_INFO[item.rarity].label} ${isWeapon(def) ? def.class : CAT_LABEL[def.category] ?? def.category}${item.qty > 1 ? ` · ×${item.qty}` : ''}`;
}

// ---------------------------------------------------------------------------
// Loadout
// ---------------------------------------------------------------------------

function Slot({ item, icon, label, onPress, color = T.edgeDim, size = 72 }: { item: ItemStack | null; icon: string; label: string; onPress: () => void; color?: string; size?: number }) {
  const c = item ? RARITY_INFO[item.rarity].color : color;
  return (
    <Pressable
      onPress={() => {
        playSound('tap', 0.45, 60);
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={item ? `${label}: ${itemLabel(item)}` : `${label}: empty`}
      style={{ alignItems: 'center', width: size + 6 }}
    >
      <ChamferPanel
        cut={9}
        padding={0}
        edge={item ? c : alpha(T.edge, 0.3)}
        fill={item ? alpha(c, 0.12) : 'rgba(6,8,13,0.7)'}
        glow={!!item}
        sheen={false}
        style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ fontSize: size * 0.4, opacity: item ? 1 : 0.3 }}>{item ? getItem(item.defId).icon : icon}</Text>
        {item && item.qty > 1 ? <Text style={styles.slotQty}>×{item.qty}</Text> : null}
        {!item ? <Text style={styles.slotPlus}>+</Text> : null}
      </ChamferPanel>
      <Text style={styles.slotLabel} numberOfLines={1}>
        {item ? itemLabel(item) : label}
      </Text>
    </Pressable>
  );
}

function LoadoutTab({ onSelect, goStash }: { onSelect: (uid: string) => void; goStash: () => void }) {
  const p = useProfile();
  const find = (u?: string) => p.stash.find((s) => s.uid === u) ?? null;
  const weapon = find(p.equipped.weapon);
  const shield = find(p.equipped.shield);
  const stats = weaponStats(weapon, p.stash);
  const wdef = weapon ? getItem(weapon.defId) : null;
  const slots = wdef && isWeapon(wdef) ? wdef.slots : [];
  const quick = p.equipped.quick.map((u) => find(u));

  return (
    <>
      <NarratorLine line="What you equip comes with you. Equipped gear is never lost — only backpack loot is at risk." />

      <H2 color={T.amber}>Primary</H2>
      <ChamferPanel edge={weapon ? RARITY_INFO[weapon.rarity].color : T.line} glow={!!weapon} cut={16}>
        <Pressable onPress={() => (weapon ? onSelect(weapon.uid) : goStash())} style={styles.weaponRow} accessibilityRole="button">
          <View style={[styles.weaponIcon, { borderColor: weapon ? alpha(RARITY_INFO[weapon.rarity].color, 0.6) : T.line }]}>
            <Text style={{ fontSize: 44 }}>{wdef ? wdef.icon : '✊'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.weaponName}>{weapon ? itemLabel(weapon) : 'No weapon (fists!)'}</Text>
            {weapon && wdef && isWeapon(wdef) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                <Badge label={RARITY_INFO[weapon.rarity].label.toUpperCase()} color={RARITY_INFO[weapon.rarity].color} />
                <Text style={styles.weaponClass}>
                  {wdef.class} · Mk {MK[weapon.tier - 1] ?? weapon.tier}
                </Text>
              </View>
            ) : (
              <Text style={styles.weaponClass}>Tap to pick one from your stash.</Text>
            )}
          </View>
        </Pressable>
        {weapon ? (
          <View style={styles.statRow}>
            <StatPill value={stats.damage} label="Damage" color={T.danger} compact style={{ flex: 1 }} />
            <StatPill value={`${stats.range}m`} label="Range" color={T.edge} compact style={{ flex: 1 }} />
            <StatPill value={`${stats.fireRate}/s`} label="Rate" color={T.amber} compact style={{ flex: 1 }} />
            <StatPill value={stats.magSize} label="Mag" color={T.good} compact style={{ flex: 1 }} />
          </View>
        ) : null}
        {slots.length > 0 && (
          <>
            <Text style={styles.miniHead}>ATTACHMENTS</Text>
            <View style={styles.slotRow}>
              {ATTACHMENT_SLOTS.map((slot) => {
                const has = slots.includes(slot);
                const att = has ? find(weapon?.attachments?.[slot]) : null;
                if (!has) {
                  return (
                    <View key={slot} style={{ width: 62, alignItems: 'center', opacity: 0.3 }}>
                      <ChamferPanel cut={8} padding={0} edge={T.line} fill="rgba(6,8,13,0.5)" sheen={false} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 16 }}>⛔</Text>
                      </ChamferPanel>
                      <Text style={styles.slotLabel}>{slot}</Text>
                    </View>
                  );
                }
                return <Slot key={slot} item={att} icon={SLOT_ICON[slot]} label={slot} size={56} onPress={() => (att ? onSelect(att.uid) : goStash())} />;
              })}
            </View>
          </>
        )}
      </ChamferPanel>

      <H2 color={T.shield}>Shield</H2>
      <View style={{ flexDirection: 'row' }}>
        <Slot item={shield} icon="🛡️" label="Shield" color={T.shield} onPress={() => (shield ? onSelect(shield.uid) : goStash())} />
      </View>

      <H2 color={T.good} right={<Badge label={`${p.equipped.quick.length}/${QUICK_SLOTS}`} color={T.good} />}>
        Quick slots
      </H2>
      <View style={styles.slotRow}>
        {Array.from({ length: QUICK_SLOTS }, (_, i) => {
          const it = quick[i] ?? null;
          return <Slot key={i} item={it} icon="⚡" label={`Slot ${i + 1}`} onPress={() => (it ? onSelect(it.uid) : goStash())} />;
        })}
      </View>
      <Body dim style={{ marginTop: SPACE.sm, fontSize: 14 }}>
        Quick-slot items (meds, gadgets, traps) leave your stash when the raid starts. Unused ones come back.
      </Body>
    </>
  );
}

// ---------------------------------------------------------------------------
// Stash
// ---------------------------------------------------------------------------

function StashTab({ onSelect }: { onSelect: (uid: string) => void }) {
  const p = useProfile();
  const [filter, setFilter] = useState<'all' | Category>('all');
  const present = ORDER.filter((cat) => p.stash.some((s) => getItem(s.defId).category === cat));
  const attached = useMemo(() => new Set(p.stash.flatMap((w) => Object.values(w.attachments ?? {}))), [p.stash]);

  const badge = (s: ItemStack) =>
    s.uid === p.equipped.weapon || s.uid === p.equipped.shield || p.equipped.quick.includes(s.uid)
      ? 'EQUIPPED'
      : attached.has(s.uid)
        ? 'ON GUN'
        : undefined;

  return (
    <>
      <Chips<'all' | Category>
        options={['all', ...present]}
        value={filter}
        onChange={setFilter}
        color={T.edge}
        label={(c) => (c === 'all' ? `All · ${p.stash.length}` : `${CAT_ICON[c]} ${CAT_LABEL[c]}`)}
      />
      {p.stash.length === 0 ? <Body dim style={{ marginTop: SPACE.lg }}>Your stash is empty. Extract from a raid to fill it!</Body> : null}
      {present
        .filter((cat) => filter === 'all' || filter === cat)
        .map((cat) => {
          const items = p.stash.filter((s) => getItem(s.defId).category === cat);
          return (
            <View key={cat}>
              <H2 right={<Badge label={String(items.length)} color={T.edgeDim} />}>{`${CAT_ICON[cat]} ${CAT_LABEL[cat]}`}</H2>
              <View style={styles.grid}>
                {items.map((s) => (
                  <ItemTile key={s.uid} item={s} badge={badge(s)} onPress={() => onSelect(s.uid)} />
                ))}
              </View>
            </View>
          );
        })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Item sheet (equip / attach / upgrade / fuse)
// ---------------------------------------------------------------------------

function ItemSheet({ item, close }: { item: ItemStack; close: () => void }) {
  const p = useProfile();
  const [msg, setMsg] = useState<string | null>(null);
  const def = getItem(item.defId);
  const equippedWeapon = p.stash.find((s) => s.uid === p.equipped.weapon);
  const isEquipped = item.uid === p.equipped.weapon || item.uid === p.equipped.shield || p.equipped.quick.includes(item.uid);
  const canEquip = ['weapon', 'shield', 'med', 'gadget', 'trap'].includes(def.category);
  const ctx = selectCraftContext(p);
  const upgrade = isWeapon(def) && item.tier < 4 ? getRecipe(`upgrade_mk${item.tier + 1}`) : null;
  const fuse = isAttachment(def) ? getRecipe(`fuse_t${item.tier + 1}`) : null;
  const upCheck = upgrade ? canCraft(p.stash, upgrade, { ...ctx, targetUid: item.uid }) : null;
  const fuseCheck = fuse ? canCraft(p.stash, fuse, { ...ctx, targetUid: item.uid }) : null;

  const doCraft = (r: Recipe) => {
    const out = p.craft(r.id, item.uid);
    if (out.ok) {
      playSound('craft', 0.9, 200);
      setMsg('✅ Done!');
    } else setMsg(`⚠️ ${out.error}`);
  };

  return (
    <View>
      <Body style={{ marginVertical: SPACE.sm }}>{def.blurb}</Body>
      {isWeapon(def) &&
        (() => {
          const s = weaponStats(item, p.stash);
          return (
            <View style={styles.statRow}>
              <StatPill value={s.damage} label="Damage" color={T.danger} compact style={{ flex: 1 }} />
              <StatPill value={`${s.range}m`} label="Range" color={T.edge} compact style={{ flex: 1 }} />
              <StatPill value={`${s.fireRate}/s`} label="Rate" color={T.amber} compact style={{ flex: 1 }} />
              <StatPill value={s.magSize} label="Mag" color={T.good} compact style={{ flex: 1 }} />
              <StatPill value={`${s.reload}s`} label="Reload" compact style={{ flex: 1 }} />
            </View>
          );
        })()}
      {isAttachment(def) && (
        <Body dim style={{ fontSize: 15 }}>
          {SLOT_ICON[def.slot]} {def.slot} slot ·{' '}
          {Object.entries(def.perTier)
            .map(([k, v]) => `${v! > 0 ? '+' : ''}${Math.round(v! * item.tier * 100)}% ${k}`)
            .join(', ')}
        </Body>
      )}

      <View style={{ marginTop: SPACE.md }}>
        {canEquip && (
          <Button
            label={isEquipped ? 'Unequip' : 'Equip'}
            icon={isEquipped ? '⏏️' : '✅'}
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
                icon="🔧"
                onPress={() => (on ? p.detach(equippedWeapon.uid, def.slot) : p.attach(equippedWeapon.uid, item.uid))}
              />
            );
          })()}
        {upgrade && upCheck && (
          <CraftAction
            title={`Upgrade to Mk ${MK[item.tier] ?? item.tier + 1}`}
            recipe={upgrade}
            check={upCheck}
            onCraft={() => doCraft(upgrade)}
          />
        )}
        {fuse && fuseCheck && item.tier < 3 && (
          <CraftAction title={`Fuse 3 → tier ${item.tier + 1}`} recipe={fuse} check={fuseCheck} onCraft={() => doCraft(fuse)} />
        )}
        {msg ? <Text style={[styles.msg, { color: msg.startsWith('✅') ? T.good : T.amber }]}>{msg}</Text> : null}
        <Button label="Close" kind="ghost" onPress={close} sound="ui_back" />
      </View>
    </View>
  );
}

function Cost({ recipe, check }: { recipe: Recipe; check: CraftCheck }) {
  const stash = useProfile((s) => s.stash);
  const cost = check.ok ? check.cost : recipe.inputs;
  if (!cost.length) return null;
  return (
    <View style={styles.costRow}>
      {cost.map((c) => {
        const have = countOf(stash, c.defId);
        const ok = have >= c.qty;
        return (
          <View key={c.defId} style={[styles.cost, { borderColor: ok ? alpha(T.good, 0.5) : alpha(T.danger, 0.6) }]}>
            <Text style={{ fontSize: 15 }}>{getItem(c.defId).icon}</Text>
            <Text style={[styles.costText, { color: ok ? T.text : T.danger }]}>
              {have}/{c.qty}
            </Text>
            <Text style={styles.costName} numberOfLines={1}>
              {getItem(c.defId).name}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function CraftAction({ title, recipe, check, onCraft }: { title: string; recipe: Recipe; check: CraftCheck; onCraft: () => void }) {
  return (
    <ChamferPanel edge={check.ok ? T.amber : T.line} cut={10} padding={SPACE.md} style={{ marginVertical: 6 }}>
      <Text style={styles.craftTitle}>{title}</Text>
      <Cost recipe={recipe} check={check} />
      {!check.ok ? <Text style={styles.lockReason}>🔒 {check.reason}</Text> : null}
      <Button label="Craft" icon="🛠️" small disabled={!check.ok} onPress={onCraft} sound={false} />
    </ChamferPanel>
  );
}

// ---------------------------------------------------------------------------
// Workbench
// ---------------------------------------------------------------------------

const KIND_ORDER: RecipeKind[] = ['gadget', 'trap', 'med', 'attachment', 'gear'];
const KIND_LABEL: Record<RecipeKind, string> = {
  gadget: '💨 Gadgets',
  trap: '🪤 Traps',
  med: '🧃 Meds',
  attachment: '🔧 Attachments',
  gear: '🛡️ Gear',
  upgrade: '⬆️ Upgrades',
  fusion: '🔀 Fusion',
};

function BenchTab({ onSelect }: { onSelect: (uid: string) => void }) {
  const p = useProfile();
  const ctx = selectCraftContext(p);
  const tier = benchTierFor(ctx);
  const list = workbench(p.stash, ctx);
  const [kind, setKind] = useState<RecipeKind | 'ready'>('ready');
  const [flash, setFlash] = useState<string | null>(null);
  const materials = p.stash.filter((s) => getItem(s.defId).category === 'material');

  const craft = (r: Recipe) => {
    const out = p.craft(r.id);
    if (out.ok) {
      playSound('craft', 0.9, 200);
      setFlash(`✅ Crafted ${out.crafted ? itemLabel(out.crafted) : getItem(r.output!.defId).name}! (+5 Signal)`);
    } else {
      playSound('ui_back', 0.6, 100);
      setFlash(`⚠️ ${out.error}`);
    }
  };

  const shown = list.filter(({ recipe, check }) => (kind === 'ready' ? check.ok : recipe.kind === kind));

  return (
    <>
      <ChamferPanel edge={T.amber} cut={14} glow>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.md }}>
          <Text style={{ fontSize: 40 }}>🛠️</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.benchTitle}>WORKBENCH W{tier}</Text>
            <Text style={styles.benchSub}>Higher tiers unlock at Signal levels 5, 15 and 25, or through the campaign.</Text>
          </View>
        </View>
        <View style={styles.tierPips}>
          {[1, 2, 3, 4].map((n) => (
            <View key={n} style={[styles.tierPip, n <= tier ? { backgroundColor: T.amber, boxShadow: `0 0 6px ${T.amber}` } : { borderColor: T.line, borderWidth: 1 }]} />
          ))}
        </View>
      </ChamferPanel>

      <H2 color={T.dim}>Materials</H2>
      {materials.length ? (
        <View style={styles.matRow}>
          {materials.map((m) => (
            <Pressable key={m.uid} onPress={() => onSelect(m.uid)} style={styles.mat}>
              <Text style={{ fontSize: 18 }}>{getItem(m.defId).icon}</Text>
              <Text style={styles.matQty}>{m.qty}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Body dim style={{ fontSize: 15 }}>No materials yet. Smash chests and bots in raids to collect scrap!</Body>
      )}

      <View style={{ marginTop: SPACE.lg }}>
        <Chips<RecipeKind | 'ready'>
          options={['ready', ...KIND_ORDER]}
          value={kind}
          onChange={setKind}
          label={(k) => (k === 'ready' ? `✅ Ready · ${list.filter((x) => x.check.ok).length}` : KIND_LABEL[k])}
        />
      </View>
      {flash ? <Text style={[styles.msg, { color: flash.startsWith('✅') ? T.good : T.amber }]}>{flash}</Text> : null}

      {shown.length === 0 ? (
        <Body dim style={{ marginTop: SPACE.lg }}>
          {kind === 'ready' ? 'Nothing you can craft right now. Check the other tabs to see what you need.' : 'No recipes here yet.'}
        </Body>
      ) : null}
      {shown.map(({ recipe, check }) => {
        const out = recipe.output ? getItem(recipe.output.defId) : null;
        if (!out) return null;
        const c = RARITY_INFO[recipe.output?.rarity ?? out.rarity].color;
        return (
          <ChamferPanel key={recipe.id} edge={check.ok ? alpha(c, 0.8) : T.line} cut={12} padding={SPACE.md} style={{ marginVertical: 5, opacity: check.ok ? 1 : 0.85 }}>
            <View style={styles.recipeHead}>
              <View style={[styles.recipeIcon, { borderColor: alpha(c, 0.6), backgroundColor: alpha(c, 0.1) }]}>
                <Text style={{ fontSize: 26 }}>{out.icon}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recipeName}>
                  {out.name}
                  {recipe.output && recipe.output.qty > 1 ? ` ×${recipe.output.qty}` : ''}
                </Text>
                <Text style={styles.recipeBlurb} numberOfLines={2}>
                  {out.blurb}
                </Text>
              </View>
              <View style={{ gap: 4, alignItems: 'flex-end' }}>
                <Badge label={`W${recipe.bench}`} color={recipe.bench <= tier ? T.amber : T.faint} />
                {recipe.field ? <Badge label="FIELD" color={T.good} /> : null}
              </View>
            </View>
            <Cost recipe={recipe} check={check} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.sm }}>
              <Text style={[styles.lockReason, { flex: 1 }]} numberOfLines={2}>
                {check.ok ? '' : `🔒 ${check.reason}`}
              </Text>
              <Button label="Craft" icon="🛠️" small disabled={!check.ok} onPress={() => craft(recipe)} sound={false} style={{ minWidth: 120 }} />
            </View>
          </ChamferPanel>
        );
      })}
      <Body dim style={{ marginTop: SPACE.lg, fontSize: 14 }}>
        Tip: upgrade weapons and fuse attachments from their item card in the Stash.
      </Body>
    </>
  );
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

const BRANCH_COLOR: Record<SkillBranch, string> = { engineer: T.amber, raider: T.danger, scout: T.good };
const BRANCHES: SkillBranch[] = ['engineer', 'raider', 'scout'];

function SkillsTab() {
  const p = useProfile();
  const pts = selectSkillPoints(p);
  const [open, setOpen] = useState<SkillDef | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const spent = SKILLS.reduce((n, s) => n + rankOf(p.skills, s.id), 0);

  return (
    <>
      <ChamferPanel edge={T.xp} cut={14} glow={pts > 0}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.md }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.ptsLabel}>SKILL POINTS</Text>
            <Text style={styles.ptsNum}>{pts}</Text>
            <Text style={styles.benchSub}>1 point per Signal level. Learn a skill before the one below it.</Text>
          </View>
          <Button
            label={`Respec`}
            sub={`${RESPEC_COST} 🪙`}
            kind="ghost"
            small
            disabled={spent === 0 || p.scrip < RESPEC_COST}
            onPress={() => {
              const r = p.respecSkills();
              setMsg(r.ok ? '♻️ Skills reset. Points refunded.' : `⚠️ ${r.error}`);
              if (r.ok) playSound('coin', 0.7, 100);
            }}
          />
        </View>
      </ChamferPanel>
      {msg ? <Text style={[styles.msg, { color: msg.startsWith('⚠️') ? T.amber : T.good }]}>{msg}</Text> : null}

      <View style={styles.tree}>
        {BRANCHES.map((b) => {
          const color = BRANCH_COLOR[b];
          const skills = SKILLS.filter((s) => s.branch === b).sort((x, y) => x.tier - y.tier);
          return (
            <View key={b} style={styles.branch}>
              <Text style={[styles.branchHead, { color }]}>
                {BRANCH_INFO[b].icon} {BRANCH_INFO[b].label.toUpperCase()}
              </Text>
              <Text style={styles.branchBlurb}>{BRANCH_INFO[b].blurb}</Text>
              {skills.map((s, i) => {
                const rank = rankOf(p.skills, s.id);
                const blocker = learnBlocker(p.skills, s.id, pts);
                const learnable = blocker === null;
                const prereqMissing = blocker?.startsWith('Needs');
                return (
                  <View key={s.id} style={{ alignItems: 'center' }}>
                    {i > 0 ? <View style={[styles.link, { backgroundColor: rank > 0 || learnable ? color : T.line }]} /> : null}
                    <Pressable
                      onPress={() => {
                        playSound('tap', 0.5, 60);
                        setMsg(null);
                        setOpen(s);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${s.name}, rank ${rank} of ${s.maxRank}`}
                      style={{ width: '100%' }}
                    >
                      <ChamferPanel
                        cut={9}
                        padding={6}
                        sheen={false}
                        edge={rank > 0 ? color : learnable ? alpha(color, 0.7) : T.line}
                        glow={learnable}
                        fill={rank > 0 ? alpha(color, 0.16) : 'rgba(10,14,22,0.92)'}
                        style={{ alignItems: 'center', opacity: prereqMissing && rank === 0 ? 0.5 : 1 }}
                      >
                        <Text style={{ fontSize: 24 }}>{s.icon}</Text>
                        <Text style={styles.skillName} numberOfLines={2}>
                          {s.name}
                        </Text>
                        <View style={styles.rankPips}>
                          {Array.from({ length: s.maxRank }, (_, k) => (
                            <View key={k} style={[styles.rankPip, k < rank ? { backgroundColor: color } : { borderColor: alpha(color, 0.5), borderWidth: 1 }]} />
                          ))}
                        </View>
                      </ChamferPanel>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>

      <Sheet
        visible={!!open}
        onClose={() => setOpen(null)}
        title={open?.name}
        subtitle={open ? `${BRANCH_INFO[open.branch].label} · Tier ${open.tier}` : undefined}
        icon={open?.icon}
        accent={open ? BRANCH_COLOR[open.branch] : T.edge}
      >
        {open &&
          (() => {
            const rank = rankOf(p.skills, open.id);
            const blocker = learnBlocker(p.skills, open.id, pts);
            const color = BRANCH_COLOR[open.branch];
            return (
              <>
                {open.ranks.slice(0, open.maxRank).map((d, k) => (
                  <View key={k} style={[styles.rankRow, k < rank && { borderColor: color, backgroundColor: alpha(color, 0.1) }]}>
                    <Text style={[styles.rankNum, { color: k < rank ? color : T.faint }]}>{k < rank ? '◆' : '◇'} R{k + 1}</Text>
                    <Text style={[styles.rankText, { color: k < rank ? T.text : T.dim }]}>{d}</Text>
                  </View>
                ))}
                {msg ? <Text style={[styles.msg, { color: msg.startsWith('⚠️') ? T.amber : T.good }]}>{msg}</Text> : null}
                <Button
                  label={rank >= open.maxRank ? 'Maxed out' : rank === 0 ? 'Learn' : `Upgrade to rank ${rank + 1}`}
                  icon="✨"
                  sub={blocker && rank < open.maxRank ? blocker : `${pts} point${pts === 1 ? '' : 's'} available`}
                  disabled={!!blocker}
                  sound={false}
                  onPress={() => {
                    const r = p.learnSkill(open.id);
                    if (r.ok) {
                      playSound('level_up', 0.7, 200);
                      setMsg(`✅ ${open.name} is now rank ${rank + 1}!`);
                    } else setMsg(`⚠️ ${r.error}`);
                  }}
                />
                <Button label="Close" kind="ghost" onPress={() => setOpen(null)} sound="ui_back" />
              </>
            );
          })()}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  weaponRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  weaponIcon: { width: 76, height: 76, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(6,8,13,0.6)' },
  weaponName: { fontFamily: FONT.displayBold, fontSize: 19, color: T.text },
  weaponClass: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim },
  statRow: { flexDirection: 'row', gap: 6, marginTop: SPACE.md },
  miniHead: { fontFamily: FONT.displayMed, fontSize: 10, letterSpacing: 2.5, color: T.edge, marginTop: SPACE.md, marginBottom: SPACE.sm },
  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  slotLabel: { fontFamily: FONT.uiBold, fontSize: 13, color: T.dim, marginTop: 4, textTransform: 'capitalize', textAlign: 'center' },
  slotQty: { position: 'absolute', top: 3, right: 6, fontFamily: FONT.displayBold, fontSize: 11, color: T.text },
  slotPlus: { position: 'absolute', bottom: 2, right: 6, fontFamily: FONT.displayBold, fontSize: 14, color: T.edge },
  msg: { fontFamily: FONT.uiBold, fontSize: 16, marginVertical: SPACE.sm, textAlign: 'center' },
  costRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: SPACE.sm },
  cost: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: 'rgba(6,8,13,0.6)' },
  costText: { fontFamily: FONT.displayBold, fontSize: 13 },
  costName: { fontFamily: FONT.uiMed, fontSize: 13, color: T.dim, maxWidth: 110 },
  craftTitle: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  lockReason: { fontFamily: FONT.uiMed, fontSize: 14, color: T.amber },
  benchTitle: { fontFamily: FONT.display, fontSize: 20, color: T.amber, letterSpacing: 1 },
  benchSub: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, lineHeight: 18, marginTop: 2 },
  tierPips: { flexDirection: 'row', gap: 6, marginTop: SPACE.md },
  tierPip: { flex: 1, height: 6 },
  matRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mat: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: T.line, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(6,8,13,0.6)' },
  matQty: { fontFamily: FONT.displayBold, fontSize: 13, color: T.text },
  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  recipeIcon: { width: 50, height: 50, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  recipeName: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  recipeBlurb: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, lineHeight: 17 },
  ptsLabel: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 2.5, color: T.xp },
  ptsNum: { fontFamily: FONT.display, fontSize: 36, color: T.text },
  tree: { flexDirection: 'row', gap: 8, marginTop: SPACE.lg },
  branch: { flex: 1 },
  branchHead: { fontFamily: FONT.displayBold, fontSize: 12, letterSpacing: 1, textAlign: 'center' },
  branchBlurb: { fontFamily: FONT.uiMed, fontSize: 13, color: T.faint, textAlign: 'center', marginBottom: SPACE.sm },
  link: { width: 2, height: 12 },
  skillName: { fontFamily: FONT.uiBold, fontSize: 13, color: T.text, textAlign: 'center', lineHeight: 14, marginTop: 2, minHeight: 28 },
  rankPips: { flexDirection: 'row', gap: 3, marginTop: 4 },
  rankPip: { width: 10, height: 5 },
  rankRow: { flexDirection: 'row', gap: SPACE.md, borderWidth: 1, borderColor: T.line, borderRadius: 4, padding: SPACE.sm, marginVertical: 3 },
  rankNum: { fontFamily: FONT.displayBold, fontSize: 13, width: 44 },
  rankText: { flex: 1, fontFamily: FONT.uiMed, fontSize: 15, lineHeight: 19 },
});
