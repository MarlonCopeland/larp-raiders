/** The Exchange: the Choir's shop. Daily Deals · Stock · Bundles · Sell. Scrip only — no real money, ever. */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '../fx/sound';
import { useShallow } from 'zustand/react/shallow';
import { ItemStack, RARITY_INFO, getItem, itemLabel } from '../game/items';
import { BUNDLES, PERMANENT_STOCK, ShopOffer, dailyDeals, dateKey, offerUnlocked, sellValue } from '../game/shop';
import { campaignUnlocks } from '../game/campaign';
import { selectEquippedUids, selectLevel, useProfile } from '../state/profile';
import { Badge, Body, Button, ChamferPanel, H2, NarratorLine, Screen, StatPill, TabBar, TopBar, alpha } from '../ui/kit';
import { FONT, SPACE, T } from '../ui/theme';

type Tab = 'deals' | 'stock' | 'bundles' | 'sell';

function untilMidnight(now: Date) {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export default function Exchange() {
  const [tab, setTab] = useState<Tab>('deals');
  const [now, setNow] = useState(() => new Date());
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const scrip = useProfile((s) => s.scrip);
  const level = useProfile(selectLevel);
  const bought = useProfile((s) => s.dailyDealsBought);
  const buy = useProfile((s) => s.buy);
  const day = dateKey(now);
  const deals = useMemo(() => dailyDeals(day), [day]);
  const counts = bought.day === day ? bought.counts : {};

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const doBuy = (o: ShopOffer) => {
    const r = buy(o.id);
    if (r.ok) {
      playSound('coin', 0.9, 100);
      setFlash({ ok: true, text: `Bought ${o.label}! It's in your Workshop stash.` });
    } else {
      playSound('ui_back', 0.6, 100);
      setFlash({ ok: false, text: r.error });
    }
  };

  const campaign = useProfile((s) => s.campaign);
  const unlocks = useMemo(() => campaignUnlocks(campaign), [campaign]);
  const offerCard = (o: ShopOffer) => {
    const first = o.items[0];
    const rarity = first ? first.rarity : 'common';
    const color = o.kind === 'bundle' ? T.amber : RARITY_INFO[rarity].color;
    const soldOut = o.limit !== undefined && (counts[o.id] ?? 0) >= o.limit;
    const locked = !offerUnlocked(o, level, unlocks);
    const poor = scrip < o.price;
    return (
      <ChamferPanel key={o.id} edge={soldOut || locked ? T.line : alpha(color, 0.8)} glow={o.kind !== 'permanent' && !soldOut && !locked} cut={12} padding={SPACE.md} style={{ marginVertical: 5, opacity: soldOut ? 0.55 : 1 }}>
        <View style={styles.offerRow}>
          <View style={[styles.offerIcon, { borderColor: alpha(color, 0.6), backgroundColor: alpha(color, 0.1) }]}>
            <Text style={{ fontSize: 30 }}>{o.icon}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.offerName} numberOfLines={1}>
              {o.kind === 'bundle' || !first ? o.label : itemLabel(first)}
            </Text>
            {o.kind === 'bundle' ? (
              <Text style={styles.offerSub} numberOfLines={2}>
                {o.items.map((i) => `${i.qty}× ${getItem(i.defId).name}`).join(' · ')}
              </Text>
            ) : first ? (
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 2 }}>
                <Badge label={RARITY_INFO[rarity].label.toUpperCase()} color={color} />
                {first.qty > 1 ? <Text style={styles.offerSub}>×{first.qty}</Text> : null}
              </View>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={[styles.price, { color: poor ? T.danger : T.scrip }]}>🪙 {o.price}</Text>
            <Button
              small
              label={soldOut ? 'Sold out' : locked ? `LV ${o.minLevel}` : 'Buy'}
              disabled={soldOut || locked || poor}
              onPress={() => doBuy(o)}
              sound={false}
              style={{ minWidth: 96 }}
            />
          </View>
        </View>
      </ChamferPanel>
    );
  };

  return (
    <Screen
      tint={T.scrip}
      header={
        <>
          <TopBar title="The Exchange" kicker="Choir trading terminal" color={T.scrip} right={<StatPill icon="🪙" value={scrip} color={T.scrip} compact />} />
          <TabBar<Tab>
            tabs={[
              { key: 'deals', label: 'Deals', icon: '⭐' },
              { key: 'stock', label: 'Stock', icon: '🏪' },
              { key: 'bundles', label: 'Bundles', icon: '🎁' },
              { key: 'sell', label: 'Sell', icon: '💱' },
            ]}
            value={tab}
            onChange={(t) => {
              setFlash(null);
              setTab(t);
            }}
            color={T.scrip}
          />
        </>
      }
    >
      {flash ? (
        <ChamferPanel edge={flash.ok ? T.good : T.danger} cut={8} padding={SPACE.sm} style={{ marginBottom: SPACE.sm }}>
          <Text style={[styles.flash, { color: flash.ok ? T.good : T.danger }]}>{flash.text}</Text>
        </ChamferPanel>
      ) : null}

      {tab === 'deals' && (
        <>
          <ChamferPanel edge={T.threat} cut={14} glow fill="rgba(60,10,44,0.6)">
            <Text style={styles.timerLabel}>NEW DEALS IN</Text>
            <Text style={styles.timer}>{untilMidnight(now)}</Text>
            <Text style={styles.offerSub}>Everyone sees the same six deals today. One of each per Tinkerer.</Text>
          </ChamferPanel>
          <H2 color={T.threat}>Today’s deals</H2>
          {deals.map(offerCard)}
        </>
      )}
      {tab === 'stock' && (
        <>
          <NarratorLine line="The Choir keeps the basics in stock. Earn Scrip by extracting and leveling up." color={T.scrip} />
          {PERMANENT_STOCK.map(offerCard)}
        </>
      )}
      {tab === 'bundles' && (
        <>
          <NarratorLine line="Bundles unlock as your Signal grows stronger." color={T.amber} />
          {BUNDLES.map(offerCard)}
        </>
      )}
      {tab === 'sell' && <SellTab onFlash={setFlash} />}

      <Body dim style={{ marginTop: SPACE.xl, fontSize: 13, textAlign: 'center' }}>
        Scrip is earned in raids only. No real money, ever.
      </Body>
    </Screen>
  );
}

