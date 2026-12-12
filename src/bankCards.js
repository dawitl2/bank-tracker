import { useEffect, useMemo, useState } from "react";
import enkuBanks from "./enkuBanks.json";

export const dawitCards = [
  { id: "primary", bank: "bank_of_abyssinia", name: "Bank of Abyssinia", image: "/card.png", alt: "Main bank card" },
  { id: "telebirr", bank: "telebirr", name: "Telebirr", image: "/card3.png", alt: "Telebirr card" },
  { id: "dashen", bank: "dashen", name: "Dashen Bank", image: "/cards/dawit/teal.webp", alt: "Dashen Bank card" }
];
export const enkuCards = enkuBanks.map(card => ({ ...card, title: card.name, alt: `${card.name} card` }));

export const yissCards = enkuCards.filter(card => ["cbe", "bank_of_abyssinia"].includes(card.bank));
const catalogues = { dawit: dawitCards, enku: enkuCards, yiss: yissCards };
// Keep existing settings for each person's own cards. A preview is local
// to the signed-in viewer, even when two people share the same browser.
const prefix = "bank-tracker:bank-cards:v1:";
const storageKey = (viewer, owner) => prefix + (viewer === owner ? owner : viewer + ":" + owner);

function readCards(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

function orderedCards(owner, saved, legacyVisibility) {
  const remaining = new Map(catalogues[owner].map(card => [card.bank, card]));
  const ordered = [];
  for (const entry of Array.isArray(saved) ? saved : []) {
    const card = remaining.get(owner === "dawit" && entry?.bank === "apollo" ? "dashen" : entry?.bank);
    if (!card) continue;
    ordered.push({ ...card, visible: entry.visible !== false });
    remaining.delete(card.bank);
  }
  for (const card of remaining.values()) {
    const visible = owner !== "dawit" || Array.isArray(saved) || legacyVisibility?.[card.id === "dashen" ? "apollo" : card.id] !== false;
    ordered.push({ ...card, visible });
  }
  return ordered;
}

export default function useBankCards(viewer, owners, legacyVisibility) {
  const [changes, setChanges] = useState({});
  const [failedKey, setFailedKey] = useState(null);
  const cards = useMemo(() => Object.fromEntries(owners.map(owner => {
    const key = storageKey(viewer, owner);
    const saved = viewer ? changes[key] ?? readCards(key) : null;
    return [owner, orderedCards(owner, saved, viewer === owner ? legacyVisibility : null)];
  })), [viewer, owners, changes, legacyVisibility]);

  useEffect(() => {
    const onStorage = event => {
      if (event.key === null || event.key.startsWith(prefix)) {
        setChanges(previous => {
          if (event.key === null) return {};
          const next = { ...previous };
          delete next[event.key];
          return next;
        });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = (owner, entries) => {
    if (!viewer || !owners.includes(owner)) return;
    const key = storageKey(viewer, owner);
    const choices = entries.map(({ bank, visible }) => ({ bank, visible }));
    setChanges(previous => ({ ...previous, [key]: choices }));
    try {
      localStorage.setItem(key, JSON.stringify(choices));
      setFailedKey(null);
    } catch {
      setFailedKey(key);
    }
  };
  return { cards, save, storageFailed: owner => failedKey === storageKey(viewer, owner) };
}
