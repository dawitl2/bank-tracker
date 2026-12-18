package com.banktracker.boasms;

import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.IBinder;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class EnkuAlerts extends Service {
    private static final String STREAM = "https://bank-backend-anhp.onrender.com/balances/enku-alerts";
    private static final String LIVE = "enku_connection", ACTIVITY = "enku_changes";
    private static final int STATUS_ID = 41;
    private volatile boolean stopped;
    private volatile HttpURLConnection connection;
    private Thread worker;
    private NotificationManager manager;
    private Bitmap portrait;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("dawit_alerts", MODE_PRIVATE);
    }

    static String token(Context c) {
        if (c.getSharedPreferences("yiss_sync", MODE_PRIVATE).contains("session")) return null;
        return prefs(c).getString("token", null);
    }

    static boolean isDawit(Object result) {
        JSONObject profile = result instanceof JSONObject ? ((JSONObject) result).optJSONObject("profile") : null;
        return profile != null && "dawit".equals(profile.optString("username"));
    }

    static void start(Context c) {
        if (token(c) != null && c.getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            c.startForegroundService(new Intent(c, EnkuAlerts.class));
        }
    }

    static void revoke(String session) {
        if (session == null) return;
        new Thread(() -> {
            try { BankRpc.rpc("app_profile_sign_out", new JSONObject().put("p_token", session)); }
            catch (Exception ignored) { /* Local access is already cleared. */ }
        }, "alert-sign-out").start();
    }

    static synchronized void disconnect(Context c) {
        String old = token(c);
        prefs(c).edit().clear().apply();
        c.stopService(new Intent(c, EnkuAlerts.class));
        NotificationManager notifications = c.getSystemService(NotificationManager.class);
        for (android.service.notification.StatusBarNotification item : notifications.getActiveNotifications()) {
            if (ACTIVITY.equals(item.getNotification().getChannelId())) notifications.cancel(item.getTag(), item.getId());
        }
        revoke(old);
    }

    public static final class Restart extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) { start(context); }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private Notification.Builder notification(String channel) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, AlertSettings.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_bank_alert)
                .setVisibility(Notification.VISIBILITY_SECRET).setContentIntent(open);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (worker != null) return START_STICKY;
        manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(LIVE, "Alert connection", NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel(ACTIVITY, "Enku transactions", NotificationManager.IMPORTANCE_HIGH));
        startForeground(STATUS_ID, notification(LIVE).setOngoing(true).setShowWhen(false)
                .setContentTitle("Bank Tracker").setContentText("Listening for bank updates").build());
        String session = token(this);
        if (session == null) { stopSelf(); return START_NOT_STICKY; }
        worker = new Thread(() -> listen(session), "enku-stream");
        worker.start();
        return START_STICKY;
    }

    @Override public void onDestroy() {
        stopped = true;
        if (worker != null) worker.interrupt();
        HttpURLConnection current = connection;
        if (current != null) new Thread(current::disconnect).start();
        super.onDestroy();
    }

    private boolean active(String session) {
        return !stopped && session.equals(token(this)) && manager.areNotificationsEnabled();
    }

    private void listen(String session) {
        int delay = 5;
        while (active(session)) {
            try {
                HttpURLConnection stream = (HttpURLConnection) new URL(STREAM).openConnection();
                connection = stream;
                stream.setInstanceFollowRedirects(false);
                stream.setConnectTimeout(20000);
                stream.setReadTimeout(85000);
                stream.setRequestProperty("Accept", "text/event-stream");
                stream.setRequestProperty("x-profile-session", session);
                if (stream.getResponseCode() != 200) throw new java.io.IOException();
                try (BufferedReader lines = new BufferedReader(new InputStreamReader(stream.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while (active(session) && (line = lines.readLine()) != null) {
                        if ("data: sync".equals(line)) {
                            sync(session);
                            delay = 5;
                        }
                    }
                }
            } catch (Exception unavailable) {
                // Catch up even if the stream is sleeping or behind a buffering proxy.
                try { if (active(session)) sync(session); } catch (Exception ignored) { }
            } finally {
                if (connection != null) connection.disconnect();
                connection = null;
            }
            if (!active(session)) break;
            try { Thread.sleep(delay * 1000L); } catch (InterruptedException interrupted) { return; }
            delay = Math.min(delay * 2, 300);
        }
        if (!stopped) stopSelf();
    }

    private void sync(String session) throws Exception {
        JSONObject args = new JSONObject().put("p_token", session);
        if (!isDawit(BankRpc.rpc("app_profile_session", args))) {
            synchronized (EnkuAlerts.class) {
                if (active(session)) disconnect(this);
            }
            return;
        }
        JSONObject history = (JSONObject) BankRpc.rpc("app_enku_balances", args);
        JSONArray rows = history.getJSONArray("events");
        long since = prefs(this).getLong("since", Long.MAX_VALUE);
        Set<String> seen = new HashSet<>(prefs(this).getStringSet("seen", java.util.Collections.emptySet()));
        // Latest first from the RPC. Post in chronological order on reconnect.
        for (int i = rows.length() - 1; i >= 0; --i) {
            JSONObject row = rows.getJSONObject(i);
            String id = row.getString("id");
            if (seen.contains(id) || row.optBoolean("manual") || !row.optBoolean("net_change")) continue;
            long when = OffsetDateTime.parse(row.getString("sms_received_at")).toInstant().toEpochMilli();
            if (when < since) continue;
            String bank = switch (row.getString("bank")) {
                case "bank_of_abyssinia" -> "Bank of Abyssinia";
                case "telebirr" -> "Telebirr";
                case "cbe" -> "CBE";
                default -> null;
            };
            String kind = row.getString("transaction_type");
            if (bank == null || !("withdrawal".equals(kind) || "deposit".equals(kind))) continue;
            String text = String.format(Locale.US, "%s ETB %,.2f  ·  Balance ETB %,.2f",
                    "deposit".equals(kind) ? "Net increase" : "Net decrease",
                    row.getDouble("amount"), row.getDouble("balance_after"));
            if (portrait == null) portrait = Bitmap.createScaledBitmap(
                    BitmapFactory.decodeResource(getResources(), R.drawable.enku), 144, 144, true);
            Notification alert = notification(ACTIVITY).setContentTitle("Enku  ·  " + bank)
                    .setLargeIcon(portrait).setWhen(when).setShowWhen(true).setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setOnlyAlertOnce(true).setAutoCancel(true).build();
            synchronized (EnkuAlerts.class) {
                if (!active(session)) return;
                manager.notify(id, 42, alert);
                seen.add(id);
                prefs(this).edit().putStringSet("seen", new HashSet<>(seen)).apply();
            }
        }
    }
}
