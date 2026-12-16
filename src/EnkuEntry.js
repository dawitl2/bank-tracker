import { useState } from "react";
import { FiPlus, FiX } from "react-icons/fi";
import { useLanguage } from "./Language";
import { useProfile } from "./ProfileSession";
import { AccountDialog } from "./AccountSettings";
import BankIdentityMark from "./BankIdentityMark";
import { EmptyBankCards } from "./BankCardSettings";
import TransactionDateField from "./TransactionDateField";
import "./EnkuEntry.css";

const pad = value => String(value).padStart(2, "0");
const money = minor => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function cents(text) {
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function MoneyInput({ label, value, onChange }) {
  const [whole, fraction] = value.split(".");
  const formatted = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction === undefined ? "" : "." + fraction);
  return <label>{label}
    <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={formatted}
      onChange={event => {
        const next = event.target.value.trim().replace(/,/g, "");
        if (/^\d{0,9}(?:\.\d{0,2})?$/.test(next)) onChange(next.replace(/^\./, "0."));
      }} />
  </label>;
}

function EntryForm({ bank, snapshot, save, refresh, close, pending, setPending, hidden = false, children }) {
  const { t } = useLanguage();
  const [start] = useState(() => new Date());
  const [date, setDate] = useState(() => [start.getFullYear(), pad(start.getMonth()+1), pad(start.getDate())].join("-"));
  const [time, setTime] = useState(() => start.toTimeString().slice(0,8));
  const [deposit, setDeposit] = useState(!snapshot);
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState("");
  const [error, setError] = useState("");
  const when = new Date(date + "T" + time);
  const signed = cents(amount) * (deposit ? 1 : -1);
  const after = (snapshot?.amount_minor ?? 0) + signed - cents(fee);
  const invalid = after < 0 || after > 99999999999;
  const older = snapshot?.observed_at && when <= new Date(snapshot.observed_at);
  const submit = async event => {
    event.preventDefault();
    if (pending || !signed || invalid || older) return;
    if (!Number.isFinite(when.getTime()) || when > new Date() || when.getFullYear() < 2000) {
      setError("Check the date and time.");
      return;
    }
    setPending(true);
    try {
      const status = await save({
        p_bank: bank, p_signed_minor: signed, p_fee_minor: cents(fee),
        p_observed_at: when.toISOString(), p_expected_minor: snapshot?.amount_minor ?? null,
        p_expected_at: snapshot?.observed_at ?? null
      });
      if (status === "saved") close();
      else setError(status === "changed" ? "Balance changed. Check the card before saving again." : "Could not save. Check the date and balance.");
    } catch {
      setError("Save unconfirmed. Check the card before trying again.");
    } finally {
      setPending(false);
      refresh();
    }
  };
  return <form onSubmit={submit} onChange={() => setError("")}>
    <fieldset disabled={pending}>
      {children}
      <div className="entry-direction">
        <button type="button" aria-pressed={!deposit} onClick={() => setDeposit(false)}>{t("Withdrawal")}</button>
        <button type="button" aria-pressed={deposit} onClick={() => setDeposit(true)}>{t("Deposit")}</button>
      </div>
      <div className="entry-fields">
        <MoneyInput label={t("Amount (ETB)")} value={amount} onChange={setAmount} />
        <MoneyInput label={t("Fees")} value={fee} onChange={setFee} />
        <div>{t("Date")}<TransactionDateField value={date} onChange={next => { setDate(next); setError(""); }} pickerOnly /></div>
        <label>{t("Time")}<input type="time" step="1" required value={time} onChange={e => setTime(e.target.value)} /></label>
      </div>
      {!hidden && <div className="entry-preview">{t("Balance after")}<strong>{invalid ? "—" : "ETB " + money(after)}</strong></div>}
      {(older || invalid || error) && <p role="alert">{t(older ? "Choose a time after the last balance." :
        invalid ? "Check the amount and fees." : error)}</p>}
      <button className="entry-save" disabled={!signed || invalid || !!older} type="submit">
        {t(pending ? "Adding..." : "Save transaction")}
      </button>
    </fieldset>
  </form>;
}

export function EnkuEntryDialog({ initialCard, cards, result, hidden, close }) {
  const { t } = useLanguage();
  const { addEnkuTransaction } = useProfile();
  const [bank, setBank] = useState(initialCard?.bank);
  const [pending, setPending] = useState(false);
  const snapshot = result.balances[bank];
  return <AccountDialog title={t("Add transaction") + " · " + t("Enku")} busy={pending} onClose={close}>
    {!cards.length ? <EmptyBankCards /> :
      result.unavailable || !addEnkuTransaction ? <p role="alert">{t("Balance update unavailable")}</p> :
      !result.hasLoaded ? <p role="status">{t("Checking balances…")}</p> :
      <div className="enku-entry entry-dialog" data-enku-theme={bank}>
        <EntryForm bank={bank} snapshot={snapshot} save={addEnkuTransaction} refresh={result.refresh}
          hidden={hidden} pending={pending} setPending={setPending} close={close}>
          <label className="entry-bank">
            <BankIdentityMark bank={bank} />
            <select aria-label={t("Bank Name")} value={bank} onChange={e => setBank(e.target.value)}>
              {cards.map(card => <option key={card.bank} value={card.bank}
                disabled={!!result.balances[card.bank] && result.balances[card.bank].currency !== "ETB"}>
                {t(card.name)}
              </option>)}
            </select>
          </label>
        </EntryForm>
      </div>}
  </AccountDialog>;
}

export default function EnkuEntry({ card, snapshot, refresh }) {
  const { t } = useLanguage();
  const { profile, addEnkuTransaction } = useProfile();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  if (!addEnkuTransaction || !["dawit","enku"].includes(profile?.username) ||
      (snapshot && snapshot.currency !== "ETB")) return null;
  return <div className="enku-entry">
    <button className="entry-toggle" type="button" aria-expanded={open} disabled={pending} onClick={() => setOpen(!open)}
      aria-label={t(open ? "Cancel" : "Add transaction") + " · " + t(card.name)}>
      {open ? <FiX aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
      {t(open ? "Cancel" : "Add transaction")}
    </button>
    {open && <EntryForm bank={card.bank} snapshot={snapshot} refresh={refresh} save={addEnkuTransaction}
      pending={pending} setPending={setPending} close={() => setOpen(false)} />}
  </div>;
}
