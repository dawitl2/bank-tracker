import { useEffect, useId, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import { ProfilePhoto } from "./AccountSettings";
import { useLanguage } from "./Language";

export const ENKU_BALANCE = "300.00";

const names = { dawit: "Dawit", enku: "Enku Atnafu" };

export function BalanceAccountSwitcher({ owner, onChange }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const optionsId = useId();
  const otherOwner = owner === "enku" ? "dawit" : "enku";

  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={rootRef} className="balance-account-switcher" role="group" aria-label={t("Balance accounts")}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => { if (open && event.key === "Escape") close(); }}>
      <button ref={triggerRef} type="button" className="balance-owner-trigger" aria-expanded={open}
        aria-controls={optionsId} onClick={() => setOpen(value => !value)}>
        <span className="balance-owner-photo" aria-hidden="true"><ProfilePhoto personId={owner} name={names[owner]} /></span>
        <span>{t(names[owner])}</span>
        <FiChevronDown className="balance-owner-chevron" aria-hidden="true" />
      </button>
      <div id={optionsId} className="balance-owner-options" aria-hidden={!open} inert={!open}>
        <div className="balance-owner-option-row">
          <button type="button" onClick={() => { onChange(otherOwner); close(); }}>
            <span className="balance-owner-photo" aria-hidden="true"><ProfilePhoto personId={otherOwner} name={names[otherOwner]} /></span>
            <span>{t(names[otherOwner])}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
