/** Codex: Story (chapters + campaign), Bestiary, Bosses, Items, Modes. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { completedChapters, progress } from '../game/campaign';
import { Category, ITEMS, ItemDef, RARITY_INFO, TRAP_INFO, rarityIndex } from '../game/items';
import { BESTIARY, BOSS_INTRO, CODEX, CodexEntry, MODE_INFO } from '../game/lore';
import { useProfile } from '../state/profile';
import {
  Button,
  Badge,
  ChamferPanel,
  H2,
  MODE_ORDER,
  ModeCard,
  NarratorLine,
  ProgressBar,
  Screen,
  TabBar,
  TopBar,
  alpha,
  bossUnlockLevel,
  modeUnlockLevel,
  useProfileView,
} from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

type Tab = 'story' | 'bestiary' | 'bosses' | 'items' | 'modes';

const ITEM_GROUPS: { cat: Category; label: string }[] = [
  { cat: 'weapon', label: '🔫 Weapons' },
  { cat: 'attachment', label: '🔧 Attachments' },
  { cat: 'shield', label: '🛡️ Shields' },
  { cat: 'med', label: '🧃 Meds' },
  { cat: 'gadget', label: '🎆 Gadgets' },
  { cat: 'trap', label: '🪤 Traps' },
  { cat: 'material', label: '🔩 Materials' },
  { cat: 'valuable', label: '🥄 Valuables' },
  { cat: 'key', label: '🗝️ Keys' },
];

const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

/** One short stats line per item, from whatever fields its category has. */
function itemStats(d: ItemDef): string {
  switch (d.category) {
    case 'weapon': {
      const w = d.stats;
      return [`${d.class}`, `${w.damage} dmg`, `${w.range} m`, `${w.fireRate}/s`, `mag ${w.magSize}`, w.splash ? `splash ${w.splash} m` : '', w.chain ? `chains ×${w.chain}` : '']
        .filter(Boolean)
        .join(' · ');
    }
    case 'attachment':
      return `${d.slot} · ` + Object.entries(d.perTier).map(([k, v]) => `${k} ${pct(v ?? 0)}`).join(', ') + ' per tier';
    case 'shield':
      return `+${d.shield} shield`;
    case 'med':
      return [d.heal ? `+${d.heal} HP` : '', d.shield ? `+${d.shield} shield` : ''].filter(Boolean).join(' · ');
    case 'gadget':
      return [d.effect, d.radius ? `${d.radius} m` : ''].filter(Boolean).join(' · ');
    case 'trap':
    {
      const t = TRAP_INFO[d.trap];
      return [t?.damage ? `${t.damage} dmg` : '', t?.slow ? `${Math.round(t.slow * 100)}% slow` : '', t ? `${t.radius} m` : '', d.noLoot ? 'craft only' : '']
        .filter(Boolean)
        .join(' · ');
    }
    case 'material':
      return [`${d.points} pts`, d.bossOnly ? 'boss drop' : ''].filter(Boolean).join(' · ');
    case 'valuable':
      return `${d.points} pts`;
    case 'key':
      return 'Opens the Relic Vault';
  }
}

const FACTION_COLOR: Record<string, string> = { 'Rogue Scrap': T.ember, 'World Eater': T.threat, Herald: '#B04BFF' };
const BEAST_ICON: Record<string, string> = {
  gnat: '🪰',
  skitter: '🕷️',
  hopper: '🦗',
  bulwark: '🛡️',
  warden: '🤖',
  burrower: '🪱',
  wallcrawler: '🦎',
  spore: '🍄',
  leech: '🛸',
  shade: '👤',
  hollow_king: '👑',
  maw: '🦈',
  dead_signal: '📡',
};

