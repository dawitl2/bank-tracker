import { useLanguage } from "./Language";
import { useProfile, profileAccess, PROFILE_SIGNED_OUT } from "./ProfileSession";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import useApolloViewport from "./useApolloViewport";
import ApolloTransactionPrompt from "./ApolloTransactionPrompt";
import BoaLiveBalance, { formatBankMoney } from "./BoaLiveBalance";
import { formatTransactionAmount } from "./transactionAmount";
import {
  FaArrowLeft,
  FaBolt,
  FaBorderAll,
  FaBroom,
  FaBuilding,
  FaCheck,
  FaDoorOpen,
  FaEye,
  FaEyeSlash,
  FaHammer,
  FaHome,
  FaLayerGroup,
  FaLightbulb,
  FaLock,
  FaPaintRoller,
  FaPen,
  FaPlug,
  FaPlus,
  FaShower,
  FaSink,
  FaThLarge,
  FaTimes,
  FaToilet,
  FaTools,
  FaTrashAlt
} from "react-icons/fa";
import Construction3D from "./Construction3D";
import Users from "./Users";
import { FiCopy, FiCheck, FiCamera, FiTrash2, FiPlus as FiPlusIcon } from "react-icons/fi";
import { EnkuCardArtwork, EnkuOverview, formatEnkuAmount, useEnkuBalances } from "./EnkuBalances";
import { readPhoto } from "./AccountSettings";
import BankHistory from "./BankHistory";
import { dawitCards, enkuCards } from "./bankCards";
import BankIdentityMark from "./BankIdentityMark";
import { EmptyBankCards } from "./BankCardSettings";

const SUPABASE_URL = "https://ywplzexakisliebyjtyf.supabase.co";
const SUPABASE_KEY = "sb_publishable_nmA6IJsDGUVki5i0smS1Tg_MLXy5_wX";

const ANALYTICS_CONFIG = {
  velocityWindowDays: 7,
  annualInterestRate: 0.07,
  interestTaxRate: 0.05,
  personGroups: [
    {
      key: "construction",
      label: "Construction",
      color: "#f4a300",
      match: (person) => person === "mihret" || person === "asnake" || person === "null"
    },
    {
      key: "yiss",
      label: "Yiss",
      color: "#20231f",
      match: (person) => person === "yiss"
    },
    {
      key: "enku",
      label: "Enku",
      color: "#b87200",
      match: (person) => person === "enku"
    },
    {
      key: "dawit",
      label: "Dawit",
      color: "#c73939",
      match: (person) => person === "dawit"
    },
    {
      key: "other",
      label: "Other",
      color: "#6f7d87",
      match: () => true
    }
  ]
};

const VISIBILITY_PASSWORD = "pass";

const CONSTRUCTION_SECTIONS = [
  {
    label: "Foundation",
    items: [
      { id: "building_block", label: "Building block / structure", locked: true, icon: FaBuilding }
    ]
  },
  {
    label: "Shell",
    items: [
      { id: "roofing", label: "Roofing", icon: FaHome },
      { id: "exterior_doors", label: "Exterior doors", icon: FaDoorOpen },
      { id: "windows", label: "Windows", icon: FaBorderAll }
    ]
  },
  {
    label: "Electrical",
    items: [
      { id: "electrical_rough", label: "Electrical wiring & conduits", icon: FaBolt },
      { id: "electrical_fixtures", label: "Electrical outlets & switches", icon: FaPlug },
      { id: "lighting", label: "Light fixtures & fittings", icon: FaLightbulb }
    ]
  },
  {
    label: "Interior",
    items: [
      { id: "gypsum", label: "Gypsum board (drywall)", icon: FaLayerGroup },
      { id: "ceiling", label: "Ceiling", icon: FaLayerGroup },
      { id: "ceramic_tiles_floor", label: "Ceramic floor tiles", icon: FaThLarge },
      { id: "interior_doors", label: "Interior doors", icon: FaDoorOpen },
      { id: "paint", label: "Paint (interior)", icon: FaPaintRoller }
    ]
  },
  {
    label: "Bathroom",
    items: [
      { id: "bathroom_sink", label: "Bathroom sink", icon: FaSink },
      { id: "bathroom_wc", label: "WC / toilet", icon: FaToilet },
      { id: "bathroom_shower", label: "Shower", icon: FaShower },
      { id: "bathroom_wall_tiles", label: "Bathroom wall tiles", icon: FaThLarge },
      { id: "bathroom_floor_tiles", label: "Bathroom floor tiles", icon: FaThLarge },
      { id: "bathroom_accessories", label: "Bathroom accessories", icon: FaTools }
    ]
  },
  {
    label: "Kitchen",
    items: [
      { id: "kitchen_sink", label: "Kitchen sink", icon: FaSink },
      { id: "kitchen_wall_tiles", label: "Kitchen wall tiles", icon: FaThLarge },
      { id: "kitchen_floor_tiles", label: "Kitchen floor tiles", icon: FaThLarge },
      { id: "kitchen_cabinets", label: "Kitchen cabinets & countertops", icon: FaHammer }
    ]
  },
  {
    label: "Final",
    items: [
      { id: "final_clean", label: "Final clean & snag list", icon: FaBroom }
    ]
  }
];

const ALL_ITEMS = CONSTRUCTION_SECTIONS.flatMap(s => s.items);
const TOTAL_ITEMS = ALL_ITEMS.length;

const sbHeaders = {
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
  Prefer: "return=representation"
};

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    headers: sbHeaders,
    ...options
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err);
  }
  return res.json();
}

const money = (value) => formatTransactionAmount(value || 0);
const parseAmount = (value) => parseFloat(value?.toString().replace(/[^\d.-]/g, "")) || 0;

const formatWithCommas = (raw) => {
  let cleaned = raw.toString().replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot !== -1) {
    cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
  }
  const [intPart, decPart] = cleaned.split(".");
  if (!intPart && decPart === undefined) return "";
  const formattedInt = (intPart || "0").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart !== undefined ? `${formattedInt || "0"}.${decPart}` : formattedInt;
};

