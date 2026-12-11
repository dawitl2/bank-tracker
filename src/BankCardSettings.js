import { FiArrowDown, FiArrowUp, FiCreditCard, FiEye, FiEyeOff } from "react-icons/fi";
import { useLanguage } from "./Language";
import "./BankCardSettings.css";

export default function BankCardSettings({ cards, save, storageFailed }) {
  const { t } = useLanguage();

  const move = (index, nextIndex) => {
    const reordered = cards.slice();
    const [card] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, card);
    save(reordered);
  };

  return (
    <section className="settings-card bank-card-settings" aria-label={t("Bank cards")}>
      <h2><FiCreditCard aria-hidden="true" />{t("Bank cards")}</h2>
      {!cards ? <p className="settings-caption">{t("Sign in to manage your bank cards.")}</p> : <>
        <p className="settings-caption">{t("Change the order or hide cards on this device.")}</p>
        <ol>
          {cards.map((card, index) => (
            <li key={card.bank}>
              <div className="bank-card-label">
                <button type="button" className="bank-card-visibility"
                  aria-label={`${t("Show card")} ${t(card.name)}`} aria-pressed={card.visible}
                  onClick={() => save(cards.map(entry => entry.bank === card.bank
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
        {storageFailed && <p className="settings-error" role="alert">{t("Your card choices could not be saved on this device.")}</p>}
      </>}
    </section>
  );
}

export function EmptyBankCards() {
  const { t } = useLanguage();
  return <p className="bank-cards-empty">{t("No bank cards are shown.")}</p>;
}