export default function Codex() {
  const [tab, setTab] = useState<Tab>('story');
  const pv = useProfileView();
  const campaign = useProfile((s) => s.campaign);
  const chaptersDone = completedChapters(campaign);

  const lockText = (e: CodexEntry): string | null => {
    const u = e.unlock;
    if (u.level && pv.level < u.level) return `Signal too weak — reach level ${u.level}`;
    if (u.chapter && !chaptersDone.includes(u.chapter)) return `Signal too weak — finish campaign chapter ${u.chapter}`;
    if (u.boss && !(campaign.bossesDefeated?.[u.boss as keyof typeof campaign.bossesDefeated] ?? 0))
      return `Signal too weak — defeat ${BOSS_INTRO[u.boss]?.name ?? 'a herald'}`;
    return null;
  };

  return (
    <Screen
      tint={T.xp}
      header={
        <>
          <TopBar title="Codex" kicker="Choir archive" color={T.xp} />
          <TabBar<Tab>
            tabs={[
              { key: 'story', label: 'Story', icon: '📜' },
              { key: 'bestiary', label: 'Bestiary', icon: '👾' },
              { key: 'bosses', label: 'Bosses', icon: '👑' },
              { key: 'items', label: 'Items', icon: '🎒' },
              { key: 'modes', label: 'Modes', icon: '🎮' },
            ]}
            value={tab}
            onChange={setTab}
            color={T.xp}
          />
        </>
      }
    >
      {tab === 'story' && (
        <>
          <NarratorLine line="These are the records of the Quiet. Read them, Tinkerer. Then help us end it." color={T.xp} />
          <Button label="Replay the transmission" kind="secondary" icon="📡" small onPress={() => router.push({ pathname: '/intro', params: { next: '/codex' } })} sound="ui_open" />
          {CODEX.map((e) => {
            const lock = lockText(e);
            return (
              <ChamferPanel key={e.id} edge={lock ? T.line : alpha(T.xp, 0.7)} cut={14} style={{ marginVertical: 5 }}>
                <Text style={[styles.entryTitle, lock && { color: T.faint }]}>{lock ? '▒▒▒ ▒▒▒▒▒▒' : e.title}</Text>
                <Text style={[styles.entryBody, lock && styles.locked]}>{lock ? `▒▒▒ ${lock}` : e.body}</Text>
              </ChamferPanel>
            );
          })}

          <H2 color={T.amber}>Campaign · Forge the New Signal</H2>
          {progress(campaign).map((cp) => {
            const color = cp.done ? T.good : cp.available ? T.amber : T.faint;
            return (
              <ChamferPanel key={cp.chapter.n} edge={alpha(color, cp.available ? 0.8 : 0.4)} glow={cp.available && !cp.done} cut={12} style={{ marginVertical: 5, opacity: cp.available ? 1 : 0.6 }}>
                <View style={styles.chapterHead}>
                  <Text style={[styles.chapterN, { color }]}>CH {cp.chapter.n}</Text>
                  <Text style={styles.chapterTitle}>{cp.available ? cp.chapter.title : '▒▒▒▒▒▒'}</Text>
                  {cp.done ? <Badge label="DONE" color={T.good} solid /> : !cp.available ? <Badge label="LOCKED" color={T.faint} /> : null}
                </View>
                {cp.available ? (
                  <>
                    <Text style={styles.chapterIntro}>{cp.chapter.intro}</Text>
                    {cp.goals.map((g) => (
                      <ProgressBar
                        key={g.label}
                        value={g.have}
                        max={g.target}
                        color={g.done ? T.good : T.amber}
                        label={`${g.done ? '✓ ' : ''}${g.label}`}
                        right={`${g.have}/${g.target}`}
                        segments={Math.min(10, g.target)}
                        height={20}
                      />
                    ))}
                    <Text style={styles.reward}>🎁 {cp.chapter.reward.label}</Text>
                  </>
                ) : (
                  <Text style={[styles.entryBody, styles.locked]}>Finish the chapter before this one.</Text>
                )}
              </ChamferPanel>
            );
          })}
        </>
      )}

      {tab === 'bestiary' &&
        (['Rogue Scrap', 'World Eater'] as const).map((faction) => (
          <View key={faction}>
            <H2 color={FACTION_COLOR[faction]}>{faction === 'Rogue Scrap' ? '🔧 Rogue Scrap' : '🌌 World Eater vanguard'}</H2>
            {BESTIARY.filter((b) => b.faction === faction).map((b) => (
              <ChamferPanel key={b.id} edge={alpha(FACTION_COLOR[faction], 0.6)} cut={12} padding={SPACE.md} style={{ marginVertical: 4 }}>
                <View style={styles.beastRow}>
                  <View style={[styles.beastIcon, { borderColor: alpha(FACTION_COLOR[faction], 0.6), backgroundColor: alpha(FACTION_COLOR[faction], 0.1) }]}>
                    <Text style={{ fontSize: 28 }}>{BEAST_ICON[b.id] ?? '❔'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.beastName}>{b.name}</Text>
                    <Text style={styles.entryBody}>{b.blurb}</Text>
                    <Text style={[styles.tip, { color: FACTION_COLOR[faction] }]}>💡 {b.tip}</Text>
                  </View>
                </View>
              </ChamferPanel>
            ))}
          </View>
        ))}

      {tab === 'bosses' && (
        <>
          <NarratorLine line="Three heralds lead the World Eaters. Bosses hate teamwork." color={T.threat} />
          {Object.entries(BOSS_INTRO).map(([id, b]) => {
            const need = bossUnlockLevel(id);
            const locked = pv.level < need;
            const beast = BESTIARY.find((x) => x.id === id);
            const kills = campaign.bossesDefeated?.[id as keyof typeof campaign.bossesDefeated] ?? 0;
            return (
              <ChamferPanel key={id} edge={locked ? T.line : b.color} glow={!locked} cut={18} corners="all" fill={alpha(b.color, locked ? 0.03 : 0.1)} style={{ marginVertical: 6 }}>
                <View style={styles.beastRow}>
                  <Text style={{ fontSize: 48, opacity: locked ? 0.35 : 1 }}>{locked ? '🔒' : BEAST_ICON[id]}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.bossName, { color: locked ? T.dim : b.color }]}>{b.name}</Text>
                    <Text style={styles.bossTitle}>{b.title}</Text>
                  </View>
                  <Badge label={kills ? `DEFEATED ×${kills}` : `LV ${need}`} color={kills ? T.good : locked ? T.faint : b.color} solid={!!kills} />
                </View>
                <Text style={[styles.entryBody, { marginTop: SPACE.sm }, locked && styles.locked]}>
                  {locked ? `▒▒▒ Signal too weak — reach level ${need}` : `“${b.line}”`}
                </Text>
                {!locked && beast ? <Text style={[styles.tip, { color: b.color }]}>💡 {beast.tip}</Text> : null}
              </ChamferPanel>
            );
          })}
        </>
      )}

      {tab === 'items' && (
        <>
          <NarratorLine line="Everything a Tinkerer can find, build or carry. Brighter colors are rarer." color={T.amber} />
          {ITEM_GROUPS.map(({ cat, label }) => {
            const list = ITEMS.filter((d) => d.category === cat).sort((a, b) => rarityIndex(a.rarity) - rarityIndex(b.rarity));
            if (!list.length) return null;
            return (
              <View key={cat}>
                <H2 right={<Badge label={`${list.length}`} color={T.dim} />}>{label}</H2>
                {list.map((d) => {
                  const r = RARITY_INFO[d.rarity];
                  return (
                    <ChamferPanel key={d.id} edge={alpha(r.color, 0.7)} fill={alpha(r.color, 0.06)} cut={10} padding={SPACE.md} style={{ marginVertical: 3 }}>
                      <View style={styles.beastRow}>
                        <View style={[styles.itemIcon, { borderColor: alpha(r.color, 0.7), backgroundColor: alpha(r.color, 0.12) }]}>
                          <Text style={{ fontSize: 24 }}>{d.icon}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={styles.itemHead}>
                            <Text style={[styles.beastName, { color: r.color, flexShrink: 1 }]} numberOfLines={1}>
                              {d.name}
                            </Text>
                            <Badge label={r.label.toUpperCase()} color={r.color} />
                          </View>
                          <Text style={styles.itemStats}>{itemStats(d)}</Text>
                          <Text style={styles.itemBlurb}>{d.blurb}</Text>
                        </View>
                      </View>
                    </ChamferPanel>
                  );
                })}
              </View>
            );
          })}
        </>
      )}

      {tab === 'modes' && (
        <>
          <NarratorLine line="Every mode is a different way to make noise together." />
          {MODE_ORDER.map((m) => {
            const need = modeUnlockLevel(m);
            return <ModeCard key={m} mode={m} locked={pv.level < need} unlockLevel={need} selected={false} />;
          })}
          <Text style={[styles.entryBody, { marginTop: SPACE.md, color: T.dim }]}>
            🏠 Any mode can also be played as a House Raid indoors. {Object.keys(MODE_INFO).length} modes in total.
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  entryTitle: { fontFamily: FONT.displayBold, fontSize: 16, color: T.xp, letterSpacing: 0.5, marginBottom: 4 },
  entryBody: { fontSize: 16, lineHeight: 22, color: T.text },
  locked: { color: T.faint, fontFamily: FONT.uiMed, fontSize: 15 },
  chapterHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginBottom: 4 },
  chapterN: { fontFamily: FONT.displayBold, fontSize: 13, letterSpacing: 1 },
  chapterTitle: { flex: 1, fontFamily: FONT.displayBold, fontSize: 16, color: T.text },
  chapterIntro: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim, marginBottom: SPACE.sm, lineHeight: 19 },
  reward: { fontFamily: FONT.uiBold, fontSize: 15, color: T.amber, marginTop: SPACE.sm },
  beastRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  beastIcon: { width: 54, height: 54, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  itemIcon: { width: 44, height: 44, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, justifyContent: 'space-between' },
  itemStats: { fontFamily: FONT.uiBold, fontSize: 13, color: T.dim, marginTop: 2 },
  itemBlurb: { fontSize: 15, lineHeight: 20, color: T.text, marginTop: 2 },
  beastName: { fontFamily: FONT.displayBold, fontSize: 16, color: T.text },
  tip: { fontFamily: FONT.uiBold, fontSize: 15, marginTop: 4 },
  bossName: { fontFamily: FONT.display, fontSize: 18, letterSpacing: 1 },
  bossTitle: { fontFamily: FONT.uiBold, fontSize: 14, color: T.dim },
});
