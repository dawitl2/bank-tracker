import { useState, useMemo, useEffect } from "react";
import { useProfile, profileAccess, PROFILE_SIGNED_OUT } from "../ProfileSession";
import { InterestSummary } from "../BalanceInsights";
import "./DesktopStyles.css";

const VISIBILITY_PASSWORD = "pass";
const BASE_BALANCE = 1209518;
const ANNUAL_RATE = 0.07;
const TAX_RATE = 0.05;

const parseAmount = (value) => parseFloat(value?.toString().replace(/[^\d.-]/g, "")) || 0;

const parseTxDate = (value) => {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value;
  const text = String(value).trim();
  const bankDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
  if (bankDate) {
    const day = Number(bankDate[1]);
    const month = Number(bankDate[2]) - 1;
    const rawYear = Number(bankDate[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    const hour = Number(bankDate[4] || 0);
    const minute = Number(bankDate[5] || 0);
    return new Date(year, month, day, hour, minute);
  }
  const fallback = new Date(text);
  return isNaN(fallback.getTime()) ? null : fallback;
};

const monthKey = (date) =>
  date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` : "Unknown";

const fullMonthLabel = (key) => {
  if (key === "Unknown") return "Unknown month";
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
};

const getMonthBounds = (date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

export default function DesktopInterest({
  transactions = [],
  parkingPayments = [],
  suqePayments = []
}) {
  const getVisibilityDayKey = () => new Date().toISOString().slice(0, 10);
  const { profile } = useProfile();
  const profileInterest = profileAccess(profile, "interest_access");
  
  const [interestVisible, setShowInterest] = useState(
    () => profileInterest || localStorage.getItem("interest_visibility_day") === getVisibilityDayKey()
  );
  const [guestUnlocked, setGuestUnlocked] = useState(
    () => localStorage.getItem("interest_visibility_day") === getVisibilityDayKey()
  );
  const showInterest = interestVisible && (profileInterest || guestUnlocked);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [unlockError, setUnlockError] = useState(false);
  useEffect(() => {
    if (!profileInterest) return;
    setShowInterest(true); setUnlockModalOpen(false); setPassInput(""); setUnlockError(false);
  }, [profileInterest]);
  useEffect(() => {
    const signedOut = () => { setGuestUnlocked(false); setShowInterest(false); setUnlockModalOpen(false); setPassInput(""); };
    window.addEventListener(PROFILE_SIGNED_OUT, signedOut);
    return () => window.removeEventListener(PROFILE_SIGNED_OUT, signedOut);
  }, []);

  // Compute interest details
  const interestData = useMemo(() => {
    // combine transactions
    const customTxs = [
      ...transactions,
      ...parkingPayments.map(p => ({ ...p, is_withdraw: true, person: "dawit" })),
      ...suqePayments.map(s => ({ ...s, is_withdraw: true, person: "yiss" }))
    ];

    const enriched = customTxs.map((tx) => ({
      ...tx,
      parsedAmount: parseAmount(tx.amount),
      parsedDate: parseTxDate(tx.date) || parseTxDate(tx.created_at)
    }));

    // calculate running balance history
    let totalWithdraw = 0;
    customTxs.forEach((tx) => {
      const amount = parseAmount(tx.amount);
      if (tx.is_withdraw === false) {
        totalWithdraw -= amount;
      } else {
        totalWithdraw += amount;
      }
    });

    const currentBalanceCalc = BASE_BALANCE - totalWithdraw;
    const netMovement = enriched.reduce((sum, tx) => tx.is_withdraw === false ? sum + tx.parsedAmount : sum - tx.parsedAmount, 0);
    const openingBalance = currentBalanceCalc - netMovement;

    const sortedLedger = enriched.filter((tx) => tx.parsedDate).sort((a, b) => a.parsedDate - b.parsedDate);
    const { start: monthStart, end: monthEnd } = getMonthBounds();
    
    let runningBalance = openingBalance;
    let monthMinimumBalance = openingBalance;
    let monthOpeningBalance = openingBalance;

    sortedLedger.forEach((tx) => {
      if (tx.parsedDate < monthStart) {
        runningBalance += tx.is_withdraw === false ? tx.parsedAmount : -tx.parsedAmount;
        monthOpeningBalance = runningBalance;
        monthMinimumBalance = runningBalance;
        return;
      }
      if (tx.parsedDate <= monthEnd) {
        runningBalance += tx.is_withdraw === false ? tx.parsedAmount : -tx.parsedAmount;
        monthMinimumBalance = Math.min(monthMinimumBalance, runningBalance);
      }
    });

    const today = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const monthDays = monthEnd.getDate();
    const elapsedDays = Math.min(monthDays, Math.max(1, Math.ceil((today.getTime() - monthStart.getTime()) / dayMs)));
    const remainingDays = Math.max(0, Math.ceil((monthEnd.getTime() - today.getTime()) / dayMs));
    
    const dailyInterestRate = ANNUAL_RATE / 365;
    const grossMonthEstimate = monthMinimumBalance * dailyInterestRate * monthDays;
    const netMonthEstimate = grossMonthEstimate * (1 - TAX_RATE);
    const remainingEstimate = monthMinimumBalance * dailyInterestRate * Math.max(remainingDays, 0) * (1 - TAX_RATE);

    return {
      monthLabel: fullMonthLabel(monthKey(monthStart)),
      monthOpeningBalance,
      minimumBalance: monthMinimumBalance,
      elapsedDays,
      remainingDays,
      monthDays,
      grossMonthEstimate,
      netMonthEstimate,
      remainingEstimate
    };
  }, [transactions, parkingPayments, suqePayments]);

  const handleUnlockSubmit = () => {
    if (passInput === VISIBILITY_PASSWORD) {
      localStorage.setItem("interest_visibility_day", getVisibilityDayKey());
      setGuestUnlocked(true);
      setShowInterest(true);
      setUnlockModalOpen(false);
      setPassInput("");
      setUnlockError(false);
    } else {
      setUnlockError(true);
    }
  };

  const requestLockToggle = () => {
    if (profileInterest) { setShowInterest(value => !value); return; }
    if (showInterest) {
      setShowInterest(false);
    } else {
      setUnlockModalOpen(true);
    }
  };



  return (
    <div className="desktop-main-content" style={{ padding: 0, height: "auto", minHeight: "100%" }}>
      <InterestSummary data={{ ...interestData, annualRate: ANNUAL_RATE, taxRate: TAX_RATE }}
        visible={showInterest} unlocked={profileInterest || guestUnlocked} onToggle={requestLockToggle} />
      {unlockModalOpen && (
        <div className="password-overlay secure-password-overlay" style={{ display: "flex", zIndex: 1000 }}>
          <div className="desktop-password-box">
            <h2>Unlock Credit Interest</h2>
            <p style={{ fontSize: "14px", color: "var(--desktop-dark-muted)", marginTop: "-10px", marginBottom: "20px" }}>
              Please enter the security password to view interest projections.
            </p>
            <input 
              type="password"
              placeholder="Enter password..."
              value={passInput}
              onChange={(e) => { setPassInput(e.target.value); setUnlockError(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleUnlockSubmit(); }}
              autoFocus
            />
            {unlockError && (
              <p style={{ color: "var(--desktop-color-withdraw)", fontSize: "12px", margin: "-10px 0 14px" }}>
                Incorrect password!
              </p>
            )}
            <div style={{ display: "flex", gap: "10px" }}>
              <button 
                onClick={() => { setUnlockModalOpen(false); setPassInput(""); setUnlockError(false); }}
                style={{ background: "rgba(0,0,0,0.05)", color: "var(--desktop-dark)" }}
              >
                Cancel
              </button>
              <button onClick={handleUnlockSubmit}>
                Unlock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
