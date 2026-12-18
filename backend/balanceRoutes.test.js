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
const iphoneBanks = require("../public/iphone-banks.json");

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
const abyssinia = {
  bank: "bank_of_abyssinia",
  currency: "ETB",
  amount_minor: 1987654,
  observed_at: "2026-12-07T15:00:00.000Z",
  submission_id: "boa-test-001",
};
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
    alerts: token => fetch(base + "/enku-alerts", { headers: { "x-profile-session": token }, signal: AbortSignal.timeout(5000) }),
    get: (token) => request("GET", token),
    post: (token, body, type) => request("POST", token, body, type),
  };
}

test("only Dawit receives a content-free refresh signal for accepted Shortcut updates", async (t) => {
  const session = randomBytes(32).toString("hex");
  const api = await start(t, {
    findCredential: async () => ({owner_id: owner, scope:"write"}),
    submit: async (_, snapshot) => snapshot.bank === "cbe" ? "accepted" : "duplicate",
  }, {isDawit: async token => token === session});
  assert.equal((await api.alerts(otherRead)).status, 403);
  const stream = await api.alerts(session);
  const reader = stream.body.getReader();
  const next = async () => new TextDecoder().decode((await reader.read()).value);
  try {
    assert.equal(await next(), "data: sync\n\n");
    assert.equal((await api.post(write, abyssinia)).status, 200);
    assert.equal((await api.post(write, { ...abyssinia, bank: "cbe" })).status, 201);
    assert.equal(await next(), "data: sync\n\n");
  } finally {
    await reader.cancel();
  }
});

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
  assert.equal((await api.post(revoked, abyssinia)).status, 401);
  assert.equal((await api.get(write)).status, 403);
  assert.equal((await api.post(read, abyssinia)).status, 403);
  assert.deepEqual(await api.get(read), { status: 200, body: { balances: [] } });
  for (const patch of [
    { bank: "real_bank" }, { bank: "demo_nile" }, { bank: "demo_addis" }, { bank: "demo_rift" },
    { currency: "USD" }, { amount_minor: 0.1 }, { amount_minor: -1 },
    { amount_minor: 100_000_000_000 }, { amount_minor: "1987654" }, { observed_at: "2026-12-07T15:00:00" },
    { observed_at: "2026-12-07T15:06:01Z" }, { observed_at: "2026-02-30T15:00:00Z" },
    { observed_at: "2026-12-07T24:00:00Z" }, { observed_at: "2026-12-07T15:00:00Z\n" },
    { submission_id: "invalid id" }, { submission_id: "a\n" }, { submission_id: "" },
    { owner_id: other }, { sms: "fake message" },
  ]) assert.equal((await api.post(write, { ...abyssinia, ...patch })).status, 400);
  assert.equal((await api.post(write, { ...abyssinia, bank: undefined })).status, 400);
  assert.equal((await api.post(write, "{")).status, 400);
  assert.equal((await api.post(write, { ...abyssinia, extra: "a".repeat(1024) })).status, 413);
  assert.equal((await api.post(write, "hello", "text/plain")).status, 415);
  assert.equal((await api.post(write, { ...abyssinia, observed_at: "2026-12-07T18:00:00+03:00" })).status, 201);
  assert.deepEqual(received, [{ id: owner, snapshot: abyssinia }]);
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
    [responseSnapshot(abyssinia)],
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
  assert.equal((await api.post(write, abyssinia)).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(abyssinia)] });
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
  assert.equal(calls[3].url.searchParams.get("bank"), "eq.bank_of_abyssinia");
});

