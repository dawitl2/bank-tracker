import { ProfilePhoto } from "./AccountSettings";
import { useLanguage } from "./Language";

export const ENKU_BALANCE = "300.00";

const names = { dawit: "Dawit", enku: "Enku Atnafu" };

export function BalanceAccountSwitcher({ firstOwner, owner, onChange }) {
  const { t } = useLanguage();
  const otherOwner = firstOwner === "enku" ? "dawit" : "enku";

  return (
    <div className="balance-account-switcher" role="group" aria-label={t("Balance accounts")}>
      {[firstOwner, otherOwner].map(id => (
        <button key={id} type="button" aria-pressed={owner === id} onClick={() => onChange(id)}>
          <span className="balance-owner-photo" aria-hidden="true">
            <ProfilePhoto personId={id} name={names[id]} />
          </span>
          {t(names[id])}
        </button>
      ))}
    </div>
  );
}
