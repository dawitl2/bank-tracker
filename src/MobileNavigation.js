import { useLanguage } from "./Language";
import { FiList, FiCreditCard, FiHome, FiSettings, FiPlus } from "react-icons/fi";

const tabs = [
  { view: "transactions", label: "Transactions", path: "/transactions", Icon: FiList },
  { view: "balance", label: "Balance", path: "/balance", Icon: FiCreditCard },
  { view: "construction", label: "Construction", path: "/balance/construction", Icon: FiHome },
  { view: "settings", label: "Settings", path: "/settings", Icon: FiSettings }
];

export default function MobileNavigation({ familyOnly, view, navigate, onAdd }) {
  const { t } = useLanguage();
  return (
    <nav className="mobile-bottom-nav" aria-label={t("Main navigation")}>
      {tabs.filter(tab => !familyOnly || ["balance","settings"].includes(tab.view)).map(({ view: tabView, label, path, Icon }, index) => (
        <button style={familyOnly ? { gridColumn: index ? "4 / 6" : "1 / 3" } : undefined} key={tabView} type="button" className={`mobile-nav-tab mobile-nav-slot-${index}${view === tabView ? " active" : ""}`}
          aria-current={view === tabView ? "page" : undefined} onClick={() => navigate(path)}>
          <Icon aria-hidden="true" /><span>{t(label)}</span>
        </button>
      ))}
      {!familyOnly && <button type="button" className="mobile-nav-add" aria-label={t("Add transaction")} onClick={onAdd}>
        <FiPlus aria-hidden="true" />
      </button>}
    </nav>
  );
}
