const express = require("express");
const cors = require("cors");
const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium");
const supabase = require("./supabaseClient");
const { registerReceiptRoutes } = require("./receiptRoutes");
const { registerBoaSmsImportRoutes } = require("./boaSmsImportRoutes");
const { receiptLink } = require("./boaSmsImport");
const { encodeSmsEvent } = require("./boaSmsMetadata");

const app = express();

if (process.env.ENABLE_MOCK_BALANCE_ROUTES === "1") {
  const { createBalanceRouter } = require("./balanceRoutes");
  const { createMockBalanceStore } = require("./balanceStore");
  const balances = express();
  balances.set("trust proxy", 1);
  try {
    balances.use(createBalanceRouter(createMockBalanceStore(), {
      requireHttps: true,
      async isDawit(token) {
        const { data, error } = await supabase.rpc("app_profile_session", { p_token: token });
        if (error) throw error;
        return data?.profile?.username === "dawit";
      },
    }));
  } catch {
    balances.use((_req, res) => res.set("Cache-Control", "private, no-store")
      .status(503).json({ error: "balance_service_unavailable" }));
  }
  app.use("/balances", balances);
}

app.use(cors({ origin: "*" }));
app.use(express.json());

registerReceiptRoutes(app);
// The old import handlers predate profile sessions. Only the owner can invoke them.
app.use(async (req, res, next) => {
  if (!["/boa-sms/latest-transaction", "/boa-sms/transactions/latest"].includes(req.path.toLowerCase().replace(/\/$/, "")) &&
      !(req.method === "POST" && Object.hasOwn(req.body || {}, "_boa_sms_message_hash"))) return next();
  try {
    const { data } = await supabase.rpc("app_profile_session", { p_token: req.get("x-profile-session") || "" });
    if (data?.profile?.username !== "dawit") return res.sendStatus(403);
    next();
  } catch { res.sendStatus(503); }
});
registerBoaSmsImportRoutes(app, supabase);

const PORT = process.env.PORT || 5000;
const BASE_URL = "https://bank-backend-anhp.onrender.com";
const GENERATED_TRANSACTION_FIELDS = ["id", "created_at"];
const BOA_SMS_STATE_ID = 1;
const BOA_SMS_TOKEN = process.env.BOA_SMS_API_TOKEN || "boa123";


const cleanTransactionPayload = (payload) => {
  const transaction = { ...payload };

  GENERATED_TRANSACTION_FIELDS.forEach((field) => {
    delete transaction[field];
  });

  Object.keys(transaction).forEach((key) => {
    if (transaction[key] === "") {
      transaction[key] = null;
    }
  });

  if (transaction.is_withdraw === "true") {
    transaction.is_withdraw = true;
  }

  if (transaction.is_withdraw === "false") {
    transaction.is_withdraw = false;
  }

  if (transaction.person === "") {
    transaction.person = null;
  }

  return transaction;
};

const parseMoneyValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};

const normalizeSmsAmount = (value) => {
  const parsed = parseMoneyValue(value);
  return parsed === null ? null : parsed.toFixed(2);
};

const isBoaSender = (sender) => {
  if (!sender) {
    return false;
  }

  const normalized = String(sender).toLowerCase().replace(/[^a-z0-9]/g, "");
  return normalized === "boa" ||
    normalized.includes("bankofabyssinia") ||
    normalized.includes("abyssinia") ||
    normalized.includes("boabank") ||
    normalized.includes("boasms");
};

const requireBoaSmsToken = (req, res, next) => {
  const authHeader = req.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : req.get("x-boa-sms-token");

  if (token !== BOA_SMS_TOKEN) {
    return res.status(401).json({ error: "Invalid BOA SMS token" });
  }

  next();
};

const buildBoaSmsEvent = ({
  payload,
  sender,
  smsReceivedAt,
  messageHash,
  currentBalance,
  latestWithdrawalAmount,
  latestDepositAmount
}) => {
  const amount = latestDepositAmount ?? latestWithdrawalAmount;

  if (amount === null) {
    return null;
  }

  const transactionType =
    latestDepositAmount !== null ? "deposit" : "withdrawal";

  return {
    sms_received_at: smsReceivedAt,
    sender,
    message_hash:
      messageHash ||
      `${sender || "unknown"}-${smsReceivedAt}-${transactionType}-${amount}`,
    transaction_type: transactionType,
    amount,
    balance_after: currentBalance,
    raw_reference: payload.reference || null,
    transaction_date: payload.transaction_date || null,
    narrative: payload.narrative || null,
    receipt_url: receiptLink(payload.receipt_url)
  };
};

