package com.banktracker.boasms;

import org.junit.Test;
import static org.junit.Assert.*;

public class DashenParserTest {
    private static final String CREDIT = "Dear, Test Your Account '1234**567' has been credited with ETB 5,200.00 " +
        "from EXAMPLE (Abyssinia Bank) on 07/10/2026 at 08:15:10 AM. your current balance is ETB 5,259.17. Dashen Bank - Always one step ahead!";
    private static final String DEBIT = "Dear Customer, your account '1234**567' is debited with ETB 5,080.00 " +
        "on 07/10/2026 at 08:16:45 AM.\nYour current balance is ETB 179.17. Dashen Bank - Always one step ahead!";

    @Test public void parsesBothAlertsInCents() {
        DashenParser first = DashenParser.parse("DashenBank", CREDIT);
        assertEquals("deposit", first.kind);
        assertEquals(520000, first.amount);
        assertEquals(525917, first.balance);
        DashenParser next = DashenParser.parse("DASHENBANK", DEBIT);
        assertEquals("withdrawal", next.kind);
        assertEquals(508000, next.amount);
        assertEquals(17917, next.balance);
        assertEquals("179.17", next.balanceText());
        assertEquals("0.05", DashenParser.parse("DashenBank", DEBIT.replace("179.17", "0.05")).balanceText());
    }

    @Test public void ignoresUnrelatedAndMalformedMessages() {
        assertNull(DashenParser.parse("BOA", CREDIT));
        assertNull(DashenParser.parse("DashenBank", "Your verification code is 000000"));
        assertNull(DashenParser.parse("DashenBank", CREDIT.split("your current")[0]));
        assertNull(DashenParser.parse("DashenBank", DEBIT.replace("179.17", "179.178")));
    }
}
