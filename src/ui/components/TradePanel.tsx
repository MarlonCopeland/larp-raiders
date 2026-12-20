/**
 * Trade Post UI, driven entirely by a TradeSession + onAction so it can run on local state
 * (demo) or a networked session relayed by the host.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { playSound } from '../../fx/sound';
import { ItemStack, RARITY_INFO, getItem, itemLabel } from '../../game/items';
import { MAX_TRADE_ITEMS, TradeAction, TradeSession, bothLocked, otherParty } from '../../game/trading';
import { selectEquippedUids, useProfile } from '../../state/profile';
import { FONT, SPACE, T } from '../theme';
import { Badge } from './Bits';
import { ChamferPanel } from './ChamferPanel';
import { HoloButton } from './HoloButton';
import { Sheet } from './Sheet';
import { alpha } from './color';

export const TRADE_REACTIONS = ['👍', '🤔', '❌'] as const;
export type TradeReaction = (typeof TRADE_REACTIONS)[number];

export type TradePanelProps = {
  session: TradeSession;
  myId: string;
  onAction: (action: TradeAction) => void;
  myName?: string;
  partnerName?: string;
  /** Emoji reactions (not part of the trade itself). */
  onReact?: (r: TradeReaction) => void;
  /** Latest reaction from each player id, shown as a bubble. */
  reactions?: Record<string, TradeReaction | undefined>;
  /** Error from the last action, if any. */
  error?: string | null;
};