async function deliverSms(res, incoming, event) {
  const { data, error } = await supabase.rpc("app_apollo_delivery", {
    p_key: BOA_SMS_TOKEN, incoming, p_event: event ? encodeSmsEvent(event) : null
  });
  if (error || data !== true) return res.status(503).json({ error: "Could not store SMS update" });
  return res.status(201).json({ delivery_version: 2 });
}

/*
========================================
KEEP ALIVE SYSTEM (ETHIOPIAN TIME)
========================================
*/

const pingServer = async () => {
  try {
    await fetch(BASE_URL);
    console.log("🔄 Ping sent to keep server alive");
  } catch (err) {
    console.log("❌ Ping failed:", err.message);
  }
};

// Run every 5 minutes
setInterval(() => {
  pingServer();
}, 5 * 60 * 1000);



/*
========================================
SCRAPE RECEIPT DRAFT
========================================
*/

app.post("/scrape-receipt", async (req, res) => {

  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: "No URL provided" });
  }

  let browser;

  try {

    browser = await puppeteer.launch({
      args: [...chromium.args, "--no-sandbox"],
      executablePath: await chromium.executablePath(),
      headless: chromium.headless,
    });

    const page = await browser.newPage();

    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
    );

    await page.goto(url, {
      waitUntil: "networkidle2",
      timeout: 60000,
    });

    await new Promise(r => setTimeout(r, 4000));

    const result = await page.evaluate(() => {

      const findValue = (labels) => {

        const cells = Array.from(document.querySelectorAll("td, th"));

        for (const label of labels) {

          const match = cells.find(el =>
            el.innerText
              .toLowerCase()
              .replace(/\s+/g, " ")
              .includes(label.toLowerCase())
          );

          if (match && match.nextElementSibling) {
            return match.nextElementSibling.innerText.trim();
          }
        }

        return "";
      };

      return {
        amount: findValue([
          "transferred amount",
          "transfer amount",
          "amount transferred",
          "amount"
        ]),
        date: findValue(["transaction date", "date"]),
        reference: findValue([
          "transaction reference",
          "reference",
          "ref"
        ]),
        narrative: findValue([
          "narrative",
          "description",
          "reason",
          "payment reason"
        ])
      };
    });

    if (!result.amount) {
      console.log(await page.content());
      return res.status(500).json({
        error: "Scraping worked but data not found."
      });
    }

    res.json({
      amount: result.amount,
      date: result.date,
      reference: result.reference,
      narrative: result.narrative,
      receipt_url: url,
      is_withdraw: true,
      person: null
    });

  } catch (err) {

    console.error("SCRAPER CRASH:", err);

    res.status(500).json({
      error: "Scraper crashed."
    });

  } finally {

    if (browser) {
      await browser.close();
    }
  }
});



/*
========================================
SAVE APPROVED TRANSACTION
========================================
*/

