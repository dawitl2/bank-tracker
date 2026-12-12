import { FiChevronDown, FiRefreshCw } from "react-icons/fi";
import ApolloBalanceComparison from "./ApolloBalanceComparison";
import BankHistory from "./BankHistory";
import { useLanguage } from "./Language";
import "./BoaLiveBalance.css";

export function formatBankMoney(value) {
  if (value == null || value === "") return "—";
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number.toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  }) : "—";
}

export default function BoaLiveBalance({ state, events, regularBalance, hidden, loading, onCheck, refresh }) {
  const { t, language } = useLanguage();
  const updated = state?.balance_updated_at || state?.last_sms_at;
  const date = value => new Date(value).toLocaleString(language === "am" ? "am-ET" : "en-GB", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
  });
  const pending = loading && state?.current_balance == null;
  return (
    <section className="boa-live" aria-label={t("BOA SMS balance")}>
      <div className="boa-live-head">
        <div>
          <span>{t("BOA SMS balance")}</span>
          <strong>{hidden ? "*****" : pending ? "…" : formatBankMoney(state?.current_balance)} <small>ETB</small></strong>
          {updated && <time dateTime={updated}>{date(updated)}</time>}
        </div>
        <button type="button" onClick={onCheck} aria-label={t("Check latest BOA SMS")}>
          <FiRefreshCw aria-hidden="true" />{t("Check latest")}
        </button>
      </div>
      <ApolloBalanceComparison apolloBalance={state?.current_balance} regularBalance={regularBalance}
        loading={pending} hidden={hidden} />
      {state?.latest_withdrawal_amount != null && <div className="boa-live-withdrawal">
        <span>{t("Last withdrawal")}{state.withdrawal_updated_at && <time dateTime={state.withdrawal_updated_at}>{date(state.withdrawal_updated_at)}</time>}</span>
        <strong>{hidden ? "*****" : formatBankMoney(state.latest_withdrawal_amount)} ETB</strong>
      </div>}
      {!hidden && <details>
        <summary>{t("Recent transactions")}<FiChevronDown aria-hidden="true" /></summary>
        <BankHistory owner="dawit" bank="apollo" events={events} refresh={refresh} />
      </details>}
    </section>
  );
}
