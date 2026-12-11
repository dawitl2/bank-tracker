const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");
const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const { submitBalanceFunction } = require("../balanceStore");

async function openDisposablePostgres(beforeBankMigration = async () => {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await db.exec(readFileSync(path.join(__dirname, "../sql/20261207163142_mock_balances.sql"), "utf8"));
    await beforeBankMigration(db);
    await db.exec(readFileSync(path.join(__dirname, "../sql/20261207174201_bank_of_abyssinia_balances.sql"), "utf8"));
    await db.exec(readFileSync(path.join(__dirname, "../sql/20261211091041_require_newer_balance_observation.sql"), "utf8"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

function createDisposableBalanceStore(db) {
  return {
    async findCredential(digest) {
      const result = await db.query("select * from public.find_mock_balance_credential($1)", [digest]);
      return result.rows[0];
    },
    async submit(ownerId, snapshot) {
      const result = await db.query(`select public.${submitBalanceFunction(snapshot.bank)}($1, $2, $3, $4, $5, $6) as status`,
        [ownerId, snapshot.bank, snapshot.currency, snapshot.amount_minor, snapshot.observed_at, snapshot.submission_id]);
      return result.rows[0].status;
    },
    async latest(ownerId, bank) {
      const result = await db.query(
        "select bank, currency, amount_minor, observed_at from public.mock_balance_latest where owner_id = $1 and bank = $2",
        [ownerId, bank]);
      return result.rows;
    },
  };
}

module.exports = { createDisposableBalanceStore, openDisposablePostgres };
