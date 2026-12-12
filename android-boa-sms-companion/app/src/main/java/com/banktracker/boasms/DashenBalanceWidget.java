package com.banktracker.boasms;

public final class DashenBalanceWidget extends BalanceWidget {
    @Override
    LocalBalance account() {
        return LocalBalance.DASHEN;
    }
}
