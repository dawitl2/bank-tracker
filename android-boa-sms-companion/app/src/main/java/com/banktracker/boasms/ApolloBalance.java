package com.banktracker.boasms;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Locale;

final class ApolloBalance {
    static final String RECEIVED_AT = "received_at";
    private static final String AMOUNT = "amount";

    private ApolloBalance() {}

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("apollo_sms_balance", Context.MODE_PRIVATE);
    }

    static synchronized void record(Context context, BoaSmsUpdate update, long receivedAt) {
        SharedPreferences preferences = preferences(context);
        if (update.currentBalance == null || receivedAt <= preferences.getLong(RECEIVED_AT, 0)) return;

        boolean amountChanged = !update.currentBalance.equals(preferences.getString(AMOUNT, null));
        preferences.edit().putString(AMOUNT, update.currentBalance).putLong(RECEIVED_AT, receivedAt).apply();
        if (amountChanged) {
            Context app = context.getApplicationContext();
            new Handler(Looper.getMainLooper()).post(() -> BalanceWidget.updateAll(app));
        }
    }

    static synchronized Snapshot latest(Context context) {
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
