import { FIELD_TURRET_COST } from '../../game/traps';
import { useSession } from '../../state/session';
/**
 * Top-left objective panel: raid clock plus the current mode's goal
 * (Lift Beacon, Ion Storm zone, herald countdown, relay waves, core scores).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Vec2, dist } from '../../game/geo';
import { MODE_INFO } from '../../game/lore';
import { WAVES, crewsAlive, modeOf } from '../../game/modes';
import { teamScores } from '../../game/raid';
import { PlayerState, RaidState, TEAM_INFO, Team } from '../../game/types';
import { FONT, T } from '../theme';
import { HudLabel, HudMeter, HudNum, HudPanel, fmtClock } from './HudPanel';

type Props = { raid: RaidState; me: PlayerState; pos: Vec2; now: number };

export function ObjectiveBar({ raid, me, pos, now }: Props) {
  const info = MODE_INFO[raid.mode] ?? MODE_INFO.extraction;
  const remaining = raid.endsAt - now;
  return (
    <HudPanel style={styles.wrap} edge={info.color}>
      <View style={styles.head}>
        <Text style={[styles.mode, { color: info.color }]}>
          {info.icon} {info.name.toUpperCase()}
        </Text>
        <HudNum size={18} color={remaining < 60_000 ? T.danger : T.text}>
          {fmtClock(remaining)}
        </HudNum>
      </View>
      <ModeLine raid={raid} me={me} pos={pos} now={now} />
    </HudPanel>
  );
}

function Row({ label, value, color = T.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.row}>
      <HudLabel>{label}</HudLabel>
      <HudNum size={13} color={color}>
        {value}
      </HudNum>
    </View>
  );
}

function ModeLine({ raid, me, pos, now }: Props) {
  const mode = modeOf(raid);
  switch (raid.mode) {
    case 'royale': {
      const z = raid.zone;
      if (!z) return null;
      const target = z.next ?? z;
      const outside = dist(pos, z.center) - z.radius;
      const toSafe = Math.max(0, dist(pos, target.center) - target.radius);
      const status = z.status === 'final' ? 'FINAL ZONE' : z.status === 'closing' ? 'CLOSING' : 'CLOSES IN';
      return (
        <>
          <Row label={`Zone ${Math.min(z.stage, 4)}/4 · ${status}`} value={z.status === 'final' ? '—' : fmtClock(z.stageUntil - now)} color={z.status === 'closing' ? T.threat : T.text} />
          <Row label={outside > 0 ? 'In the storm! Safe zone' : 'Safe zone'} value={toSafe > 0 ? `${Math.round(toSafe)} m` : 'INSIDE'} color={outside > 0 ? T.threat : toSafe > 0 ? T.amber : T.good} />
          <Row label="Crews alive" value={String(crewsAlive(raid).length)} />
        </>
      );
    }
    case 'bossHunt': {
      if (!raid.boss && !raid.bossDefeated) return <Row label="Herald arrives" value={fmtClock((raid.bossSpawnAt ?? now) - now)} color={T.threat} />;
      if (raid.boss && !raid.bossDefeated) return <HudLabel color={T.threat}>Take down the herald!</HudLabel>;
      return <BeaconRow raid={raid} pos={pos} now={now} />;
    }
    case 'defense': {
      const wave = raid.wave ?? 0;
      const relay = raid.relay;
      const next = raid.nextWaveAt ?? 0;
      return (
        <>
          <Row label={wave > WAVES ? 'Boss wave' : `Wave ${wave}/${WAVES}`} value={next > now && next < 8e15 ? `next ${fmtClock(next - now)}` : '—'} />
          <View style={[styles.row, { marginTop: 3 }]}>
            <HudLabel color={T.scrip}>⚙ Team scrap {raid.teamScrap ?? 0}</HudLabel>
            <Pressable
              disabled={(raid.teamScrap ?? 0) < FIELD_TURRET_COST}
              onPress={() => useSession.getState().dispatch({ type: 'buyTurret' })}
              style={[styles.buy, (raid.teamScrap ?? 0) < FIELD_TURRET_COST && { opacity: 0.4 }]}
            >
              <Text style={styles.buyText}>🗼 TURRET {FIELD_TURRET_COST}</Text>
            </Pressable>
          </View>
          {relay && (
            <View style={{ marginTop: 3 }}>
              <HudLabel color={relay.hp / relay.maxHp < 0.3 ? T.danger : T.edge}>Choir Relay {Math.ceil(relay.hp)}/{relay.maxHp}</HudLabel>
              <HudMeter value={relay.hp} max={relay.maxHp} color={relay.hp / relay.maxHp < 0.3 ? T.danger : T.edge} segments={10} />
            </View>
          )}
        </>
      );
    }
    case 'heist': {
      const cores = raid.cores ?? [];
      const left = cores.filter((c) => !c.scoredBy).length;
      const scores = Object.entries(raid.crewScores ?? {}).sort((a, b) => b[1] - a[1]);
      return (
        <>
          <Row label="Cores left" value={`${left}/${cores.length}`} color={T.good} />
          <View style={[styles.row, { gap: 10, justifyContent: 'flex-start' }]}>
            {scores.map(([crew, n]) => (
              <Text key={crew} style={[styles.score, { color: crewColor(raid, crew, me) }]}>
                {crewLabel(raid, crew)} {n}
              </Text>
            ))}
          </View>
          {me.carryingCore ? <HudLabel color={T.good}>💠 Carry it to your camp!</HudLabel> : null}
        </>
      );
    }
    default:
      return mode.beacon ? <BeaconRow raid={raid} pos={pos} now={now} /> : null;
  }
}

function BeaconRow({ raid, pos, now }: { raid: RaidState; pos: Vec2; now: number }) {
  const live = now >= raid.beaconRevealAt;
  if (raid.beaconRevealAt > 8e15) return null;
  return live ? (
    <Row label="🚁 Lift Beacon" value={`${Math.round(dist(pos, raid.beacon))} m`} color={T.amber} />
  ) : (
    <Row label="🚁 Lift opens in" value={fmtClock(raid.beaconRevealAt - now)} />
  );
}

export function crewLabel(raid: RaidState, crew: string): string {
  if (crew === 'ember' || crew === 'tide') return TEAM_INFO[crew as Team].emoji;
  return raid.players[crew]?.name ?? crew;
}
export function crewColor(raid: RaidState, crew: string, me: PlayerState): string {
  if (crew === 'ember' || crew === 'tide') return TEAM_INFO[crew as Team].color;
  return crew === (me.crew ?? me.team) ? T.amber : T.threat;
}

/** Team score chips (team modes) or your own score (free-for-all). */
export function ScoreChips({ raid, me }: { raid: RaidState; me: PlayerState }) {
  if (raid.settings.ffa) {
    return (
      <HudPanel style={styles.chips}>
        <HudLabel>Score</HudLabel>
        <HudNum size={14}>{me.score}</HudNum>
      </HudPanel>
    );
  }
  const s = teamScores(raid);
  return (
    <HudPanel style={styles.chips}>
      <HudNum size={14} color={TEAM_INFO.ember.color}>
        {TEAM_INFO.ember.emoji} {s.ember}
      </HudNum>
      <HudNum size={14} color={TEAM_INFO.tide.color}>
        {TEAM_INFO.tide.emoji} {s.tide}
      </HudNum>
    </HudPanel>
  );
}

const styles = StyleSheet.create({
  buy: { backgroundColor: T.amber, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginLeft: 8 },
  buyText: { color: T.bgDeep, fontWeight: '900', fontSize: 11 },
  wrap: { minWidth: 170, maxWidth: 230, gap: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  mode: { fontFamily: FONT.displayBold, fontSize: 11, letterSpacing: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  score: { fontFamily: FONT.display, fontSize: 13 },
  chips: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 },
});
