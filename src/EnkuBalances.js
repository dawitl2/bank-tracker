import { useEffect, useState } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { useLanguage } from "./Language";
import { useProfile } from "./ProfileSession";
import banks from "./enkuBanks.json";
import "./EnkuBalances.css";

export const enkuCards = banks.map(card => ({ ...card, title: card.name, alt: `${card.name} card` }));
const ENKU_BALANCE_REFRESH_MS = 5000;

export function enkuBalanceTint(card) {
  const tint = card.balanceTint;
  if (!tint) return {};
  return {
    "data-enku-bank-tint": card.bank,
    style: {
      "--enku-tint-light": tint.light,
      "--enku-tint-dark": tint.dark
    }
  };
}

const empty = { balances: {}, unavailable: false };
const validBanks = new Set(enkuCards.map(card => card.bank));

export function useEnkuBalances(selected) {
  const { profile, readEnkuBalances } = useProfile();
  const enabled = selected && profile?.username === "enku" && Boolean(readEnkuBalances);
  const [result, setResult] = useState(empty);

  useEffect(() => {
    setResult(empty);
    if (!enabled) return;
    let stopped = false;
    let pending = false;
    let timer;

    const refresh = async () => {
      clearTimeout(timer);
      if (stopped || pending || document.hidden) return;
      pending = true;
      try {
        const data = await readEnkuBalances();
        if (stopped) return;
        const rows = data?.balances;
        const balances = (Array.isArray(rows) ? rows : []).filter(row =>
          validBanks.has(row?.bank) && row.currency === "ETB" &&
          Number.isSafeInteger(row.amount_minor) && row.amount_minor >= 0 &&
          Number.isFinite(Date.parse(row.observed_at)));
        setResult({ balances: Object.fromEntries(balances.map(row => [row.bank, row])), unavailable: false });
      } catch {
        if (!stopped) setResult(previous => ({ ...previous, unavailable: true }));
      } finally {
        pending = false;
        if (!stopped && !document.hidden) timer = setTimeout(refresh, ENKU_BALANCE_REFRESH_MS);
      }
    };

    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [enabled, profile?.username, readEnkuBalances]);

  return enabled ? result : empty;
}

export function EnkuCardArtwork({ card, className }) {
  const { t } = useLanguage();
  return <img src={card.image} className={className} alt={t(card.alt)} decoding="async" />;
}

export function formatEnkuAmount(snapshot, locale) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(snapshot.amount_minor / 100);
}

export function EnkuObservation({ snapshot, unavailable }) {
  const { t, language } = useLanguage();
  if (!snapshot && !unavailable) return null;

  return <div className="enku-observation" aria-live="polite">
    {snapshot && <>
      <span>{t("Observed")}</span>
      <time dateTime={snapshot.observed_at}>{new Intl.DateTimeFormat(language === "am" ? "am-ET" : "en-ET", {
        dateStyle: "medium", timeStyle: "medium"
      }).format(new Date(snapshot.observed_at))}</time>
    </>}
    {unavailable && <small>{t("Balance update unavailable")}</small>}
  </div>;
}

function EnkuDesktopCard({ card, snapshot, unavailable }) {
  const { t, language } = useLanguage();
  const [hidden, setHidden] = useState(false);
  const balance = snapshot ? `${snapshot.currency} ${formatEnkuAmount(snapshot, language)}` : t("No balance yet");
  return (
    <article className="desktop-card enku-desktop-card" aria-label={t(card.name)}>
      <EnkuCardArtwork card={card} className="desktop-card-image-display" />
      <div className="desktop-card-balance-lbl">{t(card.name)}</div>
      <div className="enku-desktop-balance" {...enkuBalanceTint(card)}>
        <div className="enku-desktop-card-caption">{t("Available balance")}</div>
        <div className="enku-desktop-value">
          <strong>{hidden && snapshot ? "*****" : balance}</strong>
          {snapshot && <button type="button" onClick={() => setHidden(value => !value)}
            aria-label={t(hidden ? "Show account values" : "Hide account values")}>
            {hidden ? <FaEye aria-hidden="true" /> : <FaEyeSlash aria-hidden="true" />}
          </button>}
        </div>
        <EnkuObservation snapshot={snapshot} unavailable={unavailable} />
      </div>
    </article>
  );
}

export function EnkuDesktopCards() {
  const { balances, unavailable } = useEnkuBalances(true);
  return enkuCards.map(card => (
    <EnkuDesktopCard key={card.bank} card={card} snapshot={balances[card.bank]} unavailable={unavailable} />
  ));
}