test("Express and disposable Postgres isolate owners, apply retries and preserve the newest rows", async (t) => {
  const db = await openDisposablePostgres((legacy) => legacy.query(
    "select public.submit_mock_balance($1, 'demo_nile', 'ETB', 100, $2, 'old-demo')",
    [owner, abyssinia.observed_at]));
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
  await assert.rejects(db.query("select public.submit_mock_balance($1, 'demo_nile', 'ETB', 100, $2, 'new-demo')",
    [owner, abyssinia.observed_at]), { code: "23514" });

  const api = await start(t, createDisposableBalanceStore(db));

  assert.deepEqual((await api.get(read)).body, { balances: [] });
  assert.equal((await api.post(write, abyssinia)).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(abyssinia)] });
  assert.deepEqual((await api.get(otherRead)).body, { balances: [] });
  assert.equal((await api.post(otherWrite, { ...abyssinia, amount_minor: 0 })).status, 201);
  assert.deepEqual((await api.get(otherRead)).body, { balances: [responseSnapshot({ ...abyssinia, amount_minor: 0 })] });
  assert.deepEqual(await api.post(write, abyssinia), { status: 200, body: { status: "duplicate" } });
  assert.equal((await api.post(write, { ...abyssinia, amount_minor: 99 })).status, 409);
  assert.equal((await api.post(write, { ...abyssinia, amount_minor: 99, submission_id: "z-late",
    observed_at: "2026-12-07T14:59:00Z" })).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(abyssinia)] });

  const tied = { ...abyssinia, amount_minor: 50, submission_id: "z-tie" };
  assert.equal((await api.post(write, tied)).status, 201);
  assert.equal((await api.post(write, { ...tied, submission_id: "a-tie", amount_minor: 60 })).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(abyssinia)] });
  const newest = { ...abyssinia, observed_at: "2026-12-07T15:02:00.000Z", submission_id: "same-amount-newer-time" };
  assert.equal((await api.post(write, newest)).status, 201);
  assert.equal((await api.post(write, { ...tied, observed_at: "2026-12-07T15:01:00Z", submission_id: "delayed-change" })).status, 201);
  assert.deepEqual((await api.get(read)).body, { balances: [responseSnapshot(newest)] });
  await db.exec("reset role");
  await db.query("update public.mock_balance_credentials set revoked_at = now() where token_digest = $1",
    [digest(write)]);
  assert.equal((await api.post(write, abyssinia)).status, 401);
  assert.deepEqual((await db.query("select * from public.transactions")).rows, [{ note: "ledger canary" }]);
});

