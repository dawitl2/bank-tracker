import { useEffect, useState } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { useLanguage } from "./Language";
import { useProfile } from "./ProfileSession";
import { enkuCards } from "./bankCards";
import BankIdentityMark from "./BankIdentityMark";
import { EmptyBankCards } from "./BankCardSettings";
import "./EnkuBalances.css";

const ENKU_BALANCE_REFRESH_MS = 5000;

const RECENT_BALANCE_MS = 24 * 60 * 60 * 1000;
const MAX_BALANCE_MINOR = 99_999_999_999;
const empty = { balances: {}, unavailable: false, hasLoaded: false };
const validBanks = new Set(enkuCards.map(card => card.bank));

function latestByBank(rows) {
  const balances = {};
  for (const row of rows) {
    const dated = typeof row?.observed_at === "string" && Number.isFinite(Date.parse(row.observed_at));
    if (!validBanks.has(row?.bank) || typeof row.currency !== "string" || !/^[A-Z]{3}$/.test(row.currency) ||
        !Number.isSafeInteger(row.amount_minor) || row.amount_minor < 0 || row.amount_minor > MAX_BALANCE_MINOR ||
        (!dated && !(row.manual === true && row.observed_at === null))) continue;
    const current = balances[row.bank];
    if (!current || (current.manual === true && row.manual !== true) ||
        ((current.manual === true) === (row.manual === true) && dated &&
          (current.observed_at === null || Date.parse(row.observed_at) > Date.parse(current.observed_at)))) {
      balances[row.bank] = row;
    }
  }
  return balances;
}

function summarizeBalances(balances, now) {
  const totals = new Map();
  let recent = 0;
  let stale = 0;
  let missing = 0;
  let undated = 0;
  for (const bank of validBanks) {
    const snapshot = balances[bank];
    if (!snapshot) {
      missing++;
    } else if (snapshot.observed_at === null) {
      undated++;
    } else if (now - Date.parse(snapshot.observed_at) >= RECENT_BALANCE_MS) {
      stale++;
    } else {
      recent++;
      const { currency, amount_minor } = snapshot;
      totals.set(currency, (totals.get(currency) ?? 0) + amount_minor);
    }
  }
  return { totals, recent, stale, missing, undated };
}

export function useEnkuBalances(selected) {
  const { profile, readEnkuBalances } = useProfile();
  const viewer = profile?.username;
  const enabled = selected && (viewer === "enku" || viewer === "dawit") && Boolean(readEnkuBalances);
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
        if (!Array.isArray(data?.balances)) {
          setResult({ ...empty, unavailable: true });
          return;
        }
        setResult({ balances: latestByBank(data.balances), unavailable: false, hasLoaded: true });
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
  }, [enabled, viewer, readEnkuBalances]);

  return { ...(enabled ? result : empty), enabled };
}

export function EnkuCardArtwork({ card, className }) {
  const { t } = useLanguage();
  return <img src={card.image} className={className} alt={t(card.alt)} decoding="async" />;
}

export function formatEnkuAmount(snapshot, locale) {
  const { maximumFractionDigits: digits } = new Intl.NumberFormat(locale, {
    style: "currency", currency: snapshot.currency
  }).resolvedOptions();
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(snapshot.amount_minor / 10 ** digits);
}

function EnkuObservation({ snapshot, unavailable }) {
  const { t, language } = useLanguage();
  const timestamp = snapshot?.observed_at;
  const date = timestamp ? new Date(timestamp) : null;
  const locale = language === "am" ? "am-ET" : "en-ET";
  const formatDate = options => new Intl.DateTimeFormat(locale, options).format(date);

  if (!snapshot && !unavailable) return null;
  return <div className="enku-observation" aria-live="polite">
    {snapshot && <>
      <span>{t(snapshot.manual ? "Manual observation" : "Observed")}</span>
      {date
        ? <time dateTime={timestamp}>{formatDate({ dateStyle: "medium", timeStyle: "medium" })}</time>
        : <small>{t("Observation date unknown")}</small>}
    </>}
    {unavailable && <small>{t("Balance update unavailable")}</small>}
  </div>;
}

