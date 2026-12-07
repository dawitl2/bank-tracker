const express = require("express");
const { createBalanceRouter } = require("./balanceRoutes");
const { createMockBalanceStore } = require("./balanceStore");

const app = express();
const hosted = process.env.NODE_ENV === "production";
if (hosted) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.get("/healthz", (_req, res) => res.set("Cache-Control", "no-store").json({ status: "ok" }));
app.use("/balances", createBalanceRouter(createMockBalanceStore(), { requireHttps: hosted }));
app.listen(process.env.PORT || 5001, hosted ? "0.0.0.0" : "127.0.0.1");
