import { useState } from "react";
import { ProfilePhoto } from "./AccountSettings";
import { FiArrowDown, FiArrowUp, FiCreditCard, FiEye, FiEyeOff } from "react-icons/fi";
import { useLanguage } from "./Language";
import "./BankCardSettings.css";

const labels = { dawit: "Dawit", enku: "Enku", yiss: "Yiss" };

export default function BankCardSettings({ viewer, owners, cardsByOwner, save, storageFailed }) {
  const { t } = useLanguage();
  const [selected, select] = useState(viewer);
  const owner = owners.includes(selected) ? selected : viewer;
  const cards = cardsByOwner[owner];

  const move = (index, nextIndex) => {
    const reordered = cards.slice();
    const [card] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, card);
    save(owner, reordered);
  };

  return (
    <section className="settings-card bank-card-settings" aria-label={t("Bank cards")}>
      <h2><FiCreditCard aria-hidden="true" />{t("Bank cards")}</h2>
      {!cards ? <p className="settings-caption">{t("Sign in to manage your bank cards.")}</p> : <>
        <p className="settings-caption">{t("Hide or reorder cards for your view on this device only.")}</p>
        {owners.length > 1 && <div className="card-view-selector" role="group" aria-label={t("Cards by account")}>
          {owners.map(person => <button type="button" key={person} aria-pressed={person === owner}
            onClick={() => select(person)}>
            <span aria-hidden="true"><ProfilePhoto personId={person} name={labels[person]} /></span>
            {t(labels[person])}
          </button>)}
        </div>}
        <ol>
          {cards.map((card, index) => (
            <li key={card.bank}>
              <div className="bank-card-label">
                <button type="button" className="bank-card-visibility"
                  aria-label={`${t("Show card")} ${t(card.name)}`} aria-pressed={card.visible}
                  onClick={() => save(owner, cards.map(entry => entry.bank === card.bank
                    ? { ...entry, visible: !entry.visible } : entry))}>
                  {card.visible ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
                </button>
                <span>{t(card.name)}</span>
              </div>
              <div className="bank-card-order">
                <button type="button" aria-label={`${t("Move up")} ${t(card.name)}`} disabled={index === 0}
                  onClick={() => move(index, index - 1)}><FiArrowUp aria-hidden="true" /></button>
                <button type="button" aria-label={`${t("Move down")} ${t(card.name)}`} disabled={index === cards.length - 1}
                  onClick={() => move(index, index + 1)}><FiArrowDown aria-hidden="true" /></button>
              </div>
            </li>
          ))}
        </ol>
        {storageFailed(owner) && <p className="settings-error" role="alert">{t("Your card choices could not be saved on this device.")}</p>}
      </>}
    </section>
  );
}

export function EmptyBankCards() {
  const { t } = useLanguage();
  return <p className="bank-cards-empty">{t("No bank cards are shown.")}</p>;
}