export function EnkuOverview({ result, bank, hidden, onToggle }) {
  const { t, language } = useLanguage();
  const { balances, enabled, hasLoaded, unavailable } = result;
  const { totals, recent, stale, missing, undated } = summarizeBalances(balances, Date.now());
  const coverage = [
    `${missing} ${t("missing")}`,
    `${stale} ${t("older than 24 hours")}`,
    ...(undated ? [`${undated} ${t("unknown date")}`] : [])
  ];
  const etb = totals.get("ETB");
  const otherTotals = Array.from(totals).filter(([currency]) => currency !== "ETB");
  const display = (currency, amount_minor) =>
    hidden ? "••••" : formatEnkuAmount({ currency, amount_minor }, language);

  return (
    <section className="enku-overview" aria-label={t("Balance overview")} data-enku-theme={bank}>
      <img className="enku-fayda-image" src="/cards/enku/fayda-specimen.webp" width="720" height="454"
        alt={t("Fayda card specimen")} loading="lazy" decoding="async" />
      <div className="enku-overview-summary">
        <div className="enku-overview-head">
          <h2>{t("Available ETB balance")}</h2>
          {totals.size > 0 && <button type="button" onClick={onToggle}
            aria-label={t(hidden ? "Show overview totals" : "Hide overview totals")}>
            {hidden ? <FaEye aria-hidden="true" /> : <FaEyeSlash aria-hidden="true" />}
          </button>}
        </div>
        <div className="enku-overview-data" aria-live="polite">
          {etb !== undefined && <strong className="enku-overview-total">{display("ETB", etb)}</strong>}
          {enabled && hasLoaded && etb === undefined && <p>{t("No recent ETB balances")}</p>}
          {otherTotals.length > 0 && <dl className="enku-other-balances">
            {otherTotals.map(([currency, amount]) => (
              <div key={currency}><dt>{currency}</dt><dd>{display(currency, amount)}</dd></div>
            ))}
          </dl>}
          {enabled && hasLoaded && (
            <p>{recent} / {validBanks.size} {t("accounts updated in the last 24 hours")}
              {(missing > 0 || stale > 0 || undated > 0) && <span className="enku-overview-counts">
                {coverage.join(" · ")}
              </span>}
            </p>
          )}
          {!enabled && <p>{t("Sign in as Dawit or Enku to see balances")}</p>}
          {enabled && !hasLoaded && !unavailable && <p>{t("Checking balances…")}</p>}
          {unavailable && <p>{t(hasLoaded ? "Balance refresh unavailable. Showing the last successful check." : "Balance update unavailable")}</p>}
        </div>
      </div>
    </section>
  );
}

function EnkuDesktopCard({ card, snapshot, unavailable, selected, onSelect }) {
  const { t, language } = useLanguage();
  const [hidden, setHidden] = useState(false);
  const balance = snapshot ? `${snapshot.currency} ${formatEnkuAmount(snapshot, language)}` : t("No balance yet");
  return (
    <article className={`desktop-card enku-desktop-card${card.bank === "telebirr" ? " desktop-card-telebirr" : ""}`}
      aria-label={t(card.name)} data-enku-theme={card.bank}>
      <button type="button" className="enku-desktop-artwork" aria-pressed={selected}
        aria-label={t(`Select ${card.name}`)} onClick={onSelect}>
        <EnkuCardArtwork card={card} className="desktop-card-image-display" />
      </button>
      <div className="desktop-card-balance-lbl desktop-balance-identity">
        <BankIdentityMark bank={card.bank} />
        <span>{t(card.name)}</span>
      </div>
      <div className="enku-desktop-balance">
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

export function EnkuDesktopCards({ cards = enkuCards }) {
  const result = useEnkuBalances(true);
  const { balances, unavailable } = result;
  const [selectedBank, setSelectedBank] = useState(cards[0]?.bank);
  const [hidden, setHidden] = useState(false);
  return <>
    {!cards.length && <EmptyBankCards />}
    {cards.map(card => (
      <EnkuDesktopCard key={card.bank} card={card} snapshot={balances[card.bank]} unavailable={unavailable}
        selected={card.bank === selectedBank} onSelect={() => setSelectedBank(card.bank)} />
    ))}
    <EnkuOverview result={result} bank={selectedBank || enkuCards[0].bank} hidden={hidden} onToggle={() => setHidden(value => !value)} />
  </>;
}