test("Enku and Dawit can read the linked snapshots while the legacy read stays Abyssinia-only", async (t) => {
  const db = await openDisposablePostgres();
  t.after(() => db.close());
  const sql = (file) => readFileSync(path.join(__dirname, "sql", file), "utf8");
  await db.exec(sql("app_profiles.sql"));
  await db.query(
    "insert into bank_profiles.accounts (username, display_name, password_hash) values ('enku', 'Synthetic owner', extensions.crypt($1, extensions.gen_salt('bf', 4)))",
    ["synthetic-password"]);
  const dawitSession = "a".repeat(64);
  const enkuSession = "b".repeat(64);
  const expired = "c".repeat(64);
  for (const [session, user, expiry] of [
    [dawitSession, "dawit", "infinity"], [enkuSession, "enku", "infinity"], [expired, "enku", "2000-01-01T00:00:00Z"]
  ]) {
    await db.query("insert into bank_profiles.sessions (token_hash, username, expires_at) values ($1, $2, $3)",
      [digest(session), user, expiry]);
  }
  await db.exec(sql("20261209144640_enku_bank_balances.sql"));
  for (const [token, id, scope, revokedAt] of credentials) {
    await db.query("insert into public.mock_balance_credentials values ($1, $2, $3, $4)",
      [digest(token), id, scope, revokedAt]);
  }

  const useRole = async (role, action) => {
    await db.exec(`set role ${role}`);
    try { return await action(); } finally { await db.exec("reset role"); }
  };
  const webRead = (token) => useRole("anon", async () =>
    (await db.query("select public.app_enku_balances($1) as result", [token])).rows[0].result);
  const api = await start(t, createDisposableBalanceStore(db));
  const send = (token, snapshot) => useRole("service_role", () => api.post(token, snapshot));
  const legacyRead = (token) => useRole("service_role", () => api.get(token));

  assert.deepEqual(await webRead(enkuSession), { balances: [] });
  const dashen = { ...abyssinia, bank: "dashen", submission_id: "dashen-test" };
  assert.equal((await send(write, dashen)).status, 403);
  await db.query("insert into bank_profiles.enku_balance_owner values ('enku', $1)", [owner]);
  await useRole("anon", async () => {
    await assert.rejects(db.query("select * from bank_profiles.enku_balance_owner"), { code: "42501" });
    await assert.rejects(db.query("select public.submit_enku_bank_balance(null,null,null,null,null,null)"), { code: "42501" });
  });
  assert.equal(await webRead(dawitSession), null);
  assert.equal(await webRead(expired), null);
  assert.equal(await webRead(read), null);
  assert.equal(await webRead("invalid-session"), null);
  assert.equal((await send(otherWrite, dashen)).status, 403);
  assert.equal((await send(read, dashen)).status, 403);
  assert.equal((await send(write, { ...dashen, owner_id: other })).status, 400);

  assert.equal((await send(otherWrite, { ...abyssinia, amount_minor: 1 })).status, 201);
  assert.deepEqual(await webRead(enkuSession), { balances: [] });
  assert.equal((await send(write, abyssinia)).status, 201);

  const hold = { ...dashen, amount_minor: 9200, observed_at: "2026-12-07T14:57:00.000Z", submission_id: "dashen-hold" };
  const release = { ...hold, amount_minor: 10000, observed_at: "2026-12-07T14:58:00.000Z", submission_id: "dashen-release" };
  const posted = { ...hold, amount_minor: 9200, observed_at: "2026-12-07T14:59:00.000Z", submission_id: "dashen-post" };
  const latestFor = async (bank) => (await webRead(enkuSession)).balances.find(row => row.bank === bank);
  assert.equal((await send(write, hold)).status, 201);
  assert.equal((await latestFor("dashen")).amount_minor, 9200);

  const amhara = { ...abyssinia, bank: "amhara", amount_minor: 1234, submission_id: "amhara-test" };
  assert.equal((await send(write, amhara)).status, 403);
  await db.exec(sql("20261209155249_enku_amhara_bank.sql"));
  assert.equal((await latestFor("dashen")).amount_minor, 9200);
  assert.equal((await send(otherWrite, amhara)).status, 403);
  assert.equal((await send(write, amhara)).status, 201);
  assert.equal((await latestFor("amhara")).amount_minor, 1234);

  assert.equal((await send(write, release)).status, 201);
  assert.equal((await latestFor("dashen")).amount_minor, 10000);
  const { amount_minor: _missing, ...withoutBalance } = posted;
  assert.equal((await send(write, { ...withoutBalance, transaction_amount_minor: 800 })).status, 400);
  assert.equal((await latestFor("dashen")).amount_minor, 10000);
  assert.equal((await send(write, posted)).status, 201);
  assert.deepEqual(await send(write, posted), { status: 200, body: { status: "duplicate" } });
  assert.equal((await send(write, { ...posted, amount_minor: 8400 })).status, 409);
  assert.equal((await send(write, { ...release, submission_id: "dashen-older-observation" })).status, 201);
  assert.equal((await latestFor("dashen")).amount_minor, 9200);
  assert.equal(Date.parse((await latestFor("dashen")).observed_at), Date.parse(posted.observed_at));

  for (const bank of ["cbe", "abay", "telebirr"]) {
    assert.equal((await send(write, { ...abyssinia, bank, amount_minor: 0, submission_id: bank + "-zero" })).status, 201);
  }
  assert.equal((await webRead(enkuSession)).balances.length, 6);
  assert.equal((await latestFor("telebirr")).amount_minor, 0);
  assert.deepEqual((await legacyRead(read)).body, { balances: [responseSnapshot(abyssinia)] });
  assert.deepEqual((await legacyRead(otherRead)).body, { balances: [responseSnapshot({ ...abyssinia, amount_minor: 1 })] });

  await db.exec(sql("20261210163424_allow_dawit_enku_balance_read.sql"));
  assert.deepEqual(await webRead(dawitSession), await webRead(enkuSession));
  assert.equal((await webRead(dawitSession)).balances.find(row => row.bank === "bank_of_abyssinia").amount_minor,
    abyssinia.amount_minor);
  assert.equal(await webRead(expired), null);
  assert.equal(await webRead(read), null);
  assert.equal(await webRead(null), null);
  assert.equal(await webRead("invalid-session"), null);

  await db.exec(sql("20261212113222_enku_manual_balance_observations.sql"));
  await db.exec(sql("20261212124236_enku_hibret_tsehay_berhan_balances.sql"));
  const additionalBanks = ["hibret", "tsehay", "berhan"];
  for (const [index, bank] of additionalBanks.entries()) {
    await db.query(
      "insert into bank_profiles.enku_manual_balance_observations (owner_id,bank,currency,amount_minor) values ($1,$2,'ETB',$3)",
      [owner, bank, index + 10]
    );
    assert.deepEqual((await webRead(enkuSession)).balances.find(row => row.bank === bank), {
      bank, currency: "ETB", amount_minor: index + 10, observed_at: null, manual: true,
    });
    const snapshot = { ...abyssinia, bank, amount_minor: index, submission_id: bank + "-live" };
    assert.equal((await send(otherWrite, snapshot)).status, 403);
    assert.equal((await send(write, snapshot)).status, 201);
    const matching = (await webRead(dawitSession)).balances.filter(row => row.bank === bank);
    assert.equal(matching.length, 1);
    assert.equal(matching[0].amount_minor, index);
    assert.equal(matching[0].manual, false);
  }
  assert.equal((await webRead(enkuSession)).balances.length, 9);

  // PGlite uses a private stand-in for the managed Vault view.
  await db.exec(`
    create schema vault;
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
  `);
  await db.exec(sql("20261212130223_enku_private_fayda_preview.sql"));
  const allowedFayda = {
    name: "Sample Holder", name_am: "Sample Holder", birth_date: "2001-03-04",
    sex: "Male", expiry_date: "2040-03-04", portrait: "YWJj",
  };
  await db.query("insert into vault.decrypted_secrets values ('bank_track_enku_fayda_preview_v1',$1)",
    [JSON.stringify({ ...allowedFayda, extra_field: "must not pass through" })]);
  const readFayda = (token) => useRole("anon", async () =>
    (await db.query("select public.app_enku_fayda_card($1) as result", [token])).rows[0].result);
  assert.deepEqual(await readFayda(enkuSession), allowedFayda);
  assert.deepEqual(await readFayda(dawitSession), allowedFayda);
  assert.equal(await readFayda(expired), null);
  assert.equal(await readFayda(write), null);
  assert.equal(await readFayda(null), null);
  await useRole("anon", async () => {
    await assert.rejects(db.query("select * from vault.decrypted_secrets"), { code: "42501" });
  });

  await db.exec(sql("20261213111045_enku_bank_history.sql"));
  const transfer = { ...abyssinia, bank: "cbe", amount_minor: 123400, observed_at: "2026-12-07T15:01:10Z", submission_id: "start-cbe" };
  assert.equal((await send(write, transfer)).status, 201);
  await db.query("insert into bank_profiles.enku_transaction_details values ($1,'start-cbe',-10000,250,true)",[owner]);
  assert.equal((await send(write, transfer)).body.status, "duplicate");
  const later = { ...transfer, submission_id: "cbe-3", amount_minor: 122300, observed_at: "2026-12-07T15:02:10Z" };
  assert.equal((await send(write, later)).status, 201);
  const between = { ...transfer, submission_id: "cbe-2", amount_minor: 124000, observed_at: "2026-12-07T15:01:40Z" };
  assert.equal((await send(write, between)).status, 201);
  assert.equal((await send(write, { ...later, submission_id: "repeat", observed_at: "2026-12-07T15:03:10Z" })).status, 201);
  const history = await webRead(enkuSession);
  const recent = history.events.filter(row => row.bank === "cbe" && Date.parse(row.sms_received_at) >= Date.parse(transfer.observed_at));
  assert.deepEqual(recent.map(row => [row.transaction_type,row.amount,row.balance_after,row.net_change]), [
    ["withdrawal",17,1223,true], ["deposit",6,1240,true], ["withdrawal",100,1234,false]
  ]);
  assert.equal(recent[2].fee,2.5);
  assert.equal(recent[2].manual,true);
  assert.equal((await latestFor("cbe")).amount_minor,122300);
  assert.deepEqual((await webRead(dawitSession)).events,history.events);
  assert.equal(await webRead(expired),null);
  assert.equal(await webRead(null),null);
  assert.equal(history.events.some(row => row.bank === "bank_of_abyssinia" && row.balance_after === 0.01),false);
  await useRole("anon", () => assert.rejects(db.query("select * from bank_profiles.enku_transaction_details"), { code: "42501" }));

  await db.exec(sql("20261216210423_enku_manual_transaction.sql"));
  const base = await latestFor("cbe");
  const record = (token, signed, at, snapshot = base) => useRole("anon", async () =>
    (await db.query("select public.app_add_enku_transaction($1,'cbe',$2,125,$3,$4,$5) as status",
      [token,signed,at,snapshot.amount_minor,snapshot.observed_at])).rows[0].status);
  const date = "2026-12-07T15:04:10Z";
  assert.equal(await record(expired,-500,date), "denied");
  assert.equal(await record(enkuSession,-500,base.observed_at), "older");
  assert.equal(await record(enkuSession,-500000,date), "invalid");
  assert.equal(await record(dawitSession,-500,date), "saved");
  assert.equal(await record(dawitSession,-500,date), "changed");
  const after = await latestFor("cbe");
  assert.equal(after.amount_minor,121675);
  assert.equal(await record(enkuSession,1000,"2026-12-07T15:05:10Z",after), "saved");
  assert.equal((await latestFor("cbe")).amount_minor,122550);
  assert.deepEqual((await webRead(dawitSession)).events.filter(e => e.bank==="cbe").slice(0,2)
    .map(e => [e.transaction_type,e.amount,e.fee,e.manual]), [["deposit",10,1.25,true],["withdrawal",5,1.25,true]]);

  // The phone endpoint still rejects web sessions.
  assert.equal((await send(dawitSession, { ...abyssinia, submission_id: "dawit-web-session" })).status, 401);
  await db.exec("update bank_profiles.accounts set enabled = false where username = 'enku'");
  assert.deepEqual(await webRead(dawitSession), { balances: [], events: [] });
  assert.equal(await readFayda(dawitSession), null);
  await db.exec("update bank_profiles.accounts set enabled = true where username = 'enku'");
  await db.exec("update bank_profiles.accounts set enabled = false where username = 'dawit'");
  assert.equal(await webRead(dawitSession), null);
  await db.exec("update bank_profiles.accounts set enabled = true where username = 'dawit'");
  await useRole("anon", () => db.query("select public.app_profile_sign_out($1)", [dawitSession]));
  assert.equal(await webRead(dawitSession), null);
  await useRole("anon", () => db.query("select public.app_profile_sign_out($1)", [enkuSession]));
  assert.equal(await webRead(enkuSession), null);
});