function SellTab({ onFlash }: { onFlash: (f: { ok: boolean; text: string }) => void }) {
  const stash = useProfile((s) => s.stash);
  const equipped = useProfile(useShallow(selectEquippedUids));
  const sell = useProfile((s) => s.sell);
  const attached = useMemo(() => new Set(stash.flatMap((s) => Object.values(s.attachments ?? {}))), [stash]);
  const sellable = stash.filter((s) => !equipped.includes(s.uid) && !attached.has(s.uid));
  const locked = stash.length - sellable.length;

  const doSell = (it: ItemStack, qty: number) => {
    const r = sell(it.uid, qty);
    if (r.ok) {
      playSound('coin', 0.9, 100);
      onFlash({ ok: true, text: `Sold for 🪙 ${r.earned ?? 0}.` });
    } else onFlash({ ok: false, text: r.error });
  };

  return (
    <>
      <NarratorLine line="Equipped gear and attachments on guns can’t be sold. Unequip them in the Workshop first." color={T.scrip} />
      {sellable.length === 0 ? <Body dim style={{ marginTop: SPACE.md }}>Nothing to sell right now.</Body> : null}
      {sellable.map((it) => {
        const def = getItem(it.defId);
        const color = RARITY_INFO[it.rarity].color;
        const one = sellValue(it, 1);
        return (
          <ChamferPanel key={it.uid} edge={alpha(color, 0.6)} cut={10} padding={SPACE.md} style={{ marginVertical: 4 }}>
            <View style={styles.offerRow}>
              <Text style={{ fontSize: 28 }}>{def.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.offerName} numberOfLines={1}>
                  {itemLabel(it)}
                  {it.qty > 1 ? ` ×${it.qty}` : ''}
                </Text>
                <Text style={[styles.offerSub, { color }]}>{RARITY_INFO[it.rarity].label}</Text>
              </View>
              <Pressable onPress={() => doSell(it, 1)} accessibilityRole="button" accessibilityLabel={`Sell one ${def.name} for ${one} Scrip`}>
                <ChamferPanel cut={7} padding={0} edge={T.scrip} fill="rgba(255,212,92,0.1)" sheen={false} style={styles.sellBtn}>
                  <Text style={styles.sellText}>+🪙 {one}</Text>
                </ChamferPanel>
              </Pressable>
              {it.qty > 1 ? (
                <Pressable onPress={() => doSell(it, it.qty)} accessibilityRole="button" accessibilityLabel={`Sell all ${def.name}`}>
                  <ChamferPanel cut={7} padding={0} edge={T.amber} fill="rgba(255,181,36,0.16)" sheen={false} style={styles.sellBtn}>
                    <Text style={styles.sellText}>ALL {sellValue(it)}</Text>
                  </ChamferPanel>
                </Pressable>
              ) : null}
            </View>
          </ChamferPanel>
        );
      })}
      {locked > 0 ? <Body dim style={{ marginTop: SPACE.sm, fontSize: 14 }}>{locked} equipped/attached item{locked === 1 ? '' : 's'} hidden.</Body> : null}
    </>
  );
}

const styles = StyleSheet.create({
  offerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  offerIcon: { width: 54, height: 54, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  offerName: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  offerSub: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim },
  price: { fontFamily: FONT.displayBold, fontSize: 15 },
  timerLabel: { fontFamily: FONT.displayMed, fontSize: 11, letterSpacing: 3, color: T.threat },
  timer: { fontFamily: FONT.display, fontSize: 34, color: T.text, letterSpacing: 3, marginVertical: 2 },
  flash: { fontFamily: FONT.uiBold, fontSize: 15, textAlign: 'center' },
  sellBtn: { paddingHorizontal: 10, minHeight: 40, justifyContent: 'center' },
  sellText: { fontFamily: FONT.displayBold, fontSize: 12, color: T.scrip },
});
