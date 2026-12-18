package com.banktracker.boasms;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import org.json.JSONObject;

public final class AlertSettings extends Activity {
    private TextView status;
    private EditText password;
    private Button action;
    private boolean busy;
    private boolean visible;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(22 * getResources().getDisplayMetrics().density);
        page.setPadding(padding, padding, padding, padding);
        scroll.addView(page);
        Button back = new Button(this);
        back.setText("‹  Back");
        back.setAllCaps(false);
        back.setOnClickListener(v -> finish());
        page.addView(back, -2, -2);
        TextView heading = new TextView(this);
        heading.setText("Enku transaction alerts");
        heading.setTextSize(24);
        heading.setPadding(0, padding, 0, padding / 2);
        page.addView(heading);
        TextView info = new TextView(this);
        info.setTextSize(16);
        info.setText("Dawit only   ·   BOA, CBE and Telebirr\n\nGet Enku’s net change and balance after a Shortcut updates a card. Checks run with the phone’s scheduled sync, about every 15 minutes. Android may delay them while idle. This phone signs in separately from the website.");
        page.addView(info);
        status = new TextView(this);
        status.setPadding(0, padding, 0, padding / 2);
        page.addView(status);
        password = new EditText(this);
        password.setHint("Dawit’s Bank Tracker password");
        password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        password.setSaveEnabled(false);
        page.addView(password);
        action = new Button(this);
        action.setAllCaps(false);
        action.setOnClickListener(v -> {
            if (EnkuAlerts.token(this) != null) {
                EnkuAlerts.disconnect(this);
                render();
            } else if (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
            } else signIn();
        });
        page.addView(action);
        Button permissions = new Button(this);
        permissions.setText("Notification settings");
        permissions.setAllCaps(false);
        permissions.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())));
        page.addView(permissions);
        setContentView(scroll);
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        if (!busy) render();
    }

    @Override protected void onPause() {
        visible = false;
        super.onPause();
    }

    private void render() {
        boolean active = EnkuAlerts.token(this) != null;
        password.setVisibility(active ? View.GONE : View.VISIBLE);
        action.setText(active ? "Turn off alerts and sign out" : "Enable alerts as Dawit");
        status.setText(active ? "Signed in as Dawit" : "Sign in to start with new transactions.");
        if (getSharedPreferences("yiss_sync", MODE_PRIVATE).contains("session")) {
            status.setText("Alerts are unavailable while Yiss is signed in on this phone.");
            password.setVisibility(View.GONE);
            action.setEnabled(false);
            return;
        }
        if (active && !getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            status.setText("Notifications are off. Use Notification settings to resume alerts.");
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == 1 && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) signIn();
    }

    private void signIn() {
        if (!getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            status.setText("Allow notifications in Notification settings first.");
            return;
        }
        String secret = password.getText().toString();
        if (secret.isEmpty()) { password.requestFocus(); return; }
        password.setText("");
        busy = true;
        action.setEnabled(false);
        status.setText("Checking Dawit’s account…");
        new Thread(() -> {
            String session = null;
            try {
                Object reply = BankRpc.rpc("app_profile_sign_in", new JSONObject()
                        .put("p_username", "dawit").put("p_password", secret));
                if (EnkuAlerts.isDawit(reply)) session = ((JSONObject) reply).optString("token");
            } catch (Exception ignored) { /* Never log credentials. */ }
            String verified = session;
            runOnUiThread(() -> {
                busy = false;
                action.setEnabled(true);
                if (!visible || isFinishing() || isDestroyed()) {
                    EnkuAlerts.revoke(verified);
                    return;
                }
                if (verified == null || !verified.matches("[0-9a-f]{64}")) {
                    status.setText("Couldn’t sign in. Check the password and connection.");
                    return;
                }
                EnkuAlerts.prefs(this).edit().clear().putString("token", verified)
                        .putLong("since", System.currentTimeMillis()).apply();
                SmsDelivery.schedule(this);
                render();
            });
        }, "alert-sign-in").start();
    }
}
