/** Debrief: result banner, animated Signal (XP) gain with level-up burst, transmitted loot, crew scores. */
import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../fx/sound';
import { CHAPTERS } from '../game/campaign';
import { BOSS_INTRO, CHOIR_LINES, MODE_INFO, pick } from '../game/lore';
import { XP, levelForXp } from '../game/progression';
import { raidResults, teamScores } from '../game/raid';
import { RaidResult, TEAM_INFO, Team } from '../game/types';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import {
  Badge,
  Body,
  Button,
  ChamferPanel,
  H2,
  ItemTile,
  LevelBadge,
  NarratorLine,
  ProgressBar,
  Screen,
  StatPill,
  TopBar,
  alpha,
} from '../ui/kit';
import { CrewBanner, TitleLine, useMyFlair } from '../ui/hud/Flair';
import { FONT, SPACE, T } from '../ui/theme';

type Captured = {
  xpAfter: number;
  gain: number;
  firstRaidBonus: number;
  scrip: number;
  levelUps: number[];
  chapters: number[];
};

function xpLines(r: RaidResult | undefined, firstRaidBonus: number): { label: string; xp: number }[] {
  if (!r?.xp) return [];
  const x = r.xp;
  const lines = [
    { label: `Chests opened ×${x.chests}`, xp: x.chests * XP.chest },
    { label: `Takedowns ×${x.takedowns}`, xp: x.takedownXp },
    { label: 'Boss defeated', xp: x.bossDefeated ? XP.boss : 0 },
    { label: 'Extraction', xp: x.extracted ? XP.extraction : 0 },
    { label: 'Points transmitted', xp: Math.floor(Math.max(0, x.bankedPoints) / XP.pointsPerXp) },
    { label: `Trap takedowns ×${x.trapKills}`, xp: x.trapKills * XP.trapKill },
  ].filter((l) => l.xp > 0);
  const base = lines.reduce((n, l) => n + l.xp, 0);
  if (x.mult && x.mult !== 1 && base > 0) lines.push({ label: 'Signal Booster', xp: Math.round(base * x.mult - base) });
  if (firstRaidBonus > 0) lines.push({ label: 'First raid of the day', xp: firstRaidBonus });
  return lines;
}

