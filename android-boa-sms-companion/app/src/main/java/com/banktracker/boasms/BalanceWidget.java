package com.banktracker.boasms;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.util.SizeF;
import android.util.TypedValue;
import android.widget.RemoteViews;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class BalanceWidget extends AppWidgetProvider {
    private static final String TOGGLE = "com.banktracker.boasms.TOGGLE_WIDGET_BALANCE";
    private static final String NEXT_ACCOUNT = "com.banktracker.boasms.NEXT_WIDGET_ACCOUNT";

    static boolean requestPin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(component(context), null, null);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        if (ids.length == 0 || !SmsInbox.canRead(context)) return;
        boolean loadApollo = LocalBalance.APOLLO.latest(context).amount == null;
        boolean loadTelebirr = LocalBalance.TELEBIRR.latest(context).amount == null;
        if (!loadApollo && !loadTelebirr) return;

        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                if (loadTelebirr) SmsInbox.readLatestTelebirr(context);
                if (loadApollo) SmsInbox.readLatest(context);
            } catch (RuntimeException error) {
                Log.w("BalanceWidget", "Could not read the SMS inbox", error);
            } finally {
                result.finish();
            }
        }, "balance-widget-inbox").start();
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (!TOGGLE.equals(action) && !NEXT_ACCOUNT.equals(action)) {
            super.onReceive(context, intent);
            return;
        }

        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        var info = manager.getAppWidgetInfo(id);
        if (info == null || !component(context).equals(info.provider)) return;

        SharedPreferences preferences = widgetPreferences(context);
        String key = TOGGLE.equals(action) ? String.valueOf(id) : accountKey(id);
        preferences.edit().putBoolean(key, !preferences.getBoolean(key, false)).apply();
        render(context, manager, id);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor editor = widgetPreferences(context).edit();
        for (int id : ids) editor.remove(String.valueOf(id)).remove(accountKey(id));
        editor.apply();
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(component(context))) render(context, manager, id);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        SharedPreferences preferences = widgetPreferences(context);
        boolean hidden = preferences.getBoolean(String.valueOf(id), false);
        LocalBalance account = preferences.getBoolean(accountKey(id), false) ? LocalBalance.TELEBIRR : LocalBalance.APOLLO;
        String amount = hidden ? context.getString(R.string.balance_hidden) : account.latest(context).displayAmount(context);
        PendingIntent toggle = widgetAction(context, id, TOGGLE);
        PendingIntent next = widgetAction(context, id, NEXT_ACCOUNT);

        Bundle options = manager.getAppWidgetOptions(id);
        RemoteViews views = content(context, account, hidden, amount, toggle, next);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            List<SizeF> sizes = widgetSizes(options);
            Map<SizeF, RemoteViews> layouts = new LinkedHashMap<>();
            if (sizes != null) {
                for (SizeF size : sizes) {
                    if (layouts.size() == 16) break;
                    if (size.getWidth() <= 0 || size.getHeight() <= 0) continue;
                    RemoteViews sized = content(context, account, hidden, amount, toggle, next);
                    fit(context, sized, size.getWidth(), size.getHeight(), amount);
                    layouts.put(size, sized);
                }
            }

            if (layouts.isEmpty()) {
                float width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
                float height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
                if (width > 0 && height > 0) fit(context, views, width, height, amount);
            } else {
                views = new RemoteViews(layouts);
            }
        }
        manager.updateAppWidget(id, views);
    }

    @SuppressWarnings("deprecation")
    private static List<SizeF> widgetSizes(Bundle options) {
        String key = AppWidgetManager.OPTION_APPWIDGET_SIZES;
        return Build.VERSION.SDK_INT >= 33 ? options.getParcelableArrayList(key, SizeF.class)
            : options.getParcelableArrayList(key);
    }

    private static RemoteViews content(Context context, LocalBalance account, boolean hidden, String amount,
        PendingIntent toggle, PendingIntent next) {
        LocalBalance other = account == LocalBalance.APOLLO ? LocalBalance.TELEBIRR : LocalBalance.APOLLO;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.balance_widget);
        views.setImageViewResource(R.id.widget_card, account.artwork);
        views.setContentDescription(R.id.widget_card, context.getString(account.artworkDescription));
        views.setImageViewResource(R.id.widget_next_card, other.artwork);
        views.setContentDescription(R.id.widget_next, context.getString(R.string.switch_balance_account, context.getString(other.name)));
        views.setOnClickPendingIntent(R.id.widget_next, next);
        views.setTextViewText(R.id.widget_amount, amount);
        views.setImageViewResource(R.id.widget_eye, hidden ? R.drawable.ic_balance_hidden : R.drawable.ic_balance_visible);
        views.setContentDescription(R.id.widget_toggle, context.getString(hidden ? R.string.show_balance : R.string.hide_balance));
        views.setOnClickPendingIntent(R.id.widget_toggle, toggle);
        return views;
    }

    private static void fit(Context context, RemoteViews views, float width, float height, String amount) {
        float scale = Math.min(width, height * 1.5f);
        float sidePadding = scale * 0.048f;
        float toggleWidth = scale * 0.15f;
        float density = context.getResources().getDisplayMetrics().density;
        int sidePx = Math.round(sidePadding * density);
        int verticalPx = Math.round(scale * 0.019f * density);
        int labelInset = Math.round(scale * 0.009f * density);
        int dp = TypedValue.COMPLEX_UNIT_DIP;

        views.setViewPadding(R.id.widget_panel, sidePx, verticalPx, sidePx, verticalPx);
        views.setViewLayoutWidth(R.id.widget_next, Math.min(44, scale * 0.13f), dp);
        views.setViewLayoutWidth(R.id.widget_next_card, scale * 0.65f, dp);
        views.setViewLayoutHeight(R.id.widget_next_card, scale * 0.41f, dp);
        views.setViewLayoutHeight(R.id.widget_divider_space, scale * 0.026f, dp);
        views.setViewPadding(R.id.widget_label, labelInset, Math.round(scale * 0.013f * density), 0, 0);
        views.setTextViewTextSize(R.id.widget_label, dp, scale * 0.040f);
        views.setViewLayoutHeight(R.id.widget_balance_row, scale * 0.105f, dp);
        views.setViewLayoutWidth(R.id.widget_toggle, toggleWidth, dp);
        views.setViewLayoutWidth(R.id.widget_eye, scale * 0.114f, dp);
        views.setViewLayoutHeight(R.id.widget_eye, scale * 0.080f, dp);

        Paint font = new Paint(Paint.ANTI_ALIAS_FLAG);
        font.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        font.setTextSize(scale * 0.092f);
        float available = width - 2 * sidePadding - toggleWidth - labelInset / density;
        float balanceSize = font.getTextSize() * Math.min(1, available / font.measureText(amount));
        views.setTextViewTextSize(R.id.widget_amount, dp, balanceSize);
        views.setViewPadding(R.id.widget_amount, labelInset, 0, 0, 0);
    }

    private static ComponentName component(Context context) {
        return new ComponentName(context, BalanceWidget.class);
    }

    private static PendingIntent widgetAction(Context context, int id, String action) {
        Intent intent = new Intent(context, BalanceWidget.class).setAction(action)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        return PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String accountKey(int id) {
        return "telebirr_" + id;
    }

    private static SharedPreferences widgetPreferences(Context context) {
        return context.getSharedPreferences("apollo_widget_visibility", Context.MODE_PRIVATE);
    }
}
