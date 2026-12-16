import { useLanguage } from "./Language";
import { useProfile, profileAccess } from "./ProfileSession";
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import Content from "./Content";
import Balance, { ConstructionPanel } from "./Balance";
import Calculator from "./Calculator";
import Users from "./Users";
import ReceiptModal from "./ReceiptModal";
import DesktopLayout from "./desktop/DesktopLayout";
import MobileNavigation from "./MobileNavigation";
import AppSettings, { IPhoneGuide } from "./AppSettings";
import StartPageSetting, { readStartPage } from "./StartPageSetting";
import BankCardSettings from "./BankCardSettings";
import useBankCards from "./bankCards";
import AppPageHeader from "./AppPageHeader";
import AccountSettings, { AccountSummary } from "./AccountSettings";
import { BalanceAccountSetting, BalancePageHeader, useBalanceSwitcher } from "./BalanceAccounts";
import { EnkuActivityProvider } from "./EnkuBalances";
import useAppPreferences from "./useAppPreferences";
import { FaCalculator } from "react-icons/fa";
import "./App.css";
import "./MobileApp.css";
import "./AppTheme.css";
import "./DashenLock.css";

const SUPABASE_URL = "https://ywplzexakisliebyjtyf.supabase.co";
const SUPABASE_KEY = "sb_publishable_nmA6IJsDGUVki5i0smS1Tg_MLXy5_wX";

const BASE_BALANCE = 1209518;
const VERSION = "1.26.30.12"; // html.css.sys.db
const PASSWORD = "dawit123";
const API_URL =
  process.env.REACT_APP_API_URL || "https://bank-backend-anhp.onrender.com";
const BANK_RECEIPT_URL = "https://cs.bankofabyssinia.com/slip/";
const GENERATED_TRANSACTION_FIELDS = ["id", "created_at", "source_sms_hash"];
const atDefaultEntry = () => {
  const { pathname, search, hash } = window.location;
  return pathname === "/" && !search && !hash;
};
const mobileViewForPath = path => path.startsWith("/balance/construction") ? "construction"
  : path.startsWith("/settings") ? "settings" : path.startsWith("/balance") ? "balance" : "transactions";

