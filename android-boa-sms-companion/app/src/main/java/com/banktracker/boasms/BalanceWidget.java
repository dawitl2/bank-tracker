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
import android.view.View;
import android.widget.RemoteViews;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class BalanceWidget extends AppWidgetProvider {
    private static final String TOGGLE = "com.banktracker.boasms.TOGGLE_WIDGET_BALANCE";
    private static final String SWITCH = "com.banktracker.boasms.SWITCH_WIDGET_CARD";
    private static final String DASHEN_PAGE = "dashen_page_";
    private static final String HIDDEN = "hide_balances";

    static boolean requestPin(Context context, LocalBalance account) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.isRequestPinAppWidgetSupported()
            && manager.requestPinAppWidget(component(context, account), null, null);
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
                if (account == LocalBalance.DASHEN) {
                    SmsInbox.readLatestDashen(context);
                } else if (account == LocalBalance.TELEBIRR) {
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
        if (!TOGGLE.equals(intent.getAction()) && !SWITCH.equals(intent.getAction())) {
            super.onReceive(context, intent);
            return;
        }

        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        var info = manager.getAppWidgetInfo(id);
        if (info == null || !component(context, account()).equals(info.provider)) return;
        if (SWITCH.equals(intent.getAction())) {
            if (account() != LocalBalance.APOLLO) return;
            SharedPreferences prefs = widgetPreferences(context);
            prefs.edit().putBoolean(DASHEN_PAGE + id, !prefs.getBoolean(DASHEN_PAGE + id, false)).apply();
            render(context, manager, id, account());
            return;
        }
        widgetPreferences(context).edit().putBoolean(HIDDEN, !isHidden(context, manager)).apply();
        updateAll(context);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor editor = widgetPreferences(context).edit();
        for (int id : ids) editor.remove(String.valueOf(id)).remove("telebirr_" + id).remove(DASHEN_PAGE + id);
        editor.apply();
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (LocalBalance account : LocalBalance.values()) {
            for (int id : manager.getAppWidgetIds(component(context, account))) render(context, manager, id, account);
        }
    }

    private static void render(Context context, AppWidgetManager manager, int id, LocalBalance provider) {
        // A Samsung stack is launcher-owned. Make Dashen reachable from an existing
        // BOA widget even before the dedicated Dashen widget is added to the stack.
        LocalBalance account = provider == LocalBalance.APOLLO && widgetPreferences(context).getBoolean(DASHEN_PAGE + id, false)
            ? LocalBalance.DASHEN : provider;
        PendingIntent switchCard = null;
        if (provider == LocalBalance.APOLLO) {
            Intent flip = new Intent(SWITCH).setComponent(component(context, provider))
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            switchCard = PendingIntent.getBroadcast(context, id, flip,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }
        boolean hidden = isHidden(context, manager);
        String amount = hidden ? context.getString(R.string.balance_hidden) : account.latest(context).displayAmount(context);
        Intent intent = new Intent(TOGGLE).setComponent(component(context, provider))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        PendingIntent toggle = PendingIntent.getBroadcast(context, id, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Bundle options = manager.getAppWidgetOptions(id);
        RemoteViews views = content(context, account, hidden, amount, toggle, switchCard);
        if (Build.VERSION.SDK_INT >= 31) {
            List<SizeF> sizes = widgetSizes(options);
            Map<SizeF, RemoteViews> layouts = new LinkedHashMap<>();
            if (sizes != null) {
                for (SizeF size : sizes) {
                    if (layouts.size() == 16) break;
                    if (size.getWidth() <= 0 || size.getHeight() <= 0) continue;
                    RemoteViews sized = content(context, account, hidden, amount, toggle, switchCard);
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

    private static RemoteViews content(Context context, LocalBalance account, boolean hidden, String amount, PendingIntent toggle, PendingIntent switchCard) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.balance_widget);
        boolean dashen = account == LocalBalance.DASHEN;
        int card = dashen ? R.id.widget_dashen_card : R.id.widget_card;
        views.setViewVisibility(R.id.widget_card, dashen ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_dashen_card, dashen ? View.VISIBLE : View.GONE);
        views.setImageViewResource(card, account.artwork);
        views.setContentDescription(card, context.getString(account.artworkDescription));
        if (switchCard != null) {
            views.setContentDescription(card, context.getString(account == LocalBalance.DASHEN
                ? R.string.switch_to_boa : R.string.switch_to_dashen));
            views.setOnClickPendingIntent(card, switchCard);
        }
        views.setTextViewText(R.id.widget_amount, amount);
        views.setImageViewResource(R.id.widget_eye, hidden ? R.drawable.ic_balance_hidden : R.drawable.ic_balance_visible);
        views.setContentDescription(R.id.widget_toggle, context.getString(hidden ? R.string.show_balance : R.string.hide_balance));
        views.setOnClickPendingIntent(R.id.widget_panel, toggle);
        views.setOnClickPendingIntent(R.id.widget_toggle, toggle);
        return views;
    }

    private static void fit(Context context, RemoteViews views, float width, float height, LocalBalance account, String amount) {
        float top = height * 0.045f;
        float dividerGap = height * 0.029f;
        float balanceRow = height * 0.202f;
        float density = context.getResources().getDisplayMetrics().density;
        float artworkRatio = account == LocalBalance.APOLLO ? 917f / 562f : 1024f / 640f;

        float cardRoom = height - top - dividerGap - balanceRow;
        float contentWidth = width * 0.946f;
        float cardHeight = Math.min(cardRoom, contentWidth / artworkRatio);
        // Bias Telebirr's crop toward the top so its taller logo has breathing room.
        float cardTopPadding = account == LocalBalance.TELEBIRR
            ? (contentWidth / artworkRatio - cardHeight) * 0.5f : 0;
        float eyeWidth = Math.min(height * 0.138f, contentWidth * 0.126f);
        float toggleWidth = eyeWidth + contentWidth * 0.025f;
        int amountStart = Math.round(contentWidth * 0.013f * density);
        int amountEnd = Math.round((toggleWidth + contentWidth * 0.009f) * density);
        int dp = TypedValue.COMPLEX_UNIT_DIP;
        views.setViewPadding(R.id.widget_face, 0, Math.round(top * density), 0, 0);
        views.setViewLayoutWidth(R.id.widget_content, contentWidth, dp);
        if (account != LocalBalance.DASHEN) {
            views.setViewLayoutHeight(R.id.widget_card, cardHeight, dp);
            views.setViewPadding(R.id.widget_card, 0, Math.round(cardTopPadding * density), 0, 0);
        }
        views.setViewLayoutHeight(R.id.widget_divider_space, dividerGap, dp);
        views.setViewPadding(R.id.widget_amount, amountStart, 0, amountEnd, 0);
        views.setViewLayoutHeight(R.id.widget_balance_row, balanceRow, dp);
        views.setViewLayoutWidth(R.id.widget_toggle, toggleWidth, dp);
        views.setViewLayoutWidth(R.id.widget_eye, eyeWidth, dp);
        views.setViewLayoutHeight(R.id.widget_eye, Math.min(eyeWidth * 0.716f, balanceRow), dp);

        Paint font = new Paint(Paint.ANTI_ALIAS_FLAG);
        font.setTypeface(Typeface.create(Typeface.create("sans-serif", Typeface.NORMAL), 800, false));
        font.setFontFeatureSettings("'tnum'");
        font.setTextSize(Math.min(contentWidth * 0.094f, height * 0.106f));
        float available = contentWidth - (amountStart + amountEnd) / density;
        float balanceSize = font.getTextSize() * Math.min(1, available / font.measureText(amount));
        views.setTextViewTextSize(R.id.widget_amount, dp, balanceSize);
    }

    private static ComponentName component(Context context, LocalBalance account) {
        return new ComponentName(context, switch (account) {
            case APOLLO -> BalanceWidget.class;
            case TELEBIRR -> TelebirrBalanceWidget.class;
            case DASHEN -> DashenBalanceWidget.class;
        });
    }

    private static boolean isHidden(Context context, AppWidgetManager manager) {
        SharedPreferences preferences = widgetPreferences(context);
        if (preferences.contains(HIDDEN)) return preferences.getBoolean(HIDDEN, false);

        // Carry the previous Apollo setting over to all native stack pages.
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
