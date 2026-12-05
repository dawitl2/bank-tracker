package com.banktracker.boasms;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public final class TelebirrSmsParserTest {
    @Test public void extractsBalanceAfterTransferAndFees() {
        assertEquals("432.16", TelebirrSmsParser.parse("127",
            "You have transferred ETB 80.00. The service fee is ETB 0.87 and VAT is ETB 0.13. "
                + "Your current E-Money Account\nbalance is ETB\n432.16. To download your payment information, follow the link."));
    }

    @Test public void extractsBalanceAfterPaymentOrIncomingTransfer() {
        assertEquals("768.33", TelebirrSmsParser.parse("127",
            "You have paid ETB 12.00 for Service Fee. Your current balance\nis ETB 768.33."));
        assertEquals("1243.00", TelebirrSmsParser.parse("127",
            "You have received ETB 500.00 from Bank of Abyssinia. Your current balance is ETB 1,243.00."));
        assertEquals("0.00", TelebirrSmsParser.parse("127", "Your current balance is ETB 0.00."));
    }

    @Test public void rejectsOtherSendersAndMessagesWithoutAnExplicitBalance() {
        assertNull(TelebirrSmsParser.parse("1270", "Your current balance is ETB 50.00."));
        assertNull(TelebirrSmsParser.parse("BOA", "Your current E-Money Account balance is ETB 50.00."));
        assertNull(TelebirrSmsParser.parse("127", "You paid ETB 50.00. Service fee is ETB 1.00."));
        assertNull(TelebirrSmsParser.parse("127", "Your verification code is 123456."));
        assertNull(TelebirrSmsParser.parse("127", "Your current balance is ETB 1,24.00."));
        assertNull(TelebirrSmsParser.parse("127", "Your current balance is ETB 42.123."));
    }
}
