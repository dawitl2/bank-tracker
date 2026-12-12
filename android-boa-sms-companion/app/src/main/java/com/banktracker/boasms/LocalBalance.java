package com.banktracker.boasms;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Locale;

enum LocalBalance {
    APOLLO("apollo_sms_balance", R.string.account_apollo, R.drawable.abyssinia_widget_card, R.string.abyssinia_card_artwork),
    TELEBIRR("telebirr_sms_balance", R.string.account_telebirr, R.drawable.telebirr_widget_card, R.string.telebirr_card_artwork),
    DASHEN("dashen_sms_balance", R.string.account_dashen, R.drawable.dashen_widget_card, R.string.dashen_card_artwork);

    static final String RECEIVED_AT = "received_at";
    private static final String AMOUNT = "amount";
    private final String preferenceFile;
    final int name;
    final int artwork;
    final int artworkDescription;

    LocalBalance(String preferenceFile, int name, int artwork, int artworkDescription) {
        this.preferenceFile = preferenceFile;
        this.name = name;
        this.artwork = artwork;
        this.artworkDescription = artworkDescription;
    }

    SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(preferenceFile, Context.MODE_PRIVATE);
    }

    synchronized void record(Context context, String amount, long receivedAt) {
        SharedPreferences preferences = preferences(context);
        if (amount == null || receivedAt <= preferences.getLong(RECEIVED_AT, 0)) return;

        boolean amountChanged = !amount.equals(preferences.getString(AMOUNT, null));
        preferences.edit().putString(AMOUNT, amount).putLong(RECEIVED_AT, receivedAt).apply();
        if (amountChanged) {
            Context app = context.getApplicationContext();
            new Handler(Looper.getMainLooper()).post(() -> BalanceWidget.updateAll(app));
        }
    }

    synchronized Snapshot latest(Context context) {
        SharedPreferences preferences = preferences(context);
        return new Snapshot(preferences.getString(AMOUNT, null), preferences.getLong(RECEIVED_AT, 0));
    }

    static final class Snapshot {
        final String amount;
        final long receivedAt;

        Snapshot(String amount, long receivedAt) {
            this.amount = amount;
            this.receivedAt = receivedAt;
        }

        String displayAmount(Context context) {
            if (amount == null) return context.getString(R.string.balance_unavailable);
            NumberFormat number = NumberFormat.getNumberInstance(Locale.US);
            number.setMinimumFractionDigits(2);
            number.setMaximumFractionDigits(2);
            return context.getString(R.string.balance_amount, number.format(new BigDecimal(amount)));
        }
    }
}
