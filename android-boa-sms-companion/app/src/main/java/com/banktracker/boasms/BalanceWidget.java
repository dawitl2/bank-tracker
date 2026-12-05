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
                    fit(context, sized, size.getWidth(), size.getHeight(), account, amount);
                    layouts.put(size, sized);
                }
            }
            if (layouts.isEmpty()) {
                float width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
                float height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
                if (width > 0 && height > 0) fit(context, views, width, height, account, amount);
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
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.balance_widget);
        views.setImageViewResource(R.id.widget_card, account.artwork);
        views.setContentDescription(R.id.widget_card, context.getString(account.artworkDescription));
        views.setTextViewText(R.id.widget_amount, amount);
        views.setImageViewResource(R.id.widget_eye, hidden ? R.drawable.ic_balance_hidden : R.drawable.ic_balance_visible);
        views.setContentDescription(R.id.widget_toggle, context.getString(hidden ? R.string.show_balance : R.string.hide_balance));
        views.setOnClickPendingIntent(R.id.widget_toggle, toggle);
        return views;
    }

    private static void fit(Context context, RemoteViews views, float width, float height, LocalBalance account, String amount) {
        float top = height * 0.045f;
        float bottom = height * 0.038f;
        float dividerGap = height * 0.029f;
        float labelGap = height * 0.016f;
        float labelSize = Math.min(width * 0.042f, height * 0.055f);
        float balanceRow = height * 0.129f;
        float density = context.getResources().getDisplayMetrics().density;
        Paint font = new Paint(Paint.ANTI_ALIAS_FLAG);
        font.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        font.setTextSize(labelSize);
        Paint.FontMetrics labelMetrics = font.getFontMetrics();
        float labelHeight = labelMetrics.descent - labelMetrics.ascent;
        float artworkRatio = account == LocalBalance.APOLLO ? 917f / 562f : 1024f / 640f;

        // Both faces use the reference's side gutters. The artwork crops at those bounds.
        float cardRoom = height - top - bottom - dividerGap - labelGap - labelHeight - balanceRow;
        float contentWidth = width * 0.879f;
        float cardHeight = Math.min(cardRoom, contentWidth / artworkRatio);
        float artworkWidthAtCardHeight = cardHeight * artworkRatio;
        // Bias Telebirr's crop toward the top so its taller logo has breathing room.
        float cardTopPadding = account == LocalBalance.TELEBIRR
            ? (contentWidth / artworkRatio - cardHeight) * 0.5f : 0;
        float glint = Math.min(width * 0.29f, height * 0.39f);
        float eyeWidth = artworkWidthAtCardHeight * 0.126f;
        float toggleWidth = eyeWidth + artworkWidthAtCardHeight * 0.03f;
        int textInset = Math.round(contentWidth * 0.013f * density);
        int dp = TypedValue.COMPLEX_UNIT_DIP;
        views.setViewLayoutWidth(R.id.widget_reflection, glint, dp);
        views.setViewLayoutHeight(R.id.widget_reflection, glint, dp);
        views.setViewPadding(R.id.widget_face, 0, Math.round(top * density), 0, Math.round(bottom * density));
        views.setViewLayoutWidth(R.id.widget_content, contentWidth, dp);
        views.setViewLayoutHeight(R.id.widget_card, cardHeight, dp);
        views.setViewPadding(R.id.widget_card, 0, Math.round(cardTopPadding * density), 0, 0);
        views.setViewLayoutHeight(R.id.widget_divider_space, dividerGap, dp);
        views.setViewPadding(R.id.widget_label, textInset, Math.round(labelGap * density), 0, 0);
        views.setTextViewTextSize(R.id.widget_label, dp, labelSize);
        views.setViewPadding(R.id.widget_amount, textInset, 0, 0, 0);
        views.setViewLayoutHeight(R.id.widget_balance_row, balanceRow, dp);
        views.setViewLayoutWidth(R.id.widget_toggle, toggleWidth, dp);
        views.setViewLayoutWidth(R.id.widget_eye, eyeWidth, dp);
        views.setViewLayoutHeight(R.id.widget_eye, Math.min(eyeWidth * 0.716f, balanceRow), dp);

        font.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        font.setTextSize(Math.min(artworkWidthAtCardHeight * 0.111f, height * 0.125f));
        float available = contentWidth - textInset / density - toggleWidth;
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
