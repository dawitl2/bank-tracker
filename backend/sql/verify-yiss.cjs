// Run: node backend/sql/verify-yiss.cjs <path-to-pglite-package>
// Tested with @electric-sql/pglite 0.5.10. Only an isolated in-memory DB is used.
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const packagePath = process.argv[2] || "@electric-sql/pglite";
const { PGlite } = require(packagePath);
const { pgcrypto } = require(path.join(path.dirname(require.resolve(packagePath)), "contrib/pgcrypto.cjs"));

(async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const sql = name => fs.readFileSync(path.join(__dirname, name), "utf8");
  const call = async (name, args = []) => (await db.query(
    `select public.${name}(${args.map((_, index) => `$${index + 1}`).join(",")}) as result`, args
  )).rows[0].result;
  try {
    await db.exec("create role service_role; create role anon; create role authenticated;");
    for (const name of ["app_profiles.sql","profile_devices.sql","boa_sms_account_state.sql","boa_sms_events.sql",
      "20261212162106_yiss_bank_history.sql","20261212162106_yiss_bank_history.sql"]) await db.exec(sql(name));
    for (const name of ["yiss","enku"]) await db.exec(sql("provision_"+name+".sql").replaceAll("$1","extensions.crypt('test',extensions.gen_salt('bf'))"));
    await db.exec(sql("20261212163220_apollo_delivery.sql"));
    await db.exec("insert into bank_profiles.apollo_writer(secret_hash) values(extensions.crypt('device',extensions.gen_salt('bf')))");
    await db.exec(sql("20261212163221_apollo_privacy.sql"));
    await db.exec(sql("20261212163937_yiss_first_sync.sql"));
    await db.exec(sql("20261212181051_dawit_dashen.sql"));
    await db.exec("insert into bank_profiles.dashen_writer(key_digest) values(extensions.digest('writer','sha256'))");
    const insert = "insert into public.boa_sms_events(sms_received_at,message_hash,transaction_type,amount) values(now(),'sample','deposit',50)";
    await db.exec(insert+"; set role anon");
    await assert.rejects(db.query("select * from public.boa_sms_events"),/permission denied/);
    await assert.rejects(db.query("select * from bank_profiles.yiss_events"),/permission denied/);
    const signIn = async (u,p="test") => (await call("app_profile_sign_in",[u,p])).token;
    const y=await signIn("Yiss"), d=await signIn("dawit","pass"), e=await signIn("enku");
    assert.ok(y && d && e);
    assert.equal((await call("app_profile_session",[y])).profile.apollo_access,false);
    const read=(token,owner="yiss")=>call("app_bank_history",[token,owner]);
    const remove=(token,owner="yiss",bank="cbe")=>call("app_remove_history",[token,owner,bank,"{1,2}"]);
    assert.equal(await call("app_yiss_start",[d]),null);
    const start = Number(await call("app_yiss_start",[y]));
    assert.ok(start>0);
    await call("app_yiss_sync",[y,JSON.stringify([
      {bank:"cbe",observed_at:new Date(start-5000),kind:"opening",balance_minor:100},
      {bank:"cbe",observed_at:new Date(start-1000),kind:"deposit",message_hash:"0".repeat(64),balance_minor:150,amount_minor:50}
    ])]);
    assert.equal((await read(y)).events.length,0);
    assert.equal((await read(y)).balances[0].amount_minor,100);
    const sync=(token,n,bank="cbe")=>call("app_yiss_sync",[token,JSON.stringify([{
      bank,observed_at:new Date(start+n*1000),message_hash:String(n).repeat(64),
      kind:"deposit",amount_minor:500,balance_minor:n*1000
    }])]);
    assert.equal(await sync(d,3),false);
    assert.equal(await sync(y,3),true);
    await sync(y,3); await sync(y,1); await sync(y,2,"bank_of_abyssinia");
    assert.equal((await read(d)).events.length,3);
    assert.equal(await read(e),null);
    assert.equal(await read(y,"dawit"),null);
    assert.equal(await remove(d),null);
    assert.equal(await remove(y),2);
    await sync(y,3);
    assert.equal((await read(y)).events.length,1);
    assert.equal((await read(y)).balances.find(b=>b.bank==="cbe").amount_minor,3000);
    assert.equal(await remove(d,"dawit","apollo"),1);
    await db.exec("reset role; "+insert+"; set role anon");
    assert.equal((await read(d,"dawit")).events.length,0);
    const delivery=(key,amount,ts)=>call("app_apollo_delivery",[key,JSON.stringify({
      id:1, current_balance:amount, balance_updated_at:ts, last_sms_at:ts, updated_at:ts
    }),JSON.stringify({sms_received_at:ts,message_hash:"msg"+amount,transaction_type:"deposit",amount})]);
    assert.equal(await delivery("wrong",20,"2026-02-01"),false);
    assert.equal(await delivery("device",10,"2026-01-01"),true);
    assert.equal(await delivery("device",3,"2025-01-01"),true);
    assert.equal((await read(d,"dawit")).events.length,2);
    assert.equal((await read(d,"dawit")).state.current_balance,10);
    const dashen=(key,n)=>call("app_dashen_delivery",[key,JSON.stringify({
      observed_at:"2026-03-0"+n, message_hash:String(n).repeat(64), kind:"withdrawal",amount_minor:234,balance_minor:n*1234
    })]);
    await assert.rejects(db.query("select * from bank_profiles.dashen_writer"),/permission denied/);
    assert.equal(await dashen("wrong",1),false);
    for(const n of [2,1,2]) assert.equal(await dashen("writer",n),true);
    assert.equal(await read(e,"dawit"),null);
    assert.equal(await read(y,"dawit"),null);
    const snapshot=await read(d,"dawit");
    assert.equal(snapshot.dashen.current_balance,24.68);
    assert.equal(snapshot.dashen.events.length,2);
    assert.equal(snapshot.dashen.events[0].balance_after,24.68);
    assert.equal(await remove(y,"dawit","dashen"),null);
    assert.equal(await remove(d,"dawit","dashen"),2);
    await dashen("writer",2);
    const remaining=await read(d,"dawit");
    assert.equal(remaining.dashen.events.length,0);
    assert.equal(remaining.dashen.current_balance,24.68);
    assert.equal(remaining.events.length,2);
    await call("app_profile_sign_out",[y]);
    assert.equal(await sync(y,4),false);
    console.log("Profile, isolation, replay, deletion and snapshot checks passed");
  } finally { await db.close(); }
})().catch(e=>{ console.error(e.message,e.where);process.exitCode=1; });
