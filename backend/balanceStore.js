const { createClient } = require("@supabase/supabase-js");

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
      const result = requireData(await db.rpc("submit_mock_balance", {
        p_owner: ownerId,
        p_bank: snapshot.bank,
        p_currency: snapshot.currency,
        p_amount: snapshot.amount_minor,
        p_observed_at: snapshot.observed_at,
        p_submission_id: snapshot.submission_id,
      }));
      if (!["accepted", "duplicate", "conflict"].includes(result)) {
        throw new Error("Unknown balance submission result");
      }
      return result;
    },
    async latest(ownerId) {
      return requireData(await db.from("mock_balance_latest")
        .select("bank,currency,amount_minor,observed_at").eq("owner_id", ownerId).order("bank"));
    },
  };
}

function createMockBalanceStore(env = process.env) {
  const { MOCK_BALANCE_PROJECT_REF: ref, MOCK_BALANCE_SUPABASE_URL: url,
    MOCK_BALANCE_SUPABASE_SERVICE_KEY: key } = env;
  const local = ref === "local" && url === "http://127.0.0.1:54321" && env.NODE_ENV !== "production";
  const hosted = /^[a-z0-9]{20}$/.test(ref || "") && ref !== "ywplzexakisliebyjtyf" &&
    url === `https://${ref}.supabase.co`;
  if ((!local && !hosted) || !key || key === env.SUPABASE_SERVICE_ROLE_KEY || key === env.SUPABASE_KEY) {
    throw new Error("A dedicated mock balance database is required");
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return createBalanceStore(db);
}

module.exports = { createBalanceStore, createMockBalanceStore };
