import { useMemo, useState } from "react";
import { FlowIcon } from "./BalanceInsights";
import { FiArrowDownRight, FiArrowUpRight, FiChevronDown, FiTrash2, FiCheckSquare } from "react-icons/fi";
import { useProfile } from "./ProfileSession";
import { useLanguage } from "./Language";
import "./BankHistory.css";

const ENKU_PREVIEW_SIZE = 3;

function grouped(events, monthly) {
  const months = new Map();
  for (const event of events) {
    const date = new Date(event.sms_received_at);
    if (event.sms_received_at == null || !Number.isFinite(date.getTime())) continue;
    const key = date.getFullYear() + "-" + date.getMonth();
    if (monthly) {
      const value = event.balance_after;
      if (value == null || String(value).trim() === "" || !Number.isFinite(Number(value))) continue;
      const previous = months.get(key);
      // Shortcut amounts are net movements. Manual transfers list fees separately.
      const incoming = event.transaction_type === "deposit";
      const outgoing = event.transaction_type === "withdrawal";
      const cents = Math.round(Number(event.amount) * 100) || 0;
      const fees = !event.net_change && (incoming || outgoing) ? Math.round(Number(event.fee) * 100) || 0 : 0;
      months.set(key, {
        date,
        received: (previous?.received ?? 0) + (incoming ? cents : 0),
        spent: (previous?.spent ?? 0) + (outgoing ? cents : 0) + fees,
        high: Math.max(previous?.high ?? -Infinity, Number(value)),
        low: Math.min(previous?.low ?? Infinity, Number(value))
      });
      continue;
    }
    if (!months.has(key)) months.set(key, { date, days: new Map(), ids: [] });
    const month = months.get(key);
    month.ids.push(event.id);
    const day = date.getDate();
    if (!month.days.has(day)) month.days.set(day, { date, rows: [] });
    month.days.get(day).rows.push(event);
  }
  return Array.from(months.values());
}

