const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash, randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const { createBalanceRouter } = require("./balanceRoutes");
const { createBalanceStore, createMockBalanceStore } = require("./balanceStore");
const { createDisposableBalanceStore, openDisposablePostgres } = require("./dev/disposableBalanceStore");
const fixtures = require("../public/mock-balance-messages.json");

const now = Date.parse("2026-12-07T15:01:00Z");
const read = randomBytes(32).toString("hex");
const write = randomBytes(32).toString("hex");
const revoked = randomBytes(32).toString("hex");
const otherRead = randomBytes(32).toString("hex");
const otherWrite = randomBytes(32).toString("hex");
const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const digest = (token) => createHash("sha256").update(token).digest("hex");
const credentials = [
  [read, owner, "read", null],
  [write, owner, "write", null],
  [revoked, owner, "write", new Date(now)],
  [otherRead, other, "read", null],
  [otherWrite, other, "write", null],
];
const nile = {
  bank: "demo_nile",
  currency: "ETB",
  amount_minor: 1245075,
  observed_at: "2026-12-07T15:00:00.000Z",
  submission_id: "demo-nile-001",
};
const addis = { ...nile, bank: "demo_addis", amount_minor: 820000, submission_id: "demo-addis-001" };
const rift = { ...nile, bank: "demo_rift", amount_minor: 307520, submission_id: "demo-rift-001" };
const responseSnapshot = ({ bank, currency, amount_minor, observed_at }) =>
  ({ bank, currency, amount_minor, observed_at });

