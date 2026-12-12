package com.banktracker.boasms;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class YissParser {
    private static final String MONEY = "\\s*ETB\\s*((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)(?![\\d,]|\\.\\d)";
    private static final Pattern CBE = Pattern.compile("\\b(?:your )?current balance (?:is|:)\\s*" + MONEY, Pattern.CASE_INSENSITIVE);
    private static final Pattern BOA = Pattern.compile("\\b(?:available )?balance\\s*(?::|is)" + MONEY, Pattern.CASE_INSENSITIVE);
    private static final Pattern CREDIT = Pattern.compile("\\b(?:received|credited(?: with| by)?)" + MONEY, Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile("\\b(?:debited(?: with| by)?|transferred|withdrawn|paid|sent)" + MONEY, Pattern.CASE_INSENSITIVE);
    private static final Pattern TOTAL = Pattern.compile("\\btotal of" + MONEY, Pattern.CASE_INSENSITIVE);
    private static final Pattern SECRET = Pattern.compile("\\b(OTP|PIN|password|verification code|one.time code)\\b", Pattern.CASE_INSENSITIVE);

    final String bank, kind;
    final long balance;
    final Long amount;

    private YissParser(String bank, long balance, String kind, Long amount) {
        this.bank = bank;
        this.kind = kind;
        this.amount = amount;
        this.balance = balance;
    }

    static boolean accepts(String sender) {
        return "CBE".equalsIgnoreCase(sender) || "BOA".equalsIgnoreCase(sender);
    }

    static YissParser parse(String sender, String body) {
        if (!accepts(sender) || body == null || SECRET.matcher(body).find()) return null;
        boolean cbe = "CBE".equalsIgnoreCase(sender);
        String text = body.replaceAll("\\s+", " ").trim();
        if (text.toLowerCase(Locale.ROOT).startsWith("dear ") &&
            !text.toLowerCase(Locale.ROOT).startsWith("dear yissalem")) return null;
        Matcher balance = (cbe ? CBE : BOA).matcher(text);
        if (!balance.find()) return null;
        String bank = cbe ? "cbe" : "bank_of_abyssinia";
        try {
            long after = minor(balance);
            String before = text.substring(0, balance.start());
            Matcher credit = CREDIT.matcher(before), debit = DEBIT.matcher(before), total = TOTAL.matcher(before);
            if (balance.find()) return null;
            if (credit.find()) return new YissParser(bank, after, "deposit", minor(credit));
            if (cbe && total.find()) return new YissParser(bank, after, "withdrawal", minor(total));
            if (debit.find()) return new YissParser(bank, after, "withdrawal", minor(debit));
            return new YissParser(bank, after, "balance", null);
        } catch (ArithmeticException invalid) { return null; }
    }

    private static long minor(Matcher match) {
        long value = new BigDecimal(match.group(1).replace(",", "")).movePointRight(2).longValueExact();
        if (value > 99_999_999_999L) throw new ArithmeticException();
        return value;
    }
}