app.post("/transactions", async (req, res) => {

  const transaction = cleanTransactionPayload(req.body);

  if (!transaction.amount) {
    return res.status(400).json({ error: "Amount is required" });
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert([transaction])
    .select();

  if (error) {
    console.error("SUPABASE ERROR:", error);
    return res.status(500).json({
      error: "Database insert failed",
      details: error.message
    });
  }

  res.status(201).json(data[0]);
});


/*
========================================
UPDATE TRANSACTION
========================================
*/

app.patch("/transactions/:id", async (req, res) => {

  const { id } = req.params;
  const transaction = cleanTransactionPayload(req.body);

  if (!id) {
    return res.status(400).json({ error: "Transaction id is required" });
  }

  const { data, error } = await supabase
    .from("transactions")
    .update(transaction)
    .eq("id", id)
    .select();

  if (error) {
    console.error("SUPABASE UPDATE ERROR:", error);
    return res.status(500).json({
      error: "Database update failed",
      details: error.message
    });
  }

  if (!data.length) {
    return res.status(404).json({
      error: "Transaction not found or update is not allowed"
    });
  }

  res.json(data[0]);
});



/*
========================================
DELETE TRANSACTION
========================================
*/

app.delete("/transactions/:id", async (req, res) => {

  const { id } = req.params;

  if (!id) {
    return res.status(400).json({ error: "Transaction id is required" });
  }

  const { data, error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) {
    console.error("SUPABASE DELETE ERROR:", error);
    return res.status(500).json({
      error: "Database delete failed",
      details: error.message
    });
  }

  if (!data.length) {
    return res.status(404).json({
      error: "Transaction not found or delete is not allowed"
    });
  }

  res.status(204).send();
});



/*
========================================
GET ALL TRANSACTIONS
========================================
*/

app.get("/transactions", async (req, res) => {

  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("id", { ascending: false });

  if (error) {
    console.error(error);
    return res.status(500).json({ error: "Fetch failed" });
  }

  res.json(data);
});



/*
========================================
BOA SMS LATEST ACCOUNT STATE
========================================
*/

// Existing Android clients use this unauthenticated probe to choose the delivery protocol.
app.get("/boa-sms/account-state", (req, res) => res.json({ delivery_version: 2 }));

app.post("/boa-sms/account-state", requireBoaSmsToken, async (req, res) => {

  const payload = req.body || {};
  const now = new Date().toISOString();
  const smsReceivedAt = payload.sms_received_at || now;
  const sender = payload.sender || null;
  const messageHash = payload.message_hash || null;

  if (!Number.isFinite(Date.parse(smsReceivedAt))) return res.status(400).json({ error: "Invalid SMS date" });

  if (!isBoaSender(sender)) {
    return res.status(400).json({
      error: "BOA SMS updates must come from a BOA sender"
    });
  }

  const update = {
    id: BOA_SMS_STATE_ID,
    last_sms_at: smsReceivedAt,
    last_sender: sender,
    last_message_hash: messageHash,
    updated_at: now
  };

  const currentBalance = normalizeSmsAmount(payload.current_balance);
  const latestWithdrawalAmount = normalizeSmsAmount(payload.latest_withdrawal_amount);
  const latestDepositAmount = normalizeSmsAmount(payload.latest_deposit_amount);

  if (currentBalance !== null) {
    update.current_balance = currentBalance;
    update.balance_updated_at = smsReceivedAt;
  }

  if (latestWithdrawalAmount !== null) {
    update.latest_withdrawal_amount = latestWithdrawalAmount;
    update.withdrawal_updated_at = smsReceivedAt;
  }

  if (latestDepositAmount !== null) {
    update.latest_deposit_amount = latestDepositAmount;
    update.deposit_updated_at = smsReceivedAt;
  }

  if (
    currentBalance === null &&
    latestWithdrawalAmount === null &&
    latestDepositAmount === null
  ) {
    return res.status(400).json({
      error: "No BOA account values were provided"
    });
  }

  const event = buildBoaSmsEvent({
    payload,
    sender,
    smsReceivedAt,
    messageHash,
    currentBalance,
    latestWithdrawalAmount,
    latestDepositAmount
  });

  return deliverSms(res, update, event);
});

app.post("/boa-sms/events", requireBoaSmsToken, async (req, res) => {

  const payload = req.body || {};
  const smsReceivedAt = payload.sms_received_at || new Date().toISOString();
  const sender = payload.sender || null;
  const messageHash = payload.message_hash || null;

  if (!Number.isFinite(Date.parse(smsReceivedAt))) return res.status(400).json({ error: "Invalid SMS date" });

  if (!isBoaSender(sender)) {
    return res.status(400).json({
      error: "BOA SMS events must come from a BOA sender"
    });
  }

  const currentBalance = normalizeSmsAmount(payload.current_balance);
  const latestWithdrawalAmount = normalizeSmsAmount(payload.latest_withdrawal_amount);
  const latestDepositAmount = normalizeSmsAmount(payload.latest_deposit_amount);
  const event = buildBoaSmsEvent({
    payload,
    sender,
    smsReceivedAt,
    messageHash,
    currentBalance,
    latestWithdrawalAmount,
    latestDepositAmount
  });

  if (!event) {
    return res.status(400).json({
      error: "No BOA deposit or withdrawal value was provided"
    });
  }

  return deliverSms(res, null, event);
});

// The profile-authenticated history RPC replaces the old public summary.
app.get("/boa-sms/monthly-summary", (req, res) => res.sendStatus(403));

/*
========================================
HEALTH CHECK
========================================
*/

app.get("/", (req, res) => {
  res.send("Server is running 🚀");
});


app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
});
