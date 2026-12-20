/**
 * Player-state HUD bits: revive progress ring, buff timers, and the
 * downed / out / extracted overlays.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { perksOf } from '../../game/combat';
import { Vec2, bearingDeg, dist } from '../../game/geo';
import { ROYALE_OUT_MS, modeOf } from '../../game/modes';
import { POWERUP_INFO } from '../../game/powerups';
import { CAMP_RANGE, EXTRACT_SECONDS, REVIVE_RANGE, REVIVE_SECONDS } from '../../game/raid';
import { BuffKind, PlayerState, RaidState } from '../../game/types';
import { FONT, T } from '../theme';
import { HudLabel, HudMeter, HudNum, HudPanel } from './HudPanel';

// ---- Revive ring ----

const TICKS = 18;

/** A ring of ticks that light up with progress (no SVG needed). */
export function ProgressRing({ progress, size = 96, color = T.good, children }: { progress: number; size?: number; color?: string; children?: ReactNode }) {
  const lit = Math.round(Math.max(0, Math.min(1, progress)) * TICKS);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: TICKS }, (_, i) => {
        const deg = (i / TICKS) * 360;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: 4,
              height: size / 2,
              top: 0,
              left: size / 2 - 2,
              alignItems: 'center',
              transform: [{ translateY: size / 4 }, { rotate: `${deg}deg` }, { translateY: -size / 4 }],
            }}
          >
            <View style={{ width: 4, height: size * 0.13, backgroundColor: i < lit ? color : '#FFFFFF2A' }} />
          </View>
        );
      })}
      {children}
    </View>
  );
}

export type ReviveInfo = { progress: number; label: string } | null;

/** Am I reviving someone, or being revived? (Revives tick on the host while you stand within 3 m.) */
export function reviveInfo(raid: RaidState, me: PlayerState): ReviveInfo {
  const crew = me.crew ?? me.team;
  const sameCrew = (p: PlayerState) => p.id !== me.id && (p.crew ?? p.team) === crew;
  if (me.downed && !me.out && me.reviveProgress > 0) {
    const helper = Object.values(raid.players)
      .filter((p) => sameCrew(p) && !p.downed && !p.out && !p.extracted && dist(p.pos, me.pos) <= REVIVE_RANGE)
      .sort((a, b) => perksOf(b).reviveFaster - perksOf(a).reviveFaster)[0];
    const need = Math.max(1, REVIVE_SECONDS - (helper ? perksOf(helper).reviveFaster : 0));
    return { progress: me.reviveProgress / need, label: helper ? `${helper.name} is reviving you` : 'Being revived' };
  }
  if (me.downed || me.out || me.extracted) return null;
  const mate = Object.values(raid.players).find((p) => sameCrew(p) && p.downed && !p.out && p.reviveProgress > 0 && dist(p.pos, me.pos) <= REVIVE_RANGE);
  if (!mate) return null;
  const need = Math.max(1, REVIVE_SECONDS - perksOf(me).reviveFaster);
  return { progress: mate.reviveProgress / need, label: `Reviving ${mate.name}… stay close` };
}

export function ReviveRing({ info }: { info: NonNullable<ReviveInfo> }) {
  return (
    <View pointerEvents="none" style={styles.reviveWrap}>
      <ProgressRing progress={info.progress} size={92}>
        <HudNum size={18} color={T.good}>
          {Math.round(Math.min(1, info.progress) * 100)}%
        </HudNum>
      </ProgressRing>
      <HudLabel color={T.good} style={{ marginTop: 4 }}>
        ✚ {info.label}
      </HudLabel>
    </View>
  );
}

// ---- Buffs ----

const BUFF_ICON: Record<BuffKind, string> = { overcharge: '⚡', rapid: '🔥', aegis: '🛡️', ghost: '👻', ping: '📡', medkit: '✚', slowed: '🐌' };

