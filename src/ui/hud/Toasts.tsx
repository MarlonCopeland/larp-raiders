/**
 * Event feed: turns raid events with text into short toasts. Personal events only
 * show on the device they're about; threats are tinted World-Eater magenta.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RARITY_INFO } from '../../game/items';
import { bestRarity } from '../../game/loot';
import { describeLoot } from '../../game/raid';
import { GameEvent, GameEventKind, RaidState } from '../../game/types';
import { FONT, T } from '../theme';

type Toast = { seq: number; text: string; color: string; until: number };

const PERSONAL: GameEventKind[] = ['item', 'drop', 'equip', 'locked', 'trapPlaced', 'powerUp'];
const THREAT: GameEventKind[] = ['hazard', 'emerge', 'spawn', 'bossIntro', 'bossPhase', 'bossAttack', 'wave', 'zoneStage', 'relayHit', 'coreDropped', 'botLoot', 'out'];
const GOOD: GameEventKind[] = ['revive', 'handoff', 'win', 'coreScored', 'extract', 'reboot', 'bossDown', 'coreTaken'];

function colorFor(e: GameEvent, mine: boolean): string {
  if (e.kind === 'loot' && e.items && mine) return RARITY_INFO[bestRarity(e.items)].color;
  if (e.kind === 'downed') return T.danger;
  if (e.kind === 'beacon') return T.amber;
  if (e.kind === 'powerUp') return T.xp;
  if (THREAT.includes(e.kind)) return T.threat;
  if (GOOD.includes(e.kind)) return T.good;
  return T.text;
}

function isForMe(e: GameEvent, myId: string): boolean {
  const mine = e.playerId === myId;
  if (PERSONAL.includes(e.kind)) return mine || (e.playerIds?.includes(myId) ?? false);
  if (e.kind === 'info' && e.playerId) return mine; // trap limit, backpack full, …
  if (e.kind === 'handoff') return mine || e.targetId === myId;
  return true;
}

export function useEventToasts(raid: RaidState | null, myId: string): Toast[] {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef<number>(raid?.eventSeq ?? 0);
  useEffect(() => {
    if (!raid || !raid.events.length) return;
    const fresh = raid.events.filter((e) => e.seq > seen.current);
    if (!fresh.length) return;
    seen.current = raid.events[raid.events.length - 1].seq;
    const t = Date.now();
    const next = fresh
      .filter((e) => !!e.text && isForMe(e, myId))
      .map<Toast>((e) => {
        const mine = e.playerId === myId;
        const big = e.kind === 'win' || e.kind === 'bossIntro' || e.kind === 'wave';
        return {
          seq: e.seq,
          text: e.kind === 'loot' && mine && e.items ? `🎁 ${describeLoot(e.items)}` : e.text,
          color: colorFor(e, mine),
          until: t + (big ? 5000 : 3500),
        };
      });
    if (next.length) setToasts((old) => [...old.filter((o) => o.until > t), ...next].slice(-4));
  }, [raid?.eventSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drop expired toasts even when no new events arrive.
  useEffect(() => {
    if (!toasts.length) return;
    const id = setInterval(() => setToasts((old) => (old.some((o) => o.until <= Date.now()) ? old.filter((o) => o.until > Date.now()) : old)), 500);
    return () => clearInterval(id);
  }, [toasts.length]);
  return toasts;
}

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <View style={styles.wrap} pointerEvents="none">
      {toasts.map((t) => (
        <View key={t.seq} style={[styles.toast, { borderLeftColor: t.color }]}>
          <Text style={[styles.text, { color: t.color }]}>{t.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 175, left: 12, right: 12, alignItems: 'center', gap: 4 },
  toast: { backgroundColor: 'rgba(6,8,13,0.85)', borderLeftWidth: 3, paddingHorizontal: 12, paddingVertical: 5, maxWidth: '95%' },
  text: { fontFamily: FONT.uiBold, fontSize: 15 },
});
