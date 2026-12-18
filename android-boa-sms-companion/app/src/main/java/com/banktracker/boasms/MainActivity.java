package com.banktracker.boasms;

import android.Manifest;
import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.DateFormat;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int SMS_PERMISSION_REQUEST = 1001;
    private static final int BACKGROUND = 0xFFF7F5F1;
    private static final int INK = 0xFF231C18;
    private static final int MUTED = 0xFF645A53;
    private static final int BORDER = 0xFFE9E3DA;
    private static final int GOLD = 0xFFFFC85F;
    private static final int ON_GOLD = 0xFF332200;
    private static final int SUCCESS = 0xFF276347;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final SharedPreferences.OnSharedPreferenceChangeListener balanceListener = (prefs, key) -> {
        if (LocalBalance.RECEIVED_AT.equals(key)) refreshBalance();
    };

    private TextView permissionStatus;
    private Button permissionButton;
    private TextView balanceAmount;
    private TextView balanceDate;
    private final java.util.EnumMap<LocalBalance, Button> tabs = new java.util.EnumMap<>(LocalBalance.class);
    private Button pinButton;
    private LocalBalance selectedBalance = LocalBalance.APOLLO;
    private TextView lastStatus;
    private TextView lastExtracted;
    private TextView connectionStatus;
    private EditText apiUrlInput;
    private EditText tokenInput;
    private final SharedPreferences.OnSharedPreferenceChangeListener statusListener = (prefs, key) -> {
        if (SettingsStore.KEY_LAST_STATUS.equals(key)) lastStatus.setText(SettingsStore.getLastStatus(this));
        if (SettingsStore.KEY_LAST_EXTRACTED.equals(key)) lastExtracted.setText(SettingsStore.getLastExtracted(this));
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            String restored = savedInstanceState.getString("selected_balance");
            for (LocalBalance account : LocalBalance.values()) {
                if (account.name().equals(restored)) selectedBalance = account;
            }
        }
        buildUi();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        outState.putString("selected_balance", selectedBalance.name());
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onStart() {
        super.onStart();
        for (LocalBalance account : LocalBalance.values()) account.preferences(this).registerOnSharedPreferenceChangeListener(balanceListener);
        SettingsStore.getPrefs(this).registerOnSharedPreferenceChangeListener(statusListener);
        refreshBalance();
        lastStatus.setText(SettingsStore.getLastStatus(this));
        lastExtracted.setText(SettingsStore.getLastExtracted(this));
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshPermissions();
        refreshInbox();
        SmsDelivery.schedule(this);
    }

    @Override
    protected void onStop() {
        for (LocalBalance account : LocalBalance.values()) account.preferences(this).unregisterOnSharedPreferenceChangeListener(balanceListener);
        SettingsStore.getPrefs(this).unregisterOnSharedPreferenceChangeListener(statusListener);
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        executor.shutdown();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == SMS_PERMISSION_REQUEST) {
            refreshPermissions();
            refreshInbox();
            SmsDelivery.schedule(this);
        }
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BACKGROUND);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        LinearLayout root = column();
        root.setFocusableInTouchMode(true);
        root.setPadding(dp(20), dp(18), dp(20), dp(24));
        scroll.addView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            scroll.setOnApplyWindowInsetsListener((view, insets) -> {
                var bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                var keyboard = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
                return insets;
            });
        }

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.companion_icon);
        header.addView(icon, new LinearLayout.LayoutParams(dp(46), dp(46)));
        TextView title = text(getString(R.string.app_name), 20, INK, "sans-serif-medium");
        LinearLayout.LayoutParams headerTitle = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        headerTitle.setMarginStart(dp(12));
        header.addView(title, headerTitle);
        add(root, header, 0);

        LinearLayout hero = column();
        GradientDrawable gradient = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[] { 0xFF26211D, 0xFF3E2D22 });
        gradient.setCornerRadius(dp(24));
        hero.setBackground(gradient);
        hero.setPadding(dp(20), dp(20), dp(20), dp(20));
        LinearLayout balanceTabs = new LinearLayout(this);
        for (LocalBalance account : LocalBalance.values()) {
            Button tab = button(getString(account.name), false, () -> selectBalance(account));
            tab.setPadding(dp(4), 0, dp(4), 0);
            tab.setSingleLine();
            tab.setAutoSizeTextTypeUniformWithConfiguration(10, 14, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(44), 1);
            if (!tabs.isEmpty()) params.setMarginStart(dp(6));
            tabs.put(account, tab);
            balanceTabs.addView(tab, params);
        }
        add(hero, balanceTabs, 0);
        add(hero, text(getString(R.string.balance_label), 13, 0xFFE8DBCE, "sans-serif"), 16);
        balanceAmount = text("", 33, Color.WHITE, "sans-serif-black");
        balanceAmount.setMaxLines(1);
        balanceAmount.setAutoSizeTextTypeUniformWithConfiguration(16, 33, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        add(hero, balanceAmount, 3);
        balanceDate = text("", 12, 0xFFE8DBCE, "sans-serif");
        add(hero, balanceDate, 9);
        GestureDetector balanceSwipe = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent event) {
                return true;
            }

            @Override
            public boolean onFling(MotionEvent start, MotionEvent end, float velocityX, float velocityY) {
                if (start == null) return false;
                float dx = end.getX() - start.getX();
                if (Math.abs(dx) < dp(48) || Math.abs(dx) <= Math.abs(end.getY() - start.getY())) return false;
                LocalBalance[] accounts = LocalBalance.values();
                int next = selectedBalance.ordinal() + (dx < 0 ? 1 : -1);
                selectBalance(accounts[Math.floorMod(next, accounts.length)]);
                return true;
            }
        });
        hero.setOnTouchListener((view, event) -> balanceSwipe.onTouchEvent(event));
        add(root, hero, 18);

        LinearLayout widget = section("Home screen widget");
        add(widget, text("Tap the Apollo card to switch between BOA and Dashen. Tap the eye to hide or show all balances. For a third swipeable card, hold the stack, choose Edit stack and add Dashen Balance.", 14, MUTED, "sans-serif"), 5);
        pinButton = button("", true, () -> {
            if (!BalanceWidget.requestPin(this, selectedBalance)) {
                Toast.makeText(this, "Open Widgets and find " + getString(selectedBalance.name) + " Balance.", Toast.LENGTH_LONG).show();
            }
        });
        add(widget, pinButton, 13);
        add(root, widget, 14);

        android.content.Intent alerts = new android.content.Intent().setClassName(this, getPackageName() + ".AlertSettings");
        if (getPackageManager().resolveActivity(alerts, 0) != null) {
            add(root, button("Enku transaction alerts", false, () -> startActivity(alerts)), 14);
        }

        LinearLayout sms = section("SMS activity");
        permissionStatus = text("", 14, MUTED, "sans-serif");
        add(sms, permissionStatus, 5);
        permissionButton = button("Allow SMS access", true, () -> requestPermissions(
            new String[] { Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS }, SMS_PERMISSION_REQUEST));
        add(sms, permissionButton, 10);
        add(sms, button("Refresh balances from SMS", false, () -> {
            refreshInbox();
            if (SmsInbox.canRead(this)) Toast.makeText(this, "Checking BOA, Telebirr and Dashen messages…", Toast.LENGTH_SHORT).show();
        }), 10);
        lastExtracted = text("", 13, MUTED, "sans-serif");
        add(sms, disclosure("Latest SMS details", lastExtracted), 6);
        add(root, sms, 14);

        LinearLayout delivery = section("Sync and delivery");
        lastStatus = text("", 14, MUTED, "sans-serif");
        add(delivery, lastStatus, 5);
        if (!BuildConfig.DASHEN_KEY.isEmpty()) {
            add(delivery, text("Dashen Bank • Automatic sync", 15, MUTED, "sans-serif"), 14);
            add(delivery, text("The latest Dashen transaction and future alerts update Dawit’s account. Only amounts, balances, direction, time and a duplicate check are sent.", 13, MUTED, "sans-serif"), 4);
        }
        add(delivery, button("Send latest SMS update", false, this::sendLatest), 12);
        add(delivery, button("Sync Apollo transactions", false, this::syncLastMonth), 6);
        add(delivery, button("Retry queued SMS", false, () -> {
            SmsDelivery.retry(this);
            postDeliveryStatus("Retry requested. Queued SMS will send when connected.");
        }), 6);
        add(root, delivery, 14);

        LinearLayout connection = section("Connection");
        LinearLayout connectionForm = column();
        apiUrlInput = field(connectionForm, "Backend URL", SettingsStore.getApiUrl(this),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        tokenInput = field(connectionForm, "SMS API token", SettingsStore.getApiToken(this),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        add(connectionForm, button("Save connection", true, this::saveConnection), 12);
        connectionStatus = text("", 13, MUTED, "sans-serif");
        connectionStatus.setVisibility(View.GONE);
        add(connectionForm, connectionStatus, 9);
        add(connection, disclosure("Connection settings", connectionForm), 6);
        add(root, connection, 14);

        setContentView(scroll);
    }

    private void refreshPermissions() {
        boolean read = SmsInbox.canRead(this);
        boolean receive = checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
        permissionStatus.setText(read && receive ? "SMS access active"
            : "Allow SMS access to read your balance and receive new updates.");
        permissionStatus.setTextColor(read && receive ? SUCCESS : MUTED);
        permissionButton.setVisibility(read && receive ? View.GONE : View.VISIBLE);
    }

    private void selectBalance(LocalBalance account) {
        selectedBalance = account;
        refreshBalance();
    }

    private void styleBalanceTab(Button tab, boolean selected) {
        tab.setSelected(selected);
        tab.setTextColor(selected ? ON_GOLD : 0xFFF3E8DC);
        tab.setBackground(new RippleDrawable(ColorStateList.valueOf(0x27FFFFFF),
            rounded(selected ? GOLD : 0xFF4E3D33, 12, selected ? GOLD : 0xFF69584E), null));
    }

    private void refreshBalance() {
        tabs.forEach((account, tab) -> styleBalanceTab(tab, selectedBalance == account));
        pinButton.setText(getString(R.string.pin_account, getString(selectedBalance.name)));
        LocalBalance.Snapshot snapshot = selectedBalance.latest(this);
        balanceAmount.setText(snapshot.displayAmount(this));
        balanceDate.setText(snapshot.receivedAt > 0
            ? "SMS received " + DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(new Date(snapshot.receivedAt))
            : "Waiting for a balance SMS");
    }

    private void refreshInbox() {
        if (!SmsInbox.canRead(this)) return;
        executor.execute(() -> {
            try {
                SmsInbox.readLatestDashen(this);
            } catch (RuntimeException error) {
                android.util.Log.w("MainActivity", "Could not read Dashen SMS", error);
            }
            try {
                SmsInbox.readLatestTelebirr(this);
            } catch (RuntimeException error) {
                android.util.Log.w("MainActivity", "Could not read Telebirr SMS", error);
            }
            try {
                SmsInbox.Entry latest = SmsInbox.readLatest(this);
                SettingsStore.setLastExtracted(this, latest == null ? "No BOA account update found in your inbox." : latest.summary());
            } catch (RuntimeException error) {
                SettingsStore.setLastExtracted(this, "Could not read your SMS inbox.");
            }
        });
    }

    private void sendLatest() {
        if (!requireInbox()) return;
        postDeliveryStatus("Checking the latest BOA SMS…");
        executor.execute(() -> {
            try {
                SmsInbox.Entry latest = SmsInbox.readLatest(this);
                if (latest == null) {
                    postDeliveryStatus("No BOA account update found in your inbox.");
                    return;
                }
                latest.enqueue(this, false);
                postDeliveryStatus("Latest BOA SMS queued for delivery.");
                SmsDelivery.schedule(this);
            } catch (Exception error) {
                postDeliveryStatus("Could not queue the latest BOA SMS.");
            }
        });
    }

    private void syncLastMonth() {
        if (!requireInbox()) return;
        postDeliveryStatus("Checking BOA messages from the last month…");
        executor.execute(() -> {
            int queued = 0;
            try {
                SmsInbox.readLatest(this);
                List<SmsInbox.Entry> transactions = SmsInbox.recentTransactions(this);
                for (SmsInbox.Entry entry : transactions) {
                    entry.enqueue(this, true);
                    queued++;
                }
                postDeliveryStatus(queued == 0 ? "No BOA transactions found in the last month."
                    : "Queued " + queued + (queued == 1 ? " Apollo transaction." : " Apollo transactions."));
            } catch (Exception error) {
                postDeliveryStatus("Sync stopped after queuing " + queued + " transactions. Try again to finish.");
            } finally {
                if (queued > 0) SmsDelivery.schedule(this);
            }
        });
    }

    private boolean requireInbox() {
        if (SmsInbox.canRead(this)) return true;
        postDeliveryStatus("Allow SMS access to read your inbox.");
        return false;
    }

    private void postDeliveryStatus(String message) {
        SettingsStore.setLastStatus(this, message);
    }

    private void saveConnection() {
        SettingsStore.saveConnection(this, apiUrlInput.getText().toString(), tokenInput.getText().toString());
        SmsDelivery.schedule(this);
        connectionStatus.setVisibility(View.VISIBLE);
        connectionStatus.setTextColor(MUTED);
        connectionStatus.setText("Connecting…");
        executor.execute(() -> {
            boolean reachable;
            try {
                ApiClient.fetchAccountState(this);
                reachable = true;
            } catch (Exception error) {
                reachable = false;
            }
            boolean connected = reachable;
            runOnUiThread(() -> {
                connectionStatus.setTextColor(connected ? SUCCESS : MUTED);
                connectionStatus.setText(connected ? "Connection saved. Backend reachable."
                    : "Settings saved. Could not reach the backend.");
            });
        });
    }

    private LinearLayout section(String title) {
        LinearLayout section = column();
        section.setBackground(rounded(Color.WHITE, 20, BORDER));
        section.setPadding(dp(16), dp(15), dp(16), dp(15));
        add(section, text(title, 17, INK, "sans-serif-medium"), 0);
        return section;
    }

    private View disclosure(String label, View content) {
        LinearLayout layout = column();
        content.setVisibility(View.GONE);
        Button button = button(label + "  ▾", false);
        button.setOnClickListener(view -> {
            boolean open = content.getVisibility() == View.VISIBLE;
            content.setVisibility(open ? View.GONE : View.VISIBLE);
            button.setText(label + (open ? "  ▾" : "  ▴"));
        });
        add(layout, button, 0);
        add(layout, content, 10);
        return layout;
    }

    private EditText field(LinearLayout parent, String label, String value, int inputType) {
        TextView caption = text(label, 13, MUTED, "sans-serif-medium");
        EditText input = new EditText(this);
        input.setId(View.generateViewId());
        caption.setLabelFor(input.getId());
        add(parent, caption, 10);
        input.setInputType(inputType);
        input.setText(value);
        input.setTextSize(14);
        input.setTextColor(INK);
        input.setSingleLine(true);
        input.setPadding(dp(12), dp(11), dp(12), dp(11));
        input.setBackground(rounded(BACKGROUND, 12, BORDER));
        add(parent, input, 4);
        return input;
    }

    private Button button(String label, boolean primary, Runnable action) {
        Button button = button(label, primary);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private Button button(String label, boolean primary) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(14);
        button.setAllCaps(false);
        button.setLetterSpacing(0);
        button.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        button.setTextColor(primary ? ON_GOLD : INK);
        button.setMinHeight(dp(46));
        button.setPadding(dp(12), dp(7), dp(12), dp(7));
        button.setStateListAnimator(null);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x19000000),
            rounded(primary ? GOLD : BACKGROUND, 13, primary ? GOLD : BORDER), null));
        return button;
    }

    private TextView text(String value, int sp, int color, String font) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(sp);
        text.setTextColor(color);
        text.setTypeface(Typeface.create(font, Typeface.NORMAL));
        text.setIncludeFontPadding(false);
        return text;
    }

    private GradientDrawable rounded(int fill, int radius, int stroke) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(fill);
        background.setCornerRadius(dp(radius));
        background.setStroke(dp(1), stroke);
        return background;
    }

    private LinearLayout column() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        return column;
    }

    private void add(LinearLayout target, View child, int top) {
        LinearLayout.LayoutParams dimensions = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dimensions.topMargin = dp(top);
        target.addView(child, dimensions);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
