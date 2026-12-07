const { spawnSync } = require("node:child_process");
const { cpSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { basename, join, resolve } = require("node:path");

const repo = resolve(__dirname, "..");
const staging = mkdtempSync(join(tmpdir(), "bank-track-mock-preview-"));
const output = join(staging, ".vercel", "output");
const source = join(staging, "source");
cpSync(join(repo, "package.json"), join(source, "package.json"));
cpSync(join(repo, "public"), join(source, "public"), {
  recursive: true,
  filter: (path) => basename(path) !== "profiles",
});
cpSync(join(repo, "src"), join(source, "src"), { recursive: true });
symlinkSync(join(repo, "node_modules"), join(source, "node_modules"), "junction");

// The legacy frontend embeds configuration in its source. Sanitize only the
// disposable preview copy, and omit source maps and personal profile assets.
const previewSource = join(source, "src");
for (const file of readdirSync(previewSource, { recursive: true }).filter((name) => name.endsWith(".js"))) {
  const path = join(previewSource, file);
  const original = readFileSync(path, "utf8");
  let mock = original
    .replace(/https:\/\/[a-z0-9-]+\.(?:supabase\.co|onrender\.com)/g, "/mock-preview-api-disabled")
    .replace(/sb_publishable_[\w-]+/g, "mock-preview-public-key")
    .replace(/(const (?:VISIBILITY_)?PASSWORD = )"[^"]*"/g, '$1"mock-preview"');
  if (["Balance.js", "DesktopDashboard.js"].includes(basename(file))) {
    mock = mock.replace(/\b[0-9]{9,}\b/g, "000000000");
  }
  if (mock !== original) writeFileSync(path, mock);
}

const build = spawnSync(process.execPath, [require.resolve("react-scripts/scripts/build")], {
  cwd: source,
  stdio: "inherit",
  env: {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^REACT_APP_/i.test(key))),
    BUILD_PATH: join(output, "static"),
    PUBLIC_URL: "/",
    REACT_APP_API_URL: "/mock-preview-api-disabled",
    INLINE_RUNTIME_CHUNK: "false",
    GENERATE_SOURCEMAP: "false",
  },
});
if (build.status !== 0) process.exit(build.status || 1);

const contentSecurityPolicy = [
  "default-src 'self'",
  "connect-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "worker-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");
writeFileSync(join(output, "config.json"), JSON.stringify({
  version: 3,
  routes: [
    { src: "/.*", headers: { "Content-Security-Policy": contentSecurityPolicy }, continue: true },
    { handle: "filesystem" },
    { src: "/.*", dest: "/index.html" },
  ],
}, null, 2));
console.log(`Isolated static preview staged at ${staging}`);
