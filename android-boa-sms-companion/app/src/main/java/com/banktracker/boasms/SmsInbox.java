package com.banktracker.boasms;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.Telephony;

import java.util.ArrayList;
import java.util.List;

final class SmsInbox {
    private static final String[] COLUMNS = { Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE };
    private static final String BOA_SENDERS = "(" + Telephony.Sms.ADDRESS + " LIKE ? OR " + Telephony.Sms.ADDRESS + " LIKE ?)";
    private static final String BOA = "%B%O%A%";
    private static final String ABYSSINIA = "%A%B%Y%S%S%I%N%I%A%";
    private static final long MONTH_MILLIS = 31L * 24 * 60 * 60 * 1000;

    private SmsInbox() {}

    static boolean canRead(Context context) {
        return context.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    static Entry readLatest(Context context) {
        Entry latest = null;
        long storedBalanceDate = LocalBalance.APOLLO.latest(context).receivedAt;
        try (Cursor cursor = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
            COLUMNS, BOA_SENDERS, new String[] { BOA, ABYSSINIA }, Telephony.Sms.DATE + " DESC")) {
            while (cursor != null && cursor.moveToNext()) {
                if (latest != null && cursor.getLong(2) <= storedBalanceDate) break;
                Entry entry = parse(cursor);
                if (entry == null) continue;
                if (latest == null) latest = entry;
                if (entry.update.currentBalance != null) {
                    LocalBalance.APOLLO.record(context, entry.update.currentBalance, entry.receivedAt);
                    break;
                }
            }
        }
        return latest;
    }

    static void readLatestTelebirr(Context context) {
        long storedAt = LocalBalance.TELEBIRR.latest(context).receivedAt;
        try (Cursor cursor = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
            COLUMNS, Telephony.Sms.ADDRESS + " = ? AND " + Telephony.Sms.DATE + " > ?",
            new String[] { TelebirrSmsParser.SENDER, String.valueOf(storedAt) }, Telephony.Sms.DATE + " DESC")) {
            while (cursor != null && cursor.moveToNext()) {
                String amount = TelebirrSmsParser.parse(cursor.getString(0), cursor.getString(1));
                if (amount != null) {
                    LocalBalance.TELEBIRR.record(context, amount, cursor.getLong(2));
                    return;
                }
            }
        }
    }

    static void readLatestDashen(Context context) {
        long storedAt = LocalBalance.DASHEN.latest(context).receivedAt;
        try (Cursor cursor = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                COLUMNS, "address COLLATE NOCASE = ? AND date > ?",
                new String[]{DashenParser.SENDER, Long.toString(storedAt)}, "date DESC, _id DESC")) {
            while (cursor != null && cursor.moveToNext()) {
                DashenParser entry = DashenParser.parse(cursor.getString(0), cursor.getString(1));
                if (entry == null || cursor.getLong(2) > System.currentTimeMillis() + 60000) continue;
                LocalBalance.DASHEN.record(context, entry.balanceText(), cursor.getLong(2));
                return;
            }
        }
    }

    static List<Entry> recentTransactions(Context context) {
        List<Entry> entries = new ArrayList<>();
        String cutoff = String.valueOf(System.currentTimeMillis() - MONTH_MILLIS);
        try (Cursor cursor = context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
            COLUMNS, Telephony.Sms.DATE + " >= ? AND " + BOA_SENDERS,
            new String[] { cutoff, BOA, ABYSSINIA }, Telephony.Sms.DATE + " ASC")) {
            while (cursor != null && cursor.moveToNext()) {
                Entry entry = parse(cursor);
                if (entry != null && (entry.update.latestDepositAmount != null || entry.update.latestWithdrawalAmount != null)) {
                    entries.add(entry);
                }
            }
        }
        return entries;
    }

    private static Entry parse(Cursor cursor) {
        String sender = cursor.getString(0);
        String body = cursor.getString(1);
        BoaSmsUpdate update = BoaSmsParser.parse(sender, body);
        return update == null ? null : new Entry(update, sender, body, cursor.getLong(2));
    }

    static final class Entry {
        final BoaSmsUpdate update;
        final String sender;
        final String body;
        final long receivedAt;

        Entry(BoaSmsUpdate update, String sender, String body, long receivedAt) {
            this.update = update;
            this.sender = sender;
            this.body = body;
            this.receivedAt = receivedAt;
        }

        String summary() {
            return SmsTools.describeUpdate(update, sender, receivedAt);
        }

        void enqueue(Context context, boolean eventOnly) throws Exception {
            SmsDelivery.enqueue(context, update, sender, receivedAt, SmsDelivery.hash(sender, body), eventOnly, true);
        }
    }
}
