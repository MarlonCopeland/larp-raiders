/**
 * Trade Post. Live trades run between two players in the same raid lobby through the session's
 * trade relay (session.trade / openTrade / tradeAction / closeTrade / tradeInvites — read
 * defensively until session.ts ships them). Without a crew there's a solo practice trade with a
 * Choir bot (nothing changes in the stash).
 * NOTE: this screen does NOT call profile.applyTrade — the session layer applies the swap when the
 * relayed session reaches status 'done' (so it happens exactly once per device).
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { TradeAction, TradeSession, applyTradeAction, createTradeSession } from '../game/trading';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { Body, Button, ChamferPanel, H2, NarratorLine, Screen, TopBar, TradePanel, TradeReaction } from '../ui/kit';

/** The session's trade API (optional until session.ts provides it). */
type NetTrade = {
  trade?: TradeSession | null;
  tradeInvites?: unknown[];
  tradeError?: string | null;
  openTrade?: (partnerId: string) => void;
  tradeAction?: (action: TradeAction) => void;
  closeTrade?: () => void;
};
const net = (s: unknown) => s as NetTrade;
/** Invite entries may be ids or objects; normalise to a player id. */
const inviteFrom = (i: unknown): string | null =>
  typeof i === 'string' ? i : i && typeof i === 'object' ? ((i as { from?: string; playerId?: string }).from ?? (i as { playerId?: string }).playerId ?? null) : null;
import { FONT, SPACE, T } from '../ui/theme';

const BOT = 'choir_demo';

function demoSession(myId: string): TradeSession {
  let s = createTradeSession(`demo_${Date.now()}`, myId, BOT);
  s = applyTradeAction(s, BOT, { type: 'add', item: { uid: 'demo_a', defId: 'scrap_plate', rarity: 'common', tier: 1, qty: 3 } }).session;
  s = applyTradeAction(s, BOT, { type: 'add', item: { uid: 'demo_b', defId: 'copper_coil', rarity: 'uncommon', tier: 1, qty: 1 } }).session;
  s = applyTradeAction(s, BOT, { type: 'setScrip', scrip: 25 }).session;
  return s;
}

