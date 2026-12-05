package com.banktracker.boasms;

public final class TelebirrBalanceWidget extends BalanceWidget {
    @Override
    LocalBalance account() {
        return LocalBalance.TELEBIRR;
    }
}
