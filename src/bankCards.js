import { useEffect, useState } from "react";
import enkuBanks from "./enkuBanks.json";

export const dawitCards = [
  { id: "primary", bank: "bank_of_abyssinia", name: "Bank of Abyssinia", image: "/card.png", alt: "Main bank card" },
  { id: "telebirr", bank: "telebirr", name: "Telebirr", image: "/card3.png", alt: "Telebirr card" },
  { id: "dashen", bank: "dashen", name: "Dashen Bank", image: "/cards/dawit/teal.webp", alt: "Dashen Bank card" }
];
export const enkuCards = enkuBanks.map(card => ({ ...card, title: card.name, alt: `${card.name} card` }));

export const yissCards = enkuCards.filter(card => ["cbe", "bank_of_abyssinia"].includes(card.bank));
const catalogues = { dawit: dawitCards, enku: enkuCards, yiss: yissCards };
const storageKey = owner => `bank-tracker:bank-cards:v1:${owner}`;

function readCards(owner) {
  try { return JSON.parse(localStorage.getItem(storageKey(owner))); }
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

export function cardsForBalance(owner, viewer, preferences) {
  const canSeeCustomOrder = owner === viewer || viewer === "dawit";
  if (canSeeCustomOrder) return preferences.filter(card => card.visible);

  const hiddenBanks = new Set(preferences.filter(card => !card.visible).map(card => card.bank));
  return catalogues[owner].filter(card => !hiddenBanks.has(card.bank));
}

export default function useBankCards(owner, legacyVisibility) {
  const [saved, setSaved] = useState(() => ({ dawit: readCards("dawit"), enku: readCards("enku"), yiss: readCards("yiss") }));
  const [storageFailed, setStorageFailed] = useState(false);
  const cards = {
    dawit: orderedCards("dawit", saved.dawit, legacyVisibility),
    enku: orderedCards("enku", saved.enku),
    yiss: orderedCards("yiss", saved.yiss)
  };

  useEffect(() => {
    const onStorage = event => {
      if (event.key === null || Object.keys(catalogues).some(name => event.key === storageKey(name))) {
        setSaved({ dawit: readCards("dawit"), enku: readCards("enku"), yiss: readCards("yiss") });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = entries => {
    if (!Object.hasOwn(catalogues, owner)) return;
    const ownCards = entries.map(({ bank, visible }) => ({ bank, visible }));
    setSaved(previous => ({ ...previous, [owner]: ownCards }));
    try {
      localStorage.setItem(storageKey(owner), JSON.stringify(ownCards));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  };
  return { cards, save, storageFailed };
}
