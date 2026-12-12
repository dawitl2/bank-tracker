package com.banktracker.boasms;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public final class YissReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction()) || !YissJob.active(context)) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        // Read the assembled inbox row after Android has stored it. Use the same
        // timestamp and identity during immediate delivery and offline recovery.
        if (parts != null && parts.length > 0 && YissParser.accepts(parts[0].getOriginatingAddress())) {
            YissJob.schedule(context);
        }
    }
}