export function TradePanel({ session, myId, onAction, myName = 'You', partnerName = 'Partner', onReact, reactions, error }: TradePanelProps) {
  const partnerId = otherParty(session, myId);
  const mine = session.offers[myId];
  const theirs = session.offers[partnerId];
  const stash = useProfile((s) => s.stash);
  const scrip = useProfile((s) => s.scrip);
  const equipped = useProfile(useShallow(selectEquippedUids));
  const [picking, setPicking] = useState(false);
  const [scripText, setScripText] = useState(String(mine?.scrip ?? 0));
  const iLocked = !!session.locked[myId];
  const theyLocked = !!session.locked[partnerId];
  const iConfirmed = !!session.confirmed[myId];
  const open = session.status === 'open';

  const attached = useMemo(() => new Set(stash.flatMap((s) => Object.values(s.attachments ?? {}))), [stash]);
  const offered = new Set(mine?.items.map((i) => i.uid));
  const tradeable = stash.filter((s) => !equipped.includes(s.uid) && !attached.has(s.uid) && !offered.has(s.uid));

  const act = (a: TradeAction, sound: Parameters<typeof playSound>[0] = 'tap') => {
    playSound(sound, 0.6, 60);
    onAction(a);
  };
  const commitScrip = () => {
    const n = Math.max(0, Math.min(scrip, Math.floor(Number(scripText) || 0)));
    setScripText(String(n));
    if (n !== mine?.scrip) act({ type: 'setScrip', scrip: n });
  };

  const column = (who: 'me' | 'them') => {
    const offer = who === 'me' ? mine : theirs;
    const locked = who === 'me' ? iLocked : theyLocked;
    const confirmed = !!session.confirmed[who === 'me' ? myId : partnerId];
    const color = who === 'me' ? T.amber : T.tide;
    const reaction = reactions?.[who === 'me' ? myId : partnerId];
    return (
      <ChamferPanel edge={locked ? color : alpha(color, 0.45)} glow={locked} cut={12} padding={SPACE.sm} style={{ flex: 1 }}>
        <View style={styles.colHead}>
          <Text style={[styles.colName, { color }]} numberOfLines={1}>
            {who === 'me' ? myName : partnerName}
          </Text>
          {reaction ? <Text style={styles.bubble}>{reaction}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 4, marginBottom: 6 }}>
          {confirmed ? <Badge label="CONFIRMED" color={T.good} solid /> : locked ? <Badge label="LOCKED" color={color} solid /> : <Badge label="EDITING" color={T.faint} />}
        </View>
        {(offer?.items ?? []).map((it) => (
          <Pressable
            key={it.uid}
            disabled={who !== 'me' || !open || iConfirmed}
            onPress={() => act({ type: 'remove', uid: it.uid }, 'ui_back')}
            accessibilityLabel={who === 'me' ? `Remove ${itemLabel(it)}` : itemLabel(it)}
          >
            <View style={[styles.item, { borderColor: alpha(RARITY_INFO[it.rarity].color, 0.6) }]}>
              <Text style={{ fontSize: 18 }}>{getItem(it.defId).icon}</Text>
              <Text style={styles.itemName} numberOfLines={1}>
                {itemLabel(it)}
                {it.qty > 1 ? ` ×${it.qty}` : ''}
              </Text>
              {who === 'me' && open ? <Text style={styles.x}>✕</Text> : null}
            </View>
          </Pressable>
        ))}
        {Array.from({ length: Math.max(0, Math.min(2, MAX_TRADE_ITEMS - (offer?.items.length ?? 0))) }, (_, i) => (
          <View key={`e${i}`} style={[styles.item, styles.emptyItem]}>
            <Text style={styles.emptyText}>{who === 'me' && i === 0 ? 'empty slot' : '·'}</Text>
          </View>
        ))}
        <View style={styles.scripRow}>
          <Text style={styles.scripIcon}>🪙</Text>
          {who === 'me' ? (
            <TextInput
              value={scripText}
              onChangeText={(t) => setScripText(t.replace(/[^0-9]/g, '').slice(0, 6))}
              onEndEditing={commitScrip}
              onBlur={commitScrip}
              keyboardType="number-pad"
              editable={open && !iConfirmed}
              style={styles.scripInput}
              accessibilityLabel="Scrip to offer"
            />
          ) : (
            <Text style={styles.scripVal}>{offer?.scrip ?? 0}</Text>
          )}
        </View>
      </ChamferPanel>
    );
  };

  if (session.status !== 'open') {
    const done = session.status === 'done';
    return (
      <ChamferPanel edge={done ? T.good : T.danger} glow cut={16} corners="all" style={{ alignItems: 'center' }}>
        <Text style={{ fontSize: 44 }}>{done ? '🤝' : '🚫'}</Text>
        <Text style={[styles.endTitle, { color: done ? T.good : T.danger }]}>{done ? 'TRADE COMPLETE' : 'TRADE CANCELLED'}</Text>
        <Text style={styles.endSub}>
          {done ? 'Both Tinkerers confirmed the swap.' : session.cancelledBy === myId ? 'You cancelled the trade.' : `${partnerName} cancelled the trade.`}
        </Text>
      </ChamferPanel>
    );
  }

  return (
    <View>
      <View style={styles.cols}>
        {column('me')}
        <View style={styles.swap}>
          <Text style={styles.swapIcon}>⇄</Text>
        </View>
        {column('them')}
      </View>

      {error ? <Text style={styles.error}>⚠️ {error}</Text> : null}

      <HoloButton
        label={`Add item (${mine?.items.length ?? 0}/${MAX_TRADE_ITEMS})`}
        icon="➕"
        kind="secondary"
        small
        disabled={(mine?.items.length ?? 0) >= MAX_TRADE_ITEMS || iConfirmed}
        onPress={() => setPicking(true)}
        sound={false}
      />
      <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
        <HoloButton
          label={iLocked ? 'Unlock' : 'Lock offer'}
          icon={iLocked ? '🔓' : '🔒'}
          kind={iLocked ? 'secondary' : 'primary'}
          disabled={iConfirmed}
          onPress={() => act({ type: iLocked ? 'unlock' : 'lock' })}
          style={{ flex: 1 }}
          sound={false}
        />
        <HoloButton
          label={iConfirmed ? 'Confirmed' : 'Confirm'}
          icon="✅"
          disabled={!bothLocked(session) || iConfirmed}
          onPress={() => act({ type: 'confirm' }, 'coin')}
          style={{ flex: 1 }}
          pulse={bothLocked(session) && !iConfirmed}
          sound={false}
        />
      </View>
      <View style={styles.footRow}>
        {onReact
          ? TRADE_REACTIONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => {
                  playSound('tap', 0.5, 60);
                  onReact(r);
                }}
                accessibilityLabel={`React ${r}`}
              >
                <ChamferPanel cut={7} padding={0} edge={T.line} fill="rgba(6,8,13,0.7)" sheen={false} style={styles.react}>
                  <Text style={{ fontSize: 22 }}>{r}</Text>
                </ChamferPanel>
              </Pressable>
            ))
          : null}
        <View style={{ flex: 1 }} />
        <HoloButton label="Cancel" kind="danger" small disabled={iConfirmed} onPress={() => act({ type: 'cancel' }, 'ui_back')} sound={false} />
      </View>
      <Text style={styles.help}>
        {iConfirmed ? 'You confirmed: your offer is final. Waiting for your partner…' : 'Both lock → both confirm. Changing anything unlocks both sides.'}
      </Text>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="ADD TO OFFER" subtitle="Equipped gear and attachments on guns can’t be traded." icon="📦">
        {tradeable.length === 0 ? <Text style={styles.endSub}>Nothing tradeable in your stash.</Text> : null}
        <View style={styles.pickGrid}>
          {tradeable.map((it: ItemStack) => (
            <Pressable
              key={it.uid}
              onPress={() => {
                act({ type: 'add', item: it });
                setPicking(false);
              }}
              style={{ width: '48%' }}
            >
              <View style={[styles.item, { borderColor: alpha(RARITY_INFO[it.rarity].color, 0.7), minHeight: 48 }]}>
                <Text style={{ fontSize: 22 }}>{getItem(it.defId).icon}</Text>
                <Text style={styles.itemName} numberOfLines={2}>
                  {itemLabel(it)}
                  {it.qty > 1 ? ` ×${it.qty}` : ''}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  cols: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  swap: { width: 20, alignItems: 'center', justifyContent: 'center' },
  swapIcon: { color: T.edge, fontSize: 20, fontFamily: FONT.displayBold },
  colHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  colName: { fontFamily: FONT.displayBold, fontSize: 13, letterSpacing: 1, flex: 1 },
  bubble: { fontSize: 22 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 6,
    marginVertical: 2,
    backgroundColor: 'rgba(6,8,13,0.6)',
  },
  itemName: { flex: 1, fontFamily: FONT.uiBold, fontSize: 14, color: T.text },
  x: { color: T.danger, fontFamily: FONT.uiBold, fontSize: 14 },
  emptyItem: { borderStyle: 'dashed', borderColor: T.line, justifyContent: 'center' },
  emptyText: { fontFamily: FONT.uiMed, fontSize: 13, color: T.faint },
  scripRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, borderTopWidth: 1, borderTopColor: T.line, paddingTop: 6 },
  scripIcon: { fontSize: 18 },
  scripInput: { flex: 1, color: T.scrip, fontFamily: FONT.displayBold, fontSize: 18, paddingVertical: 2, borderBottomWidth: 1, borderBottomColor: alpha(T.scrip, 0.4) },
  scripVal: { color: T.scrip, fontFamily: FONT.displayBold, fontSize: 18 },
  error: { color: T.amber, fontFamily: FONT.uiBold, fontSize: 15, textAlign: 'center', marginTop: SPACE.sm },
  footRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: 4 },
  react: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  help: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, textAlign: 'center', marginTop: SPACE.sm },
  endTitle: { fontFamily: FONT.display, fontSize: 22, letterSpacing: 2, marginTop: 4 },
  endSub: { fontFamily: FONT.uiMed, fontSize: 16, color: T.text, textAlign: 'center', marginTop: 4 },
  pickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6 },
});