const formatSmsDate = (value) => {
  if (!value) return "No Dashen SMS yet";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Updated from Dashen SMS";
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const parseTxDate = (value) => {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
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
  return Number.isNaN(fallback.getTime()) ? null : fallback;
};

const monthKey = (date) =>
  date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` : "Unknown";

const monthLabel = (key) => {
  if (key === "Unknown") return "Unknown";
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "short" });
};

const fullMonthLabel = (key) => {
  if (key === "Unknown") return "Unknown month";
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
};

const getPerson = (tx) =>
  tx.person === null || tx.person === undefined || tx.person === "" ? "null" : String(tx.person).toLowerCase();

const getGroup = (tx) => {
  const person = getPerson(tx);
  return ANALYTICS_CONFIG.personGroups.find((group) => group.match(person));
};

const getMonthBounds = (date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

function getProgress(checkedMap) {
  const checked = ALL_ITEMS.filter(it => checkedMap[it.id]).length;
  return { checked, total: TOTAL_ITEMS, pct: Math.round((checked / TOTAL_ITEMS) * 100) };
}

export function ConstructionPanel({ currentPath = "", navigate = () => {} }) {
  const { t } = useLanguage();
  const [houses, setHouses] = useState([]);
  const [checkedByHouse, setCheckedByHouse] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedHouse, setSelectedHouse] = useState(null);
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [error, setError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [moneySpentInput, setMoneySpentInput] = useState("");
  const [moneySpentSaving, setMoneySpentSaving] = useState(false);
  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [visualizingHouse, setVisualizingHouse] = useState(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [, setGalleryVersion] = useState(0);

  const getHouseCover = useCallback((house) => {
    try {
      const saved = localStorage.getItem(`construction_cover_${house.id}`);
      if (saved) return saved;
    } catch {}
    return house.cover_image || house.image_url || "/house-cover-default.svg";
  }, []);

  const selectedHouseCover = selectedHouse ? getHouseCover(selectedHouse) : null;
  const displayPhotos = useMemo(() => {
    if (!selectedHouse) return [];
    const validCover = selectedHouseCover && selectedHouseCover !== "/house-cover-default.svg" ? selectedHouseCover : null;
    const internalList = galleryPhotos.filter(p => p && p !== validCover);
    if (validCover) {
      return [...internalList, validCover];
    }
    return internalList.length > 0 ? internalList : (selectedHouseCover ? [selectedHouseCover] : []);
  }, [selectedHouse, selectedHouseCover, galleryPhotos]);

  const getHouseGallery = useCallback((houseId, defaultImg) => {
    try {
      const raw = localStorage.getItem(`construction_gallery_${houseId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return defaultImg ? [defaultImg] : [];
  }, []);

  const saveHouseGallery = (houseId, images) => {
    try {
      localStorage.setItem(`construction_gallery_${houseId}`, JSON.stringify(images));
    } catch {}
    setGalleryPhotos(images);
  };

  useEffect(() => {
    if (selectedHouse) {
      setGalleryPhotos(getHouseGallery(selectedHouse.id, selectedHouse.image_url));
    } else {
      setGalleryPhotos([]);
    }
  }, [selectedHouse, getHouseGallery]);

  const handleUploadCover = async (houseId, file) => {
    if (!file) return;
    try {
      const photoData = await readPhoto(file);
      try {
        localStorage.setItem(`construction_cover_${houseId}`, photoData);
      } catch {}
      setHouses(prev => prev.map(h => h.id === houseId ? { ...h, cover_image: photoData } : h));
      setGalleryVersion(v => v + 1);
      sbFetch(`/construction_houses?id=eq.${houseId}`, {
        method: "PATCH",
        body: JSON.stringify({ cover_image: photoData })
      }).catch(() => {});
    } catch (err) {
      alert(t("Could not process cover photo."));
    }
  };

  const handleAddGalleryPhotos = async (files) => {
    if (!files || !files.length || !selectedHouse) return;
    setPhotoUploading(true);
    try {
      const newPhotos = [];
      for (let i = 0; i < files.length; i++) {
        const photoData = await readPhoto(files[i]);
        newPhotos.push(photoData);
      }
      const updated = [...galleryPhotos, ...newPhotos];
      saveHouseGallery(selectedHouse.id, updated);
    } catch (err) {
      setError("Could not process project photos.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeleteGalleryPhoto = (indexToDelete, isCover) => {
    if (!selectedHouse) return;
    if (isCover) {
      try { localStorage.removeItem(`construction_cover_${selectedHouse.id}`); } catch {}
      setHouses(prev => prev.map(h => h.id === selectedHouse.id ? { ...h, cover_image: null } : h));
      setSelectedHouse(prev => prev ? { ...prev, cover_image: null } : prev);
      setGalleryVersion(v => v + 1);
      return;
    }
    const targetUrl = displayPhotos[indexToDelete];
    const updated = galleryPhotos.filter(p => p !== targetUrl);
    saveHouseGallery(selectedHouse.id, updated);
  };

  const loadHouses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const houseData = await sbFetch("/construction_houses?select=*&order=created_at.asc");
      setHouses(houseData);

      const checklist = await sbFetch("/construction_checklist?select=*");
      const map = {};
      houseData.forEach(h => { map[h.id] = { building_block: true }; });
      checklist.forEach(row => {
        if (!map[row.house_id]) map[row.house_id] = { building_block: true };
        map[row.house_id][row.item_id] = row.checked;
      });
      setCheckedByHouse(map);
    } catch (e) {
      setError("Could not load construction data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadHouses(); }, [loadHouses]);

  useEffect(() => {
    const parts = currentPath.split("/").filter(Boolean);
    const houseId = parts[0] === "balance" && parts[1] === "construction" && parts[2]
      ? decodeURIComponent(parts[2])
      : null;

    if (!houseId) {
      setSelectedHouse(null);
      return;
    }

    const routedHouse = houses.find(house => String(house.id) === houseId);
    if (routedHouse) setSelectedHouse(routedHouse);
  }, [currentPath, houses]);

  useEffect(() => {
    if (!selectedHouse) {
      setMoneySpentInput("");
      return;
    }
    setMoneySpentInput(selectedHouse.money_spent ? formatWithCommas(String(selectedHouse.money_spent)) : "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHouse?.id]);

  const toggleItem = async (houseId, itemId) => {
    const current = checkedByHouse[houseId]?.[itemId] ?? false;
    const next = !current;
    setCheckedByHouse(prev => ({
      ...prev,
      [houseId]: { ...prev[houseId], [itemId]: next }
    }));
    try {
      await sbFetch(
        "/construction_checklist?on_conflict=house_id,item_id",
        {
          method: "POST",
          body: JSON.stringify({
            house_id: houseId,
            item_id: itemId,
            checked: next,
            updated_at: new Date().toISOString()
          }),
          headers: { ...sbHeaders, Prefer: "resolution=merge-duplicates,return=representation" }
        }
      );
    } catch (e) {
      setCheckedByHouse(prev => ({
        ...prev,
        [houseId]: { ...prev[houseId], [itemId]: current }
      }));
    }
  };

  const addHouse = async () => {
    const name = nameInput.trim() || `House ${houses.length + 1}`;
    setSaving(true);
    try {
      const result = await sbFetch("/construction_houses", {
        method: "POST",
        body: JSON.stringify({ name })
      });
      const newHouse = Array.isArray(result) ? result[0] : result;
      setHouses(prev => [...prev, newHouse]);
      setCheckedByHouse(prev => ({ ...prev, [newHouse.id]: { building_block: true } }));
      setNameInput("");
      setModal(null);
    } catch (e) {
      setError("Could not add house.");
    } finally {
      setSaving(false);
    }
  };

  const renameHouse = async () => {
    const name = nameInput.trim();
    if (!name) return;
    setSaving(true);
    try {
      await sbFetch(`/construction_houses?id=eq.${modal.house.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name })
      });
      setHouses(prev => prev.map(h => h.id === modal.house.id ? { ...h, name } : h));
      if (selectedHouse?.id === modal.house.id) {
        setSelectedHouse(prev => ({ ...prev, name }));
      }
      setModal(null);
      setNameInput("");
    } catch (e) {
      setError("Could not rename house.");
    } finally {
      setSaving(false);
    }
  };

  const updateMoneySpent = async (houseId, rawValue) => {
    const cleaned = rawValue.toString().replace(/[^\d.-]/g, "");
    const value = parseFloat(cleaned);
    const next = Number.isFinite(value) ? value : 0;
    const current = houses.find(h => h.id === houseId)?.money_spent ?? 0;

    if (next === Number(current)) return;

    setMoneySpentSaving(true);
    setHouses(prev => prev.map(h => h.id === houseId ? { ...h, money_spent: next } : h));

    try {
      await sbFetch(`/construction_houses?id=eq.${houseId}`, {
        method: "PATCH",
        body: JSON.stringify({ money_spent: next })
      });
    } catch (e) {
      setHouses(prev => prev.map(h => h.id === houseId ? { ...h, money_spent: current } : h));
      setError("Could not update money spent.");
    } finally {
      setMoneySpentSaving(false);
    }
  };

  // eslint-disable-next-line no-unused-vars
  const uploadHousePhoto = async (houseId, file) => {
    if (!file) return;

    setPhotoUploading(true);
    setError(null);

    const extension = (file.type.split("/")[1] || "jpg").toLowerCase();
    const path = `${houseId}.${extension}`;

    try {
      const uploadRes = await fetch(
        `${SUPABASE_URL}/storage/v1/object/construction-photos/${path}`,
        {
          method: "POST",
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            "Content-Type": file.type || "image/jpeg",
            "x-upsert": "true"
          },
          body: file
        }
      );

      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new Error(errText || "Upload failed");
      }

      const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/construction-photos/${path}?t=${Date.now()}`;

      await sbFetch(`/construction_houses?id=eq.${houseId}`, {
        method: "PATCH",
        body: JSON.stringify({ image_url: publicUrl })
      });

      setHouses(prev => prev.map(h => h.id === houseId ? { ...h, image_url: publicUrl } : h));
    } catch (e) {
      setError("Could not upload photo.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeleteHouse = (house) => {
    setDeleteTarget(house);
  };

  const confirmDeleteHouse = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await sbFetch(`/construction_checklist?house_id=eq.${deleteTarget.id}`, { method: "DELETE" });
      await sbFetch(`/construction_houses?id=eq.${deleteTarget.id}`, { method: "DELETE" });
      setHouses(prev => prev.filter(h => h.id !== deleteTarget.id));
      setCheckedByHouse(prev => { const n = { ...prev }; delete n[deleteTarget.id]; return n; });
      if (selectedHouse?.id === deleteTarget.id) setSelectedHouse(null);
      setDeleteTarget(null);
    } catch (e) {
      setError("Could not delete house.");
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) {
    return (
      <article className="analytics-card focus-card construction-card">
        <span>{t("Construction")}</span>
        <p style={{ marginTop: 12, color: "var(--color-text-secondary, #666)" }}>{t("Loading...")}</p>
      </article>
    );
  }

  if (error) {
    return (
      <article className="analytics-card focus-card construction-card">
        <span>{t("Construction")}</span>
        <p style={{ marginTop: 12, color: "#c73939" }}>{t(error)}</p>
        <button className="construction-action-btn" onClick={loadHouses} style={{ marginTop: 10 }}>{t("Retry")}</button>
      </article>
    );
  }

  return (
    <>
      {!selectedHouse && <article className="analytics-card focus-card construction-card">
        <span>{t("Construction")}</span>
        <h2 style={{ marginBottom: 16 }}>{t("Houses")}</h2>

        <div className="construction-houses-grid">
          {houses.map(house => {
            const checked = checkedByHouse[house.id] || { building_block: true };
            const prog = getProgress(checked);
            const coverSrc = getHouseCover(house);
            return (
              <div
                key={house.id}
                className="construction-house-card"
                onClick={() => navigate(`/balance/construction/${encodeURIComponent(house.id)}`)}
                role="button"
                tabIndex={0}
                onKeyDown={e => { if (e.key === "Enter") navigate(`/balance/construction/${encodeURIComponent(house.id)}`); }}
              >
                <div className="construction-cover-thumb-wrap">
                  <img src={coverSrc} alt={t(house.name)} className="construction-cover-thumb-img" />
                  <label
                    className="construction-cover-change-btn"
                    title={t("Change cover")}
                    onClick={e => e.stopPropagation()}
                  >
                    <FiCamera aria-hidden="true" />
                    <span>{t("Change cover")}</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={e => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) handleUploadCover(house.id, file);
                      }}
                    />
                  </label>
                </div>
                <div className="construction-card-body">
                  <div className="construction-house-name-row">
                    <span className="construction-house-name">{t(house.name)}</span>
                  </div>
                  <div className="construction-prog-bg">
                    <div className="construction-prog-fill" style={{ width: `${prog.pct}%` }} />
                  </div>
                  <div className="construction-prog-label">{t(prog.checked)}{t("/")}{t(prog.total)}{t(" · ")}{t(prog.pct)}{t("%")}</div>
                  {house.money_spent ? (
                    <div style={{ fontSize: "11px", color: "var(--color-text-secondary, #666)", marginTop: "2px" }}>
                      {t("Money spent")}: <strong>ETB {formatWithCommas(String(house.money_spent))}</strong>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
          <button
            className="construction-add-house"
            onClick={() => { setNameInput(""); setModal({ type: "add" }); }}
          >
            <FaPlus />{t("Add house")}</button>
        </div>
      </article>}

      {selectedHouse && (
        <section className="construction-detail-page">
          <div className="construction-page-topbar">
            <button
              className="construction-back-btn"
              type="button"
              onClick={() => navigate("/balance/construction")}
            >
              <FaArrowLeft />{t("Back to Houses")}</button>
            <img src="/logo.png" alt={t("Bank Logo")} />
          </div>

          {(() => {
            const checked = checkedByHouse[selectedHouse.id] || { building_block: true };
            const prog = getProgress(checked);
            return <>
            <div className="construction-detail-header">
              <div className="construction-detail-title-row">
                <span className="construction-detail-house-icon"><FaHome /></span>
                <span className="construction-detail-title">
                  <small>{t("Construction project")}</small>
                  <strong>{t(selectedHouse.name)}</strong>
                </span>
              </div>
              <div className="construction-detail-actions">
                <button
                  className="construction-detail-edit-btn"
                  type="button"
                  onClick={() => {
                    setNameInput(selectedHouse.name);
                    setModal({ type: "edit", house: selectedHouse });
                  }}
                  title={t("Edit house")}
                  aria-label={t("Edit house")}
                >
                  <FaPen />
                  <span>{t("Edit")}</span>
                </button>
              </div>
            </div>

            <div className="construction-detail-body">
              <aside className="construction-project-overview">
                  <div className="construction-gallery-section">
                    <div className="construction-gallery-heading">
                      <span>{t("Project photos")} ({displayPhotos.length})</span>
                      <small>{t("Swipe to see more")}</small>
                    </div>
                    <div className="construction-gallery-carousel">
                      {displayPhotos.map((photoUrl, idx) => {
                        const isCover = photoUrl === selectedHouseCover && idx === displayPhotos.length - 1;
                        return (
                          <div key={idx} className="construction-gallery-slide">
                            <img
                              src={photoUrl}
                              alt={`${selectedHouse.name} ${idx + 1}`}
                              className="construction-gallery-img"
                              onClick={() => setLightboxUrl(photoUrl)}
                            />
                            <div className="construction-gallery-slide-overlay">
                              <span className="construction-gallery-slide-index">
                                {idx + 1} / {displayPhotos.length}
                              </span>
                              {isCover && (
                                <span className="construction-cover-tag">{t("Cover")}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <label className="construction-gallery-add-slide">
                        <FiPlusIcon size={26} />
                        <span>{t("Add photos")}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          style={{ display: "none" }}
                          disabled={photoUploading}
                          onChange={e => {
                            const files = e.target.files;
                            e.target.value = "";
                            if (files && files.length) handleAddGalleryPhotos(files);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="construction-overall-prog">
                    <div className="construction-overall-heading">
                      <div>
                        <span className="construction-overall-title">{t("Overall progress")}</span>
                        <div className="construction-overall-label">{t(prog.checked)}{t(" of ")}{t(prog.total)}{t(" tasks completed")}</div>
                      </div>
                      <strong className="construction-overall-pct">{t(prog.pct)}{t("%")}</strong>
                    </div>
                    <div className="construction-overall-bg">
                      <div className="construction-overall-fill" style={{ width: `${prog.pct}%` }} />
                    </div>
                  </div>

                  <div className="construction-money-spent">
                    <span className="construction-money-spent-label">{t("Money spent")}</span>
                    <div className="construction-money-spent-row">
                      <span className="construction-money-spent-currency">{t("ETB")}</span>
                      <input
                        className="construction-money-spent-input"
                        type="text"
                        inputMode="decimal"
                        placeholder={t("0")}
                        value={moneySpentInput}
                        onChange={e => setMoneySpentInput(formatWithCommas(e.target.value))}
                        onBlur={() => {
                          updateMoneySpent(selectedHouse.id, moneySpentInput);
                          setMoneySpentInput(current => current.replace(/\.$/, ""));
                        }}
                        onKeyDown={e => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        disabled={moneySpentSaving}
                      />
                    </div>
                  </div>
              </aside>

              <main className="construction-checklist-content">
                <div className="construction-checklist-heading">
                  <div>
                    <span className="construction-checklist-title">{t("Project checklist")}</span>
                    <p className="construction-checklist-subtitle">
                      {t(prog.checked)}{t(" of ")}{t(prog.total)}{t(" tasks completed")}
                    </p>
                  </div>
                  <strong className="construction-checklist-remaining-badge">
                    {t(prog.total - prog.checked)}{t(" remaining")}
                  </strong>
                </div>

                <div className="construction-sections-container">
                  {CONSTRUCTION_SECTIONS.map(section => {
                    const sectionTotal = section.items.length;
                    const sectionChecked = section.items.filter(item => !!checked[item.id]).length;
                    const isSectionComplete = sectionChecked === sectionTotal;

                    return (
                      <div key={section.label} className="construction-section-card">
                        <div className="construction-section-header">
                          <span className="construction-section-name">{t(section.label)}</span>
                          <span className={`construction-section-badge ${isSectionComplete ? "complete" : ""}`}>
                            {isSectionComplete ? (
                              <><FaCheck size={10} /> {t("Completed")}</>
                            ) : (
                              `${sectionChecked}/${sectionTotal}`
                            )}
                          </span>
                        </div>
                        <div className="construction-section-items">
                          {section.items.map(item => {
                            const isChecked = !!checked[item.id];
                            const isLocked = !!item.locked;
                            const ItemIcon = item.icon || FaTools;
                            return (
                              <button key={item.id}
                                type="button"
                                className={`construction-item-row${isChecked ? " checked" : ""}${isLocked ? " locked" : ""}`}
                                onClick={() => !isLocked && toggleItem(selectedHouse.id, item.id)}
                                disabled={isLocked}
                              >
                                <div className="construction-item-left">
                                  <span className={`construction-item-icon${isChecked ? " checked" : ""}`}>
                                    <ItemIcon />
                                  </span>
                                  <div className="construction-item-text">
                                    <span className="construction-item-label">{t(item.label)}</span>
                                    {isLocked && <span className="construction-item-locked-badge">{t("Required base")}</span>}
                                  </div>
                                </div>
                                <div className={`construction-checkbox${isChecked ? " checked" : ""}${isLocked ? " locked" : ""}`}>
                                  {isChecked ? <FaCheck /> : isLocked ? <FaLock /> : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </main>
            </div>
            </>;
          })()}
        </section>
      )}

      {modal && modal.type === "edit" && (
        <div className="construction-overlay" onClick={() => setModal(null)}>
          <div className="construction-edit-modal-box" onClick={e => e.stopPropagation()}>
            <div className="construction-edit-modal-header">
              <div className="construction-edit-modal-title-group">
                <h3>{t("Edit house")}</h3>
                <p>{t("Update project name, manage photos, or remove house")}</p>
              </div>
              <button
                type="button"
                className="construction-edit-modal-close"
                onClick={() => setModal(null)}
                aria-label={t("Close")}
              >
                <FaTimes />
              </button>
            </div>

            <div className="construction-edit-modal-body">
              <div className="construction-edit-field">
                <label className="construction-edit-field-label">{t("Project Name")}</label>
                <input
                  className="construction-edit-input"
                  placeholder={t("House name...")}
                  value={nameInput}
                  maxLength={40}
                  onChange={e => setNameInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") renameHouse();
                    if (e.key === "Escape") setModal(null);
                  }}
                  autoFocus
                />
              </div>

              <div className="construction-edit-photos-section">
                <div className="construction-edit-photos-header">
                  <div>
                    <span className="construction-edit-photos-title">{t("Project photos")}</span>
                    <span className="construction-edit-photos-count">({displayPhotos.length})</span>
                  </div>
                  <label className="construction-edit-upload-btn">
                    <FiPlusIcon size={14} />
                    <span>{t("Add photo")}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      style={{ display: "none" }}
                      disabled={photoUploading}
                      onChange={e => {
                        const files = e.target.files;
                        e.target.value = "";
                        if (files && files.length) handleAddGalleryPhotos(files);
                      }}
                    />
                  </label>
                </div>

                {displayPhotos.length === 0 ? (
                  <div className="construction-edit-no-photos">
                    <FiCamera size={24} />
                    <span>{t("No photos yet")}</span>
                  </div>
                ) : (
                  <div className="construction-edit-photos-list">
                    {displayPhotos.map((photoUrl, idx) => {
                      const isCover = photoUrl === selectedHouseCover && idx === displayPhotos.length - 1;
                      return (
                        <div key={idx} className="construction-edit-photo-item">
                          <img
                            src={photoUrl}
                            alt={`${selectedHouse.name} ${idx + 1}`}
                            className="construction-edit-photo-thumb"
                            onClick={() => setLightboxUrl(photoUrl)}
                          />
                          <div className="construction-edit-photo-details">
                            <span className="construction-edit-photo-idx">
                              {t("Photo")} {idx + 1}
                            </span>
                            {isCover && (
                              <span className="construction-cover-tag-sm">{t("Cover")}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="construction-edit-photo-delete-btn"
                            onClick={() => handleDeleteGalleryPhoto(idx, isCover)}
                            title={t("Delete")}
                            aria-label={t("Delete")}
                          >
                            <FiTrash2 size={15} />
                            <span>{t("Delete")}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="construction-edit-danger-zone">
                <div className="construction-edit-danger-text">
                  <strong>{t("Delete entire project")}</strong>
                  <small>{t("This will remove this house and its checklist from the database.")}</small>
                </div>
                <button
                  type="button"
                  className="construction-edit-delete-house-btn"
                  onClick={() => {
                    const target = modal.house || selectedHouse;
                    setModal(null);
                    handleDeleteHouse(target);
                  }}
                >
                  <FaTrashAlt />
                  <span>{t("Delete house")}</span>
                </button>
              </div>
            </div>

            <div className="construction-edit-modal-footer">
              <button
                type="button"
                className="construction-mini-cancel"
                onClick={() => setModal(null)}
                disabled={saving}
              >
                {t("Cancel")}
              </button>
              <button
                type="button"
                className="construction-mini-confirm"
                onClick={renameHouse}
                disabled={saving}
              >
                {t(saving ? "..." : "Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {modal && modal.type === "add" && (
        <div className="construction-overlay" onClick={() => setModal(null)}>
          <div className="construction-mini-modal" onClick={e => e.stopPropagation()}>
            <div className="construction-mini-title">
              {t("Add house")}
            </div>
            <input
              className="construction-mini-input"
              placeholder={t("House name...")}
              value={nameInput}
              maxLength={40}
              onChange={e => setNameInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") addHouse();
                if (e.key === "Escape") setModal(null);
              }}
              autoFocus
            />
            <div className="construction-mini-actions">
              <button className="construction-mini-cancel" onClick={() => setModal(null)} disabled={saving}>{t("Cancel")}</button>
              <button
                className="construction-mini-confirm"
                onClick={addHouse}
                disabled={saving}
              >
                {t(saving ? "..." : "Add")}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <h2>{t("Delete House?")}</h2>
            <p>{t("This will remove")}{t(deleteTarget.name || "this house")}{t("and its checklist from the database.")}</p>
            <div className="confirm-actions">
              <button
                className="close-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteLoading}
              >{t("Close")}</button>
              <button
                className="delete-confirm-btn"
                onClick={confirmDeleteHouse}
                disabled={deleteLoading}
              >
                {t(deleteLoading ? "Deleting..." : "Yes, Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {photoPromptOpen && (
        <div className="confirm-overlay" onClick={() => setPhotoPromptOpen(false)}>
          <div className="confirm-box" onClick={e => e.stopPropagation()}>
            <h2>{t("Add Photo")}</h2>
            <p>{t("Take a new picture or choose one from your gallery.")}</p>
            <div className="confirm-actions">
              <button
                className="close-btn"
                onClick={() => setPhotoPromptOpen(false)}
              >{t("Cancel")}</button>
              <button
                className="construction-photo-source-btn"
                onClick={() => {
                  setPhotoPromptOpen(false);
                  galleryInputRef.current?.click();
                }}
              >{t("Gallery")}</button>
              <button
                className="construction-photo-source-btn"
                onClick={() => {
                  setPhotoPromptOpen(false);
                  cameraInputRef.current?.click();
                }}
              >{t("Camera")}</button>
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div className="construction-lightbox" onClick={() => setLightboxUrl(null)}>
          <img
            src={lightboxUrl}
            alt={t("Full size")}
            className="construction-lightbox-img"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}

      {visualizingHouse && (
        <Construction3D
          house={visualizingHouse}
          onClose={() => setVisualizingHouse(null)}
        />
      )}
    </>
  );
}

function AccountActivity({ label, value, detail, timestamp, live }) {
  return (
    <div className="account-activity-row" aria-live={live ? "polite" : undefined}>
      <span>{label}</span>
      <strong>{value}</strong>
      <time dateTime={timestamp}>{detail}</time>
    </div>
  );
}

function Balance({
  balance,
  boaSmsState,
  boaSmsSummary = [],
  boaSmsLoading = false,
  onRefreshBoaSmsState,
  transactions = [],
  currentPath,
  navigate,
  parkingPayments = [],
  suqePayments = [],
  fetchDbPayments,
  people = [],
  fetchPeople,
  openParkingModal,
  ledgerTransactions = [],
  personOptions = [],
  onSmsTransactionAdded,
  owner = "dawit",
  isEnku = false,
  cards = isEnku ? enkuCards : dawitCards
}) {
  const { t, language } = useLanguage();
  const enkuResult = useEnkuBalances(isEnku, owner);
  const { balances: enkuBalances, unavailable: enkuUnavailable } = enkuResult;
  const [activePanel, setActivePanel] = useState("summary");
  const [smsCheckRequest, setSmsCheckRequest] = useState(0);

  useEffect(() => {
    if (!currentPath) return;
    if (currentPath.startsWith("/balance/people")) {
      setActivePanel("people");
    } else {
      const parts = currentPath.split("/").filter(Boolean);
      if (parts[0] === "balance" && parts[1]) {
        setActivePanel(parts[1]);
      } else if (parts[0] === "balance") {
        setActivePanel("summary");
      }
    }
  }, [currentPath]);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const currentCard = cards[activeCardIndex] || cards[0];
  const isDashen = !isEnku && currentCard?.id === "dashen";
  const dashen = boaSmsState?.dashen;
  const latestDashen = dashen?.events?.[0];
  const isTelebirr = currentCard?.id === "telebirr";
  const enkuSnapshot = enkuBalances[currentCard?.bank];

  useEffect(() => {
    if (isDashen && activePanel !== "summary") {
      navigate("/balance/summary", { replace: true });
    } else if (isTelebirr && activePanel !== "summary" && activePanel !== "overview") {
      navigate("/balance", { replace: true });
    }
  }, [isDashen, isTelebirr, activePanel, navigate]);


  const [copiedAccount, setCopiedAccount] = useState(false);
  const handleCopyAccountNumber = (num) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(num);
    } else {
      const ta = document.createElement("textarea");
      ta.value = num;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedAccount(true);
    window.setTimeout(() => setCopiedAccount(false), 2000);
  };

  const getVisibilityDayKey = () => new Date().toISOString().slice(0, 10);
  const [showBalance, setShowBalance] = useState(isEnku);
  const { profile } = useProfile();
  const profileApollo = profileAccess(profile, "apollo_access");
  const profileInterest = profileAccess(profile, "interest_access");
  const [interestVisible, setShowInterest] = useState(profileInterest);
  const [guestInterestUnlocked, setInterestUnlocked] = useState(
    () => localStorage.getItem("interest_visibility_day") === getVisibilityDayKey()
  );
  const [visibilityPromptOpen, setVisibilityPromptOpen] = useState(false);
  const [visibilityPassword, setVisibilityPassword] = useState("");
  const [visibilityError, setVisibilityError] = useState(false);
  const [apolloPromptOpen, setApolloPromptOpen] = useState(false);
  const apolloOverlayRef = useApolloViewport(apolloPromptOpen);
  const [apolloPassword, setApolloPassword] = useState("");
  const [apolloError, setApolloError] = useState(false);
  const cardRailRef = useRef(null);
  const apolloPromptTimerRef = useRef(null);
  const cardRailScrollTimeout = useRef(null);
  const [guestApolloUnlocked, setApolloUnlocked] = useState(
    () => localStorage.getItem("apollo_visibility_day") === getVisibilityDayKey()
  );
  const apolloUnlocked = profileApollo || guestApolloUnlocked;
  const interestUnlocked = profileInterest || guestInterestUnlocked;
  const showInterest = interestVisible && interestUnlocked;

  useEffect(() => {
    if (!profileApollo) return;
    window.clearTimeout(apolloPromptTimerRef.current);
    setApolloPromptOpen(false); setApolloPassword(""); setApolloError(false);
  }, [profileApollo]);
  useEffect(() => {
    if (!profileInterest) return;
    setShowInterest(true);
    setVisibilityPromptOpen(false); setVisibilityPassword(""); setVisibilityError(false);
  }, [profileInterest]);
  useEffect(() => {
    const signedOut = () => {
      window.clearTimeout(apolloPromptTimerRef.current);
      setApolloUnlocked(false); setInterestUnlocked(false); setShowInterest(false);
      setApolloPromptOpen(false); setVisibilityPromptOpen(false);
      setApolloPassword(""); setVisibilityPassword("");
    };
    window.addEventListener(PROFILE_SIGNED_OUT, signedOut);
    return () => window.removeEventListener(PROFILE_SIGNED_OUT, signedOut);
  }, []);

  useEffect(() => {
    if (isDashen) onRefreshBoaSmsState?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDashen]);

  useEffect(() => () => { window.clearTimeout(apolloPromptTimerRef.current); window.clearTimeout(cardRailScrollTimeout.current); }, []);

  const analytics = useMemo(() => {
    const enriched = transactions.map((tx) => ({
      ...tx,
      parsedAmount: parseAmount(tx.amount),
      parsedDate: parseTxDate(tx.date) || parseTxDate(tx.created_at),
      group: getGroup(tx)
    }));

    const withdrawals = enriched.filter((tx) => tx.is_withdraw !== false);
    const deposits = enriched.filter((tx) => tx.is_withdraw === false);
    const byNewest = (a, b) => (b.parsedDate?.getTime() || 0) - (a.parsedDate?.getTime() || 0);

    const totalWithdraw = withdrawals.reduce((sum, tx) => sum + tx.parsedAmount, 0);
    const totalDeposit = deposits.reduce((sum, tx) => sum + tx.parsedAmount, 0);
    const lastWithdraw = [...withdrawals].sort(byNewest)[0];
    const lastDeposit = [...deposits].sort(byNewest)[0];

    const groupTotals = ANALYTICS_CONFIG.personGroups.map((group) => {
      const matches = withdrawals.filter((tx) => tx.group?.key === group.key);
      const amount = matches.reduce((sum, tx) => sum + tx.parsedAmount, 0);
      return { ...group, amount, count: matches.length, share: totalWithdraw ? (amount / totalWithdraw) * 100 : 0 };
    });

    const monthMap = new Map();
    enriched.forEach((tx) => {
      const key = monthKey(tx.parsedDate);
      if (!monthMap.has(key)) {
        monthMap.set(key, { key, month: monthLabel(key), Withdraw: 0, Deposit: 0, Net: 0, count: 0, people: new Set() });
      }
      const month = monthMap.get(key);
      const isDeposit = tx.is_withdraw === false;
      if (isDeposit) { month.Deposit += tx.parsedAmount; month.Net += tx.parsedAmount; }
      else { month.Withdraw += tx.parsedAmount; month.Net -= tx.parsedAmount; }
      month.count += 1;
      month.people.add(getPerson(tx));
    });

    const monthlyTrend = [...monthMap.values()]
      .sort((a, b) => b.key.localeCompare(a.key))
      .map((month) => ({ ...month, peopleCount: month.people.size, people: undefined }));

    const cumulativeTrend = withdrawals
      .filter((tx) => tx.parsedDate)
      .sort((a, b) => a.parsedDate - b.parsedDate)
      .reduce((rows, tx, index) => {
        const previous = rows[rows.length - 1]?.Spend || 0;
        const shouldKeep = index % 2 === 0 || index === withdrawals.length - 1;
        if (shouldKeep) {
          rows.push({
            date: tx.parsedDate.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
            Spend: previous + tx.parsedAmount
          });
        } else if (rows.length) {
          rows[rows.length - 1].Spend += tx.parsedAmount;
        }
        return rows;
      }, []);

    const netMovement = enriched.reduce((sum, tx) => tx.is_withdraw === false ? sum + tx.parsedAmount : sum - tx.parsedAmount, 0);
    const openingBalance = balance - netMovement;
    const sortedLedger = [...enriched].filter((tx) => tx.parsedDate).sort((a, b) => a.parsedDate - b.parsedDate);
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
    const dailyInterestRate = ANALYTICS_CONFIG.annualInterestRate / 365;
    const grossMonthEstimate = monthMinimumBalance * dailyInterestRate * monthDays;
    const netMonthEstimate = grossMonthEstimate * (1 - ANALYTICS_CONFIG.interestTaxRate);
    const remainingEstimate = monthMinimumBalance * dailyInterestRate * Math.max(remainingDays, 0) * (1 - ANALYTICS_CONFIG.interestTaxRate);

    return {
      totalWithdraw, totalDeposit, lastWithdraw, lastDeposit, groupTotals, monthlyTrend, cumulativeTrend,
      interest: {
        monthLabel: fullMonthLabel(monthKey(monthStart)),
        annualRate: ANALYTICS_CONFIG.annualInterestRate,
        taxRate: ANALYTICS_CONFIG.interestTaxRate,
        monthOpeningBalance, minimumBalance: monthMinimumBalance,
        elapsedDays, remainingDays, monthDays,
        grossMonthEstimate, netMonthEstimate, remainingEstimate
      }
    };
  }, [balance, transactions]);
  const effectivePanelOptions = useMemo(() => {
    if (isEnku || isTelebirr) {
      return [];
    }
    if (isDashen) return [{ key: "summary", label: "Summary" }];
    return [
      { key: "summary", label: "Summary" },
      { key: "people", label: "People" },
      { key: "interest", label: "Interest" }
    ];
  }, [isDashen, isEnku, isTelebirr]);
  const smsRecentRows = useMemo(() => {
    const rows = (dashen?.events || []).map((event, index) => ({
      key: `${event.sms_received_at || "sms"}-${index}`,
      label: event.transaction_type === "deposit" ? "Deposit" : "Withdraw",
      date: formatSmsDate(event.sms_received_at),
      amount: parseAmount(event.amount),
      balanceAfter: parseAmount(event.balance_after)
    }));

    return rows.map((event, index) => {
      const previous = rows[index + 1];
      const chartRows = rows
        .slice(Math.max(0, index - 2), Math.min(rows.length, index + 3))
        .reverse();
      const chartValues = chartRows.map((row) => row.balanceAfter);
      const chartMin = Math.min(...chartValues);
      const chartMax = Math.max(...chartValues);
      const chartRange = chartMax - chartMin;
      const chartPoints = chartRows.map((row, pointIndex) => ({
        x: chartRows.length === 1 ? 34 : 4 + (pointIndex * 60) / (chartRows.length - 1),
        y: chartRange === 0 ? 16 : 27 - ((row.balanceAfter - chartMin) / chartRange) * 22,
        key: row.key
      }));
      const linePoints = chartPoints.length === 1
        ? `4,${chartPoints[0].y} 64,${chartPoints[0].y}`
        : chartPoints.map(({ x, y }) => `${x},${y}`).join(" ");
      const currentPoint = chartPoints.find((point) => point.key === event.key) || chartPoints[chartPoints.length - 1];
      const balanceChange = previous ? event.balanceAfter - previous.balanceAfter : 0;
      const trendClass = !previous || balanceChange === 0
        ? "neutral"
        : balanceChange > 0 ? "decrease" : "increase";
      const trendIcon = !previous || balanceChange === 0 ? "•" : balanceChange > 0 ? "↑" : "↓";
      const displayVal = previous ? money(Math.abs(balanceChange)) : "new";
      const trendDescription = !previous
        ? "First available Dashen balance point"
        : `Dashen balance ${balanceChange >= 0 ? "increased" : "decreased"} by ${money(Math.abs(balanceChange))}`;

      return {
        ...event,
        linePoints,
        areaPoints: `4,29 ${linePoints} 64,29`,
        currentPoint,
        trendClass,
        trendIcon,
        displayVal,
        trendDescription
      };
    });
  }, [dashen?.events]);
  const receiptSummaryRows = useMemo(() => {
    const rawRows = analytics.monthlyTrend.map((month) => ({
      ...month,
      monthLabel: fullMonthLabel(month.key),
      meta: `${month.peopleCount} people`
    }));

    return rawRows.map((m, idx) => {
      const prevMonth = rawRows[idx + 1];
      const chartWindowStart = Math.max(0, idx - 2);
      const chartWindowEnd = Math.min(rawRows.length, idx + 3);
      const chartRows = rawRows.slice(chartWindowStart, chartWindowEnd).reverse();
      const chartValues = chartRows.map((row) => row.Withdraw);
      const chartMin = Math.min(...chartValues);
      const chartMax = Math.max(...chartValues);
      const chartRange = chartMax - chartMin;
      const chartPoints = chartRows.map((row, pointIndex) => {
        const x = chartRows.length === 1 ? 34 : 4 + (pointIndex * 60) / (chartRows.length - 1);
        const y = chartRange === 0 ? 16 : 27 - ((row.Withdraw - chartMin) / chartRange) * 22;
        return { x, y, key: row.key, isCurrent: row.key === m.key };
      });
      const linePoints = chartPoints.length === 1
        ? `4,${chartPoints[0].y} 64,${chartPoints[0].y}`
        : chartPoints.map(({ x, y }) => `${x},${y}`).join(" ");
      const areaPoints = `4,29 ${linePoints} 64,29`;
      const currentPoint = chartPoints.find((point) => point.isCurrent) || chartPoints[chartPoints.length - 1];
      let trendClass = "neutral";
      let trendIcon = "";
      let displayVal = "—";
      let trendDescription = "No earlier month available for comparison";

      if (prevMonth) {
        const currentSpent = m.Withdraw;
        const prevSpent = prevMonth.Withdraw;

        if (prevSpent > 0) {
          const diff = currentSpent - prevSpent;
          const pct = Math.abs((diff / prevSpent) * 100).toFixed(0);

          if (diff < 0) {
            trendClass = "decrease";
            trendIcon = "↓";
            displayVal = `${pct}%`;
            trendDescription = `Spending decreased ${pct}% compared with ${prevMonth.monthLabel}`;
          } else if (diff > 0) {
            trendClass = "increase";
            trendIcon = "↑";
            displayVal = `${pct}%`;
            trendDescription = `Spending increased ${pct}% compared with ${prevMonth.monthLabel}`;
          } else {
            trendClass = "neutral";
            trendIcon = "•";
            displayVal = "0%";
            trendDescription = `Spending was unchanged from ${prevMonth.monthLabel}`;
          }
        } else if (currentSpent > 0) {
          trendClass = "increase";
          trendIcon = "↑";
          displayVal = "new";
          trendDescription = `Spending started after no withdrawals in ${prevMonth.monthLabel}`;
        } else {
          trendIcon = "•";
          displayVal = "0%";
          trendDescription = `Spending was unchanged from ${prevMonth.monthLabel}`;
        }
      } else {
        trendClass = "neutral";
        displayVal = "new";
      }

      return {
        ...m,
        trendClass,
        trendIcon,
        displayVal,
        trendDescription,
        linePoints,
        areaPoints,
        currentPoint,
        chartMonthCount: chartRows.length
      };
    });
  }, [analytics.monthlyTrend]);
  const hiddenCardMoney = "*****";
  const hiddenSkeleton = <span className="money-skeleton" aria-label={t("Hidden value")}></span>;
  const isSmsNumberLoading = isDashen && boaSmsLoading && !dashen;
  const apolloLocked = isDashen && !apolloUnlocked;
  const displayedBalance = isEnku
    ? enkuSnapshot ? formatEnkuAmount(enkuSnapshot, language) : t("No balance yet")
    : isTelebirr
    ? "300.00"
    : isDashen
    ? dashen?.current_balance == null ? t("No balance yet") : formatBankMoney(dashen.current_balance)
    : money(balance);
  const observedAt = enkuSnapshot?.observed_at;
  const observation = observedAt && new Date(observedAt);
  const locale = language === "am" ? "am-ET" : "en-ET";
  const observationTime = observation && new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(observation);
  const observationDate = observation && new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(observation);
  const observationDetail = observationDate || t(enkuSnapshot ? "Observation date unknown" : "No observation yet");

  const requestVisibility = () => { setShowBalance(current => !current); };

  const requestApolloUnlock = () => {
    if (apolloUnlocked) return;
    setApolloPromptOpen(true);
  };

  const handleCardRailScroll = () => {
    const rail = cardRailRef.current;
    if (!rail || !rail.children.length) return;

    const railCenter = rail.scrollLeft + rail.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;

    for (let i = 0; i < rail.children.length; i++) {
      const child = rail.children[i];
      const childCenter = child.offsetLeft + child.clientWidth / 2;
      const dist = Math.abs(railCenter - childCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    const idx = Math.min(cards.length - 1, Math.max(0, closestIdx));

    if (idx !== activeCardIndex) {
      setActiveCardIndex(idx);
      const nextCard = cards[idx];
      const nextIsDashen = !isEnku && nextCard?.id === "dashen";
      window.clearTimeout(apolloPromptTimerRef.current);
      if (nextIsDashen && !apolloUnlocked) {
        apolloPromptTimerRef.current = window.setTimeout(() => setApolloPromptOpen(true), 320);
      }
    }
  };

  const unlockApollo = () => {
    if (apolloPassword === VISIBILITY_PASSWORD) {
      localStorage.setItem("apollo_visibility_day", getVisibilityDayKey());
      setApolloUnlocked(true);
      setApolloPromptOpen(false);
      setApolloPassword("");
      setApolloError(false);
      return;
    }
    setApolloError(true);
  };

  const requestInterestVisibility = () => {
    if (!interestUnlocked) {
      setVisibilityPromptOpen(true);
      return;
    }
    setShowInterest((current) => !current);
  };

  const unlockVisibility = () => {
    if (visibilityPassword === VISIBILITY_PASSWORD) {
      localStorage.setItem("interest_visibility_day", getVisibilityDayKey());
      setInterestUnlocked(true);
      setShowInterest(true);
      setVisibilityPromptOpen(false);
      setVisibilityPassword("");
      setVisibilityError(false);
      return;
    }
    setVisibilityError(true);
  };

  const isConstructionDetailPage = currentPath.startsWith("/balance/construction/") &&
    currentPath.split("/").filter(Boolean).length > 2;

  if (isConstructionDetailPage) {
    return (
      <div className="construction-route-page">
        <ConstructionPanel currentPath={currentPath} navigate={navigate} />
      </div>
    );
  }

  return (
    <div className={`balance-page balance-dashboard ${isDashen ? "theme-dashen" : isTelebirr ? "theme-telebirr" : "theme-primary"}`}
      data-enku-theme={isEnku || isDashen ? currentCard?.bank : undefined}>
      <ApolloTransactionPrompt
        requestId={smsCheckRequest}
        enabled={!isEnku && currentCard?.id === "primary" && profileApollo}
        transactions={ledgerTransactions}
        personOptions={personOptions}
        onAdded={onSmsTransactionAdded}
      />

      {currentCard ? <section className="balance-hero">
        <div
          className="balance-card-rail"
          ref={cardRailRef}
          onScroll={handleCardRailScroll}
          aria-label={t("Bank accounts")}
        >
          {cards.map((card, idx) => (
            <div
              className={`balance-card-slide${idx === activeCardIndex ? " is-active" : ""}`}
              key={card.id}
              onClick={(e) => {
                if (idx !== activeCardIndex) {
                  e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                }
              }}
            >
              {isEnku ? <EnkuCardArtwork card={card} className="card" /> : (
                <img src={card.image} className="card" alt={t(card.alt)} />
              )}
            </div>
          ))}
        </div>

        <div className="balance-grid balance-account-grid">
          <section className={`balance-account-overview${isDashen ? " is-dashen" : ""}${isTelebirr ? " is-telebirr" : ""}${apolloLocked ? " is-locked" : ""}`}>
            <div className="account-overview-head">
              <div className="account-identity">
                <BankIdentityMark bank={currentCard.bank} />
                <div>
                  <span>{t(isEnku ? currentCard.title : isTelebirr ? "Telebirr account" : isDashen ? "Dashen Bank" : "Primary account")}</span>
                  <strong>{t("Balance")}</strong>
                </div>
              </div>
              <span className="account-currency">{t(isEnku ? enkuSnapshot?.currency || "ETB" : "ETB")}</span>
            </div>

            <div className="account-balance-block">
              <span className="account-balance-caption">{t("Available balance")}</span>
              <div className="account-balance-value-row">
                <h1 className={isSmsNumberLoading || apolloLocked ? "money-updating" : isEnku && !enkuSnapshot ? "enku-empty-balance" : ""}>
                  {t(apolloLocked ? hiddenCardMoney : isSmsNumberLoading ? "..." : showBalance || (isEnku && !enkuSnapshot) ? displayedBalance : hiddenCardMoney)}
                </h1>
                <button
                  className="balance-visibility-btn"
                  onClick={apolloLocked ? undefined : requestVisibility}
                  type="button"
                  aria-label={t(showBalance ? "Hide account values" : "Show account values")}
                  style={apolloLocked ? { opacity: 0, pointerEvents: "none" } : {}}
                >
                  {showBalance ? <FaEye /> : <FaEyeSlash />}
                </button>
              </div>
              {isEnku ? (
                <AccountActivity label={t(enkuSnapshot?.manual ? "Manual observation" : "Observed")}
                  value={observationTime || "—"} timestamp={observedAt} live
                  detail={enkuUnavailable
                    ? [enkuSnapshot && observationDetail, t("Balance update unavailable")].filter(Boolean).join(" · ")
                    : observationDetail} />
              ) : isDashen ? (
                <AccountActivity label={t(latestDashen ? latestDashen.transaction_type === "deposit" ? "Deposit" : "Withdrawal" : "Recent transactions")}
                  value={apolloLocked || !showBalance ? hiddenCardMoney : formatBankMoney(latestDashen?.amount)}
                  detail={latestDashen ? formatSmsDate(latestDashen.sms_received_at) : t("Waiting for bank alerts")} />
              ) : isTelebirr ? (
                <AccountActivity label={t("Account status")} value={t("Active")} detail={t("Electronic money")} />
              ) : (
                <AccountActivity label={t("Last deposit")} value={analytics.lastDeposit?.amount || "-"}
                  detail={analytics.lastDeposit?.date || "No deposit yet"} />
              )}
            </div>

            {apolloLocked && (
              <button className="account-lock-overlay" type="button" onClick={requestApolloUnlock}>
                <span className="account-lock-mark"><FaLock aria-hidden="true" /></span>
                <span className="account-lock-copy">
                  <strong>{t("Dashen is locked")}</strong>
                  <small>{t("Unlock to view your balance and latest activity.")}</small>
                  <small lang="am">{t("ቀሪ ሂሳብዎን ለማየት ይክፈቱ።")}</small>
                  <span className="account-lock-action">{t("Tap to unlock")}</span>
                </span>
              </button>
            )}
          </section>
        </div>
      </section> : <EmptyBankCards />}

      {owner === "yiss" && currentCard && enkuResult.hasLoaded &&
        <BankHistory key={currentCard.bank} owner={owner} bank={currentCard.bank} hidden={!showBalance}
          events={enkuResult.events} refresh={enkuResult.refresh} />}
      {isEnku && <EnkuOverview result={enkuResult} bank={currentCard?.bank || enkuCards[0].bank} hidden={!showBalance} onToggle={requestVisibility} />}

      {!isEnku && currentCard?.id === "primary" && profileApollo && (
        <BoaLiveBalance state={boaSmsState} events={boaSmsSummary} regularBalance={balance}
          hidden={!showBalance} loading={boaSmsLoading} refresh={onRefreshBoaSmsState}
          onCheck={() => setSmsCheckRequest(value => value + 1)} />
      )}
      {!isEnku && currentCard?.id === "primary" && (
        <div className="primary-account-external-bar">
          <div className="account-external-content">
            <span className="account-external-caption">{t("Bank Account Number")}</span>
            <strong className="account-external-number">157741349</strong>
          </div>
          <button
            type="button"
            className={`account-external-copy-btn${copiedAccount ? " is-copied" : ""}`}
            onClick={() => handleCopyAccountNumber("157741349")}
            title={t("Copy account number")}
            aria-label={t("Copy account number")}
          >
            {copiedAccount ? <FiCheck className="copy-check-icon" /> : <FiCopy />}
            <span>{t(copiedAccount ? "Copied" : "Copy")}</span>
          </button>
        </div>
      )}

      {effectivePanelOptions.length > 0 && (
        <section className="analytics-switcher" aria-label={t("Balance analytics")}>
          {effectivePanelOptions.map((option) => (
            <button
              key={option.key}
              className={activePanel === option.key ? "active" : ""}
              onClick={() => navigate(`/balance/${option.key}`)}
              type="button"
            >
              {t(option.label)}
            </button>
          ))}
        </section>
      )}

      {effectivePanelOptions.length > 0 && (
        <section className="balance-panel-stage">

        {activePanel === "summary" && (
          <article className="analytics-card focus-card summary-card">
            <span>{t(isDashen ? "Dashen Bank" : "Month Summary")}</span>
            <h2>{t(isDashen ? "Recent transactions" : "Recent months")}</h2>
            <div className="summary-list">
              {isDashen && smsRecentRows.length === 0 && (
                <div className="summary-row">
                  <div><strong>{t("No Dashen transactions yet")}</strong><small>{t("Waiting for bank alerts")}</small></div>
                  <div><small>{t("Amount")}</small><strong>{t(hiddenSkeleton)}</strong></div>
                  <div><small>{t("Balance")}</small><strong>{t(hiddenSkeleton)}</strong></div>
                </div>
              )}
              {isDashen ? (
                <BankHistory owner="dawit" bank="dashen" events={dashen?.events}
                  refresh={onRefreshBoaSmsState} hidden={!profileApollo || !showBalance}>
                {smsRecentRows.map((event) => {
                  const gradientId = `apollo-trend-${event.key.replace(/[^a-z0-9]/gi, "-")}`;
                  const trendLabel = apolloLocked ? "Dashen balance trend locked" : event.trendDescription;

                  return (
                    <div className={`summary-row apollo-summary-row${apolloLocked ? " is-locked" : ""}`} key={event.key}>
                      <div><strong>{t(event.label)}</strong><small>{t(event.date)}</small></div>
                      <div><small>{t("Amount")}</small><strong>{t(apolloLocked ? hiddenCardMoney : formatBankMoney(event.amount))}</strong></div>
                      <div><small>{t("Balance")}</small><strong>{t(apolloLocked ? hiddenCardMoney : formatBankMoney(event.balanceAfter))}</strong></div>
                      <span
                        className={`trend-badge trend-${event.trendClass}`}
                        title={t(trendLabel)}
                        aria-label={t(trendLabel)}
                      >
                        <svg className="trend-mini-chart" viewBox="0 0 68 32" role="img" aria-hidden="true">
                          <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                              <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
                            </linearGradient>
                          </defs>
                          <line className="trend-chart-guide" x1="3" y1="9" x2="65" y2="9" />
                          <line className="trend-chart-guide" x1="3" y1="23" x2="65" y2="23" />
                          <polygon points={event.areaPoints} fill={`url(#${gradientId})`} />
                          <polyline className="trend-chart-line" points={event.linePoints} />
                          <circle className="trend-chart-point-halo" cx={event.currentPoint.x} cy={event.currentPoint.y} r="3.6" />
                          <circle className="trend-chart-point" cx={event.currentPoint.x} cy={event.currentPoint.y} r="1.8" />
                        </svg>
                        <span className="trend-copy">
                          <small>{t("Balance path")}</small>
                          <span>
                            <span className="trend-arrow">{t(event.trendIcon)}</span>
                            <span className="trend-val">{t(apolloLocked ? "Locked" : event.displayVal)}</span>
                          </span>
                        </span>
                      </span>
                    </div>
                  );
                })}
                </BankHistory>
              ) : (
                receiptSummaryRows.map((m) => {
                  const gradientId = `trend-fill-${m.key.replace(/[^a-z0-9]/gi, "-")}`;

                  return (
                    <div className="summary-row" key={m.key}>
                      <div><strong>{t(m.monthLabel)}</strong><small>{t(m.meta)}</small></div>
                      <div><small>{t("Withdraw")}</small><strong>{t(money(m.Withdraw))}</strong></div>
                      <div><small>{t("Deposit")}</small><strong>{t(money(m.Deposit))}</strong></div>
                      <span
                        className={`trend-badge trend-${m.trendClass}`}
                        title={t(m.trendDescription)}
                        aria-label={t(m.trendDescription)}
                      >
                        <svg className="trend-mini-chart" viewBox="0 0 68 32" role="img" aria-hidden="true">
                          <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                              <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
                            </linearGradient>
                          </defs>
                          <line className="trend-chart-guide" x1="3" y1="9" x2="65" y2="9" />
                          <line className="trend-chart-guide" x1="3" y1="23" x2="65" y2="23" />
                          <polygon points={m.areaPoints} fill={`url(#${gradientId})`} />
                          <polyline className="trend-chart-line" points={m.linePoints} />
                          <circle className="trend-chart-point-halo" cx={m.currentPoint.x} cy={m.currentPoint.y} r="3.6" />
                          <circle className="trend-chart-point" cx={m.currentPoint.x} cy={m.currentPoint.y} r="1.8" />
                        </svg>
                        <span className="trend-copy">
                          <small>{t(m.chartMonthCount)}{t("-month view")}</small>
                          <span>
                            <span className="trend-arrow">{t(m.trendIcon)}</span>
                            <span className="trend-val">{t(m.displayVal)}</span>
                          </span>
                        </span>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </article>
        )}

        {activePanel === "people" && (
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
        )}

        {!isDashen && activePanel === "interest" && (
          <article className={`analytics-card focus-card interest-card${interestUnlocked ? "" : " is-locked"}`}>
            <div className="interest-card-header">
              <div className="interest-card-identity">
                <span className="interest-card-mark" aria-hidden="true"><FaBolt /></span>
                <div>
                  <span>{t("Credit interest")}</span>
                  <strong>{t("Interest estimate")}</strong>
                </div>
              </div>
              <span className="interest-month-pill">{t(analytics.interest.monthLabel)}</span>
            </div>

            <div className="interest-estimate-panel">
              <span>{t("Estimated this month")}</span>
              <div className="interest-lock-row">
                <div className="interest-estimate-value">
                  <h2 className={!showInterest ? "masked-interest-value" : ""}>{t(showInterest ? money(analytics.interest.netMonthEstimate) : hiddenCardMoney)}</h2>
                  <span>{t("ETB")}</span>
                </div>
                <button
                  className="interest-lock-btn"
                  onClick={requestInterestVisibility}
                  type="button"
                  aria-label={t(showInterest ? "Hide credit interest values" : "Show credit interest values")}
                >
                  {showInterest ? <FaEye /> : <FaEyeSlash />}
                </button>
              </div>
              <p>{t("Calculated from the lowest balance held during the month.")}</p>
            </div>

            <div className="interest-grid interest-metrics">
              <div className="interest-metric is-highlight"><small>{t("Minimum balance")}</small><strong className={!showInterest ? "masked-interest-value" : ""}>{t(showInterest ? money(analytics.interest.minimumBalance) : hiddenCardMoney)}</strong><span>{t("ETB")}</span></div>
              <div className="interest-metric is-highlight"><small>{t("Remaining estimate")}</small><strong className={!showInterest ? "masked-interest-value" : ""}>{t(showInterest ? money(analytics.interest.remainingEstimate) : hiddenCardMoney)}</strong><span>{t("ETB")}</span></div>
              <div className="interest-metric"><small>{t("Days remaining")}</small><strong>{t(analytics.interest.remainingDays)}</strong><span>{t("days")}</span></div>
              <div className="interest-metric"><small>{t("Interest period")}</small><strong>{t(analytics.interest.elapsedDays)}{t("/")}{t(analytics.interest.monthDays)}</strong><span>{t("days")}</span></div>
              <div className="interest-metric"><small>{t("Annual rate")}</small><strong>{t((analytics.interest.annualRate * 100).toFixed(1))}{t("%")}</strong><span>{t("per year")}</span></div>
              <div className="interest-metric"><small>{t("Tax deduction")}</small><strong>{t((analytics.interest.taxRate * 100).toFixed(0))}{t("%")}</strong><span>{t("from interest")}</span></div>
            </div>
            {!interestUnlocked && (
              <button className="interest-locked-overlay" type="button" onClick={requestInterestVisibility}>
                <span className="account-lock-mark"><FaLock aria-hidden="true" /></span>
                <span className="account-lock-copy">
                  <strong>{t("Credit interest is locked")}</strong>
                  <small>{t("Unlock to view your estimated earnings and calculation details.")}</small>
                  <small lang="am">{t("የወለድ ግምትና ዝርዝሩን ለማየት ይክፈቱ።")}</small>
                  <span className="account-lock-action">{t("Tap to unlock")}</span>
                </span>
              </button>
            )}
          </article>
        )}



        {activePanel === "construction" && <ConstructionPanel currentPath={currentPath} navigate={navigate} />}

      </section>
      )}

      {visibilityPromptOpen && (
        <div className="password-overlay secure-password-overlay" role="dialog" aria-modal="true" aria-labelledby="interest-unlock-title">
          <div className="password-box">
            <button className="secure-password-close" type="button" aria-label={t("Close interest unlock")} onClick={() => { setVisibilityPromptOpen(false); setVisibilityPassword(""); setVisibilityError(false); }}>
              <FaTimes aria-hidden="true" />
            </button>
            <div className="login-header">
              <img src="/logo.png" alt={t("Bank Logo")} className="login-logo" />
              <h2 id="interest-unlock-title">{t("Unlock Credit Interest")}</h2>
            </div>
            <div className="login-field">
              <label htmlFor="interest-password">{t("Password")}</label>
              <input
                id="interest-password"
                type="password"
                placeholder={t("Password")}
                value={visibilityPassword}
                onChange={(event) => { setVisibilityPassword(event.target.value); setVisibilityError(false); }}
                onKeyDown={(event) => { if (event.key === "Enter") unlockVisibility(); }}
                autoFocus
              />
            </div>
            {visibilityError && <div className="login-error-msg">{t("Incorrect password")}</div>}
            <div className="secure-password-actions">
              <button className="login-cancel-btn" type="button" onClick={() => { setVisibilityPromptOpen(false); setVisibilityPassword(""); setVisibilityError(false); }}>{t("Close")}</button>
              <button className="login-submit-btn" type="button" onClick={unlockVisibility}>{t("Unlock")}</button>
            </div>
          </div>
        </div>
      )}

      {apolloPromptOpen && (
        <div ref={apolloOverlayRef} className="password-overlay secure-password-overlay apollo-password-overlay" role="dialog" aria-modal="true" aria-labelledby="apollo-unlock-title">
          <div className="password-box apollo-password-box">
            <button className="secure-password-close" type="button" aria-label={t("Close Dashen unlock")} onClick={() => { setApolloPromptOpen(false); setApolloPassword(""); setApolloError(false); }}>
              <FaTimes aria-hidden="true" />
            </button>
            <div className="login-header apollo-login-header">
              <div className="apollo-logo-frame">
                <img src="/bank-logos/dashen.webp" alt={t("Dashen Bank")} className="apollo-unlock-logo" />
              </div>
              <h2 id="apollo-unlock-title">{t("Unlock Dashen")}</h2>
              <p>{t("Enter your password to reveal the protected account details.")}</p>
            </div>
            <div className="login-field">
              <label htmlFor="apollo-password">{t("Password")}</label>
              <input
                id="apollo-password"
                type="password"
                placeholder={t("Password")}
                value={apolloPassword}
                onChange={(event) => { setApolloPassword(event.target.value); setApolloError(false); }}
                onKeyDown={(event) => { if (event.key === "Enter") unlockApollo(); }}
                autoFocus
              />
            </div>
            {apolloError && <div className="login-error-msg">{t("Incorrect password")}</div>}
            <div className="secure-password-actions">
              <button className="login-cancel-btn" type="button" onClick={() => { setApolloPromptOpen(false); setApolloPassword(""); setApolloError(false); }}>{t("Close")}</button>
              <button className="login-submit-btn" type="button" onClick={unlockApollo}>{t("Unlock")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Balance;
