package com.banktracker.boasms;

import org.junit.Test;
import static org.junit.Assert.*;

public class YissParserTest {
    @Test public void cbe() {
        YissParser event=YissParser.parse("CBE","Dear Yissalem Example You have received ETB 1,250.50 from account ***1 to your account ***2. Your current balance is ETB 20,011.45. Thanks");
        assertEquals("deposit",event.kind);
        assertEquals(Long.valueOf(125050),event.amount);
        assertEquals(2001145,event.balance);
        assertEquals(Long.valueOf(100360),YissParser.parse("CBE","You have transferred ETB 1,000.00 with total of ETB 1,003.60. Your current balance is ETB 500.00.").amount);
    }
    @Test public void boa() {
        YissParser event=YissParser.parse("BOA","Dear Yissalem, your account 1*****00 was debited with ETB 3.01. Available Balance: ETB 4,007.12. Receipt: example");
        assertEquals("withdrawal",event.kind);
        assertEquals(Long.valueOf(301),event.amount);
        assertEquals(400712,event.balance);
        assertEquals(400712,YissParser.parse("boa","balance: ETB 4007.12.").balance);
        assertEquals("deposit",YissParser.parse("BOA","credited with ETB 55.00. Available balance: ETB 200.00").kind);
    }
    @Test public void rejectsOtherAlerts() {
        assertNull(YissParser.parse("XBOA","Available balance: ETB 888"));
        assertNull(YissParser.parse("CBE","You received ETB 25"));
        assertNull(YissParser.parse("BOA","Dear Another, Available balance: ETB 12.12"));
        assertNull(YissParser.parse("BOA","OTP 123456. Available balance: ETB 12.12"));
        assertNull(YissParser.parse("BOA","balance: ETB 12,12.44"));
    }
}
