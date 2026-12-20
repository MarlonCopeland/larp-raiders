/** Home: the Signal Hub. Logo, live waveform, CHOIR-7, player card, PLAY, and the menu grid. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { progress } from '../game/campaign';
import { CHOIR_LINES, GAME_SUBTITLE, GAME_TITLE } from '../game/lore';
import { useProfile } from '../state/profile';
import {
  Body,
  Button,
  ChamferPanel,
  HubTile,
  Kicker,
  LevelBadge,
  NarratorLine,
  ProgressBar,
  Screen,
  SectionHeader,
  Sheet,
  SignalWave,
  StatPill,
  ToggleRow,
  useProfileView,
} from '../ui/kit';
import { CrewBanner, TitleLine, useMyFlair } from '../ui/hud/Flair';
import { FONT, SPACE, T } from '../ui/theme';

export default function Home() {
  const name = useProfile((s) => s.name);
  const setName = useProfile((s) => s.setName);
  const stats = useProfile((s) => s.stats);
  const practice = useProfile((s) => s.practiceMode);
  const setPractice = useProfile((s) => s.setPracticeMode);
  const seenSafety = useProfile((s) => s.seenSafety);
  const prefs = useProfile((s) => s.prefs);
  const setPrefs = useProfile((s) => s.setPrefs);
  const pv = useProfileView();
  const flair = useMyFlair();
  const myTeam = useProfile((s) => s.team);
  const campaign = useProfile((s) => s.campaign);
  const chapters = progress(campaign);
  const current = chapters.find((c) => !c.done) ?? null;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const hasName = !!name.trim();

  const seenIntro = useProfile((s) => s.seenIntro);
  const play = () => {
    if (!seenIntro) router.push({ pathname: '/intro', params: { next: seenSafety ? '/play' : '/safety' } });
    else if (!seenSafety) router.push({ pathname: '/safety', params: { next: '/play' } });
    else router.push('/play');
  };

  return (
    <Screen>
      {/* Logo lockup */}
      <View style={styles.hero}>
        <Kicker color={T.edge}>CHOIR NETWORK · SIGNAL HUB</Kicker>
        <Text style={styles.logo}>{GAME_TITLE}</Text>
        <View style={styles.subRow}>
          <View style={[styles.subRule, { backgroundImage: `linear-gradient(to left, ${T.threat}, rgba(255,61,166,0))` }]} />
          <Text style={styles.subtitle}>{GAME_SUBTITLE}</Text>
          <View style={[styles.subRule, { backgroundImage: `linear-gradient(to right, ${T.threat}, rgba(255,61,166,0))` }]} />
        </View>
      </View>

      <SignalWave height={56} strength={0.45 + Math.min(0.5, pv.level / 40)} style={{ marginBottom: SPACE.sm }} />

      <NarratorLine lines={hasName ? CHOIR_LINES.welcome : ['Signal detected. Tell me your callsign, Tinkerer.']} />

      {/* Player card */}
      <ChamferPanel edge={T.edgeDim} cut={16} corners="diag" style={{ marginTop: SPACE.sm }}>
        <View style={styles.playerRow}>
          <LevelBadge level={pv.level} size={76} progress={pv.need > 0 ? pv.into / pv.need : 1} />
          <View style={{ flex: 1 }}>
            <View style={styles.flairRow}>
              {flair.banner ? <CrewBanner color={myTeam === 'tide' ? T.tide : T.ember} size={14} /> : null}
              <Text style={styles.fieldLabel}>TINKERER CALLSIGN</Text>
            </View>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Pick a nickname"
              placeholderTextColor={T.faint}
              style={[styles.input, !hasName && { borderBottomColor: T.amber }]}
              maxLength={16}
              autoCorrect={false}
              accessibilityLabel="Your nickname"
            />
            {flair.title ? <TitleLine title={flair.title} /> : null}
            <ProgressBar
              value={pv.need > 0 ? pv.into : 1}
              max={pv.need > 0 ? pv.need : 1}
              color={T.xp}
              label="SIGNAL"
              right={pv.need > 0 ? `${pv.into} / ${pv.need}` : 'MAX'}
              height={18}
              segments={8}
              style={{ marginTop: SPACE.sm }}
            />
          </View>
        </View>
        <View style={styles.pills}>
          <StatPill icon="🪙" value={pv.scrip} label="Scrip" color={T.scrip} compact style={{ flex: 1 }} />
          <StatPill icon="✨" value={pv.skillPoints} label="Skill pts" color={T.xp} compact style={{ flex: 1 }} />
          <StatPill icon="🚁" value={stats.extractions} label="Extracts" compact style={{ flex: 1 }} />
        </View>
      </ChamferPanel>

      <Button label="Play" large pulse={hasName} onPress={play} disabled={!hasName} sub={hasName ? undefined : 'Enter a callsign first'} style={{ marginTop: SPACE.lg }} sound="ui_open" />

      <SectionHeader color={T.amber}>Forge the New Signal</SectionHeader>
      <ChamferPanel edge={T.amber} cut={12} padding={SPACE.md}>
        {current ? (
          <>
            <View style={styles.chapterRow}>
              <Text style={styles.chapterN}>CH {current.chapter.n}/{chapters.length}</Text>
              <Text style={styles.chapterTitle} numberOfLines={1}>
                {current.chapter.title}
              </Text>
            </View>
            {current.goals.map((g) => (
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
            <Text style={styles.reward}>🎁 {current.chapter.reward.label}</Text>
          </>
        ) : (
          <Text style={styles.chapterTitle}>📡 The New Signal is forged. You are a Signalbearer!</Text>
        )}
      </ChamferPanel>

      <SectionHeader>Base Ops</SectionHeader>
      <View style={styles.grid}>
        <HubTile
          icon="🛠️"
          label="Workshop"
          caption="Loadout, stash & crafting"
          color={T.amber}
          badge={pv.skillPoints > 0 ? `+${pv.skillPoints} SP` : undefined}
          onPress={() => router.push('/stash')}
          style={styles.cell}
        />
        <HubTile icon="🏪" label="Exchange" caption="Buy & sell with the Choir" color={T.scrip} onPress={() => router.push('/shop')} style={styles.cell} />
        <HubTile icon="🤝" label="Crew Trade" caption="Swap items with friends" color={T.tide} onPress={() => router.push('/trade')} style={styles.cell} />
        <HubTile icon="📖" label="Codex" caption="Story, bestiary & bosses" color={T.xp} onPress={() => router.push('/codex')} style={styles.cell} />
        <HubTile icon="🦺" label="Safety" caption="Rules for every raid" color={T.good} onPress={() => router.push('/safety')} style={styles.cell} />
        <HubTile
          icon="⚙️"
          label="Settings"
          caption={practice ? 'Practice mode ON' : 'Sound, practice mode'}
          color={T.edge}
          badge={practice ? 'PRACTICE' : undefined}
          onPress={() => setSettingsOpen(true)}
          style={styles.cell}
        />
      </View>

      <SectionHeader color={T.edgeDim}>Service Record</SectionHeader>
      <View style={styles.pills}>
        <StatPill value={stats.raids} label="Raids" style={{ flex: 1 }} />
        <StatPill value={stats.extractions} label="Extracts" style={{ flex: 1 }} />
        <StatPill value={stats.takedowns} label="Takedowns" style={{ flex: 1 }} />
        <StatPill value={stats.bestScore} label="Best" color={T.amber} style={{ flex: 1 }} />
      </View>

      <Text style={styles.footer}>LARP RAIDERS v2 · Forge the New Signal</Text>

      <Sheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title="SETTINGS" subtitle="Saved on this device only." icon="⚙️">
        <ToggleRow
          icon="🧪"
          label="Practice mode"
          sub="Fake GPS with arrow buttons. Great for testing indoors."
          value={practice}
          onChange={setPractice}
        />
        <ToggleRow icon="🔊" label="Sound effects" value={prefs.sound} onChange={(sound) => setPrefs({ sound })} color={T.edge} />
        <ToggleRow icon="📳" label="Haptics" value={prefs.haptics} onChange={(haptics) => setPrefs({ haptics })} color={T.edge} />
        <ToggleRow
          icon="🔫"
          label="Show weapon in AR"
          sub="The 3D model of your gun on screen."
          value={prefs.showWeapon}
          onChange={(showWeapon) => setPrefs({ showWeapon })}
          color={T.edge}
        />
        <ToggleRow
          icon="🧱"
          label="Realistic hiding"
          sub="Real walls and furniture hide enemies and caches. Needs a newer phone; uses more battery."
          value={prefs.occlusion}
          onChange={(occlusion) => setPrefs({ occlusion })}
          color={T.edge}
        />
        <Body dim style={{ marginTop: SPACE.sm, fontSize: 14 }}>
          No accounts, no chat, no ads. Your stash lives on this phone.
        </Body>
        <Button label="Done" kind="secondary" onPress={() => setSettingsOpen(false)} sound="ui_back" />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: SPACE.md, marginBottom: SPACE.sm },
  logo: {
    fontFamily: FONT.display,
    color: T.amber,
    fontSize: 38,
    letterSpacing: 3,
    marginTop: 6,
    textAlign: 'center',
    textShadowColor: 'rgba(255,181,36,0.65)',
    textShadowRadius: 14,
    textShadowOffset: { width: 0, height: 0 },
  },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: 2 },
  subRule: { width: 48, height: 2 },
  subtitle: {
    fontFamily: FONT.displayBold,
    color: T.threat,
    fontSize: 16,
    letterSpacing: 7,
    textShadowColor: 'rgba(255,61,166,0.7)',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 0 },
  },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg },
  flairRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fieldLabel: { fontFamily: FONT.displayMed, fontSize: 10, letterSpacing: 2.5, color: T.edge },
  input: {
    color: T.text,
    fontFamily: FONT.uiBold,
    fontSize: 24,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  pills: { flexDirection: 'row', gap: SPACE.sm, marginTop: SPACE.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: SPACE.md },
  cell: { width: '48.5%' },
  chapterRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginBottom: 6 },
  chapterN: { fontFamily: FONT.displayBold, fontSize: 12, letterSpacing: 1, color: T.amber },
  chapterTitle: { flex: 1, fontFamily: FONT.displayBold, fontSize: 16, color: T.text },
  reward: { fontFamily: FONT.uiBold, fontSize: 14, color: T.dim, marginTop: 6 },
  footer: { textAlign: 'center', color: T.faint, fontFamily: FONT.displayMed, fontSize: 10, letterSpacing: 2, marginTop: SPACE.xl },
});