function App() {
  const { t } = useLanguage();
  const { profile, checking: checkingProfile, readHistory } = useProfile();

  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const familyOnly = profile?.username === "yiss";
  const canReadDawitSms = profileAccess(profile, "apollo_access");
  const view = familyOnly && !currentPath.startsWith("/settings") ? "balance" : mobileViewForPath(currentPath);
  useLayoutEffect(() => {
    if (familyOnly && !["/settings","/settings/accounts","/balance"].includes(currentPath)) {
      window.history.replaceState({}, "", "/balance");
      setCurrentPath("/balance");
    }
  }, [familyOnly, currentPath]);
  const pendingHomeEntry = useRef(atDefaultEntry());
  const [isDesktop, setIsDesktop] = useState(window.innerWidth >= 900);
  const { preferences, updatePreference, storageError } = useAppPreferences();
  useEffect(() => {
    document.documentElement.dataset.appTheme = preferences.darkMode ? "dark" : "light";
    const browserTheme = document.querySelector('meta[name="theme-color"]');
    const originalColor = browserTheme?.getAttribute("content");
    if (preferences.darkMode) browserTheme?.setAttribute("content", "#161815");
    return () => {
      delete document.documentElement.dataset.appTheme;
      if (originalColor !== null) browserTheme?.setAttribute("content", originalColor);
    };
  }, [preferences.darkMode]);
  const switcher = useBalanceSwitcher(profile?.username);
  // Sharing the ledger never grants access to another profile's bank alerts.
  const balanceOwners = useMemo(() => canReadDawitSms ? ["dawit", "enku", "yiss"]
    : profile?.username === "enku" ? ["enku", "dawit"]
    : familyOnly ? ["yiss"] : ["dawit"], [canReadDawitSms, profile?.username, familyOnly]);
  const [balanceOwnerOverride, setBalanceOwnerOverride] = useState(null);
  const balanceOwner = switcher.enabled && balanceOwners.includes(balanceOwnerOverride)
    ? balanceOwnerOverride : balanceOwners[0];
  useEffect(() => {
    setBalanceOwnerOverride(null);
  }, [profile?.username, switcher.enabled]);

  const balanceHeader = <BalancePageHeader
    owner={balanceOwner}
    onChange={setBalanceOwnerOverride}
    owners={switcher.enabled ? balanceOwners : []}
  />;
  const calculatorEnabled = isDesktop || preferences.calculator;
  const pageHeader = <AppPageHeader view={view} darkMode={preferences.darkMode}
    onThemeChange={() => updatePreference("darkMode", !preferences.darkMode)} />;

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 900);
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    const handleLocationChange = () => {
      pendingHomeEntry.current = false;
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener("popstate", handleLocationChange);
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
    };
  }, []);

  const navigate = (path) => {
    pendingHomeEntry.current = false;
    window.history.pushState({}, "", path);
    setCurrentPath(path);
    if (!isDesktop) window.scrollTo({ top: 0, behavior: "instant" });
  };
  const [transactions, setTransactions] = useState([]);
  const handleSmsTransactionAdded = (transaction) => {
    if (!transaction) return;
    setTransactions(current => [transaction, ...current.filter(tx => tx.id !== transaction.id)]);
  };
  const [boaSmsState, setBoaSmsState] = useState(null);
  const [boaSmsSummary, setBoaSmsSummary] = useState([]);
  const [boaSmsLoading, setBoaSmsLoading] = useState(false);
  const [parkingPayments, setParkingPayments] = useState([]);
  const [suqePayments, setSuqePayments] = useState([]);
  const [people, setPeople] = useState([]);
  const [peopleReady, setPeopleReady] = useState(false);
  const [peopleError, setPeopleError] = useState("");

  const [parkingDraft, setParkingDraft] = useState({
    amount: "",
    date: "",
    reference: "",
    narrative: "Abrihot"
  });
  const [parkingSaveSuccess, setParkingSaveSuccess] = useState(false);

  const fetchPeople = useCallback(async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/people?select=*`, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        }
      });
      if (!res.ok) throw new Error("People could not be loaded.");
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("People could not be loaded.");
      setPeople(data);
      setPeopleReady(true);
      setPeopleError("");
      return true;
    } catch (err) {
      console.error("Error fetching people in App:", err);
      setPeopleError("People could not be loaded.");
      return false;
    }
  }, []);

  const personOptions = useMemo(() => {
    return [
      ...people.map(p => ({ label: p.name, value: p.id })),
      { label: "Null", value: "null" }
    ];
  }, [people]);

  const handleParkingDraftSubmit = async () => {
    if (!parkingDraft.amount || !parkingDraft.date) {
      alert(t("Please fill in amount and date fields!"));
      return;
    }
    setDraftSaving(true);
    try {
      const payload = {
        amount: parseFloat(parkingDraft.amount) || 0,
        date: parkingDraft.date,
        reference: parkingDraft.reference || "",
        narrative: "Abrihot",
        person: "dawit"
      };

      const res = await fetch(`${SUPABASE_URL}/rest/v1/parking`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=representation"
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        await fetchDbPayments();
        setParkingSaveSuccess(true);
        window.setTimeout(() => {
          setShowModal(false);
          setReceiptMode(null);
          setParkingSaveSuccess(false);
          setParkingDraft({ amount: "", date: "", reference: "", narrative: "Abrihot" });
        }, 1900);
      } else {
        alert(t("Failed to save parking payment to Supabase."));
      }
    } catch (err) {
      console.error(err);
      alert(t("An error occurred while saving parking payment."));
    } finally {
      setDraftSaving(false);
    }
  };

  const fetchDbPayments = useCallback(async () => {
    try {
      const headers = {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      };
      const [parkingRes, suqeRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/parking?select=*`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/suqe?select=*`, { headers })
      ]);
      if (parkingRes.ok && suqeRes.ok) {
        const parkingData = await parkingRes.json();
        const suqeData = await suqeRes.json();
        setParkingPayments(parkingData);
        setSuqePayments(suqeData);
        return true;
      }
    } catch (err) {
      console.error("DB FETCH ERROR IN APP:", err);
    }
    return false;
  }, []);

  const [showModal, setShowModal] = useState(false);
  const enkuEntryTrigger = useRef(null);
  const [receiptMode, setReceiptMode] = useState(null);
  const [url, setUrl] = useState("");
  const [scrapeLoading, setScrapeLoading] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState(null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [loadingMessage, setLoadingMessage] = useState(true);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calculatorImportValue, setCalculatorImportValue] = useState(null);
  const [calculatorImportToken, setCalculatorImportToken] = useState(0);
  const [calculatorCurrentValue, setCalculatorCurrentValue] = useState("0");
  const [calculatorButtonExpanded, setCalculatorButtonExpanded] = useState(true);
  const [calculatorAnimationToken, setCalculatorAnimationToken] = useState(0);
  const calculatorButtonTimerRef = useRef(null);
  const calculatorSectionRef = useRef(null);

  useEffect(() => { if (!calculatorEnabled) setShowCalculator(false); }, [calculatorEnabled]);

  // ONLY KEEP THIS FOR BALANCE TAB
  const [constructionOnly, setConstructionOnly] = useState(false);

  // DROPDOWN FILTER
  const [personFilter, setPersonFilter] = useState("ALL");

  // AUTH
  const [authenticated, setAuthenticated] = useState(false);
  const profileMayEnter = familyOnly || profile?.username === "enku" || canReadDawitSms;
  const appAccessible = authenticated || profileMayEnter;
  const startPageOwner = profileMayEnter ? profile.username : null;
  const { cards: cardsByOwner, save: saveCardChoices, storageFailed: cardStorageFailed } =
    useBankCards(startPageOwner, balanceOwners, preferences.visibleCards);
  const displayedCards = cardsByOwner[balanceOwner].filter(card => card.visible);
  const balanceLayoutKey = [startPageOwner, balanceOwner, ...displayedCards.map(card => card.bank)].join(":");
  const bankCardSettings = <>
    <BalanceAccountSetting viewer={startPageOwner} {...switcher} />
    <BankCardSettings key={startPageOwner || "guest"} viewer={startPageOwner} owners={balanceOwners} cardsByOwner={cardsByOwner}
      save={saveCardChoices} storageFailed={cardStorageFailed} />
    {(startPageOwner === "dawit" || startPageOwner === "enku") && <IPhoneGuide />}
  </>;

  useLayoutEffect(() => {
    if (checkingProfile || !pendingHomeEntry.current) return;
    pendingHomeEntry.current = false;
    if (!atDefaultEntry()) return;

    // The three start pages share the existing app access gate.
    const page = familyOnly ? { path: "/balance" } : readStartPage(startPageOwner);
    window.history.replaceState(window.history.state, "", page.path);
    setCurrentPath(page.path);
  }, [checkingProfile, startPageOwner, familyOnly]);

  const startPageSetting = !familyOnly && <StartPageSetting key={startPageOwner || "guest"} username={startPageOwner} />;
  const [inputPassword, setInputPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [lockedUntil, setLockedUntil] = useState(() => localStorage.getItem("auth_locked_until"));
  const [attempts, setAttempts] = useState(() => parseInt(localStorage.getItem("auth_attempts") || "0", 10));
  const [lockoutCountdown, setLockoutCountdown] = useState("");

  const replayCalculatorButtonAnimation = useCallback(() => {
    window.clearTimeout(calculatorButtonTimerRef.current);
    setCalculatorButtonExpanded(true);
    setCalculatorAnimationToken((current) => current + 1);
    calculatorButtonTimerRef.current = window.setTimeout(
      () => setCalculatorButtonExpanded(false),
      3200
    );
  }, []);

  useEffect(() => {
    if (!appAccessible) return undefined;

    replayCalculatorButtonAnimation();
    return () => window.clearTimeout(calculatorButtonTimerRef.current);
  }, [appAccessible, view, replayCalculatorButtonAnimation]);

  const toggleCalculator = () => {
    if (!calculatorEnabled) return;
    replayCalculatorButtonAnimation();
    setShowCalculator((current) => !current);
  };

  useEffect(() => {
    if (!showCalculator || isDesktop) return undefined;

    const frame = window.requestAnimationFrame(() => {
      calculatorSectionRef.current?.scrollIntoView({
        behavior: preferences.reduceMotion ? "instant" : "smooth",
        block: "start"
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [showCalculator, isDesktop, preferences.reduceMotion]);

  useEffect(() => {
    if (!lockedUntil) {
      setLockoutCountdown("");
      return;
    }

    const updateCountdown = () => {
      const remaining = new Date(lockedUntil).getTime() - Date.now();
      if (remaining <= 0) {
        localStorage.removeItem("auth_locked_until");
        localStorage.removeItem("auth_attempts");
        setLockedUntil(null);
        setAttempts(0);
        setLockoutCountdown("");
        setPasswordError("");
      } else {
        const hours = Math.floor(remaining / (1000 * 60 * 60));
        const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
        setLockoutCountdown(`${hours}h ${minutes}m ${seconds}s`);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [lockedUntil]);
  const videoRef = useRef(null);
  const qrStreamRef = useRef(null);
  const qrFrameRef = useRef(null);
  const qrDetectedRef = useRef(false);
  const [qrStatus, setQrStatus] = useState("");
  const [cameraDevices, setCameraDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [zoomRange, setZoomRange] = useState(null);
  const [cameraZoom, setCameraZoom] = useState(1);
  const [imageStatus, setImageStatus] = useState("");
  const [imageProgress, setImageProgress] = useState(0);

  useEffect(() => {

    const auth = localStorage.getItem("authenticated");

    if (familyOnly) {
      localStorage.removeItem("authenticated");
      setAuthenticated(false);
      return;
    }
    if (auth === "true") {
      setAuthenticated(true);
    }

    if (!appAccessible || checkingProfile) return;
    fetchTransactions();
    fetchDbPayments();
    fetchPeople();

  // Only Dawit and Enku share the ledger with the original app login.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchDbPayments, fetchPeople, appAccessible, checkingProfile, familyOnly]);

  const fetchTransactions = async () => {

    try {

      const res = await fetch(`${API_URL}/transactions`);

      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) throw new Error("Transactions could not be loaded.");
      setTransactions(data);
      return true;

    } catch (err) {

      console.error("FETCH ERROR:", err);
      return false;

    } finally {

      setLoadingMessage(false);

    }
  };

  const readApiResponse = async (res) => {
    try {
      return await res.json();
    } catch (err) {
      return {
        error: `Request failed with status ${res.status}`
      };
    }
  };

  const mutatePerson = async (method, person) => {
    const path = (method === "DELETE" || method === "PATCH") ? `?id=eq.${encodeURIComponent(person.id)}` : "";
    const res = await fetch(`${SUPABASE_URL}/rest/v1/people${path}`, {
      method,
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json", Prefer: "return=representation" },
      ...((method === "POST" || method === "PATCH") ? {
        body: JSON.stringify({
          name: person.name,
          role: person.role || "Member",
          class: person.class || "avatar-other",
          ...(method === "POST" && person.id ? { id: person.id } : {})
        })
      } : {})
    });
    const data = await readApiResponse(res);
    if (!res.ok || !Array.isArray(data) || (method !== "PATCH" && (data.length !== 1 || data[0].id !== person.id))) {
      throw new Error(res.status === 409 ? "This person already exists. Refresh the list and try again."
        : `Could not ${method === "POST" ? "add" : method === "PATCH" ? "update" : "remove"} this person. Refresh the list and try again.`);
    }
    const updatedPerson = data[0] || person; setPeople(current => method === "POST" ? [...current.filter(entry => entry.id !== person.id), updatedPerson] : method === "PATCH" ? current.map(entry => entry.id === person.id ? { ...entry, ...updatedPerson } : entry) : current.filter(entry => entry.id !== person.id)); //

    if (method === "DELETE" && personFilter.toUpperCase() === person.name.toUpperCase()) setPersonFilter("ALL");
    await fetchPeople();
  };

  const refreshAppData = async () => {
    if (familyOnly) return;
    const results = await Promise.all([fetchTransactions(), fetchBoaSmsState(), fetchDbPayments(), fetchPeople()]);
    if (results.some(result => !result)) throw new Error("Refresh incomplete.");
  };

  const getDraftTemplate = () => {
    return transactions[0]
      ? Object.fromEntries(
          Object.keys(transactions[0])
            .filter((key) => !GENERATED_TRANSACTION_FIELDS.includes(key))
            .map((key) => [key, ""])
        )
      : {};
  };

  const showReceiptDraft = (data) => {
    setReceiptDraft({
      ...getDraftTemplate(),
      ...data
    });
  };

  const updateTransactionDirectly = async (id, transaction) => {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions?id=eq.${id}&select=*`,
      {
        method: "PATCH",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=representation"
        },
        body: JSON.stringify(transaction)
      }
    );

    const data = await readApiResponse(res);

    if (!res.ok) {
      throw new Error(data.details || data.message || data.error || "Update failed");
    }

    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Supabase update policy is missing or this row is not visible for update.");
    }
  };

  const deleteTransactionDirectly = async (id) => {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions?id=eq.${id}&select=id`,
      {
        method: "DELETE",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          Prefer: "return=representation"
        }
      }
    );

    const data = await readApiResponse(res);

    if (!res.ok) {
      throw new Error(data.details || data.message || data.error || "Delete failed");
    }

    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Supabase delete policy is missing or this row is not visible for delete.");
    }
  };

  const handleScrape = async (nextUrl = url) => {

    const receiptUrl =
      typeof nextUrl === "string" ? nextUrl.trim() : url.trim();

    if (!receiptUrl) {
      alert(t("Paste or scan receipt link!"));
      return;
    }

    setUrl(receiptUrl);
    setScrapeLoading(true);

    try {

      const res = await fetch(
        `${API_URL}/scrape-receipt`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ url: receiptUrl }),
        }
      );

      const data = await readApiResponse(res);

      if (!res.ok) {
        alert(t(data.error || "Scraping failed"));
        return;
      }

      showReceiptDraft(data);

    } catch (err) {

      console.error("SCRAPE ERROR:", err);
      alert(t("Scraping failed."));

    } finally {

      setScrapeLoading(false);

    }
  };

  const smsRequest = useRef(0);
  const fetchBoaSmsState = useCallback(async () => {
    if (!canReadDawitSms || !readHistory) return true;
    const request = ++smsRequest.current;
    setBoaSmsLoading(true);
    try {
      const data = await readHistory("dawit");
      if (request !== smsRequest.current || !Array.isArray(data?.events)) return false;
      setBoaSmsState({ ...data.state, dashen: data.dashen });
      setBoaSmsSummary(data.events);
      return true;
    } catch { return false; }
    finally { if (request === smsRequest.current) setBoaSmsLoading(false); }
  }, [canReadDawitSms, readHistory]);

  useEffect(() => {
    if (!canReadDawitSms) {
      smsRequest.current++;
      setBoaSmsState(null);
      setBoaSmsSummary([]);
      setBoaSmsLoading(false);
      return;
    }
    if (view !== "balance" || balanceOwner !== "dawit") return;
    fetchBoaSmsState();
    const timer = setInterval(fetchBoaSmsState, 15000);
    return () => clearInterval(timer);
  }, [view, canReadDawitSms, balanceOwner, fetchBoaSmsState]);

  const sendTableTotalToCalculator = (tableTotal) => {
    if (!calculatorEnabled) return;
    const nextValue = String(tableTotal);
    const currentNumber = Number(String(calculatorCurrentValue).replace(/,/g, ""));
    const totalNumber = Number(nextValue.replace(/,/g, ""));

    if (showCalculator && Number.isFinite(currentNumber) && currentNumber === totalNumber) {
      setShowCalculator(false);
      return;
    }

    setCalculatorImportValue(nextValue);
    setCalculatorCurrentValue(nextValue);
    setCalculatorImportToken((current) => current + 1);
    setShowCalculator(true);
  };

  const handleCalculatorStateChange = useCallback((calculatorState) => {
    setCalculatorCurrentValue(calculatorState.current);
  }, []);

  const stopQrScanner = () => {
    if (qrFrameRef.current) {
      cancelAnimationFrame(qrFrameRef.current);
      qrFrameRef.current = null;
    }

    if (qrStreamRef.current) {
      qrStreamRef.current.getTracks().forEach((track) => track.stop());
      qrStreamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setZoomRange(null);
  };

  const isRearCamera = (device) => {
    const label = device.label.toLowerCase();

    return (
      label.includes("back") ||
      label.includes("rear") ||
      label.includes("environment")
    );
  };

  const isFrontCamera = (device) => {
    const label = device.label.toLowerCase();

    return (
      label.includes("front") ||
      label.includes("user") ||
      label.includes("selfie") ||
      label.includes("facetime")
    );
  };

  const getRearCameraDevices = (devices, activeDeviceId) => {
    const videoDevices = devices.filter((device) => device.kind === "videoinput");
    const rearCameras = videoDevices.filter(isRearCamera);

    if (rearCameras.length) {
      return rearCameras;
    }

    const activeCamera = videoDevices.find(
      (device) => device.deviceId === activeDeviceId && !isFrontCamera(device)
    );

    return activeCamera ? [activeCamera] : [];
  };

  const getPreferredCameraId = (devices) => {
    const rearCameras = getRearCameraDevices(devices);

    const normalRearCamera = rearCameras.find((device) => {
      const label = device.label.toLowerCase();
      return (
        !label.includes("ultra") &&
        !label.includes("wide") &&
        !label.includes("macro") &&
        !label.includes("depth") &&
        !label.includes("0.5")
      );
    });

    return normalRearCamera?.deviceId || rearCameras[0]?.deviceId || "";
  };

  const getReceiptUrlFromQrValue = (rawValue) => {
    const value = rawValue.trim();

    if (!value) return "";

    try {
      return new URL(value).toString();
    } catch (err) {
      const reference = value.match(/FT[0-9A-Z]{8,}/i)?.[0];

      if (reference) {
        return `${BANK_RECEIPT_URL}?trx=${reference.toUpperCase()}`;
      }

      return "";
    }
  };

  const parseReceiptText = (text) => {
    const normalized = text
      .replace(/\r/g, "\n")
      .replace(/[|]/g, " ")
      .replace(/[ \t]+/g, " ");
    const lines = normalized
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const fullText = lines.join(" ");

    const reference =
      fullText.match(/FT[0-9A-Z]{8,}/i)?.[0]?.toUpperCase() || "";
    const imageReceiptReference =
      reference && !reference.endsWith("41349")
        ? `${reference}41349`
        : reference;
    const date =
      fullText.match(/\b\d{1,2}\/\d{1,2}\/(?:\d{2}|\d{4})[,\s]+\d{1,2}:\d{2}\b/)?.[0] ||
      "";
    const amountLine =
      lines.find((line) =>
        /amount|transferred|transfer|etb|birr/i.test(line) &&
        /[\d,]+(?:\.\d{1,2})?/.test(line)
      ) || fullText;
    const amount =
      amountLine.match(/(?:ETB|Birr)?\s*[\d,]+(?:\.\d{1,2})?/i)?.[0]
        ?.replace(/^(ETB|Birr)\s*/i, "")
        .trim() || "";

    const narrativeIndex = lines.findIndex((line) =>
      /narrative|reason|description|payment/i.test(line)
    );
    const narrative =
      narrativeIndex >= 0
        ? (lines[narrativeIndex + 1] || lines[narrativeIndex])
            .replace(/^(narrative|reason|description|payment reason)\s*:?\s*/i, "")
            .trim()
        : "";

    return {
      amount,
      date,
      reference,
      narrative,
      receipt_url: imageReceiptReference
        ? `${BANK_RECEIPT_URL}?trx=${imageReceiptReference}`
        : "",
      is_withdraw: true,
      person: null
    };
  };

  const handleImageReceipt = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    setImageStatus("Reading image...");
    setImageProgress(0);
    setScrapeLoading(true);

    try {
      const { recognize } = await import("tesseract.js");
      const result = await recognize(file, "eng", {
        logger: (message) => {
          if (message.status) {
            setImageStatus(message.status);
          }

          if (typeof message.progress === "number") {
            setImageProgress(Math.round(message.progress * 100));
          }
        }
      });
      const parsed = parseReceiptText(result.data.text || "");

      if (!parsed.amount && !parsed.reference && !parsed.date) {
        alert(t("Could not read receipt details from this image. Try a clearer screenshot."));
        return;
      }

      showReceiptDraft(parsed);

    } catch (err) {
      console.error("IMAGE OCR ERROR:", err);
      alert(t("Image reading failed."));

    } finally {
      setScrapeLoading(false);
      setImageProgress(0);
      event.target.value = "";
    }
  };

  const applyCameraZoom = async (value) => {
    const track = qrStreamRef.current?.getVideoTracks()[0];

    if (!track || !zoomRange) return;

    const nextZoom = Number(value);

    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom }]
      });
      setCameraZoom(nextZoom);
    } catch (err) {
      console.error("ZOOM ERROR:", err);
      setQrStatus("This camera does not allow zoom changes.");
    }
  };

  const startQrScanner = async (deviceId = selectedCameraId, allowCameraSwitch = true) => {
    stopQrScanner();
    qrDetectedRef.current = false;

    if (!("BarcodeDetector" in window)) {
      setQrStatus("QR scanning is not supported in this browser.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setQrStatus("Camera access is not available in this browser.");
      return;
    }

    try {
      setQrStatus("Opening camera...");

      const detector = new window.BarcodeDetector({
        formats: ["qr_code"]
      });

      const videoConstraints = deviceId
        ? {
            deviceId: { exact: deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        : {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          };

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints
      });

      qrStreamRef.current = stream;

      const devices = await navigator.mediaDevices.enumerateDevices();
      const activeTrack = stream.getVideoTracks()[0];
      const activeSettings = activeTrack.getSettings();
      const rearDevices = getRearCameraDevices(devices, activeSettings.deviceId);
      const preferredCameraId = getPreferredCameraId(rearDevices);
      const activeLabel = activeTrack.label.toLowerCase();
      const activeLooksWide =
        activeLabel.includes("ultra") ||
        activeLabel.includes("wide") ||
        activeLabel.includes("macro") ||
        activeLabel.includes("0.5");

      if (
        allowCameraSwitch &&
        preferredCameraId &&
        preferredCameraId !== activeSettings.deviceId &&
        (activeLooksWide || !deviceId)
      ) {
        stopQrScanner();
        setSelectedCameraId(preferredCameraId);
        await startQrScanner(preferredCameraId, false);
        return;
      }

      setCameraDevices(rearDevices);
      setSelectedCameraId(activeSettings.deviceId || preferredCameraId);

      const capabilities = activeTrack.getCapabilities?.();

      if (capabilities?.zoom) {
        const targetZoom = Math.min(
          capabilities.zoom.max,
          Math.max(capabilities.zoom.min, 2)
        );

        setZoomRange({
          min: capabilities.zoom.min,
          max: capabilities.zoom.max,
          step: capabilities.zoom.step || 0.1
        });
        setCameraZoom(targetZoom);

        try {
          await activeTrack.applyConstraints({
            advanced: [{ zoom: targetZoom }]
          });
        } catch (err) {
          console.error("INITIAL ZOOM ERROR:", err);
        }
      }

      if (!videoRef.current) return;

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      setQrStatus("Point the camera at the receipt QR code.");

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", {
        willReadFrequently: true
      });

      const scan = async () => {
        if (!videoRef.current || qrDetectedRef.current) return;

        try {
          const video = videoRef.current;

          if (!video.videoWidth || !video.videoHeight || !context) {
            qrFrameRef.current = requestAnimationFrame(scan);
            return;
          }

          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);

          const codes = await detector.detect(canvas);
          const rawValue = codes[0]?.rawValue;

          if (rawValue) {
            qrDetectedRef.current = true;
            stopQrScanner();

            try {
              const detectedUrl = getReceiptUrlFromQrValue(rawValue);

              if (!detectedUrl) {
                setQrStatus("This QR contains a bank token, not a direct receipt link. Use Image OCR or paste the receipt link.");
                return;
              }

              setQrStatus("QR found. Scraping receipt...");
              setReceiptMode("link");
              await handleScrape(detectedUrl);
            } catch (err) {
              setQrStatus("QR code was found, but it could not be converted to a receipt link.");
            }

            return;
          }
        } catch (err) {
          console.error("QR SCAN ERROR:", err);
        }

        qrFrameRef.current = requestAnimationFrame(scan);
      };

      qrFrameRef.current = requestAnimationFrame(scan);

    } catch (err) {
      console.error("CAMERA ERROR:", err);
      setQrStatus("Camera permission was blocked or unavailable.");
      stopQrScanner();
    }
  };

  const handleDraftChange = (field, value) => {
    setReceiptDraft((current) => ({
      ...current,
      [field]: value
    }));
  };

  const normalizeDraftValue = (value) => {
    if (value === "true") return true;
    if (value === "false") return false;
    if (value === "null") return null;
    return value;
  };

  const handleSaveDraft = async () => {
    if (!receiptDraft) return;

    const transaction = Object.fromEntries(
      Object.entries(receiptDraft)
        .filter(([key]) => !GENERATED_TRANSACTION_FIELDS.includes(key))
        .map(([key, value]) => [key, normalizeDraftValue(value)])
    );

    setDraftSaving(true);

    try {
      if (receiptDraft.id) {
        const res = await fetch(`${API_URL}/transactions/${receiptDraft.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(transaction)
        });

        const data = await readApiResponse(res);

        if (!res.ok) {
          if (res.status === 404) {
            await updateTransactionDirectly(receiptDraft.id, transaction);
            await fetchTransactions();
            setReceiptDraft(null);
            setShowModal(false);
            setUrl("");
            return;
          }

          alert(t(data.details || data.error || "Update failed"));
          return;
        }

        await fetchTransactions();
        setReceiptDraft(null);
        setShowModal(false);
        setUrl("");
        return;
      }

      const res = await fetch(`${API_URL}/transactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(transaction)
      });

      const data = await readApiResponse(res);

      if (!res.ok) {
        if (res.status === 404) {
          alert(t("Save endpoint is missing on the backend, and this draft was not auto-saved with an id."));
          return;
        }

        alert(t(data.details || data.error || "Save failed"));
        return;
      }

      await fetchTransactions();
      setReceiptDraft(null);
      setShowModal(false);
      setUrl("");

    } catch (err) {
      console.error("SAVE ERROR:", err);
      alert(t(err.message || "Save failed."));

    } finally {
      setDraftSaving(false);
    }
  };

  const handleCloseModal = () => {
    if (scrapeLoading || draftSaving) return;

    stopQrScanner();
    setShowModal(false);
    setReceiptMode(null);
    setReceiptDraft(null);
    setUrl("");
    setQrStatus("");
    setImageStatus("");
    setImageProgress(0);
    setParkingSaveSuccess(false);
  };

  const openReceiptModal = () => {
    setReceiptMode(null);
    setReceiptDraft(null);
    setUrl("");
    setQrStatus("");
    setImageStatus("");
    setImageProgress(0);
    setParkingSaveSuccess(false);
    setShowModal(true);
  };

  const openParkingModal = () => {
    stopQrScanner();
    setReceiptDraft(null);
    setUrl("");
    setQrStatus("");
    setImageStatus("");
    setImageProgress(0);
    setParkingDraft({ amount: "", date: "", reference: "", narrative: "Abrihot" });
    setParkingSaveSuccess(false);
    setReceiptMode("parking");
    setShowModal(true);
  };

  const handleEditTransaction = (tx) => {
    stopQrScanner();
    setReceiptMode("link");
    setUrl(tx.receipt_url || "");
    setReceiptDraft({ ...tx });
    setShowModal(true);
  };

  useEffect(() => {
    if (showModal && receiptMode === "qr" && !receiptDraft) {
      startQrScanner();
    } else {
      stopQrScanner();
    }

    return () => {
      stopQrScanner();
    };
    // startQrScanner reads live refs/state and should only run when the modal mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModal, receiptMode, receiptDraft]);

  const handleDeleteTransaction = (tx) => {
    setDeleteTarget(tx);
  };

  const confirmDeleteTransaction = async () => {
    if (!deleteTarget) return;

    setDeleteLoading(true);

    try {
      const res = await fetch(`${API_URL}/transactions/${deleteTarget.id}`, {
        method: "DELETE"
      });

      if (!res.ok) {
        const data = await readApiResponse(res);
        if (res.status === 404) {
          await deleteTransactionDirectly(deleteTarget.id);
          await fetchTransactions();
          setDeleteTarget(null);
          return;
        }

        alert(t(data.details || data.error || "Delete failed"));
        return;
      }

      await fetchTransactions();
      setDeleteTarget(null);

    } catch (err) {
      console.error("DELETE ERROR:", err);
      alert(t(err.message || "Delete failed."));
    } finally {
      setDeleteLoading(false);
    }
  };

  const handlePasswordSubmit = () => {
    if (lockedUntil) {
      const remaining = new Date(lockedUntil).getTime() - Date.now();
      if (remaining > 0) {
        const hours = Math.ceil(remaining / (1000 * 60 * 60));
        setPasswordError(`This device is locked out. Try again in ${hours} hours.`);
        return;
      } else {
        localStorage.removeItem("auth_locked_until");
        localStorage.removeItem("auth_attempts");
        setLockedUntil(null);
        setAttempts(0);
      }
    }

    if (inputPassword === PASSWORD) {
      localStorage.setItem("authenticated", "true");
      localStorage.removeItem("auth_attempts");
      localStorage.removeItem("auth_locked_until");
      setAttempts(0);
      setLockedUntil(null);
      setAuthenticated(true);
      setPasswordError("");
    } else {
      const newAttempts = attempts + 1;
      setAttempts(newAttempts);
      localStorage.setItem("auth_attempts", String(newAttempts));

      if (newAttempts >= 5) {
        const lockDuration = 48 * 60 * 60 * 1000; // 48 hours
        const lockTime = new Date(Date.now() + lockDuration).toISOString();
        localStorage.setItem("auth_locked_until", lockTime);
        setLockedUntil(lockTime);
        setPasswordError(`Too many failed attempts. This device has been locked for 48 hours.`);
      } else {
        setPasswordError(`Incorrect password. Attempt ${newAttempts} of 5. Device will lock after 5 failures.`);
      }
    }
  };

  /*
  =========================
  TRANSACTION FILTERING
  =========================
  */

  const filteredTransactions = transactions.filter((tx) => {
    if (personFilter === "ALL") {
      return true;
    }

    if (personFilter === "Withdraw") {
      return tx.is_withdraw !== false;
    }

    if (personFilter === "Deposit") {
      return tx.is_withdraw === false;
    }

    if (personFilter === "CONSTRUCTION") {
      return (
        tx.person === "mihret" ||
        tx.person === "asnake" ||
        tx.person === null
      );
    }

    const selectedPerson = people.find(person => person.name.toUpperCase() === personFilter.toUpperCase());
    return (tx.person || "").toLowerCase() === (selectedPerson?.id || personFilter).toLowerCase();
  });

  /*
  =========================
  BALANCE CALCULATION
  =========================
  */

  let totalWithdraw = 0;

  transactions.forEach((tx) => {
    // BALANCE TAB CONSTRUCTION FILTER
    if (
      constructionOnly &&
      tx.person !== "mihret" &&
      tx.person !== "asnake" &&
      tx.person !== null
    ) {
      return;
    }

    const amount = parseFloat(
      tx.amount?.toString().replace(/,/g, "")
    ) || 0;

    // deposits
    if (tx.is_withdraw === false) {
      totalWithdraw -= amount;
    }

    // withdraws
    else {
      totalWithdraw += amount;
    }

  });

  // Deduct custom payments from overall balance!
  if (!constructionOnly) {
    parkingPayments.forEach((p) => {
      totalWithdraw += parseFloat(p.amount) || 0;
    });
    suqePayments.forEach((s) => {
      totalWithdraw += parseFloat(s.amount) || 0;
    });
  }

  const currentBalance = BASE_BALANCE - totalWithdraw;

  const lastWithdraw = transactions.find(
    tx => tx.is_withdraw !== false
  );



  /*
  =========================
  PASSWORD SCREEN
  =========================
  */

  if (checkingProfile && !profile) return <div className="login-container"><p>{t("Checking session…")}</p></div>;
  if ((!appAccessible || isDesktop) && currentPath === "/settings/accounts") return <div className="app mobile-app standalone-accounts">
    {pageHeader}
    <AccountSettings onBack={() => navigate(isDesktop ? "/balance" : "/settings")} />
  </div>;
  if (!appAccessible) {
    const isLockoutActive = lockedUntil && new Date(lockedUntil).getTime() > Date.now();

    return (
      <div className="password-overlay">
        <div className="password-box">
          <div className="login-header">
            <img
              src="/logo.png"
              alt={t("Bank Logo")}
              className="login-logo"
              onError={(e) => {
                e.target.style.display = "none";
              }}
            />
            <h2>{t("Welcome Back")}</h2>
          </div>

          <button type="button" className="account-row-button" onClick={() => navigate("/settings/accounts")}>{t("Accounts")}</button>

          {isLockoutActive ? (
            <div className="login-field">
              <label>{t("Password")}</label>
              <input
                type="password"
                placeholder={t("Device Locked Out")}
                value=""
                disabled
              />
            </div>
          ) : (
            <div className="login-field">
              <label>{t("Password")}</label>
              <input
                type="password"
                placeholder={t("Password")}
                value={inputPassword}
                onChange={(e) => setInputPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handlePasswordSubmit();
                  }
                }}
                autoFocus
              />
            </div>
          )}

          {passwordError && (
            <div className="login-error-msg" style={{ whiteSpace: "pre-line" }}>
              {t(passwordError)}
            </div>
          )}

          {isLockoutActive && lockoutCountdown && (
            <div className="login-error-msg" style={{ background: "rgba(199,57,57,0.08)", color: "#c73939", border: "1px solid rgba(199,57,57,0.15)", borderRadius: "6px", padding: "10px", textAlign: "center", fontSize: "13px", margin: "10px 0" }}>{t("Locked out. Remaining time:")}<br/>
              <strong style={{ fontSize: "16px", display: "inline-block", marginTop: "4px" }}>{t(lockoutCountdown)}</strong>
            </div>
          )}

          {!isLockoutActive ? (
            <button className="login-submit-btn" onClick={handlePasswordSubmit}>{t("Submit")}</button>
          ) : (
            <button className="login-submit-btn" disabled style={{ background: "#ccc", color: "#666", cursor: "not-allowed" }}>{t("Locked Out")}</button>
          )}
        </div>
      </div>
    );
  }

  const isUserDetailPage = currentPath.startsWith("/balance/people/") && currentPath.split("/").filter(Boolean).length > 2;
  const isConstructionDetailPage = currentPath.startsWith("/balance/construction/") && currentPath.split("/").filter(Boolean).length > 2;
  const isBalanceDetailPage = !familyOnly && (isUserDetailPage || isConstructionDetailPage);
  const trackEnku = startPageOwner === "dawit" && switcher.enabled && view === "balance" &&
    !isBalanceDetailPage && !(isDesktop && /^\/balance\/(people|interest)/.test(currentPath));
  const activityCards = trackEnku ? cardsByOwner.enku : null;

  const renderBalance = () => (
    <Balance
      key={balanceLayoutKey}
      entryTrigger={startPageOwner === "dawit" && balanceOwner === "enku" ? enkuEntryTrigger : null}
      isEnku={balanceOwner !== "dawit"}
      owner={balanceOwner}
      balance={currentBalance}
      cards={displayedCards}
      boaSmsState={canReadDawitSms ? boaSmsState : null}
      boaSmsSummary={canReadDawitSms ? boaSmsSummary : []}
      boaSmsLoading={boaSmsLoading}
      ledgerTransactions={transactions}
      personOptions={personOptions}
      onSmsTransactionAdded={handleSmsTransactionAdded}
      onRefreshBoaSmsState={fetchBoaSmsState}
      lastWithdraw={lastWithdraw}
      totalWithdraw={totalWithdraw}
      transactions={[
        ...transactions,
        ...parkingPayments.map(p => ({ ...p, is_withdraw: true, person: "dawit" })),
        ...suqePayments.map(s => ({ ...s, is_withdraw: true, person: "yiss" }))
      ]}
      constructionOnly={constructionOnly}
      setConstructionOnly={setConstructionOnly}
      currentPath={familyOnly ? "/balance" : currentPath}
      navigate={navigate}
      parkingPayments={parkingPayments}
      suqePayments={suqePayments}
      fetchDbPayments={fetchDbPayments}
      people={people}
      fetchPeople={fetchPeople}
      openParkingModal={openParkingModal}
    />
  );

  const renderReceiptModal = () => (
    <ReceiptModal
      showModal={showModal}
      receiptDraft={receiptDraft}
      receiptMode={receiptMode}
      setReceiptMode={setReceiptMode}
      openParkingModal={openParkingModal}
      url={url}
      setUrl={setUrl}
      scrapeLoading={scrapeLoading}
      draftSaving={draftSaving}
      handleScrape={handleScrape}
      cameraDevices={cameraDevices}
      selectedCameraId={selectedCameraId}
      setSelectedCameraId={setSelectedCameraId}
      startQrScanner={startQrScanner}
      videoRef={videoRef}
      zoomRange={zoomRange}
      cameraZoom={cameraZoom}
      applyCameraZoom={applyCameraZoom}
      qrStatus={qrStatus}
      imageStatus={imageStatus}
      imageProgress={imageProgress}
      handleImageReceipt={handleImageReceipt}
      parkingDraft={parkingDraft}
      setParkingDraft={setParkingDraft}
      handleParkingDraftSubmit={handleParkingDraftSubmit}
      parkingSaveSuccess={parkingSaveSuccess}
      personOptions={personOptions}
      people={people}
      handleDraftChange={handleDraftChange}
      handleSaveDraft={handleSaveDraft}
      stopQrScanner={stopQrScanner}
      setQrStatus={setQrStatus}
      handleCloseModal={handleCloseModal}
    />
  );

  if (appAccessible && isDesktop) {
    return (
      <EnkuActivityProvider cards={activityCards}>
        <DesktopLayout
          pageHeader={pageHeader}
          settingsContent={currentPath === "/settings" && (
            <section className="desktop-card desktop-start-page-settings">
              <h1>{t("Settings")}</h1>
              <AccountSummary onOpen={() => navigate("/settings/accounts")} />
              {startPageSetting}
              {bankCardSettings}
            </section>
          )}
          balanceOwner={balanceOwner}
          balanceHeader={balanceHeader}
          cards={displayedCards}
          balanceLayoutKey={balanceLayoutKey}
          transactions={transactions}
          boaSmsState={canReadDawitSms ? boaSmsState : null}
          boaSmsSummary={canReadDawitSms ? boaSmsSummary : []}
          boaSmsLoading={boaSmsLoading}
          onSmsTransactionAdded={handleSmsTransactionAdded}
          parkingPayments={parkingPayments}
          suqePayments={suqePayments}
          people={people}
          fetchTransactions={fetchTransactions}
          fetchBoaSmsState={fetchBoaSmsState}
          familyOnly={familyOnly}
          fetchDbPayments={fetchDbPayments}
          fetchPeople={fetchPeople}
          currentBalance={currentBalance}
          totalWithdraw={totalWithdraw}
          lastWithdraw={lastWithdraw}
          personFilter={personFilter}
          setPersonFilter={setPersonFilter}
          filteredTransactions={filteredTransactions}
          handleEditTransaction={handleEditTransaction}
          handleDeleteTransaction={handleDeleteTransaction}
          navigate={navigate}
          currentPath={currentPath}
          showModal={showModal}
          setShowModal={setShowModal}
          receiptMode={receiptMode}
          setReceiptMode={setReceiptMode}
          url={url}
          setUrl={setUrl}
          scrapeLoading={scrapeLoading}
          receiptDraft={receiptDraft}
          setReceiptDraft={setReceiptDraft}
          draftSaving={draftSaving}
          handleSaveDraft={handleSaveDraft}
          handleCloseModal={handleCloseModal}
          deleteTarget={deleteTarget}
          setDeleteTarget={setDeleteTarget}
          deleteLoading={deleteLoading}
          confirmDeleteTransaction={confirmDeleteTransaction}
          showCalculator={showCalculator}
          setShowCalculator={setShowCalculator}
          calculatorImportValue={calculatorImportValue}
          calculatorImportToken={calculatorImportToken}
          onCalculatorStateChange={handleCalculatorStateChange}
          sendTableTotalToCalculator={sendTableTotalToCalculator}
          loadingMessage={loadingMessage}
          setLoadingMessage={setLoadingMessage}
          videoRef={videoRef}
          qrStatus={qrStatus}
          setQrStatus={setQrStatus}
          cameraDevices={cameraDevices}
          selectedCameraId={selectedCameraId}
          setSelectedCameraId={setSelectedCameraId}
          zoomRange={zoomRange}
          cameraZoom={cameraZoom}
          applyCameraZoom={applyCameraZoom}
          startQrScanner={startQrScanner}
          stopQrScanner={stopQrScanner}
          handleImageReceipt={handleImageReceipt}
          imageStatus={imageStatus}
          imageProgress={imageProgress}
          parkingDraft={parkingDraft}
          setParkingDraft={setParkingDraft}
          handleParkingDraftSubmit={handleParkingDraftSubmit}
          parkingSaveSuccess={parkingSaveSuccess}
          personOptions={personOptions}
          handleDraftChange={handleDraftChange}
          openReceiptModal={openReceiptModal}
          openParkingModal={openParkingModal}
        />
        {!familyOnly && t(renderReceiptModal())}
      </EnkuActivityProvider>
    );
  }

  return (
    <EnkuActivityProvider cards={activityCards}>
    <div className={`app mobile-app${preferences.compactRows ? " has-compact-rows" : ""}${preferences.reduceMotion ? " has-reduced-motion" : ""}`}>

      {loadingMessage && (
        <div className="loading-overlay" role="status" aria-live="polite">
          <div className="loading-box">
            <button
              className="loading-close"
              onClick={() => setLoadingMessage(false)}
              type="button"
              aria-label={t("Dismiss data update notification")}
            >{t("✕")}</button>

            <div className="loading-brand-mark">
              <img src="/logo.png" alt={t("Bank of Abyssinia")} />
            </div>

            <div className="loading-copy">
              <span>{t("Account update")}</span>
              <h2>{t("Getting your latest bank data")}</h2>
              <p>{t("This may take a few seconds. This message will close automatically when your transactions arrive.")}</p>
              <p className="loading-copy-amharic">{t("ከባንኩ መረጃ ለመውሰድ ጥቂት ሰከንዶች ሊወስድ ይችላል።")}</p>
            </div>

            <div className="loading-progress" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>
      )}

      {scrapeLoading && (
        <div className="scrape-loading-overlay">
          <div className="spinner"></div>
          <p>{t("Scraping receipt...")}</p>
        </div>
      )}

      {isBalanceDetailPage ? (
        <>
          {view === "construction" && pageHeader}
          <div className="content" style={{ padding: "30px 20px" }}>
            {isUserDetailPage ? (
              <Users
                transactions={transactions}
                currentPath={currentPath}
                navigate={navigate}
                parkingPayments={parkingPayments}
                suqePayments={suqePayments}
                fetchDbPayments={fetchDbPayments}
                people={people}
                fetchPeople={fetchPeople}
                openParkingModal={openParkingModal}
              />
            ) : <ConstructionPanel currentPath={currentPath} navigate={navigate} />}
          </div>
        </>
      ) : (
        <>
          {view === "balance" ? balanceHeader : pageHeader}

          <div className="content">

            {view === "transactions" && (
              <>

                <Content
                  transactions={filteredTransactions}
                  personFilter={personFilter}
                  setPersonFilter={setPersonFilter}
                  onEditTransaction={handleEditTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                  onSendTableTotal={calculatorEnabled ? sendTableTotalToCalculator : undefined}
                  navigate={navigate}
                  people={people}
                />

              </>
            )}

            {view === "balance" && (
              <>

                {t(renderBalance())}

              </>
            )}

            {view === "construction" && <ConstructionPanel currentPath={currentPath} navigate={navigate} />}

            {view === "settings" && (currentPath === "/settings/accounts" ? <AccountSettings onBack={() => navigate("/settings")} /> : <AppSettings familyOnly={familyOnly} preferences={preferences} onPreferenceChange={updatePreference} startPageSetting={startPageSetting} bankCardSettings={bankCardSettings}
              storageError={storageError} people={people} peopleReady={peopleReady} peopleError={peopleError}
              onAddPerson={person => mutatePerson("POST", person)} onUpdatePerson={person => mutatePerson("PATCH", person)} onRemovePerson={person => mutatePerson("DELETE", person)}
              onRefresh={refreshAppData} version={VERSION} onOpenAccounts={() => navigate("/settings/accounts")} />)}

            {calculatorEnabled && (view === "transactions" || view === "balance") && <button
              key={`calculator-${view}-${calculatorAnimationToken}`}
              className={`calculator-btn calculator-fab ${calculatorButtonExpanded ? "is-expanded" : "is-compact"} is-replaying${showCalculator ? " is-active" : ""}`}
              onClick={toggleCalculator} aria-label={t(showCalculator ? "Close calculator" : "Open calculator")}>
              <FaCalculator aria-hidden="true" /><span>{t("Calculator")}</span>
            </button>}

            {showCalculator && calculatorEnabled && (view === "transactions" || view === "balance") && (
              <div className="calculator-scroll-target" ref={calculatorSectionRef}>
                <Calculator
                  importValue={calculatorImportValue}
                  importToken={calculatorImportToken}
                  onStateChange={handleCalculatorStateChange}
                />
              </div>
            )}

          </div>
        </>
      )}

      <MobileNavigation familyOnly={familyOnly} view={view} navigate={navigate}
        onAdd={() => enkuEntryTrigger.current ? enkuEntryTrigger.current() : openReceiptModal()} />

      {!familyOnly && t(renderReceiptModal())}

      {deleteTarget && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <h2>{t("Delete Transaction?")}</h2>

            <p>{t("This will remove")}{t(deleteTarget.amount || "this transaction")}{t("from the database.")}</p>

            <div className="confirm-actions">
              <button
                className="close-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteLoading}
              >{t("Close")}</button>

              <button
                className="delete-confirm-btn"
                onClick={confirmDeleteTransaction}
                disabled={deleteLoading}
              >
                {t(deleteLoading ? "Deleting..." : "Yes, Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
    </EnkuActivityProvider>
  );
}

export default App;
