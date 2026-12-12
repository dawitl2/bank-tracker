import { useState } from "react";
import { FiArrowDownLeft, FiArrowUpRight, FiArrowRight, FiChevronDown, FiEye, FiEyeOff, FiLock } from "react-icons/fi";
import { useLanguage } from "./Language";
import { formatTransactionAmount } from "./transactionAmount";
import "./BalanceInsights.css";

const money = value => formatTransactionAmount(value || 0);
const signed = n => (n < 0 ? "−" : n > 0 ? "+" : "") + money(Math.abs(n));

export function FlowIcon({ incoming }) {
  const Icon = incoming ? FiArrowDownLeft : FiArrowUpRight;
  return <span className={incoming ? "flow-icon incoming" : "flow-icon outgoing"} aria-hidden="true"><Icon /></span>;
}

export function MonthlySummary({ months, onLedger }) {
  const { t, language } = useLanguage();
  const [all, setAll] = useState(false);
  const visible = all ? months : months.slice(0, 6);
  const label = month => /^\d{4}-\d{2}$/.test(month.key)
    ? new Date(month.key + "-01T12:00:00").toLocaleDateString(language === "am" ? "am-ET" : "en-GB", { month: "long", year: "numeric" })
    : t(month.month || "Unknown");
  return <section className="insight-sheet monthly-flow">
    <div className="insight-heading">
      <div><small>{t("Summary")} · ETB</small><h2>{t("Monthly cash flow")}</h2></div>
      {onLedger && <button type="button" className="insight-link" onClick={onLedger}>{t("Ledger")} <FiArrowRight /></button>}
    </div>
    {!months.length && <p className="insight-empty">{t("No transactions yet")}</p>}
    {visible.map((m, i) => {
      const previous = months[i + 1];
      const net = m.Deposit - m.Withdraw;
      const total = m.Deposit + m.Withdraw;
      const share = total ? m.Deposit / total * 100 : 0;
      const change = previous?.Withdraw > 0 ? (m.Withdraw / previous.Withdraw - 1) * 100 : null;
      return <article className="flow-month" key={m.key}>
        <div className="flow-month-heading">
          <h3>{label(m)}</h3>
          <span>{t("Net")} <b className={net >= 0 ? "incoming" : "outgoing"}>{signed(net)}</b></span>
        </div>
        <div className="flow-track" aria-hidden="true">
          <i style={{ width: share + "%" }} /><i style={{ width: total ? (100 - share) + "%" : "0%" }} />
        </div>
        <div className="flow-values">
          <div><span><FiArrowDownLeft aria-hidden="true" />{t("Deposits")}</span><strong>{money(m.Deposit)}</strong></div>
          <div><span><FiArrowUpRight aria-hidden="true" />{t("Withdrawals")}</span><strong>{money(m.Withdraw)}</strong></div>
        </div>
        <footer>
          <span>{m.count} {t(m.count === 1 ? "transaction" : "transactions")} · {m.peopleCount} {t(m.peopleCount === 1 ? "person" : "people")}</span>
          {change !== null && <span title={label(previous)}>{t("Spending")} {change > 0 ? "+" : ""}{change.toFixed(0)}%</span>}
        </footer>
      </article>;
    })}
    {months.length > 6 && <button type="button" className="insight-link" aria-expanded={all}
      onClick={() => setAll(!all)}>{t(all ? "Show less" : "All months")} <FiChevronDown /></button>}
  </section>;
}

export function InterestSummary({ data, visible, unlocked, onToggle }) {
  const { t } = useLanguage();
  const amount = value => visible ? money(value) : "*****";
  const fields = [
    ["Minimum balance", amount(data.minimumBalance) + " ETB"],
    ["Remaining estimate", amount(data.remainingEstimate) + " ETB"],
    ["Annual rate", (data.annualRate * 100).toFixed(1) + "%"],
    ["Tax deduction", (data.taxRate * 100).toFixed(0) + "%"]
  ];
  return <article className="insight-sheet interest-summary">
    <div className="insight-heading">
      <div><small>Bank of Abyssinia</small><h2>{t("Credit interest")}</h2></div>
      <span>{t(data.monthLabel)}</span>
    </div>
    {!unlocked ? <button type="button" className="interest-access" onClick={onToggle}>
      <FiLock /><strong>{t("Credit interest is locked")}</strong>{t("Tap to unlock")}
    </button> : <>
      <div className="yield-feature">
        <div className="yield-amount">
          <div><span>{t("Estimated after tax")}</span><strong>{amount(data.netMonthEstimate)} <small>ETB</small></strong></div>
          <button aria-label={t(visible ? "Hide credit interest values" : "Show credit interest values")}
            type="button" onClick={onToggle}>{visible ? <FiEyeOff /> : <FiEye />}</button>
        </div>
        <progress max={data.monthDays} value={data.elapsedDays} aria-label={t("Interest period")} />
        <div className="yield-days"><span>{t("Day")} {data.elapsedDays} / {data.monthDays}</span>
          <span>{data.remainingDays} {t("days incl. today")}</span></div>
      </div>
      <dl className="yield-fields">{fields.map(([key, value]) =>
        <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
      <details className="insight-disclosure">
        <summary>{t("How it’s calculated")}<FiChevronDown /></summary>
        <p>{t("The estimate uses the lowest recorded balance this month, the annual rate and the number of days in the month. Tax is deducted from the estimated interest.")}</p>
        <dl>{[["Opening balance", data.monthOpeningBalance], ["Before tax", data.grossMonthEstimate],
          ["Tax deduction", data.grossMonthEstimate - data.netMonthEstimate]].map(([key, value]) =>
          <div key={key}><dt>{t(key)}</dt><dd>{amount(value)} ETB</dd></div>)}</dl>
      </details>
    </>}
  </article>;
}