export default function Debrief() {
  const raid = useSession((s) => s.raid);
  const myId = useSession((s) => s.myId);
  const banked = useSession((s) => s.banked);
  const markBanked = useSession((s) => s.markBanked);
  const leave = useSession((s) => s.leave);
  const bankResult = useProfile((s) => s.bankResult);
  const clearDebriefFlags = useProfile((s) => s.clearDebriefFlags);
  const [cap, setCap] = useState<Captured | null>(null);

  const results = raid ? raidResults(raid) : [];
  const mine = results.find((r) => r.playerId === myId);

  // Bank exactly once (unchanged v1 logic).
  useEffect(() => {
    if (mine && !banked) {
      bankResult(mine);
      markBanked();
    }
  }, [mine, banked, bankResult, markBanked]);

  // After banking, copy the one-shot debrief flags into local state and clear them in the store.
  useEffect(() => {
    if (!banked || cap) return;
    const s = useProfile.getState();
    const raidXp = s.lastRaidXp;
    setCap({
      xpAfter: s.xp,
      gain: raidXp ? raidXp.earned + raidXp.firstRaidBonus : 0,
      firstRaidBonus: raidXp?.firstRaidBonus ?? 0,
      scrip: raidXp?.scrip ?? 0,
      levelUps: s.lastLevelUps ?? [],
      chapters: s.lastChapters ?? [],
    });
    clearDebriefFlags();
  }, [banked, cap, clearDebriefFlags]);

  const online = useSession((s) => s.online);
  const flair = useMyFlair();
  const navigation = useNavigation();
  // Android back = Home (and close the room) instead of popping back into the finished raid.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Another screen (e.g. Trade Post) is on top: let the navigator pop it.
      if (!navigation.isFocused()) return false;
      useSession.getState().leave();
      router.replace('/');
      return true;
    });
    return () => sub.remove();
  }, []);

  if (!raid) {
    return (
      <Screen>
        <TopBar title="Raid over" back={false} />
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const scores = teamScores(raid);
  const winner: Team | null = scores.ember === scores.tide ? null : scores.ember > scores.tide ? 'ember' : 'tide';
  const multiTeam = new Set(results.map((r) => r.team)).size > 1;
  const won = mine?.won ?? (multiTeam && !!winner && mine?.team === winner);
  const extracted = !!mine?.extracted;
  const good = won || extracted;
  const bannerColor = won ? T.amber : extracted ? T.good : T.threat;
  const bannerText = won ? 'VICTORY' : extracted ? 'TRANSMITTED' : 'SIGNAL LOST';
  const bannerSub = won
    ? 'Your crew made the loudest noise out there.'
    : extracted
      ? 'Extraction complete. Loot is safe in your Workshop.'
      : 'You didn’t make it out — your backpack was lost.';
  const mvp = results[0];
  const mode = raid.settings.mode ?? 'extraction';

  const home = () => {
    leave();
    router.replace('/');
  };
  const again = () => {
    leave();
    router.dismissTo('/play');
  };
  const others = Object.keys(raid.players).filter((id) => id !== myId).length;

  return (
    <Screen
      tint={bannerColor}
      footer={
        <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
          <Button label="Home" kind="secondary" icon="🏠" onPress={home} style={{ flex: 1 }} sound="ui_back" />
          <Button label="Play again" icon="▶️" onPress={again} style={{ flex: 1.4 }} pulse sound="ui_open" />
        </View>
      }
      header={
        online && others > 0 ? (
          <Button label="Trade Post" kind="secondary" icon="🤝" onPress={() => router.push('/trade')} sound="ui_open" />
        ) : undefined
      }
    >
      <Banner text={bannerText} sub={bannerSub} color={bannerColor} kicker={`${MODE_INFO[mode]?.name ?? 'Signal Run'} · ${raid.mapName}`} />
      <NarratorLine line={pick(good ? CHOIR_LINES.win.concat(CHOIR_LINES.extract) : CHOIR_LINES.downed, raid.seed ?? 0)} color={bannerColor} />

      {mine?.bossDefeated && BOSS_INTRO[mine.bossDefeated] ? (
        <ChamferPanel edge={BOSS_INTRO[mine.bossDefeated].color} glow cut={14} style={{ marginVertical: SPACE.sm }}>
          <Text style={[styles.bossDown, { color: BOSS_INTRO[mine.bossDefeated].color }]}>
            👑 {BOSS_INTRO[mine.bossDefeated].name} DEFEATED
          </Text>
        </ChamferPanel>
      ) : null}

      {cap ? <SignalGain cap={cap} lines={xpLines(mine, cap.firstRaidBonus)} /> : null}

      {cap && cap.chapters.length > 0 && (
        <>
          <H2 color={T.amber}>Campaign</H2>
          {cap.chapters.map((n) => {
            const ch = CHAPTERS.find((c) => c.n === n);
            if (!ch) return null;
            return (
              <ChamferPanel key={n} edge={T.amber} glow cut={12} style={{ marginVertical: 4 }}>
                <Text style={styles.chapterKicker}>CHAPTER {n} COMPLETE</Text>
                <Text style={styles.chapterTitle}>{ch.title}</Text>
                <Body dim style={{ fontSize: 15 }}>
                  Reward: {ch.reward.label}
                </Body>
              </ChamferPanel>
            );
          })}
        </>
      )}

      {mvp && (
        <>
          <H2 color={T.amber}>MVP</H2>
          <ChamferPanel edge={T.amber} cut={16} corners="all" fill="rgba(255,181,36,0.08)">
            <View style={styles.mvpRow}>
              <Text style={styles.mvpIcon}>🏆</Text>
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  {mvp.playerId === myId && flair.banner ? <CrewBanner color={mvp.team === 'ember' ? T.ember : T.tide} size={20} /> : null}
                  <Text style={styles.mvpName}>{mvp.name}</Text>
                </View>
                {mvp.playerId === myId && flair.title ? <TitleLine title={flair.title} /> : null}
                <Text style={styles.mvpSub}>
                  {mvp.playerId === myId ? 'That’s you! ' : ''}
                  {TEAM_INFO[mvp.team].emoji} {TEAM_INFO[mvp.team].label}
                </Text>
              </View>
              <StatPill value={mvp.score} label="pts" color={T.amber} />
            </View>
          </ChamferPanel>
        </>
      )}

      {multiTeam && (
        <View style={styles.scoreRow}>
          {(['ember', 'tide'] as Team[]).map((t) => {
            const c = t === 'ember' ? T.ember : T.tide;
            return (
              <ChamferPanel key={t} edge={c} glow={winner === t} fill={alpha(c, winner === t ? 0.16 : 0.06)} cut={12} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.teamName, { color: c }]}>
                  {TEAM_INFO[t].emoji} {TEAM_INFO[t].label.replace('Team ', '').toUpperCase()}
                </Text>
                <Text style={styles.teamScore}>{scores[t]}</Text>
                {winner === t ? <Badge label="WINNER" color={c} solid /> : winner === null ? <Badge label="TIE" color={T.dim} /> : null}
              </ChamferPanel>
            );
          })}
        </View>
      )}

      <H2>Raiders</H2>
      {results.map((r, i) => {
        const c = r.team === 'ember' ? T.ember : T.tide;
        return (
          <ChamferPanel key={r.playerId} edge={alpha(c, 0.6)} cut={10} padding={SPACE.md} style={{ marginVertical: 3 }}>
            <View style={styles.rRow}>
              <Text style={styles.rank}>{String(i + 1).padStart(2, '0')}</Text>
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  {r.playerId === myId && flair.banner ? <CrewBanner color={c} size={16} /> : null}
                  <Text style={styles.rName}>
                    {r.name}
                    {r.playerId === myId ? ' (you)' : ''}
                  </Text>
                </View>
                {r.playerId === myId && flair.title ? <TitleLine title={flair.title} size={10} /> : null}
                <Text style={styles.rSub}>
                  {r.takedowns} bots · {r.extracted ? '🚁 extracted' : '💥 lost backpack'}
                </Text>
              </View>
              <Text style={[styles.rScore, { color: c }]}>{r.score}</Text>
            </View>
          </ChamferPanel>
        );
      })}

      <H2 color={extracted ? T.good : T.threat}>{extracted ? 'Items transmitted' : 'Loot lost'}</H2>
      {mine && mine.banked.length > 0 ? (
        <View style={styles.grid}>
          {mine.banked.map((it) => (
            <ItemTile key={it.uid} item={it} />
          ))}
        </View>
      ) : (
        <Body dim>{extracted ? 'Empty backpack this time.' : 'Reach the Lift Beacon next time to keep your loot!'}</Body>
      )}
    </Screen>
  );
}