test("the guide and public fixture agree on the Bank of Abyssinia debit SMS pattern", () => {
  const guide = readFileSync(path.join(__dirname, "../docs/iphone-balance-setup.md"), "utf8");
  assert.equal(fixtures.length, 1);
  const [fixture] = fixtures;
  assert.ok(guide.replace(/\r\n/g, "\n").includes(fixture.message));
  assert.ok(guide.includes(fixture.match_text));
  const pattern = new RegExp(fixture.match_text.replace(/^\\A/, "^").replace(/\\z$/, "$"));
  const match = pattern.exec(fixture.message);
  assert.equal(match?.[0], fixture.message);
  assert.equal(fixture.bank, abyssinia.bank);
  assert.equal(Number(match[1].replace(/[,.]/g, "")), abyssinia.amount_minor);
  assert.equal(match[2], "FTEXAMPLEONLY");
  assert.match(fixture.message.replace(/\n/g, "\r\n"), pattern);
  assert.match(fixture.message.replace(/\n/g, " "), pattern);
  assert.doesNotMatch(fixture.message.replace("Available Balance:", "Ledger Balance:"), pattern);
  assert.doesNotMatch(fixture.message.replace("was debited", "was credited"), pattern);
  assert.doesNotMatch(fixture.message.replace("cs.bankofabyssinia.com/slip/", "example.test/slip/"), pattern);
  assert.doesNotMatch(fixture.message.replace("Feedback:", "Available Balance: ETB 1.00. Feedback:"), pattern);
  assert.doesNotMatch(fixture.message + " ETB 1.00", pattern);
  assert.doesNotMatch(fixture.message + "\n" + fixture.message, pattern);
});

