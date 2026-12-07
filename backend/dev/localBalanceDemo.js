const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const express = require("express");
const { createBalanceRouter } = require("../balanceRoutes");
const { createDisposableBalanceStore, openDisposablePostgres } = require("./disposableBalanceStore");
const fixtures = require("../../public/mock-balance-messages.json");

const baseUrl = "http://127.0.0.1:4173";

function snapshotFromFixture(fixture, observedAt) {
  // Shortcuts uses ICU's whole-input anchors. Check the entire JS match here.
  const pattern = new RegExp(fixture.match_text.replace(/^\\A/, "^").replace(/\\z$/, "$"));
  const result = pattern.exec(fixture.message);
  assert.equal(result?.[0], fixture.message, "The demo message does not match its Shortcuts pattern");
  const amount = Number(result[1].replace(/[,.]/g, ""));
  assert.equal(amount, fixture.amount_minor, "The parsed demo balance differs from its expected amount");
  return {
    bank: fixture.bank,
    currency: fixture.currency,
    amount_minor: amount,
    observed_at: observedAt,
    submission_id: createHash("sha256").update(fixture.bank + ":" + result[2]).digest("hex"),
  };
}

async function verifyDemo(readToken, writeToken) {
  const read = () => fetch(baseUrl + "/balances/latest", {
    headers: { Authorization: "Bearer " + readToken },
  });
  const submit = (snapshot) => fetch(baseUrl + "/balances", {
    method: "POST",
    headers: { Authorization: "Bearer " + writeToken, "Content-Type": "application/json" },
    body: JSON.stringify(snapshot),
  });
  assert.equal((await fetch(baseUrl + "/healthz")).status, 200);
  assert.equal((await fetch(baseUrl + "/balances/latest")).status, 401);
  assert.equal((await fetch(baseUrl + "/balances", { method: "POST" })).status, 401);
  assert.deepEqual(await (await read()).json(), { balances: [] });

  const observedAt = new Date().toISOString();
  const snapshots = fixtures.map((fixture) => snapshotFromFixture(fixture, observedAt));
  for (const snapshot of snapshots) {
    assert.equal((await submit(snapshot)).status, 201);
  }
  assert.deepEqual(await (await submit(snapshots[0])).json(), { status: "duplicate" });
  const { balances } = await (await read()).json();
  const expected = snapshots.map(({ bank, currency, amount_minor, observed_at }) =>
    ({ bank, currency, amount_minor, observed_at })).sort((left, right) => left.bank.localeCompare(right.bank));
  assert.deepEqual(balances, expected);
  for (const { bank, currency, amount_minor } of balances) {
    console.log(bank, currency, amount_minor);
  }
}

async function main() {
  const staging = process.argv[2];
  if (!staging) throw new Error("Pass the staging directory printed by the mock preview build script.");
  const output = join(staging, ".vercel", "output");
  const config = JSON.parse(readFileSync(join(output, "config.json"), "utf8"));
  const csp = config.routes[0].headers["Content-Security-Policy"];
  assert.match(csp, /(?:^|;\s*)connect-src 'none'(?:;|$)/);
  const staticRoot = join(output, "static");
  const index = readFileSync(join(staticRoot, "index.html"), "utf8");
  const db = await openDisposablePostgres();
  let server;
  try {
    const readToken = randomBytes(32).toString("hex");
    const writeToken = randomBytes(32).toString("hex");
    const owner = randomUUID();
    for (const [token, scope] of [[readToken, "read"], [writeToken, "write"]]) {
      const digest = createHash("sha256").update(token).digest("hex");
      await db.query("insert into public.mock_balance_credentials (token_digest, owner_id, scope) values ($1, $2, $3)",
        [digest, owner, scope]);
    }
    await db.exec("set role service_role");
    const app = express();
    app.disable("x-powered-by");
    app.get("/healthz", (_req, res) => res.json({ status: "ok" }));
    app.get("/mock-messages.json", (_req, res) => res.json(fixtures));
    app.use("/balances", createBalanceRouter(createDisposableBalanceStore(db)));
    app.use((_req, res, next) => { res.set("Content-Security-Policy", csp); next(); });
    app.use(express.static(staticRoot, { dotfiles: "allow" }));
    app.get("/{*path}", (_req, res) => res.type("html").send(index));
    server = await new Promise((resolve, reject) => {
      const listener = app.listen(4173, "127.0.0.1", () => resolve(listener));
      listener.once("error", reject);
    });
    await verifyDemo(readToken, writeToken);
    const tokenDirectory = mkdtempSync(join(tmpdir(), "bank-track-local-tokens-"));
    const tokenFile = join(tokenDirectory, "credentials.json");
    writeFileSync(tokenFile, JSON.stringify({ readToken, writeToken }), { mode: 0o600, flag: "wx" });
    console.log("Settings: " + baseUrl + "/settings");
    console.log("Copyable fake SMS and expected values: " + baseUrl + "/mock-messages.json");
    console.log("API base: " + baseUrl);
    console.log("Temporary local token file: " + tokenFile);
    console.log("Press Ctrl+C to stop the loopback demo and discard its database.");
    const stop = () => {
      rmSync(tokenFile, { force: true });
      rmdirSync(tokenDirectory);
      server.close(async () => {
        await db.close();
        process.exit(0);
      });
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  } catch (error) {
    server?.close();
    await db.close();
    throw error;
  }
}

main().catch((error) => {
  console.error("Local balance demo failed:", error.message);
  process.exitCode = 1;
});