async function start(t, store, options = {}) {
  const app = express();
  app.use("/balances", createBalanceRouter(store, { now: () => now, ...options }));
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/balances`;
  const request = async (method, token, body, type = "application/json") => {
    const response = await fetch(method === "GET" ? `${base}/latest` : base, {
      method,
      headers: { "Content-Type": type, ...(token && { Authorization: `Bearer ${token}` }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    return { status: response.status, body: await response.json() };
  };
  return {
    get: (token) => request("GET", token),
    post: (token, body, type) => request("POST", token, body, type),
  };
}

test("scopes requests, validates normalized input, and returns fixed errors", async (t) => {
  const credentialMap = new Map(credentials.filter((row) => !row[3])
    .map(([token, owner_id, scope]) => [digest(token), { owner_id, scope }]));
  const received = [];
  const api = await start(t, {
    findCredential: async (hash) => credentialMap.get(hash),
    latest: async () => [],
    submit: async (id, snapshot) => {
      received.push({ id, snapshot });
      return "accepted";
    },
  });

  assert.equal((await api.get()).status, 401);
  assert.equal((await api.get(randomBytes(32).toString("hex"))).status, 401);
  assert.equal((await api.post(revoked, nile)).status, 401);
  assert.equal((await api.get(write)).status, 403);
  assert.equal((await api.post(read, nile)).status, 403);
  assert.deepEqual(await api.get(read), { status: 200, body: { balances: [] } });
  for (const patch of [
    { bank: "real_bank" }, { currency: "USD" }, { amount_minor: 0.1 }, { amount_minor: -1 },
    { amount_minor: 100_000_000_000 }, { amount_minor: "1245075" }, { observed_at: "2026-12-07T15:00:00" },
    { observed_at: "2026-12-07T15:06:01Z" }, { observed_at: "2026-02-30T15:00:00Z" },
    { observed_at: "2026-12-07T24:00:00Z" }, { observed_at: "2026-12-07T15:00:00Z\n" },
    { submission_id: "invalid id" }, { submission_id: "a\n" }, { submission_id: "" },
    { owner_id: other }, { sms: "fake message" },
  ]) assert.equal((await api.post(write, { ...nile, ...patch })).status, 400);
  assert.equal((await api.post(write, { ...nile, bank: undefined })).status, 400);
  assert.equal((await api.post(write, "{")).status, 400);
  assert.equal((await api.post(write, { ...nile, extra: "a".repeat(1024) })).status, 413);
  assert.equal((await api.post(write, "hello", "text/plain")).status, 415);
  assert.equal((await api.post(write, { ...nile, observed_at: "2026-12-07T18:00:00+03:00" })).status, 201);
  assert.deepEqual(received, [{ id: owner, snapshot: nile }]);
});

test("throttles a peer and rejects plaintext in hosted mode", async (t) => {
  const store = { findCredential: async () => null };
  const limited = await start(t, store, { requestsPerMinute: 2 });
  assert.equal((await limited.get()).status, 401);
  assert.equal((await limited.get()).status, 401);
  assert.equal((await limited.get()).status, 429);
  const hosted = await start(t, store, { requireHttps: true });
  assert.equal((await hosted.get(read)).status, 403);
});

test("mock storage rejects missing, mismatched, and production configuration", () => {
  assert.throws(() => createMockBalanceStore({}), /explicitly configured balance database/);
  assert.throws(() => createMockBalanceStore({
    MOCK_BALANCE_PROJECT_REF: "local",
    MOCK_BALANCE_SUPABASE_URL: "http://127.0.0.1:54321",
    MOCK_BALANCE_SUPABASE_SERVICE_KEY: "fake",
    NODE_ENV: "production",
  }), /explicitly configured balance database/);
  assert.throws(() => createMockBalanceStore({
    MOCK_BALANCE_PROJECT_REF: "aaaaaaaaaaaaaaaaaaaa",
    MOCK_BALANCE_SUPABASE_URL: "https://bbbbbbbbbbbbbbbbbbbb.supabase.co",
    MOCK_BALANCE_SUPABASE_SERVICE_KEY: "fake",
  }), /explicitly configured balance database/);
  const production = {
    MOCK_BALANCE_PROJECT_REF: "ywplzexakisliebyjtyf",
    MOCK_BALANCE_SUPABASE_URL: "https://ywplzexakisliebyjtyf.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "fake",
  };
  assert.throws(() => createMockBalanceStore(production), /explicitly configured balance database/);
  assert.doesNotThrow(() => createMockBalanceStore({ ...production, MOCK_BALANCE_ALLOW_BANK_TRACK_DATABASE: "1" }));
});

test("Supabase adapter scopes queries and uses only the balance RPC and tables", async (t) => {
  const responses = [
    [{ owner_id: owner, scope: "write" }],
    "accepted",
    [{ owner_id: owner, scope: "read" }],
    [responseSnapshot(nile)],
    [],
  ];
  const calls = [];
  const client = createClient("https://mock.test", "test-credential", {
    global: {
      fetch: async (url, options) => {
        calls.push({ url: new URL(url), body: options.body && JSON.parse(options.body) });
        return Response.json(responses[calls.length - 1]);
      },
    },
  });
  const api = await start(t, createBalanceStore(client));
  assert.equal((await api.post(write, nile)).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(nile)] });
  assert.equal((await api.get(revoked)).status, 401);
  assert.deepEqual(calls.map((call) => call.url.pathname), [
    "/rest/v1/rpc/find_mock_balance_credential", "/rest/v1/rpc/submit_mock_balance",
    "/rest/v1/rpc/find_mock_balance_credential", "/rest/v1/mock_balance_latest",
    "/rest/v1/rpc/find_mock_balance_credential",
  ]);
  assert.equal(calls[0].url.search, "");
  assert.deepEqual(calls[0].body, { p_digest: digest(write) });
  assert.equal(calls[1].body.p_owner, owner);
  assert.equal(calls[3].url.searchParams.get("owner_id"), `eq.${owner}`);
  assert.equal(calls[3].url.searchParams.get("select"), "bank,currency,amount_minor,observed_at");
});

test("Express and disposable Postgres isolate owners, apply retries and preserve the newest rows", async (t) => {
  const db = await openDisposablePostgres();
  t.after(() => db.close());
  await db.exec(`
    create table public.transactions (note text);
    insert into public.transactions values ('ledger canary');
  `);
  for (const [token, id, scope, revokedAt] of credentials) {
    await db.query("insert into public.mock_balance_credentials values ($1, $2, $3, $4)",
      [digest(token), id, scope, revokedAt]);
  }
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from public.mock_balance_latest"), { code: "42501" });
  await assert.rejects(db.query("select * from public.mock_balance_credentials"), { code: "42501" });
  await assert.rejects(db.query("select * from public.mock_balance_submissions"), { code: "42501" });
  await assert.rejects(db.query("select public.find_mock_balance_credential(null)"), { code: "42501" });
  await assert.rejects(db.query("select public.submit_mock_balance(null, null, null, null, null, null)"),
    { code: "42501" });
  await db.exec("set role service_role");

  const api = await start(t, createDisposableBalanceStore(db));

  assert.deepEqual((await api.get(read)).body, { balances: [] });
  for (const snapshot of [nile, addis, rift]) assert.equal((await api.post(write, snapshot)).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [addis, nile, rift].map(responseSnapshot) });
  assert.deepEqual((await api.get(otherRead)).body, { balances: [] });
  assert.equal((await api.post(otherWrite, { ...nile, amount_minor: 0 })).status, 201);
  assert.deepEqual((await api.get(otherRead)).body, { balances: [responseSnapshot({ ...nile, amount_minor: 0 })] });
  assert.deepEqual(await api.post(write, nile), { status: 200, body: { status: "duplicate" } });
  assert.equal((await api.post(write, { ...nile, amount_minor: 99 })).status, 409);
  assert.equal((await api.post(write, { ...nile, amount_minor: 99, submission_id: "z-late",
    observed_at: "2026-12-07T14:59:00Z" })).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [addis, nile, rift].map(responseSnapshot) });

  const tied = { ...nile, amount_minor: 50, submission_id: "z-tie" };
  assert.equal((await api.post(write, tied)).status, 201);
  assert.equal((await api.post(write, { ...tied, submission_id: "a-tie", amount_minor: 60 })).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [addis, tied, rift].map(responseSnapshot) });
  await db.exec("reset role");
  await db.query("update public.mock_balance_credentials set revoked_at = now() where token_digest = $1",
    [digest(write)]);
  assert.equal((await api.post(write, nile)).status, 401);
  assert.deepEqual((await db.query("select * from public.transactions")).rows, [{ note: "ledger canary" }]);
});

test("the guide and copyable fixture file agree on the three complete mock SMS patterns", () => {
  const guide = readFileSync(path.join(__dirname, "../docs/iphone-balance-setup.md"), "utf8");
  const snapshots = [nile, addis, rift];
  assert.equal(fixtures.length, snapshots.length);
  for (const [index, fixture] of fixtures.entries()) {
    const snapshot = snapshots[index];
    assert.ok(guide.includes(fixture.message));
    assert.ok(guide.includes(fixture.match_text));
    const pattern = new RegExp(fixture.match_text.replace(/^\\A/, "^").replace(/\\z$/, "$"));
    const match = pattern.exec(fixture.message);
    assert.equal(match?.[0], fixture.message);
    assert.equal(fixture.bank, snapshot.bank);
    assert.equal(Number(match[1].replace(/[,.]/g, "")), snapshot.amount_minor);
    assert.equal(pattern.test(fixture.message + " ETB 1.00"), false);
  }
});
