package com.banktracker.boasms;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class TelebirrSmsParser {
    static final String SENDER = "127";
    private static final Pattern BALANCE = Pattern.compile(
        "(?i)\\bcurrent\\s+(?:e[\\s-]*money\\s+account\\s+)?balance\\s+is\\s+ETB\\s*"
            + "([+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?)(?![0-9,]|\\.[0-9])"
    );

    private TelebirrSmsParser() {}

    static boolean isSender(String sender) {
        return sender != null && SENDER.equals(sender.trim());
    }

    static String parse(String sender, String body) {
        if (!isSender(sender) || body == null) return null;
        Matcher match = BALANCE.matcher(body.replace('\u00a0', ' '));
        return match.find() ? match.group(1).replace(",", "") : null;
    }
}
