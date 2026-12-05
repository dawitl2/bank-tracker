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

public class BalanceWidget extends AppWidgetProvider {
    private static final String TOGGLE = "com.banktracker.boasms.TOGGLE_WIDGET_BALANCE";
    private static final String HIDDEN = "hide_balances";

    static boolean requestPin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.isRequestPinAppWidgetSupported()
            && manager.requestPinAppWidget(component(context, LocalBalance.APOLLO), null, null);
    }

    LocalBalance account() {
        return LocalBalance.APOLLO;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        LocalBalance account = account();
        for (int id : ids) render(context, manager, id, account);
        if (ids.length == 0 || account.latest(context).amount != null || !SmsInbox.canRead(context)) return;

        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                if (account == LocalBalance.TELEBIRR) {
                    SmsInbox.readLatestTelebirr(context);
                } else {
                    SmsInbox.readLatest(context);
                }
            } catch (RuntimeException error) {
                Log.w("BalanceWidget", "Could not read the SMS inbox", error);
            } finally {
                result.finish();
            }
        }, "balance-widget-inbox").start();
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id, account());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!TOGGLE.equals(intent.getAction())) {
            super.onReceive(context, intent);
            return;
        }

        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        var info = manager.getAppWidgetInfo(id);
        if (info == null || !component(context, account()).equals(info.provider)) return;
        widgetPreferences(context).edit().putBoolean(HIDDEN, !isHidden(context, manager)).apply();
        updateAll(context);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor editor = widgetPreferences(context).edit();
        for (int id : ids) editor.remove(String.valueOf(id)).remove("telebirr_" + id);
        editor.apply();
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (LocalBalance account : LocalBalance.values()) {
            for (int id : manager.getAppWidgetIds(component(context, account))) render(context, manager, id, account);
        }
    }

    private static void render(Context context, AppWidgetManager manager, int id, LocalBalance account) {
        boolean hidden = isHidden(context, manager);
        String amount = hidden ? context.getString(R.string.balance_hidden) : account.latest(context).displayAmount(context);
        Intent intent = new Intent(TOGGLE).setComponent(component(context, account))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        PendingIntent toggle = PendingIntent.getBroadcast(context, id, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Bundle options = manager.getAppWidgetOptions(id);
        RemoteViews views = content(context, account, hidden, amount, toggle);
        if (Build.VERSION.SDK_INT >= 31) {
            List<SizeF> sizes = widgetSizes(options);
            Map<SizeF, RemoteViews> layouts = new LinkedHashMap<>();
            if (sizes != null) {
                for (SizeF size : sizes) {
                    if (layouts.size() == 16) break;
                    if (size.getWidth() <= 0 || size.getHeight() <= 0) continue;
                    RemoteViews sized = content(context, account, hidden, amount, toggle);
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

    private static RemoteViews content(Context context, LocalBalance account, boolean hidden, String amount, PendingIntent toggle) {
        LocalBalance other = account == LocalBalance.APOLLO ? LocalBalance.TELEBIRR : LocalBalance.APOLLO;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.balance_widget);
        views.setImageViewResource(R.id.widget_card, account.artwork);
        views.setContentDescription(R.id.widget_card, context.getString(account.artworkDescription));
        views.setImageViewResource(R.id.widget_next_card, other.artwork);
        views.setTextViewText(R.id.widget_amount, amount);
        views.setImageViewResource(R.id.widget_eye, hidden ? R.drawable.ic_balance_hidden : R.drawable.ic_balance_visible);
        views.setContentDescription(R.id.widget_toggle, context.getString(hidden ? R.string.show_balance : R.string.hide_balance));
        views.setOnClickPendingIntent(R.id.widget_toggle, toggle);
        return views;
    }

    private static void fit(Context context, RemoteViews views, float width, float height, String amount) {
        float scale = Math.min(width, height * 1.52f);
        float toggleWidth = scale * 0.14f;
        float density = context.getResources().getDisplayMetrics().density;
        int railInset = Math.round(width * 0.054f * density);
        int footerInset = Math.round(width * 0.066f * density);
        int dp = TypedValue.COMPLEX_UNIT_DIP;
        views.setViewLayoutWidth(R.id.widget_reflection, width * 0.33f, dp);
        views.setViewLayoutHeight(R.id.widget_reflection, height * 0.36f, dp);
        views.setViewPadding(R.id.widget_face, 0, Math.round(height * 0.041f * density), 0, Math.round(height * 0.023f * density));
        views.setViewPadding(R.id.widget_rail, railInset, 0, 0, 0);
        views.setViewPadding(R.id.widget_footer, footerInset, 0, footerInset, 0);
        views.setViewLayoutWidth(R.id.widget_next, width * 0.055f, dp);
        views.setViewLayoutWidth(R.id.widget_next_card, scale * 0.67f, dp);
        views.setViewLayoutHeight(R.id.widget_next_card, height * 0.57f, dp);
        views.setViewLayoutHeight(R.id.widget_divider_space, height * 0.027f, dp);
        views.setViewPadding(R.id.widget_label, 0, Math.round(height * 0.012f * density), 0, 0);
        views.setTextViewTextSize(R.id.widget_label, dp, scale * 0.040f);
        views.setViewLayoutHeight(R.id.widget_balance_row, scale * 0.091f, dp);
        views.setViewLayoutWidth(R.id.widget_toggle, toggleWidth, dp);
        views.setViewLayoutWidth(R.id.widget_eye, scale * 0.112f, dp);
        views.setViewLayoutHeight(R.id.widget_eye, scale * 0.073f, dp);

        Paint font = new Paint(Paint.ANTI_ALIAS_FLAG);
        font.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        font.setTextSize(scale * 0.089f);
        float available = width - 2 * footerInset / density - toggleWidth;
        float balanceSize = font.getTextSize() * Math.min(1, available / font.measureText(amount));
        views.setTextViewTextSize(R.id.widget_amount, dp, balanceSize);
    }

    private static ComponentName component(Context context, LocalBalance account) {
        return new ComponentName(context, account == LocalBalance.APOLLO ? BalanceWidget.class : TelebirrBalanceWidget.class);
    }

    private static boolean isHidden(Context context, AppWidgetManager manager) {
        SharedPreferences preferences = widgetPreferences(context);
        if (preferences.contains(HIDDEN)) return preferences.getBoolean(HIDDEN, false);

        // Carry the previous Apollo setting over to both native stack pages.
        boolean hidden = false;
        for (int id : manager.getAppWidgetIds(component(context, LocalBalance.APOLLO))) {
            if (preferences.getBoolean(String.valueOf(id), false)) {
                hidden = true;
                break;
            }
        }
        preferences.edit().putBoolean(HIDDEN, hidden).apply();
        return hidden;
    }

    private static SharedPreferences widgetPreferences(Context context) {
        return context.getSharedPreferences("apollo_widget_visibility", Context.MODE_PRIVATE);
    }
}
