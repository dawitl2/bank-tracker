package com.banktracker.boasms;

import android.Manifest;
import android.app.job.*;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.Telephony;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class YissJob extends JobService {
    private static final int IMMEDIATE = 5201, RECOVERY = 5202;

    private static final String API = "https://ywplzexakisliebyjtyf.supabase.co/rest/v1/rpc/";
    private static final String PUBLISHABLE = "sb_publishable_nmA6IJsDGUVki5i0smS1Tg_MLXy5_wX";
    private final Map<Integer, AtomicBoolean> jobs = new HashMap<>();

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("yiss_sync", MODE_PRIVATE); }
    static boolean active(Context c) {
        return prefs(c).contains("session") && SmsInbox.canRead(c) &&
            c.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    static Object rpc(String name, JSONObject args) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(API + name).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", PUBLISHABLE);
            connection.setRequestProperty("Content-Type","application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(args.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status == 204) return null;
            if (status != 200) throw new IOException();
            try (BufferedReader in = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder response = new StringBuilder();
                for (String line; (line=in.readLine())!=null;) response.append(line);
                return new JSONTokener(response.toString()).nextValue();
            }
        } finally { connection.disconnect(); }
    }

    static void schedule(Context c) {
        if (!active(c)) return;
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        ComponentName component = new ComponentName(c,YissJob.class);
        if (scheduler.getPendingJob(RECOVERY)==null) scheduler.schedule(new JobInfo.Builder(RECOVERY,component)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(15*60000L).build());
        scheduler.schedule(new JobInfo.Builder(IMMEDIATE,component).setMinimumLatency(4000)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
            .setBackoffCriteria(30000,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
    }

    static void stop(Context c) {
        prefs(c).edit().clear().commit();
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        scheduler.cancel(IMMEDIATE);
        scheduler.cancel(RECOVERY);
    }

    private synchronized void sync(String token, AtomicBoolean cancelled) throws Exception {
        if (token == null || !active(this)) return;
        SharedPreferences settings = prefs(this);
        long start = settings.getLong("start",0);
        if (start == 0) {
            Object value = rpc("app_yiss_start",new JSONObject().put("p_token",token));
            if (!(value instanceof Number)) throw new IOException();
            start = ((Number)value).longValue();
        }
        // Use a short overlap to catch messages whose inbox write was delayed.
        long cutoff = Math.max(start, settings.getLong("watermark",0)-120000);
        long nextWatermark = System.currentTimeMillis();
        Set<String> seen = settings.getStringSet("sent",Collections.emptySet());
        Set<String> current = new HashSet<>();
        JSONArray batch = new JSONArray();
        String[] columns = {Telephony.Sms.ADDRESS,Telephony.Sms.BODY,Telephony.Sms.DATE};
        // A phone that already completed its first sync keeps the existing snapshots.
        if (!settings.contains("checked")) {
            for (String sender : new String[]{"BOA","CBE"}) {
                try (Cursor cursor = getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,columns,
                        "address COLLATE NOCASE = ? AND date < ?",new String[]{sender,String.valueOf(start)},"date DESC")) {
                    if (cursor == null) throw new IOException();
                    while (cursor.moveToNext()) {
                        if (cancelled.get() || !active(this)) return;
                        YissParser opening = YissParser.parse(sender,cursor.getString(1));
                        if (opening == null || cursor.getLong(2)<=0) continue;
                        batch.put(new JSONObject().put("bank",opening.bank).put("kind","opening")
                            .put("observed_at",Instant.ofEpochMilli(cursor.getLong(2)).toString())
                            .put("balance_minor",opening.balance));
                        break;
                    }
                }
            }
        }
        try (Cursor cursor = getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,columns,
                "address COLLATE NOCASE IN (?,?) AND date >= ?",new String[]{"BOA","CBE",String.valueOf(cutoff)},"date DESC, _id DESC")) {
            if (cursor == null) throw new IOException();
            while (cursor.moveToNext()) {
                if (cancelled.get() || !active(this)) return;
                long time = cursor.getLong(2);
                if (time < cutoff) break;
                String sender = cursor.getString(0), body = cursor.getString(1);
                if (time <= 0 || time > System.currentTimeMillis()+60000) continue;
                YissParser entry = YissParser.parse(sender,body);
                if (entry == null) continue;
                String hash = SmsDelivery.hash(entry.bank, time + "\n" + body);
                if (!current.add(hash) || seen.contains(hash)) continue;
                batch.put(new JSONObject().put("bank",entry.bank).put("message_hash",hash)
                    .put("observed_at",Instant.ofEpochMilli(time).toString()).put("kind",entry.kind)
                    .put("balance_minor",entry.balance).put("amount_minor",entry.amount));
                if (batch.length()==80) {
                    send(token,batch,cancelled);
                    batch = new JSONArray();
                }
            }
        }
        if (batch.length()>0) send(token,batch,cancelled);
        if (!cancelled.get() && token.equals(prefs(this).getString("session",null))) {
            settings.edit().putLong("start",start).putLong("watermark",nextWatermark)
                .putStringSet("sent",current).putLong("checked",System.currentTimeMillis())
                .remove("error").apply();
        }
    }

    private void send(String token, JSONArray batch, AtomicBoolean cancelled) throws Exception {
        if (cancelled.get() || !active(this) || !token.equals(prefs(this).getString("session",null))) throw new IOException();
        if (!Boolean.TRUE.equals(rpc("app_yiss_sync",new JSONObject().put("p_token",token).put("p_items",batch)))) {
            stop(this);
            throw new IOException();
        }
    }

    @Override public boolean onStartJob(JobParameters params) {
        AtomicBoolean cancelled = new AtomicBoolean();
        jobs.put(params.getJobId(),cancelled);
        String token = prefs(this).getString("session",null);
        new Thread(() -> {
            boolean failed = false;
            try { sync(token,cancelled); }
            catch (Exception error) {
                if (!cancelled.get() && active(this)) {
                    prefs(this).edit().putBoolean("error",true).apply();
                    failed = true;
                }
            }
            boolean retry = failed && params.getJobId()==IMMEDIATE;
            new android.os.Handler(getMainLooper()).post(() -> {
                jobs.remove(params.getJobId(),cancelled);
                if (!cancelled.get()) jobFinished(params,retry);
            });
        },"yiss-bank-sync").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) {
        AtomicBoolean cancelled = jobs.remove(params.getJobId());
        if (cancelled != null) cancelled.set(true);
        return active(this);
    }
}