// Translate ICU's mode and absolute anchors for Node's regular expression engine.
function iphonePattern(source) {
  assert.ok(source.startsWith("(?i)\\A"));
  return new RegExp(source.slice(4).replace(/^\\A/, "^").replace(/\\z/g, "$"), "i");
}

test("iPhone setup routes each sender separately and captures just the balance and receipt", () => {
  const guide = readFileSync(path.join(__dirname, "../public/Bank-Tracker-iPhone.txt"), "utf8");
  assert.deepEqual(iphoneBanks.map(({number, sender, bank}) => [number, sender, bank]), [
    [2, "BOA", "bank_of_abyssinia"], [3, "CBE", "cbe"], [4, "127", "telebirr"]
  ]);
  for (const spec of iphoneBanks) {
    assert.ok(guide.split(/\r?\n/).includes(spec.pattern));
    const pattern = iphonePattern(spec.pattern);
    const { example } = spec;
    assert.ok(example.includes(spec.contains));
    for (const other of iphoneBanks) {
      if (other.bank !== spec.bank) assert.doesNotMatch(other.example, pattern);
    }
    for (const separator of [" ", "\n", "\u00a0"]) {
      const match = pattern.exec(example.replaceAll(" ", separator));
      assert.equal(match.length, 3);
      assert.equal(Number(match[1].replace(/[,.]/g, "")), spec.expected);
      assert.equal(match[2], spec.bank === "cbe" ? "v2-EXAMPLE123456" : "EXAMPLE123456");
    }
    const amount = pattern.exec(example)[1];
    for (const value of ["0.00", "1999999.07", "999,999,999.99"]) {
      const text = example.replace(amount, value).replace("debited", "credited");
      assert.equal(pattern.exec(text)[1], value);
    }
    for (const value of ["", "-15.00", "0.0", "1.234", "1,00.00", "1000000000.00"]) {
      assert.doesNotMatch(example.replace(amount, value), pattern);
    }
    assert.doesNotMatch(example + "\n" + example, pattern);
    if (spec.bank === "telebirr") {
      // Sender 127 carries its reference in the text, including on credits with no URL.
      assert.equal(pattern.exec(example.split("https:")[0])[2], "EXAMPLE123456");
      assert.doesNotMatch(example.replace("transaction number", "unrelated number"), pattern);
    } else {
      assert.doesNotMatch(example.split("https:")[0], pattern);
      assert.doesNotMatch(example.replaceAll("https://", "https://example.invalid/"), pattern);
    }
  }
});

