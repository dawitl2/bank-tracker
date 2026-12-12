package com.banktracker.boasms;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import org.json.JSONObject;
import java.text.DateFormat;
import java.util.Date;

public final class YissActivity extends Activity {
    private static final int INK=0xff182b26, GREEN=0xff086651, MUTED=0xff475f58;
    private LinearLayout column;
    private EditText password;
    private Button connect;
    private CheckBox consent;
    private TextView status;
    private final SharedPreferences.OnSharedPreferenceChangeListener listener = (prefs,key) -> {
        if ("session".equals(key) || key==null) render();
        else refresh();
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        render();
    }
    @Override protected void onResume() {
        super.onResume();
        YissJob.prefs(this).registerOnSharedPreferenceChangeListener(listener);
        refresh();
    }
    @Override protected void onPause() {
        YissJob.prefs(this).unregisterOnSharedPreferenceChangeListener(listener);
        super.onPause();
    }
    private int dp(int n) {return Math.round(n*getResources().getDisplayMetrics().density);}
    private void add(View view,int top) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1,-2);
        p.topMargin=dp(top);
        column.addView(view,p);
    }
    private TextView text(String value,int size,int color,int top,boolean bold) {
        TextView v = new TextView(this);
        v.setText(value);
        v.setTextColor(color);
        v.setTextSize(size);
        v.setLineSpacing(dp(3),1);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        add(v,top);
        return v;
    }
    private Button action(String label,boolean primary,View.OnClickListener listener) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(primary ? 0xffffffff : GREEN);
        b.setMinHeight(dp(52));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(16));
        bg.setColor(primary ? GREEN : 0xffdeeee7);
        b.setBackground(bg);
        b.setOnClickListener(listener);
        add(b,14);
        return b;
    }
    private void render() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xfff6f9f7);
        scroll.setFitsSystemWindows(true);
        column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(dp(24),dp(38),dp(24),dp(44));
        scroll.addView(column);
        setContentView(scroll);
        boolean linked = YissJob.prefs(this).contains("session");
        text("BANK TRACK    /    @yiss",14,GREEN,4,true);
        text(linked ? "Bank sync" : "Welcome, Yiss",30,INK,14,true);
        text("Commercial Bank of Ethiopia\nBank of Abyssinia",18,INK,20,true);
        text("Bank Track reads balance alerts from CBE and BOA on this phone. It starts with the latest balance for each bank. Only alerts received after you enable sync are added to history.",15,MUTED,16,false);
        text("Your balances, amounts, transaction types, dates and duplicate checks go to Bank Track. You and Dawit can view them. Full texts and receipt links stay on this phone.",15,MUTED,12,false);
        status=text("",15,GREEN,14,true);
        if (!linked) {
            password=new EditText(this);
            password.setHint("Bank Track password");
            password.setHintTextColor(MUTED);
            password.setTextColor(INK);
            password.setSingleLine(true);
            password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            password.setSaveEnabled(false);
            add(password,4);
            consent=new CheckBox(this);
            consent.setText("I agree to sync my bank alerts and share these details with Dawit.");
            consent.setTextColor(INK);
            consent.setTextSize(15);
            add(consent,10);
            connect=action("Sign in and enable sync",true,v -> {
                if (!consent.isChecked() || password.length()==0) {
                    status.setText("Enter your password and review sharing to continue.");
                    return;
                }
                requestPermissions(new String[]{Manifest.permission.READ_SMS,Manifest.permission.RECEIVE_SMS},1);
            });
        } else {
            action("Sync now",true,v -> {
                if (YissJob.active(this)) { YissJob.schedule(this); status.setText("Sync scheduled"); }
                else requestPermissions(new String[]{Manifest.permission.READ_SMS,Manifest.permission.RECEIVE_SMS},1);
            });
            action("Stop sharing and sign out",false,v -> {
                String token = YissJob.prefs(this).getString("session",null);
                YissJob.stop(this);
                render();
                new Thread(() -> {
                    try { BankRpc.rpc("app_profile_sign_out",new JSONObject().put("p_token",token)); }
                    catch (Exception ignored) { /* Local sync is already stopped. */ }
                }).start();
            });
            text("Stopping sync leaves existing records in Bank Track.",14,MUTED,12,false);
        }
        action("Open balances",false,v -> startActivity(new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://bank-tracker-three.vercel.app/settings/accounts"))));
        refresh();
    }
    private void refresh() {
        SharedPreferences prefs=YissJob.prefs(this);
        if (!prefs.contains("session")) return;
        long time=prefs.getLong("checked",0);
        status.setText(!YissJob.active(this) ? "Paused. Tap Sync now to allow SMS access." :
            prefs.getBoolean("error",false) ? "Could not sync. Will retry automatically." :
            time==0 ? "Waiting for first sync" : "Last checked " + DateFormat.getDateTimeInstance().format(new Date(time)));
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants) {
        super.onRequestPermissionsResult(code,names,grants);
        if (code!=1 || grants.length!=2 || grants[0]!=0 || grants[1]!=0) {
            status.setText("Sync is off. SMS access is required to read bank alerts.");
            return;
        }
        if (YissJob.active(this)) { YissJob.schedule(this); refresh(); return; }
        if (consent==null || !consent.isChecked() || password.length()==0) return;
        String secret=password.getText().toString();
        password.setText("");
        connect.setEnabled(false);
        consent.setEnabled(false);
        status.setText("Signing in…");
        new Thread(() -> {
            try {
                JSONObject login=(JSONObject)BankRpc.rpc("app_profile_sign_in",
                    new JSONObject().put("p_username","yiss").put("p_password",secret));
                if (!"yiss".equals(login.getJSONObject("profile").getString("username"))) throw new Exception();
                YissJob.prefs(this).edit().putString("session",login.getString("token")).commit();
                YissJob.schedule(this);
                runOnUiThread(this::render);
            } catch(Exception error) {
                runOnUiThread(() -> {
                    connect.setEnabled(true);
                    consent.setEnabled(true);
                    status.setText("Sign-in failed. Check your connection and password.");
                });
            }
        }).start();
    }
}