function Banner({ text, sub, color, kicker }: { text: string; sub: string; color: string; kicker: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 6, bounciness: 10 }).start();
  }, [a]);
  return (
    <Animated.View
      style={{
        opacity: a,
        transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1.3, 1] }) }],
        marginTop: SPACE.md,
      }}
    >
      <ChamferPanel edge={color} glow edgeWidth={2} cut={20} corners="all" fill={alpha(color, 0.12)} style={{ alignItems: 'center', paddingVertical: SPACE.xl }}>
        <Text style={[styles.kicker, { color }]}>{kicker.toUpperCase()}</Text>
        <Text style={[styles.banner, { color, textShadowColor: color }]} adjustsFontSizeToFit numberOfLines={1}>
          {text}
        </Text>
        <Text style={styles.bannerSub}>{sub}</Text>
      </ChamferPanel>
    </Animated.View>
  );
}

function SignalGain({ cap, lines }: { cap: Captured; lines: { label: string; xp: number }[] }) {
  const before = levelForXp(Math.max(0, cap.xpAfter - cap.gain));
  const after = levelForXp(cap.xpAfter);
  const leveled = after.level > before.level;
  const [shown, setShown] = useState(0);
  const [burst, setBurst] = useState(false);
  const burstA = useRef(new Animated.Value(0)).current;
  const count = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const id = count.addListener(({ value }) => setShown(Math.round(value)));
    Animated.timing(count, { toValue: cap.gain, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    if (cap.gain > 0) playSound('coin', 0.5, 100);
    return () => count.removeListener(id);
  }, [cap.gain, count]);

  const onBarDone = () => {
    if (!leveled || burst) return;
    setBurst(true);
    playSound('level_up', 1, 300);
    Animated.sequence([
      Animated.spring(burstA, { toValue: 1, useNativeDriver: true, speed: 8, bounciness: 14 }),
    ]).start();
  };

  return (
    <>
      <H2 color={T.xp}>Signal gained</H2>
      <ChamferPanel edge={T.xp} cut={14} glow={leveled}>
        <View style={styles.gainRow}>
          <LevelBadge level={after.level} size={70} progress={after.need ? after.into / after.need : 1} />
          <View style={{ flex: 1 }}>
            <Text style={styles.gainNum}>+{shown}</Text>
            <Text style={styles.gainLabel}>SIGNAL (XP){cap.scrip > 0 ? `  ·  +${cap.scrip} 🪙 Scrip` : ''}</Text>
            <ProgressBar
              animate
              from={leveled ? 0 : before.need ? before.into / before.need : 0}
              value={after.need ? after.into : 1}
              max={after.need || 1}
              color={T.xp}
              label={`LV ${after.level}`}
              right={after.need ? `${after.into} / ${after.need}` : 'MAX'}
              height={18}
              duration={1400}
              onDone={onBarDone}
              style={{ marginTop: SPACE.sm }}
            />
          </View>
        </View>
        {lines.length > 0 && (
          <View style={{ marginTop: SPACE.md }}>
            {lines.map((l) => (
              <View key={l.label} style={styles.lineRow}>
                <Text style={styles.lineLabel}>{l.label}</Text>
                <Text style={styles.lineXp}>+{l.xp}</Text>
              </View>
            ))}
          </View>
        )}
      </ChamferPanel>
      {burst && (
        <Animated.View
          style={{
            opacity: burstA,
            transform: [{ scale: burstA.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
            marginTop: SPACE.md,
          }}
        >
          <ChamferPanel edge={T.amber} glow edgeWidth={2} cut={16} corners="all" fill="rgba(255,181,36,0.14)" style={{ alignItems: 'center' }}>
            <Text style={styles.lvKicker}>⚡ LEVEL UP ⚡</Text>
            <Text style={styles.lvBig}>SIGNAL {after.level}</Text>
            <Text style={styles.lvSub}>
              +{cap.levelUps.length || after.level - before.level} skill point{(cap.levelUps.length || 1) > 1 ? 's' : ''} — spend them in the Workshop.
            </Text>
          </ChamferPanel>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  kicker: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3, opacity: 0.9 },
  banner: { fontFamily: FONT.display, fontSize: 40, letterSpacing: 3, marginVertical: 4, textShadowRadius: 16, textShadowOffset: { width: 0, height: 0 } },
  bannerSub: { fontFamily: FONT.uiMed, fontSize: 16, color: T.text, textAlign: 'center' },
  bossDown: { fontFamily: FONT.displayBold, fontSize: 16, letterSpacing: 1, textAlign: 'center' },
  gainRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg },
  gainNum: { fontFamily: FONT.display, fontSize: 32, color: T.xp },
  gainLabel: { fontFamily: FONT.uiBold, fontSize: 13, letterSpacing: 1.5, color: T.dim },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: T.line },
  lineLabel: { fontFamily: FONT.uiMed, fontSize: 15, color: T.text },
  lineXp: { fontFamily: FONT.displayBold, fontSize: 14, color: T.xp },
  lvKicker: { fontFamily: FONT.displayBold, fontSize: 12, letterSpacing: 3, color: T.amber },
  lvBig: { fontFamily: FONT.display, fontSize: 30, color: '#fff', letterSpacing: 2, textShadowColor: T.amber, textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  lvSub: { fontFamily: FONT.uiMed, fontSize: 15, color: T.text, textAlign: 'center', marginTop: 2 },
  chapterKicker: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3, color: T.amber },
  chapterTitle: { fontFamily: FONT.displayBold, fontSize: 20, color: T.text, marginVertical: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mvpRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  mvpIcon: { fontSize: 40 },
  mvpName: { fontFamily: FONT.displayBold, fontSize: 20, color: T.text },
  mvpSub: { fontFamily: FONT.uiMed, fontSize: 15, color: T.dim },
  scoreRow: { flexDirection: 'row', gap: SPACE.md, marginTop: SPACE.md },
  teamName: { fontFamily: FONT.displayBold, fontSize: 14, letterSpacing: 1 },
  teamScore: { fontFamily: FONT.display, fontSize: 34, color: T.text, marginVertical: 2 },
  rRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  rank: { fontFamily: FONT.displayBold, fontSize: 16, color: T.faint, width: 28 },
  rName: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  rSub: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim },
  rScore: { fontFamily: FONT.display, fontSize: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
