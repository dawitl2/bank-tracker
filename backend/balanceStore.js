const { createClient } = require("@supabase/supabase-js");
const { BALANCE_BANK } = require("./balanceRoutes");

const submitBalanceFunction = (bank) => bank === BALANCE_BANK ? "submit_mock_balance" : "submit_enku_bank_balance";

function createBalanceStore(db) {
  function requireData({ data, error }) {
    if (error) throw new Error("Balance database request failed");
    return data;
  }

  return {
    async findCredential(digest) {
      const [credential] = requireData(await db.rpc("find_mock_balance_credential", { p_digest: digest }));
      return credential;
    },
    async submit(ownerId, snapshot) {
      const result = requireData(await db.rpc(submitBalanceFunction(snapshot.bank), {
        p_owner: ownerId,
        p_bank: snapshot.bank,
        p_currency: snapshot.currency,
        p_amount: snapshot.amount_minor,
        p_observed_at: snapshot.observed_at,
        p_submission_id: snapshot.submission_id,
      }));
      if (!["accepted", "duplicate", "conflict", "unsupported_bank"].includes(result)) {
        throw new Error("Unknown balance submission result");
      }
      return result;
    },
    async latest(ownerId, bank) {
      return requireData(await db.from("mock_balance_latest")
        .select("bank,currency,amount_minor,observed_at").eq("owner_id", ownerId).eq("bank", bank));
    },
  };
}

function createMockBalanceStore(env = process.env) {
  const { MOCK_BALANCE_PROJECT_REF: ref, MOCK_BALANCE_SUPABASE_URL: url,
    MOCK_BALANCE_SUPABASE_SERVICE_KEY: mockKey } = env;
  const usingBankTrackDatabase = ref === "ywplzexakisliebyjtyf";
  const allowBankTrackDatabase = env.MOCK_BALANCE_ALLOW_BANK_TRACK_DATABASE === "1";
  const key = mockKey || (usingBankTrackDatabase && allowBankTrackDatabase && env.SUPABASE_SERVICE_ROLE_KEY);
  const local = ref === "local" && url === "http://127.0.0.1:54321" && env.NODE_ENV !== "production";
  const hosted = /^[a-z0-9]{20}$/.test(ref || "") && url === `https://${ref}.supabase.co` &&
    (!usingBankTrackDatabase || allowBankTrackDatabase);
  if ((!local && !hosted) || !key) {
    throw new Error("An explicitly configured balance database is required");
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return createBalanceStore(db);
}

module.exports = { createBalanceStore, createMockBalanceStore, submitBalanceFunction };
