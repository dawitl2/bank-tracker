import { createContext, useContext, useEffect, useState } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { useLanguage } from "./Language";
import { useProfile } from "./ProfileSession";
import { ProfilePhoto } from "./AccountSettings";
import { enkuCards } from "./bankCards";
import BankIdentityMark from "./BankIdentityMark";
import { EmptyBankCards } from "./BankCardSettings";
import BankHistory from "./BankHistory";
import EnkuEntry from "./EnkuEntry";
import useEnkuActivity, { useViewedCard } from "./useEnkuActivity";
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

function summarizeBalances(balances, now, banks) {
  const totals = new Map();
  let live = 0;
  for (const bank of banks) {
    const snapshot = balances[bank];
    if (!snapshot) continue;
    const { currency, amount_minor, manual, observed_at } = snapshot;
    totals.set(currency, (totals.get(currency) ?? 0) + amount_minor);
    if (!manual && now - Date.parse(observed_at) < RECENT_BALANCE_MS) live++;
  }
  return { totals, live, notLive: banks.size - live };
}

const yissBanks = new Set(["bank_of_abyssinia", "cbe"]);

function useEnkuBalances(selected, owner = "enku") {
  const [revision, reload] = useState(0);
  const { profile, readEnkuBalances, readHistory } = useProfile();
  const viewer = profile?.username;
  const enabled = selected && (viewer === owner || viewer === "dawit") && Boolean(owner === "yiss" ? readHistory : readEnkuBalances);
  const [result, setResult] = useState(empty);

  useEffect(() => {
    if (!enabled) setResult(empty);
    if (!enabled) return;
    let stopped = false;
    let pending = false;
    let timer;

    const refresh = async () => {
      clearTimeout(timer);
      if (stopped || pending || document.hidden) return;
      pending = true;
      try {
        const data = owner === "yiss" ? await readHistory(owner) : await readEnkuBalances();
        if (stopped) return;
        if (!Array.isArray(data?.balances)) {
          setResult({ ...empty, unavailable: true });
          return;
        }
        setResult({ events: data.events, balances: latestByBank(data.balances), unavailable: false, hasLoaded: true });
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
  }, [enabled, viewer, readEnkuBalances, owner, readHistory, revision]);

  return { ...(enabled ? result : empty), enabled, owner, refresh: () => reload(value => value + 1) };
}

const EnkuActivity = createContext(null);
const noCards = [];

// Dawit's selector and Enku's cards share a single poll, even when switching owners.
export function EnkuActivityProvider({ cards, children }) {
  const result = useEnkuBalances(Boolean(cards));
  const activity = useEnkuActivity(cards || noCards, result.events);
  return <EnkuActivity.Provider value={cards ? { result, ...activity } : null}>
    {children}
  </EnkuActivity.Provider>;
}

export function useHasEnkuActivity() {
  return Boolean(useContext(EnkuActivity)?.unread.size);
}

export function useFamilyBalances(owner, bank) {
  const shared = useContext(EnkuActivity);
  const activity = owner === "enku" ? shared : null;
  const own = useEnkuBalances(!activity && (owner === "enku" || owner === "yiss"), owner);
  useViewedCard(bank, activity?.unread.get(bank), activity?.markSeen);
  return { result: activity?.result || own, unread: activity?.unread };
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

function FaydaCard({ readDetails }) {
  const { t, language } = useLanguage();
  const [details, setDetails] = useState(null);

  useEffect(() => {
    if (!readDetails) return;
    let active = true;
    readDetails().then(card => {
      if (active && typeof card?.name === "string" &&
          typeof card.portrait === "string" && card.portrait.length < 50000 &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(card.portrait)) {
        setDetails(card);
      }
    }).catch(() => { /* Keep the template available if the private read fails. */ });
    return () => { active = false; };
  }, [readDetails]);

  const visible = Boolean(readDetails && details);
  const name = visible && (language === "am" && details.name_am ? details.name_am : details.name);
  return (
    <figure className="enku-fayda-card">
      <img className="enku-fayda-image" src="/cards/enku/fayda-specimen.webp" width="720" height="454"
        alt={t(visible ? "Ethiopian Digital ID reference" : "Fayda card specimen")} loading="lazy" decoding="async" />
      {visible && <>
        <div className="enku-fayda-portrait-field">
          <img className="enku-fayda-portrait" src={`data:image/jpeg;base64,${details.portrait}`}
            alt={t("Profile photo")} width="160" height="200" />
        </div>
        <span className="enku-fayda-value enku-fayda-name" aria-label={t("Full name")}>{name}</span>
        <span className="enku-fayda-value enku-fayda-birth" aria-label={t("Date of birth")}>{details.birth_date}</span>
        <span className="enku-fayda-value enku-fayda-expiry" aria-label={t("Date of expiry")}>{details.expiry_date}</span>
        <span className="enku-fayda-value enku-fayda-sex" aria-label={t("Sex")}>{t(details.sex)}</span>
        <figcaption className="enku-fayda-reference">{t("Private reference")}</figcaption>
      </>}
    </figure>
  );
}

function CombinedEtb({ result, etb, enku, display }) {
  const { t } = useLanguage();
  // Enku is already refreshed by the account selector. Only fetch Yiss if her cards aren't open.
  const yiss = useEnkuBalances(result.owner === "enku", "yiss");
  const other = result.owner === "enku" ? yiss : enku;
  if (!result.enabled || !other.enabled) return null;

  const banks = other.owner === "yiss" ? yissBanks : validBanks;
  const otherEtb = summarizeBalances(other.balances, Date.now(), banks).totals.get("ETB");
  const ready = !result.unavailable && !other.unavailable && etb !== undefined && otherEtb !== undefined;
  return <div className="enku-combined" role="group" aria-label={t("Enku and Yiss combined")}>
    <span aria-hidden="true">
      <ProfilePhoto personId="enku" name="Enku Atnafu" /> + <ProfilePhoto personId="yiss" name="Yiss" /> =
    </span>
    <strong>{ready ? "ETB " + display("ETB", etb + otherEtb) : "—"}</strong>
  </div>;
}

export function EnkuOverview({ result, bank, hidden, onToggle }) {
  const { t, language } = useLanguage();
  const { profile, readEnkuFayda } = useProfile();
  const shared = useContext(EnkuActivity);
  const { balances, enabled, hasLoaded, unavailable } = result;
  const { totals, live, notLive } = summarizeBalances(balances, Date.now(), result.owner === "yiss" ? yissBanks : validBanks);
  const etb = totals.get("ETB");
  const otherTotals = Array.from(totals).filter(([currency]) => currency !== "ETB");
  const display = (currency, amount_minor) =>
    hidden ? "••••" : formatEnkuAmount({ currency, amount_minor }, language);

  return (
    <section className="enku-overview" aria-label={t("Balance overview")} data-enku-theme={bank}>
      <FaydaCard key={result.owner + ":" + (profile?.username || "guest")}
        readDetails={result.owner === "enku" && enabled ? readEnkuFayda : undefined} />
      <div className="enku-overview-summary">
        <div className="enku-overview-head">
          <h2>{t("Total ETB")}</h2>
          {totals.size > 0 && <button type="button" onClick={onToggle}
            aria-label={t(hidden ? "Show overview totals" : "Hide overview totals")}>
            {hidden ? <FaEye aria-hidden="true" /> : <FaEyeSlash aria-hidden="true" />}
          </button>}
        </div>
        <div className="enku-overview-data" aria-live="polite">
          {etb !== undefined && <strong className="enku-overview-total">{display("ETB", etb)}</strong>}
          {enabled && hasLoaded && etb === undefined && <p>{t("No ETB balances yet")}</p>}
          {otherTotals.length > 0 && <dl className="enku-other-balances">
            {otherTotals.map(([currency, amount]) => (
              <div key={currency}><dt>{currency}</dt><dd>{display(currency, amount)}</dd></div>
            ))}
          </dl>}
          {enabled && hasLoaded && <p>{live} {t("live")} · {notLive} {t("not live")}</p>}
          {!enabled && <p>{t("Sign in as Dawit or Enku to see balances")}</p>}
          {enabled && !hasLoaded && !unavailable && <p>{t("Checking balances…")}</p>}
          {unavailable && <p>{t(hasLoaded ? "Balance refresh unavailable. Showing the last successful check." : "Balance update unavailable")}</p>}
        </div>
      </div>
      {profile?.username === "dawit" && shared &&
        <CombinedEtb enku={shared.result} result={result} etb={etb} display={display} />}
    </section>
  );
}

function EnkuDesktopCard({ card, snapshot, unavailable, selected, onSelect, history, refresh, unread }) {
  const { t, language } = useLanguage();
  const [hidden, setHidden] = useState(false);
  const balance = snapshot ? `${snapshot.currency} ${formatEnkuAmount(snapshot, language)}` : t("No balance yet");
  return (
    <article className={`desktop-card enku-desktop-card${card.bank === "telebirr" ? " desktop-card-telebirr" : ""}`}
      aria-label={t(card.name)} data-enku-theme={card.bank}>
      <button type="button" className="enku-desktop-artwork" aria-pressed={selected}
        aria-label={t(`Select ${card.name}`)} onClick={onSelect}
        title={unread ? t("New transactions") : undefined}>
        {unread && <span className="bank-activity-dot" aria-hidden="true" />}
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
      {history && !hidden && <>
        <EnkuEntry card={card} snapshot={snapshot} refresh={refresh} />
        <BankHistory owner="enku" bank={card.bank} events={history} />
      </>}
    </article>
  );
}

export function EnkuDesktopCards({ cards = enkuCards, owner = "enku" }) {
  const [selectedBank, setSelectedBank] = useState(cards[0]?.bank);
  const { result, unread } = useFamilyBalances(owner, selectedBank);
  const { balances, unavailable } = result;
  const [hidden, setHidden] = useState(false);
  return <>
    {!cards.length && <EmptyBankCards />}
    {cards.map(card => (
      <EnkuDesktopCard key={card.bank} card={card} snapshot={balances[card.bank]} unavailable={unavailable}
        unread={unread?.has(card.bank)}
        history={owner === "enku" && !unavailable && result.hasLoaded ? result.events ?? [] : null}
        refresh={result.refresh}
        selected={card.bank === selectedBank} onSelect={() => setSelectedBank(card.bank)} />
    ))}
    {owner === "yiss" && selectedBank && result.hasLoaded &&
      <BankHistory key={selectedBank} owner={owner} bank={selectedBank} events={result.events} refresh={result.refresh} />}
    <EnkuOverview result={result} bank={selectedBank || enkuCards[0].bank} hidden={hidden} onToggle={() => setHidden(value => !value)} />
  </>;
}
