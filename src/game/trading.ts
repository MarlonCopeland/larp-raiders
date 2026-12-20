/**
 * The Trade Post (spec §4.2). Two players on the same room code swap up to six
 * stash items and/or Scrip. Flow: both edit offers → both Lock → both Confirm.
 * Any edit unlocks both sides. The session is plain JSON so the host can relay
 * it as-is; each device validates against its own stash and applies the swap.
 */
import { addItems, removeItem } from './inventory';
import { ItemStack, STACKABLE, getItem } from './items';
import { uid } from './rng';

export const MAX_TRADE_ITEMS = 6;

export type TradeOffer = { fromPlayerId: string; items: ItemStack[]; scrip: number };
export type TradeStatus = 'open' | 'done' | 'cancelled';
export type TradeSession = {
  id: string;
  a: string;
  b: string;
  offers: Record<string, TradeOffer>;
  locked: Record<string, boolean>;
  confirmed: Record<string, boolean>;
  status: TradeStatus;
  /** Who cancelled, if anyone. */
  cancelledBy?: string;
  /** Bumped on every change, so stale relays can be ignored. */
  rev: number;
};

export type TradeAction =
  | { type: 'add'; item: ItemStack }
  | { type: 'remove'; uid: string }
  | { type: 'setScrip'; scrip: number }
  | { type: 'lock' }
  | { type: 'unlock' }
  | { type: 'confirm' }
  | { type: 'cancel' };

export function createTradeSession(id: string, a: string, b: string): TradeSession {
  return {
    id,
    a,
    b,
    offers: { [a]: { fromPlayerId: a, items: [], scrip: 0 }, [b]: { fromPlayerId: b, items: [], scrip: 0 } },
    locked: { [a]: false, [b]: false },
    confirmed: { [a]: false, [b]: false },
    status: 'open',
    rev: 0,
  };
}

export const otherParty = (s: TradeSession, playerId: string) => (playerId === s.a ? s.b : s.a);
export const bothLocked = (s: TradeSession) => !!s.locked[s.a] && !!s.locked[s.b];

/**
 * Apply one player's action. Invalid actions return the same session with an
 * error. Editing an offer unlocks BOTH sides and clears confirmations, so
 * nobody can confirm a trade that changed under them.
 */
export function applyTradeAction(
  session: TradeSession,
  playerId: string,
  action: TradeAction,
): { session: TradeSession; error?: string } {
  const fail = (error: string) => ({ session, error });
  if (playerId !== session.a && playerId !== session.b) return fail('Not part of this trade.');
  if (session.status !== 'open') return fail('This trade is over.');

  // Once you confirm, your side is final: the partner's confirm could already have completed
  // the trade on their phone, so backing out now could duplicate items.
  if (session.confirmed[playerId] && action.type !== 'confirm') return fail('You already confirmed. Waiting for your partner.');
  const mine = session.offers[playerId];
  const unlockedAll = { [session.a]: false, [session.b]: false };
  const edit = (offer: TradeOffer): { session: TradeSession } => ({
    session: {
      ...session,
      offers: { ...session.offers, [playerId]: offer },
      locked: unlockedAll,
      confirmed: unlockedAll,
      rev: session.rev + 1,
    },
  });
  const update = (patch: Partial<TradeSession>) => ({ session: { ...session, ...patch, rev: session.rev + 1 } });

  switch (action.type) {
    case 'add': {
      const it = action.item;
      if (!Number.isInteger(it.qty) || it.qty < 1) return fail('Quantity must be 1 or more.');
      const exists = mine.items.some((x) => x.uid === it.uid);
      if (!exists && mine.items.length >= MAX_TRADE_ITEMS) return fail(`Up to ${MAX_TRADE_ITEMS} items.`);
      const items = exists ? mine.items.map((x) => (x.uid === it.uid ? { ...it } : x)) : [...mine.items, { ...it }];
      return edit({ ...mine, items });
    }
    case 'remove':
      if (!mine.items.some((x) => x.uid === action.uid)) return fail('That item isn’t in your offer.');
      return edit({ ...mine, items: mine.items.filter((x) => x.uid !== action.uid) });
    case 'setScrip':
      if (!Number.isInteger(action.scrip) || action.scrip < 0) return fail('Scrip must be a whole number.');
      return edit({ ...mine, scrip: action.scrip });
    case 'lock':
      return update({ locked: { ...session.locked, [playerId]: true } });
    case 'unlock':
      return update({ locked: { ...session.locked, [playerId]: false }, confirmed: unlockedAll });
    case 'confirm': {
      if (!bothLocked(session)) return fail('Both players must lock first.');
      const confirmed = { ...session.confirmed, [playerId]: true };
      const done = !!confirmed[session.a] && !!confirmed[session.b];
      return update({ confirmed, status: done ? 'done' : 'open' });
    }
    case 'cancel':
      return update({ status: 'cancelled', cancelledBy: playerId });
  }
}

