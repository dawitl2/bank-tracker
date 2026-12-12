import { FiChevronRight, FiMoreHorizontal, FiEdit2, FiPlus, FiTrash2 } from "react-icons/fi";
import { ProfilePhoto } from "./AccountSettings";
import { useProfile } from "./ProfileSession";
import { useLanguage } from "./Language";
import { FlowIcon } from "./BalanceInsights";
import { formatTransactionAmount as money } from "./transactionAmount";
import ReceiptLink from "./ReceiptLink";

export function PeopleDirectory({ users, total, selected, onAdd, onSelect, gestures }) {
  const { t } = useLanguage();
  const { profile } = useProfile();
  return <section className="insight-sheet people-directory">
    <div className="insight-heading">
      <div><small>{t("Spending by person")}</small><h2>{money(total)} ETB</h2></div>
      <button type="button" className="insight-link" onClick={onAdd}><FiPlus />{t("Add person")}</button>
    </div>
    {users.map(user => {
      const share = total > 0 ? Math.round(user.spent / total * 100) : 0;
      const name = user.id === profile?.person_id && profile.name ? profile.name : user.name;
      return <button type="button" className="person-line" key={user.id} {...gestures?.(user)}
        aria-current={user.id === selected ? "page" : undefined} onClick={() => onSelect(user.id)}>
        <ProfilePhoto personId={user.id} name={name} />
        <span className="person-name"><strong>{t(name)}</strong><small>{t(user.role)}</small></span>
        <span className="person-amount"><strong>{money(user.spent)}</strong><small>{user.txCount} {t(user.txCount === 1 ? "transaction" : "transactions")} · {share}%</small></span>
        <FiChevronRight aria-hidden="true" />
        <span className="person-share" aria-hidden="true"><i style={{width: share + "%"}} /></span>
      </button>;
    })}
  </section>;
}

export function PersonSummary({ user, data, onEdit, onDelete }) {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const name = user.id === profile?.person_id && profile.name ? profile.name : user.name;
  return <section className="insight-sheet person-summary">
    <div className="person-identity">
      <ProfilePhoto personId={user.id} name={name} />
      <div className="person-name"><h2>{t(name)}</h2><small>{t(user.role)}</small></div>
      <button type="button" className="insight-link" aria-label={t("Edit Profile")} onClick={onEdit}><FiEdit2 />{t("Edit")}</button>
      {onDelete && <button type="button" className="insight-link outgoing" aria-label={t("Delete person")} onClick={onDelete}><FiTrash2 /></button>}
    </div>
    <div className="person-net"><span>{t("Net Balance")}</span>
      <strong>{data.netFlow > 0 ? "+" : ""}{money(data.netFlow)} <small>ETB</small></strong></div>
    <div className="flow-values">
      <div><span>{t("Total Inflow")}</span><strong className="incoming">{money(data.totalReceived)}</strong></div>
      <div><span>{t("Total Outflow")}</span><strong className="outgoing">{money(data.totalSpent)}</strong></div>
    </div>
    <footer>{data.allTransactions.length} {t(data.allTransactions.length === 1 ? "transaction" : "transactions")} · {t("Average expense")} {money(data.avgTransaction)} ETB</footer>
  </section>;
}

export function PersonPayments({ rows, gestures, onEdit, onDelete, onMenu }) {
  const { t } = useLanguage();
  if (!rows.length) return <p className="insight-empty">{t("No transactions yet")}</p>;
  return <div className="payment-list">
    {rows.map((tx, index) => {
      const incoming = tx.is_withdraw === false;
      return <div className="payment-line" key={(tx.is_custom ? "custom-" : "bank-") + (tx.id ?? index)} {...gestures?.(tx)}>
        <FlowIcon incoming={incoming} />
        <div className="payment-info">
          <strong>{t(tx.narrative || tx.category || (incoming ? "Deposit" : "Withdrawal"))}</strong>
          <small>{tx.date || tx.created_at}</small>
          {(tx.reference || tx.category) && <small>{[tx.category && tx.category !== tx.narrative && t(tx.category), tx.reference].filter(Boolean).join(" · ")}</small>}
        </div>
        <div className="payment-value">
          <strong className={incoming ? "incoming" : ""}>{incoming ? "+" : "−"}{money(tx.amount)} ETB</strong>
          {!tx.is_custom && tx.receipt_url && <ReceiptLink transaction={tx}>{t("Receipt")}</ReceiptLink>}
          {tx.is_custom && <div>
            {onMenu && <button type="button" className="insight-link" aria-label={t("Payment options")} onClick={e => onMenu(e, tx)}><FiMoreHorizontal /></button>}
            {onEdit && <button type="button" className="insight-link" aria-label={t("Edit")} onClick={() => onEdit(tx)}><FiEdit2 /></button>}
            {onDelete && <button type="button" className="insight-link outgoing" aria-label={t("Delete")} onClick={() => onDelete(tx)}><FiTrash2 /></button>}
          </div>}
        </div>
      </div>;
    })}
  </div>;
}
