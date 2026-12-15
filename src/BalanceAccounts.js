import { useEffect, useId, useRef, useState } from "react";
import { FiCheck, FiChevronDown, FiEye, FiEyeOff, FiUsers } from "react-icons/fi";
import { ProfilePhoto } from "./AccountSettings";
import { useLanguage } from "./Language";
import { useHasEnkuActivity } from "./EnkuBalances";

const names = { dawit: "Dawit", enku: "Enku Atnafu", yiss: "Yiss" };

const switcherKey = viewer => `bank-tracker:balance-switcher:v1:${viewer}`;

function readSwitchers() {
  const settings = {};
  for (const viewer of Object.keys(names)) {
    try { settings[viewer] = localStorage.getItem(switcherKey(viewer)) !== "false"; }
    catch { settings[viewer] = true; }
  }
  return settings;
}

export function useBalanceSwitcher(viewer) {
  const [visible, setVisible] = useState(readSwitchers);
  const [failedViewer, setFailedViewer] = useState(null);
  const enabled = visible[viewer] !== false;

  useEffect(() => {
    const onStorage = event => {
      if (event.key === null || Object.keys(names).some(name => event.key === switcherKey(name))) {
        setVisible(readSwitchers());
        setFailedViewer(null);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = () => {
    if (!Object.hasOwn(names, viewer)) return;
    setVisible(previous => ({ ...previous, [viewer]: !enabled }));
    try {
      localStorage.setItem(switcherKey(viewer), String(!enabled));
      setFailedViewer(null);
    } catch {
      setFailedViewer(viewer);
    }
  };
  return { enabled, toggle, storageFailed: Boolean(viewer && failedViewer === viewer) };
}

export function BalanceAccountSetting({ viewer, enabled, toggle, storageFailed }) {
  const { t } = useLanguage();
  if (viewer !== "dawit" && viewer !== "enku") return null;
  const label = "Show family accounts on Balance";
  return (
    <section className="settings-card bank-card-settings" aria-label={t("Balance accounts")}>
      <h2><FiUsers aria-hidden="true" />{t("Balance accounts")}</h2>
      <p className="settings-caption">{t("Turn this off to hide the account selector for your profile on this device.")}</p>
      <button type="button" className="bank-card-label balance-account-visibility" aria-pressed={enabled} onClick={toggle}>
        {enabled ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
        {t(label)}
      </button>
      {storageFailed && <p className="settings-error" role="alert">{t("Could not save your account visibility on this device.")}</p>}
    </section>
  );
}

export function BalancePageHeader({ owner, onChange, owners }) {
  const { t } = useLanguage();
  return (
    <header className="balance-page-header">
      <img src="/logoTop.png" className="balance-page-brand" alt={t("Bank Tracker")} width="44" height="44" />
      {owners.length > 1 && <BalanceAccountSwitcher owners={owners} owner={owner} onChange={onChange} />}
    </header>
  );
}

function BalanceAccountSwitcher({ owners, owner, onChange }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const optionsId = useId();
  const others = owners.filter(name => name !== owner);
  const hasActivity = useHasEnkuActivity();
  const markTrigger = hasActivity && (!open || owner === "enku");
  const activityLabel = t("New transactions for Enku");
  const photo = (person, marked) => (
    <span className="balance-owner-photo" aria-hidden="true">
      <ProfilePhoto personId={person} name={names[person]} />
      {marked && <span className="bank-activity-dot" />}
    </span>
  );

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
      <div className={`balance-owner-panel${open ? " is-open" : ""}`}>
        <button ref={triggerRef} type="button" className="balance-owner-trigger" aria-expanded={open}
          aria-current={open ? "true" : undefined}
          title={markTrigger ? activityLabel : undefined}
          aria-controls={optionsId} onClick={() => setOpen(value => !value)}>
          {photo(owner, markTrigger)}
          <span>{t(names[owner])}</span>
          {open ? <FiCheck className="balance-owner-chevron" aria-hidden="true" /> :
            <FiChevronDown className="balance-owner-chevron" aria-hidden="true" />}
        </button>
        <div id={optionsId} className="balance-owner-options" aria-hidden={!open} inert={!open}>
          {others.map(otherOwner => <button key={otherOwner} type="button" className="balance-owner-option"
            title={otherOwner === "enku" && hasActivity ? activityLabel : undefined}
            onClick={() => { onChange(otherOwner); close(); }}>
            {photo(otherOwner, otherOwner === "enku" && hasActivity)}
            <span>{t(names[otherOwner])}</span>
          </button>)}
        </div>
      </div>
    </div>
  );
}
