import { FiMoon, FiSun } from "react-icons/fi";
import { ProfilePhoto } from "./AccountSettings";
import { useLanguage } from "./Language";

export default function AppPageHeader({ view, darkMode, onThemeChange }) {
  const { t } = useLanguage();
  if (!["transactions", "construction", "settings"].includes(view)) return null;

  const isSettings = view === "settings";
  const isConstruction = view === "construction";
  const name = isConstruction ? "Enku Atnafu" : "Dawit";
  const ThemeIcon = darkMode ? FiSun : FiMoon;
  const themeLabel = t(darkMode ? "Switch to light mode" : "Switch to dark mode");

  return (
    <header className="app-page-header">
      <img src="/logo.png" className="app-page-logo" alt={t("Bank of Abyssinia")} />
      {isSettings ? (
        <button type="button" className="app-theme-toggle" onClick={onThemeChange} aria-label={themeLabel} title={themeLabel}>
          <ThemeIcon aria-hidden="true" />
        </button>
      ) : (
        <span className="app-page-owner">
          <span>{t(name)}</span>
          <span aria-hidden="true"><ProfilePhoto personId={isConstruction ? "enku" : "dawit"} name={name} /></span>
        </span>
      )}
    </header>
  );
}
