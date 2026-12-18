const { createHash } = require("node:crypto");
const express = require("express");

const BALANCE_BANK = "bank_of_abyssinia";
const SUPPORTED_BANKS = new Set([BALANCE_BANK, "dashen", "cbe", "amhara", "abay", "hibret", "tsehay", "berhan", "telebirr"]);
const SNAPSHOT_FIELDS = ["bank", "currency", "amount_minor", "observed_at", "submission_id"];
const ISO_TIMESTAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_AMOUNT_MINOR = 99_999_999_999;

function normalizeSnapshot(body, now) {
  if (!body || Object.keys(body).length !== SNAPSHOT_FIELDS.length ||
      SNAPSHOT_FIELDS.some((field) => !Object.hasOwn(body, field))) {
    return null;
  }

  const { bank, currency, amount_minor, observed_at, submission_id } = body;
  if (!SUPPORTED_BANKS.has(bank) || currency !== "ETB" ||
      !Number.isSafeInteger(amount_minor) || amount_minor < 0 || amount_minor > MAX_AMOUNT_MINOR ||
      typeof submission_id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}(?![\s\S])/.test(submission_id) ||
      typeof observed_at !== "string") {
    return null;
  }

  const match = ISO_TIMESTAMP.exec(observed_at);
  if (!match || match[0] !== observed_at) return null;
  const localTime = `${match[1]}.${(match[2] || "").padEnd(3, "0")}`;
  const calendarDate = new Date(`${localTime}Z`);
  const timestamp = Date.parse(observed_at);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString() !== `${localTime}Z` ||
      !Number.isFinite(timestamp) || timestamp < Date.UTC(2000, 0, 1) || timestamp > now + MAX_FUTURE_MS) {
    return null;
  }

  return { bank, currency, amount_minor, observed_at: new Date(timestamp).toISOString(), submission_id };
}

function createBalanceRouter(store, { now = Date.now, requireHttps = false, requestsPerMinute = 120, isDawit } = {}) {
  const router = express.Router();
  const listeners = new Set();
  const requestsByPeer = new Map();
  let minute;

  router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (requireHttps && !req.secure) return res.status(403).json({ error: "https_required" });

    const currentMinute = Math.floor(now() / 60_000);
    if (currentMinute !== minute) {
      requestsByPeer.clear();
      minute = currentMinute;
    }
    const peer = req.socket.remoteAddress;
    if (!requestsByPeer.has(peer) && requestsByPeer.size >= 4096) {
      return res.set("Retry-After", "60").status(429).json({ error: "rate_limited" });
    }
    const count = requestsByPeer.get(peer) || 0;
    if (count >= requestsPerMinute) {
      return res.set("Retry-After", "60").status(429).json({ error: "rate_limited" });
    }
    requestsByPeer.set(peer, count + 1);
    next();
  });

  const authorize = (scope) => async (req, res, next) => {
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.get("authorization") || "");
    if (!token) return res.status(401).json({ error: "unauthorized" });
    const digest = createHash("sha256").update(token[1]).digest("hex");
    const credential = await store.findCredential(digest);
    if (!credential) return res.status(401).json({ error: "unauthorized" });
    if (credential.scope !== scope) return res.status(403).json({ error: "wrong_scope" });
    req.balanceOwnerId = credential.owner_id;
    next();
  };

  // The stream only wakes the companion. It must independently authenticate
  // and read Enku's history for the amount, direction and event ID.
  if (isDawit) router.get("/enku-alerts", async (req, res) => {
    const token = req.get("x-profile-session") || "";
    if (!/^[a-f0-9]{64}$/.test(token) || !await isDawit(token)) return res.sendStatus(403);
    if (res.destroyed) return;
    if (listeners.size >= 16) return res.sendStatus(503);
    res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    res.write("data: sync\n\n");
    listeners.add(res);
    const heartbeat = setInterval(() => {
      if (!res.write(": ping\n\n")) res.end();
    }, 30000);
    // Bound idle sessions and recheck access on reconnect.
    const expiry = setTimeout(() => res.end(), 15 * 60 * 1000);
    res.on("close", () => {
      listeners.delete(res);
      clearInterval(heartbeat);
      clearTimeout(expiry);
    });
  });

  router.post("/", authorize("write"), (req, res, next) => {
    if (!req.is("application/json")) return res.status(415).json({ error: "json_required" });
    next();
  }, express.json({ limit: 1024, inflate: false }), async (req, res) => {
    const snapshot = normalizeSnapshot(req.body, now());
    if (!snapshot) return res.status(400).json({ error: "invalid_snapshot" });
    const result = await store.submit(req.balanceOwnerId, snapshot);
    if (result === "unsupported_bank") return res.status(403).json({ error: "unsupported_bank" });
    if (result === "conflict") return res.status(409).json({ error: "submission_conflict" });
    res.status(result === "accepted" ? 201 : 200).json({ status: result });
    if (result === "accepted" && ["bank_of_abyssinia", "cbe", "telebirr"].includes(snapshot.bank)) {
      for (const client of listeners) {
        if (!client.destroyed && !client.writableEnded) client.write("data: sync\n\n");
      }
    }
  });

  router.get("/latest", authorize("read"), async (req, res) => {
    res.json({ balances: await store.latest(req.balanceOwnerId, BALANCE_BANK) });
  });
  router.use((_req, res) => res.status(404).json({ error: "not_found" }));

  // Parser and database errors may contain private input. Return fixed codes.
  router.use((error, _req, res, _next) => {
    if (error.type === "entity.too.large") return res.status(413).json({ error: "payload_too_large" });
    if (error.type === "entity.parse.failed") return res.status(400).json({ error: "invalid_json" });
    if (error.status === 415) return res.status(415).json({ error: "unsupported_encoding" });
    res.status(503).json({ error: "balance_service_unavailable" });
  });

  return router;
}

module.exports = { createBalanceRouter, BALANCE_BANK };