test("127 credits and fee-free payments retain separate references even at the same balance", () => {
  const pattern = iphonePattern(iphoneBanks.find(b => b.bank === "telebirr").pattern);
  const credit = "You have received ETB 100.00 by transaction number CREDIT1234 on 2026-01-01 from Bank of Abyssinia to your telebirr Account. Your current balance is ETB 1,234.00.";
  const payment = "You have paid ETB 25.00 for service fee. VAT is ETB 0.00. Your transaction number is PAYMENT111. Your current balance is ETB 1,234.00.To download your payment information";
  assert.deepEqual(pattern.exec(credit).slice(1), ["1,234.00", "CREDIT1234"]);
  assert.deepEqual(pattern.exec(payment).slice(1), ["1,234.00", "PAYMENT111"]);
  assert.equal(pattern.exec(payment.replace("PAYMENT111", "PAYMENT222"))[2], "PAYMENT222");
  assert.doesNotMatch(credit + payment, pattern);
  assert.doesNotMatch(payment.replace("PAYMENT111", "PAYMENT111. Your transaction number is PAYMENT222"), pattern);
});

test("CBE shortcut extracts the closing balance and receipt ID for credits and transfers", () => {
  const pattern = iphonePattern(iphoneBanks.find(b => b.bank === "cbe").pattern);
  const suffix = "Your current balance is ETB 1,234.56. Thanks for Banking with CBE. https://mbreciept.cbe.com.et/v2-SAMPLE123";
  for (const prefix of ["You have received ETB 500.00.", "You have successfully transferred ETB 20.00 with total of ETB 23.60."]) {
    const match = pattern.exec(prefix + "\n" + suffix);
    assert.equal(Number(match[1].replace(/[,.]/g, "")), 123456);
    assert.equal(match[2], "v2-SAMPLE123");
  }
  assert.doesNotMatch(suffix.replace("1,234.56", "1,234.567"),pattern);
  assert.doesNotMatch(suffix.replace("current balance", "total"),pattern);
  assert.doesNotMatch(suffix.replace("mbreciept.cbe.com.et", "example.org"),pattern);
});