export default function BankHistory({ owner, bank, events = [], refresh, hidden, masked = false }) {
  const { t, language } = useLanguage();
  const { profile, removeHistory } = useProfile();
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [removed, setRemoved] = useState(new Set());
  const canEdit = owner !== "enku" && owner === profile?.username && Boolean(removeHistory);
  const [expanded, setExpanded] = useState(false);
  const [allMonths, setAllMonths] = useState(false);
  const [credits, setCredits] = useState(false);
  const monthly = owner === "enku" && credits;
  const rows = useMemo(() => events.filter(row =>
    (bank === "apollo" || row.bank === bank) && !removed.has(row.id)), [events, bank, removed]);
  const previewRows = owner === "enku" && !monthly && !expanded;
  const groups = useMemo(() => grouped(previewRows ? rows.slice(0, ENKU_PREVIEW_SIZE) : rows, monthly),
    [rows, previewRows, monthly]);
  // Calculate each range from the entire month before limiting the preview.
  const visibleGroups = monthly && !allMonths ? groups.slice(0, ENKU_PREVIEW_SIZE) : groups;
  const canExpand = owner === "enku" && (monthly ? groups : rows).length > ENKU_PREVIEW_SIZE;
  const showingAll = monthly ? allMonths : expanded;
  const locale = language === "am" ? "am-ET" : "en-GB";
  const dateLabel = (date, options) => date.toLocaleString(locale, options);
  const money = value => value == null ? "—" : Number(value).toLocaleString(locale, {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });
  const check = (ids, label) => {
    if (!selected || !canEdit) return null;
    const all = ids.every(id => selected.has(id));
    return <input type="checkbox" aria-label={label} checked={all} disabled={pending}
      ref={node => { if (node) node.indeterminate = !all && ids.some(id => selected.has(id)); }}
      onChange={() => {
        const next = new Set(selected);
        ids.forEach(id => all ? next.delete(id) : next.add(id));
        setSelected(next);
      }} />;
  };
  const erase = async () => {
    if (!canEdit || !selected?.size || pending ||
        !window.confirm(t("Delete selected history?") + " (" + selected.size + ")\n" +
          t("Your latest balance, receipts and phone messages will stay unchanged."))) return;
    setPending(true);
    setError(false);
    try {
      await removeHistory(owner, bank, [...selected]);
      setRemoved(previous => new Set([...previous, ...selected]));
      setSelected(null);
      refresh?.();
    } catch { setError(true); }
    finally { setPending(false); }
  };
  if (hidden) return null;
  return <section className="bank-history insight-sheet" aria-label={t("SMS history")}>
    {owner === "enku" ? <div className="bank-history-switch" role="group" aria-label={t("SMS history")}>
      <button type="button" aria-pressed={!monthly} onClick={() => setCredits(false)}>{t("Recent transactions")}</button>
      <button type="button" aria-pressed={monthly} onClick={() => setCredits(true)}>{t("Credits")}</button>
    </div> : <div className="bank-history-head">
      <div><small>{t(bank === "dashen" ? "Dashen Bank" : "SMS history")}{bank === "dashen" && " · " + t("Summary")}</small><h3>{t("Recent transactions")}</h3></div>
      {!masked && canEdit && (selected || groups.length > 0) && <button type="button" disabled={pending}
        onClick={() => { setError(false); setSelected(selected ? null : new Set()); }}>
        {!selected && <FiCheckSquare aria-hidden="true" />}{t(selected ? "Cancel" : "Select")}
      </button>}
    </div>}
    {masked ? <p className="insight-empty">{t("Show the balance to view transactions.")}</p> : <>
    {monthly && <small>{t("Monthly balances")} · ETB</small>}
    {selected && <button type="button" className="bank-history-remove" disabled={!selected.size || pending} onClick={erase}>
      <FiTrash2 aria-hidden="true" />{t(pending ? "Deleting..." : "Delete selected")} ({selected.size})
    </button>}
    {error && <p role="alert">{t("Could not delete history. Try again.")}</p>}
    {!groups.length ? <p className="insight-empty">{t("No SMS history yet")}</p> : visibleGroups.map(month => {
      const name = dateLabel(month.date, { month: "long", year: "numeric" });
      if (monthly) return <div className="bank-month-range" key={name}>
        <h3>{name}</h3>
        {profile?.username === "dawit" && <dl className="bank-month-flow">
          <div><dt><FiArrowDownRight aria-hidden="true" />{t("Money in")}</dt><dd>{money(month.received / 100)}</dd></div>
          <div><dt><FiArrowUpRight aria-hidden="true" />{t("Money out")}</dt><dd>{money(month.spent / 100)}</dd></div>
        </dl>}
        <dl>
          <div><dt><FiArrowUpRight aria-hidden="true" />{t("Highest")}</dt><dd>{money(month.high)}</dd></div>
          <div><dt><FiArrowDownRight aria-hidden="true" />{t("Lowest")}</dt><dd>{money(month.low)}</dd></div>
        </dl>
      </div>;
      return <div className="bank-month-group" key={name}>
        <label className="bank-month">{check(month.ids, name)}{name}<span aria-hidden="true">{month.ids.length}</span></label>
        {[...month.days.values()].map(day => {
          const date = dateLabel(day.date, { weekday: "short", day: "numeric", month: "short" });
          return <div key={date}>
            <label className="bank-day">{check(day.rows.map(row => row.id), date + " " + day.date.getFullYear())}{date}</label>
            {day.rows.map(row => {
              const type = t(row.net_change ? (row.transaction_type === "deposit" ? "Net increase" : "Net decrease")
                : row.transaction_type === "deposit" ? "Deposit" : row.transaction_type === "withdrawal" ? "Withdrawal" : "Balance");
              const time = dateLabel(new Date(row.sms_received_at), { hour: "2-digit", minute: "2-digit" });
              return <label className="bank-entry" key={row.id}>
                {check([row.id], [type, date, time, money(row.amount)].join(" "))}
                {row.transaction_type !== "balance" && <FlowIcon incoming={row.transaction_type === "deposit"} />}
                <span className="bank-entry-type">{type}<small>{row.manual && t("Recorded manually") + " · "}{time}</small></span>
                <span>{row.amount != null && <strong className={row.transaction_type}>ETB {money(row.amount)}</strong>}
                  {row.fee != null && <small>{t("Fees")} · {money(row.fee)}</small>}
                  <small>{t("Balance")} · {money(row.balance_after)}</small>
                </span>
              </label>;
            })}
          </div>;
        })}
      </div>;
    })}
    {canExpand && <button className="history-more" type="button" aria-expanded={showingAll}
      onClick={() => monthly ? setAllMonths(!allMonths) : setExpanded(!expanded)}>
      {t(showingAll ? "Show fewer" : monthly ? "Show all months" : "Show all transactions")}
      <FiChevronDown aria-hidden="true" />
    </button>}
    </>}
  </section>;
}
