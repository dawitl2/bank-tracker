import { useCallback, useEffect, useMemo, useState } from "react";

const prefix = "bank-tracker:seen:v1:dawit:enku:";

function readSeen(cards) {
  const seen = {};
  try {
    for (const { bank } of cards) seen[bank] = localStorage.getItem(prefix + bank);
  } catch { /* Keep tracking in memory when storage is blocked. */ }
  return seen;
}

export default function useEnkuActivity(cards, events) {
  const [seen, setSeen] = useState({});
  useEffect(() => {
    if (!cards.length) return;
    setSeen(readSeen(cards));
    const sync = event => {
      if (event.key === null || event.key.startsWith(prefix)) setSeen(readSeen(cards));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [cards]);

  const unread = useMemo(() => {
    // The history RPC returns newest first. A starting balance isn't a transaction.
    const remaining = new Set(cards.filter(card => card.visible).map(card => card.bank));
    const pending = new Map();
    for (const { bank, id, transaction_type: type } of events || []) {
      if (!id || (type !== "deposit" && type !== "withdrawal") || !remaining.delete(bank)) continue;
      if (seen[bank] !== id) pending.set(bank, id);
      if (!remaining.size) break;
    }
    return pending;
  }, [cards, events, seen]);

  const markSeen = useCallback((bank, id) => {
    setSeen(previous => ({ ...previous, [bank]: id }));
    try { localStorage.setItem(prefix + bank, id); }
    catch { /* The current tab can still clear the indicator. */ }
  }, []);
  return { unread, markSeen };
}

export function useViewedCard(bank, id, markSeen) {
  useEffect(() => {
    if (!id) return;
    // Ignore cards passed over during a swipe and pages open in background tabs.
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => markSeen(bank, id), 250);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [bank, id, markSeen]);
}
