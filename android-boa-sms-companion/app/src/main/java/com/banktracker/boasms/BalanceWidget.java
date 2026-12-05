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

    static boolean requestPin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(component(context), null, null);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        if (ids.length == 0 || ApolloBalance.latest(context).amount != null || !SmsInbox.canRead(context)) return;

        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                SmsInbox.readLatest(context);
            } catch (RuntimeException error) {
                Log.w("BalanceWidget", "Could not read the SMS inbox", error);
            } finally {
                result.finish();
            }
        }, "apollo-widget-inbox").start();
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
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
        if (info == null || !component(context).equals(info.provider)) return;

        SharedPreferences preferences = visibility(context);
        preferences.edit().putBoolean(String.valueOf(id), !preferences.getBoolean(String.valueOf(id), false)).apply();
        render(context, manager, id);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor editor = visibility(context).edit();
        for (int id : ids) editor.remove(String.valueOf(id));
        editor.apply();
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(component(context))) render(context, manager, id);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        boolean hidden = visibility(context).getBoolean(String.valueOf(id), false);
        String amount = hidden ? context.getString(R.string.balance_hidden) : ApolloBalance.latest(context).displayAmount(context);
        Intent intent = new Intent(context, BalanceWidget.class).setAction(TOGGLE)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        PendingIntent toggle = PendingIntent.getBroadcast(context, id, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Bundle options = manager.getAppWidgetOptions(id);
        RemoteViews views = content(context, hidden, amount, toggle);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            List<SizeF> sizes = widgetSizes(options);
            Map<SizeF, RemoteViews> layouts = new LinkedHashMap<>();
            if (sizes != null) {
                for (SizeF size : sizes) {
                    if (layouts.size() == 16) break;
                    if (size.getWidth() <= 0 || size.getHeight() <= 0) continue;
                    RemoteViews sized = content(context, hidden, amount, toggle);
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

    private static RemoteViews content(Context context, boolean hidden, String amount, PendingIntent toggle) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.balance_widget);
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
        int verticalPx = Math.round(scale * 0.032f * density);
        int labelInset = Math.round(scale * 0.009f * density);
        int dp = TypedValue.COMPLEX_UNIT_DIP;

        views.setViewPadding(R.id.widget_panel, sidePx, verticalPx, sidePx, verticalPx);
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

    private static SharedPreferences visibility(Context context) {
        return context.getSharedPreferences("apollo_widget_visibility", Context.MODE_PRIVATE);
    }
}
