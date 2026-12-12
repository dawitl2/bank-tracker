import { useId, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import { useLanguage } from "./Language";
import "./StartPageSetting.css";

const startPages = [
  { id: "transactions", label: "Transactions", path: "/transactions" },
  { id: "balance", label: "Balance", path: "/balance" },
  { id: "construction", label: "Construction", path: "/balance/construction" },
];
const defaultStartPage = startPages[0];

const storageKey = username => `bank-tracker:start-page:v1:${username}`;

export function readStartPage(username) {
  if (!username) return defaultStartPage;
  try {
    const saved = localStorage.getItem(storageKey(username));
    return startPages.find(page => page.id === saved) || defaultStartPage;
  } catch {
    return defaultStartPage;
  }
}

export default function StartPageSetting({ username }) {
  const { t } = useLanguage();
  const id = useId();
  const [selected, setSelected] = useState(() => readStartPage(username).id);
  const [failed, setFailed] = useState(false);

  const save = event => {
    const value = event.target.value;
    if (!username || !startPages.some(page => page.id === value)) return;
    try {
      localStorage.setItem(storageKey(username), value);
      setSelected(value);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <section className="settings-card start-page-setting">
      <div className="start-page-copy">
        <h2>{username ? <label htmlFor={id}>{t("Start page")}</label> : t("Start page")}</h2>
        <p id={`${id}-description`}>{t(username
          ? "Choose what opens first for this account on this device."
          : "Sign in to choose a start page on this device.")}</p>
        {failed && <p className="settings-error" role="alert">{t("Could not save your start page.")}</p>}
      </div>
      {username && (
        <div className="start-page-control">
          <select id={id} value={selected} onChange={save} aria-describedby={`${id}-description`}>
            {startPages.map(page => <option key={page.id} value={page.id}>{t(page.label)}</option>)}
          </select>
          <FiChevronDown aria-hidden="true" />
        </div>
      )}
    </section>
  );
}