export default function Trade() {
  const myId = useProfile((s) => s.playerId);
  const name = useProfile((s) => s.name);
  const raid = useSession((s) => s.raid);
  const online = useSession((s) => s.online);
  const crewmates = raid ? Object.values(raid.players).filter((p) => p.id !== myId) : [];
  const inLobby = !!raid && online && (raid.phase === 'lobby' || raid.phase === 'ended') && crewmates.length > 0;
  const liveTrade = useSession((s) => net(s).trade ?? null);
  const invites = useSession((s) => net(s).tradeInvites);
  const tradeError = useSession((s) => net(s).tradeError ?? null);
  const tradeResult = useSession((s) => s.tradeResult);
  const openTrade = useSession((s) => net(s).openTrade);
  const tradeAction = useSession((s) => net(s).tradeAction);
  const closeTrade = useSession((s) => net(s).closeTrade);
  const canLive = inLobby && !!openTrade && !!tradeAction;
  const inviteIds = new Set((invites ?? []).map(inviteFrom).filter((x): x is string => !!x));
  const nameOf = (id: string) => raid?.players[id]?.name ?? 'Crewmate';

  const [session, setSession] = useState(() => demoSession(myId));
  const [error, setError] = useState<string | null>(null);
  const [reactions, setReactions] = useState<Record<string, TradeReaction | undefined>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));

  const onAction = (a: TradeAction) => {
    const out = applyTradeAction(session, myId, a);
    setError(out.error ?? null);
    setSession(out.session);
    // The demo bot follows your lead.
    if (a.type === 'lock' && !out.error) later(() => setSession((s) => applyTradeAction(s, BOT, { type: 'lock' }).session), 900);
    if (a.type === 'confirm' && !out.error) later(() => setSession((s) => applyTradeAction(s, BOT, { type: 'confirm' }).session), 900);
  };
  const onReact = (r: TradeReaction) => {
    setReactions((x) => ({ ...x, [myId]: r }));
    later(() => setReactions((x) => ({ ...x, [BOT]: r === '❌' ? '🤔' : '👍' })), 700);
  };

  return (
    <Screen tint={T.tide}>
      <TopBar title="Trade Post" kicker="Crew exchange" color={T.tide} />
      {liveTrade && tradeAction ? (
        <>
          <NarratorLine line="Both lock, then both confirm. Changing anything unlocks both sides." color={T.tide} />
          <TradePanel
            session={liveTrade}
            myId={myId}
            onAction={tradeAction}
            myName={name || 'You'}
            partnerName={nameOf(liveTrade.a === myId ? liveTrade.b : liveTrade.a)}
            error={tradeError ?? (tradeResult && tradeResult.id === liveTrade.id && !tradeResult.ok ? `Trade failed on this phone: ${tradeResult.error}` : null)}
          />
          {liveTrade.status !== 'open' ? <Button label="Close trade" kind="secondary" onPress={() => closeTrade?.()} sound="ui_back" /> : null}
        </>
      ) : canLive ? (
        <>
          <NarratorLine line="Pick a crewmate to open a trade. They'll get an invite in their Trade Post." color={T.tide} />
          <H2 color={T.tide}>Crew in lobby</H2>
          {crewmates.map((p) => (
            <ChamferPanel key={p.id} edge={inviteIds.has(p.id) ? T.amber : T.edgeDim} glow={inviteIds.has(p.id)} cut={10} padding={SPACE.md} style={{ marginVertical: 4 }}>
              <Body style={{ fontWeight: '700' }}>
                {p.name} {inviteIds.has(p.id) ? '· wants to trade!' : ''}
              </Body>
              <Button
                small
                label={inviteIds.has(p.id) ? 'Accept trade' : 'Offer trade'}
                icon="🤝"
                kind={inviteIds.has(p.id) ? 'primary' : 'secondary'}
                pulse={inviteIds.has(p.id)}
                onPress={() => openTrade?.(p.id)}
              />
            </ChamferPanel>
          ))}
        </>
      ) : inLobby ? (
        <NarratorLine line={`Your crew is here: ${crewmates.map((p) => p.name).join(', ')}. Live trading is coming online soon — try the practice trade below.`} color={T.tide} />
      ) : (
        <ChamferPanel edge={T.tide} cut={14} glow>
          <Text style={styles.headline}>🤝 Trade with your crew</Text>
          <Body style={{ marginTop: 4 }}>Open a raid lobby with your crew to trade. Both players need to be in the same lobby.</Body>
          <Button label="Go to Play" icon="▶️" kind="secondary" small onPress={() => router.push('/play')} style={{ marginTop: SPACE.sm }} />
        </ChamferPanel>
      )}

      {liveTrade ? null : (
        <>
          <Text style={styles.demoHead}>PRACTICE TRADE · CHOIR-7</Text>
          <TradePanel
            session={session}
            myId={myId}
            onAction={onAction}
            myName={name || 'You'}
            partnerName="CHOIR-7 (practice)"
            onReact={onReact}
            reactions={reactions}
            error={error}
          />
          {session.status !== 'open' ? (
            <>
              <Body dim style={{ textAlign: 'center', marginTop: SPACE.sm }}>
                Practice only — nothing in your stash changed.
              </Body>
              <Button
                label="New practice trade"
                kind="secondary"
                onPress={() => {
                  setSession(demoSession(myId));
                  setReactions({});
                  setError(null);
                }}
              />
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headline: { fontFamily: FONT.displayBold, fontSize: 17, color: T.tide, letterSpacing: 0.5 },
  demoHead: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3, color: T.dim, marginTop: SPACE.xl, marginBottom: SPACE.sm },
});
