package com.banktracker.boasms;

import java.math.BigDecimal;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class DashenParser {
    static final String SENDER = "DashenBank";
    private static final String MONEY = "((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?)(?![0-9,]|\\.[0-9])";
    private static final Pattern TRANSFER = Pattern.compile(
        "\\byour account ['’]?[0-9*]+['’]? (?:has been|is|was) (credited|debited) with ETB\\s*" + MONEY
        + ".*?\\byour current balance is ETB\\s*" + MONEY, Pattern.CASE_INSENSITIVE);
    final String kind;
    final long amount, balance;

    private DashenParser(Matcher match) {
        kind = match.group(1).equalsIgnoreCase("credited") ? "deposit" : "withdrawal";
        amount = minorUnits(match.group(2));
        balance = minorUnits(match.group(3));
    }

    String balanceText() {
        return BigDecimal.valueOf(balance, 2).toPlainString();
    }

    private static long minorUnits(String value) {
        return new BigDecimal(value.replace(",", "")).movePointRight(2).longValueExact();
    }

    static DashenParser parse(String sender, String body) {
        if (!SENDER.equalsIgnoreCase(sender) || body == null) return null;
        Matcher match = TRANSFER.matcher(body.replace("\u200b","").replaceAll("[\\s\\p{Z}]+"," "));
        if (!match.find()) return null;
        try {
            DashenParser result = new DashenParser(match);
            return result.amount > 0 ? result : null;
        } catch (ArithmeticException | NumberFormatException invalid) { return null; }
    }
}
