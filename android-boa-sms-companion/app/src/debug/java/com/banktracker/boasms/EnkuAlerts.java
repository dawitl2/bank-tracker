package com.banktracker.boasms;

import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.function.BooleanSupplier;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class EnkuAlerts extends Application implements SmsSyncJob.AlertCheck {
    private static final String ACTIVITY = "enku_changes";
    private NotificationManager manager;

    @Override public void onCreate() {
        super.onCreate();
        manager = getSystemService(NotificationManager.class);
        if (manager.getNotificationChannel("enku_connection") != null) {
            manager.cancel(41);
            manager.deleteNotificationChannel("enku_connection");
        }
        manager.createNotificationChannel(new NotificationChannel(ACTIVITY, "Enku transactions", NotificationManager.IMPORTANCE_HIGH));
    }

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
        NotificationManager notifications = c.getSystemService(NotificationManager.class);
        for (android.service.notification.StatusBarNotification item : notifications.getActiveNotifications()) {
            if (ACTIVITY.equals(item.getNotification().getChannelId())) notifications.cancel(item.getTag(), item.getId());
        }
        revoke(old);
    }

    private Notification.Builder notification(String channel) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, AlertSettings.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_bank_alert)
                .setVisibility(Notification.VISIBILITY_SECRET).setContentIntent(open);
    }

    private boolean active(String session) {
        NotificationChannel channel = manager.getNotificationChannel(ACTIVITY);
        return session != null && session.equals(token(this)) && manager.areNotificationsEnabled()
                && channel != null && channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    // Periodic recovery and immediate SMS jobs can overlap. Never fetch twice
    // for the same check, and leave ordinary SMS broadcasts local to their bank.
    @Override public synchronized void checkAlerts(boolean periodic, BooleanSupplier stopped) throws Exception {
        String session = token(this);
        if (!active(session) || stopped.getAsBoolean()) return;
        if (!periodic && prefs(this).contains("lastCheck")) return;
        JSONObject args = new JSONObject().put("p_token", session);
        if (!isDawit(BankRpc.rpc("app_profile_session", args))) {
            synchronized (EnkuAlerts.class) {
                if (active(session)) disconnect(this);
            }
            return;
        }
        if (stopped.getAsBoolean() || !active(session)) return;
        JSONObject history = (JSONObject) BankRpc.rpc("app_enku_balances", args);
        JSONArray rows = history.getJSONArray("events");
        long since = prefs(this).getLong("since", Long.MAX_VALUE);
        Set<String> seen = new HashSet<>(prefs(this).getStringSet("seen", java.util.Collections.emptySet()));
        Bitmap portrait = null;
        // Latest first from the RPC. Post in chronological order after a missed check.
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
                if (stopped.getAsBoolean() || !active(session)) return;
                manager.notify(id, 42, alert);
                seen.add(id);
                prefs(this).edit().putStringSet("seen", new HashSet<>(seen)).apply();
            }
        }
        synchronized (EnkuAlerts.class) {
            if (!stopped.getAsBoolean() && active(session)) {
                prefs(this).edit().putLong("lastCheck", System.currentTimeMillis()).apply();
            }
        }
    }
}