/** Why an offer can't be made from this stash, or null if it's fine. */
export function validateOffer(stash: ItemStack[], scrip: number, offer: TradeOffer, equippedUids: string[] = []): string | null {
  if (!Number.isInteger(offer.scrip) || offer.scrip < 0) return 'Scrip must be a whole number.';
  if (offer.scrip > scrip) return 'Not enough Scrip.';
  if (offer.items.length > MAX_TRADE_ITEMS) return `Up to ${MAX_TRADE_ITEMS} items.`;
  const seen = new Set<string>();
  const attached = new Set(stash.flatMap((s) => Object.values(s.attachments ?? {})));
  for (const it of offer.items) {
    if (seen.has(it.uid)) return 'The same item is listed twice.';
    seen.add(it.uid);
    if (!Number.isInteger(it.qty) || it.qty < 1) return 'Quantity must be 1 or more.';
    const have = stash.find((s) => s.uid === it.uid);
    if (!have || have.defId !== it.defId || have.rarity !== it.rarity || have.tier !== it.tier) return 'You don’t have that item anymore.';
    if (have.qty < it.qty) return 'You don’t have that many.';
    if (equippedUids.includes(it.uid)) return 'Unequip it first.';
    if (attached.has(it.uid)) return 'Detach it first.';
  }
  return null;
}

/**
 * Apply a confirmed trade to MY side: remove what I give, add what I get.
 * Received items keep their uid unless it collides with one I already own
 * (then they get a fresh uid). Traded weapons arrive without attachments, and
 * a weapon I give away leaves its attachments behind.
 */
export function applyTrade(
  myStash: ItemStack[],
  myScrip: number,
  myOffer: TradeOffer,
  theirOffer: TradeOffer,
  makeId: () => string = () => uid('it'),
): { stash: ItemStack[]; scrip: number } | { error: string } {
  const problem = validateOffer(myStash, myScrip, myOffer);
  if (problem) return { error: problem };
  if (!Number.isInteger(theirOffer.scrip) || theirOffer.scrip < 0) return { error: 'Their Scrip offer is invalid.' };
  if (theirOffer.items.length > MAX_TRADE_ITEMS) return { error: 'Their offer has too many items.' };
  for (const it of theirOffer.items) {
    try {
      getItem(it.defId);
    } catch {
      return { error: 'Their offer has an unknown item.' };
    }
    if (!Number.isInteger(it.qty) || it.qty < 1) return { error: 'Their offer has a bad quantity.' };
  }

  let stash = myStash;
  for (const it of myOffer.items) stash = removeItem(stash, it.uid, it.qty);

  const owned = new Set(stash.map((s) => s.uid));
  const incoming = theirOffer.items.map((it): ItemStack => {
    const { attachments: _drop, ...clean } = it;
    const stackable = STACKABLE.includes(getItem(it.defId).category);
    const fresh = owned.has(it.uid) && !stackable ? makeId() : it.uid;
    owned.add(fresh);
    return { ...clean, uid: fresh };
  });
  stash = addItems(stash, incoming).list;
  // Stackables that didn't merge may still collide by uid; re-key any duplicates.
  const seen = new Set<string>();
  stash = stash.map((s) => {
    if (!seen.has(s.uid)) {
      seen.add(s.uid);
      return s;
    }
    const u = makeId();
    seen.add(u);
    return { ...s, uid: u };
  });
  return { stash, scrip: myScrip - myOffer.scrip + theirOffer.scrip };
}