export function BuffsRow({ me, now }: { me: PlayerState; now: number }) {
  const buffs = (me.buffs ?? []).filter((b) => b.until > now);
  if (!buffs.length) return null;
  return (
    <View style={styles.buffs} pointerEvents="none">
      {buffs.map((b) => {
        const total = b.kind === 'slowed' ? 0 : POWERUP_INFO[b.kind]?.durationMs ?? 0;
        const left = b.until - now;
        const bad = b.kind === 'slowed';
        const color = bad ? T.threat : T.xp;
        return (
          <HudPanel key={b.kind} edge={color} style={styles.buff}>
            <Text style={{ fontSize: 15 }}>{BUFF_ICON[b.kind]}</Text>
            <HudNum size={11} color={color}>
              {Math.ceil(left / 1000)}s
            </HudNum>
            {total > 0 && <HudMeter value={left} max={total} color={color} height={2} style={{ width: 28 }} />}
          </HudPanel>
        );
      })}
    </View>
  );
}

// ---- Downed / out / extracted / extracting ----

export function StatusOverlay({ raid, me, pos, heading, now }: { raid: RaidState; me: PlayerState; pos: Vec2; heading: number; now: number }) {
  if (me.out) {
    return (
      <HudPanel edge={T.threat} style={styles.status}>
        <Text style={[styles.statusBig, { color: T.threat }]}>SIGNAL LOST</Text>
        <Text style={styles.statusText}>You're out of this round. Spectating — cheer on your crew!</Text>
      </HudPanel>
    );
  }
  if (me.extracted) {
    return (
      <HudPanel edge={T.good} style={styles.status}>
        <Text style={[styles.statusBig, { color: T.good }]}>EXTRACTED</Text>
        <Text style={styles.statusText}>Your loot is transmitted. Cheer on your crew!</Text>
      </HudPanel>
    );
  }
  if (me.downed) {
    const campReboot = modeOf(raid).campReboot;
    const camp = raid.camps[me.team];
    const arrow = (bearingDeg(pos, camp) - heading + 360) % 360;
    const outIn = raid.mode === 'royale' && me.downedAt ? ROYALE_OUT_MS - (now - me.downedAt) : null;
    return (
      <HudPanel edge={T.danger} style={styles.status}>
        <Text style={[styles.statusBig, { color: T.danger }]}>SYSTEMS DOWN</Text>
        <Text style={styles.statusText}>A crewmate within {REVIVE_RANGE} m can revive you.</Text>
        {campReboot && (
          <View style={styles.campRow}>
            <Text style={[styles.arrow, { transform: [{ rotate: `${arrow}deg` }] }]}>⬆</Text>
            <Text style={styles.statusText}>
              Or walk to camp: {Math.round(dist(pos, camp))} m (within {CAMP_RANGE} m)
            </Text>
          </View>
        )}
        {outIn != null && (
          <Text style={[styles.statusText, { color: T.threat }]}>Out in {Math.max(0, Math.ceil(outIn / 1000))} s</Text>
        )}
      </HudPanel>
    );
  }
  if (me.extractProgress > 0) {
    const need = Math.max(2, EXTRACT_SECONDS - perksOf(me).extractFaster);
    return (
      <HudPanel edge={T.amber} style={styles.status}>
        <Text style={[styles.statusBig, { color: T.amber, fontSize: 16 }]}>TRANSMITTING… HOLD STILL</Text>
        <HudMeter value={me.extractProgress} max={need} color={T.amber} height={8} segments={10} />
      </HudPanel>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  reviveWrap: { position: 'absolute', alignSelf: 'center', top: '36%', alignItems: 'center' },
  buffs: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  buff: { alignItems: 'center', paddingHorizontal: 6, paddingVertical: 3, gap: 1 },
  status: { marginHorizontal: 12, marginBottom: 8, gap: 4, alignItems: 'center', paddingVertical: 10 },
  statusBig: { fontFamily: FONT.display, fontSize: 20, letterSpacing: 2 },
  statusText: { color: T.text, fontFamily: FONT.uiBold, fontSize: 15, textAlign: 'center' },
  campRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { color: T.amber, fontSize: 26, fontWeight: '900' },
});
