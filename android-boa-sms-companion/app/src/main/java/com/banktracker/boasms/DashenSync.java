package com.banktracker.boasms;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.provider.Telephony;

import org.json.JSONObject;
import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicBoolean;

final class DashenSync {
    private static final int INCOMING = 4103;

    static void schedule(Context context) {
        if (BuildConfig.DASHEN_KEY.isEmpty()) return;
        // Give the default messaging app time to store the multipart SMS.
        context.getSystemService(JobScheduler.class).schedule(
            new JobInfo.Builder(INCOMING, new ComponentName(context, SmsSyncJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(4000)
                .setPersisted(true).build());
    }

    static SharedPreferences initialize(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("dashen_sync", Context.MODE_PRIVATE);
        if (!BuildConfig.DASHEN_KEY.isEmpty() && SmsInbox.canRead(context) && !prefs.contains("start")) {
            prefs.edit().putLong("start", System.currentTimeMillis()).commit();
        }
        return prefs;
    }

    static synchronized void sync(Context context, AtomicBoolean stopped) throws Exception {
        if (BuildConfig.DASHEN_KEY.isEmpty() || !SmsInbox.canRead(context)) return;
        SharedPreferences prefs = initialize(context);
        long start = prefs.getLong("start", 0);
        if (start == 0) throw new IOException();
        long cutoff = Math.max(start, prefs.getLong("checked", 0) - 120000);
        long now = System.currentTimeMillis();
        if (!prefs.contains("checked")) scan(context, start, true, stopped, prefs);
        scan(context, cutoff, false, stopped, prefs);
        if (!stopped.get()) prefs.edit().putLong("checked", now).apply();
    }

    private static void scan(Context context, long boundary, boolean opening, AtomicBoolean stopped,
                             SharedPreferences prefs) throws Exception {
        String order = opening ? "date DESC, _id DESC" : "date ASC, _id ASC";
        try (Cursor rows = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                new String[]{"address","body","date"},
                "address COLLATE NOCASE = ? AND date " + (opening ? "< ?" : ">= ?"),
                new String[]{DashenParser.SENDER, Long.toString(boundary)}, order)) {
            if (rows == null) throw new IOException();
            while (!stopped.get() && rows.moveToNext()) {
                long time = rows.getLong(2);
                if (time <= 0 || (time < boundary) != opening || time > System.currentTimeMillis()+60000) continue;
                String body = rows.getString(1);
                DashenParser entry = DashenParser.parse(rows.getString(0), body);
                if (entry == null) continue;
                String hash = SmsDelivery.hash("dashen", time + "\n" + body);
                if (!hash.equals(prefs.getString("last", null))) {
                    JSONObject item = new JSONObject().put("kind", entry.kind)
                        .put("amount_minor", entry.amount).put("balance_minor", entry.balance)
                        .put("observed_at", Instant.ofEpochMilli(time).toString()).put("message_hash", hash);
                    if (!Boolean.TRUE.equals(BankRpc.rpc("app_dashen_delivery",
                            new JSONObject().put("p_key", BuildConfig.DASHEN_KEY).put("p_item", item)))) {
                        throw new IOException();
                    }
                    prefs.edit().putString("last", hash).apply();
                }
                // Only one valid transaction may precede the device's first sync.
                if (opening) break;
            }
        }
    }
}
