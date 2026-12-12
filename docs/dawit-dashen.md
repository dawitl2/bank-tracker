# Dawit’s Dashen sync

The Android companion for Dawit keeps the existing BOA and Telebirr behavior. When SMS access is available, it stores a start time, takes just the newest matching DashenBank transaction before that time, and processes subsequent alerts in order. An incoming credit or debit schedules a background scan. The existing periodic job recovers missed broadcasts and retries when connected.

The parser requires a transaction direction, ETB amount and current balance. The phone sends amounts in minor units, direction, SMS receipt time and a SHA-256 fingerprint. Names, message text and bank account numbers stay on the phone. If the wording changes, update DashenParser and its tests.

## Building for the linked device

Keep the device-specific 64-character random hex key in the ignored file `.gradle-local/dashen-writer` in the repository root. Only the Dawit debug build includes this credential. A build without the file leaves Dashen delivery inactive. Treat a provisioned APK as private. Use the same key and signing identity for in-place updates.

For a new deployment apply `backend/sql/20261212181051_dawit_dashen.sql` after the profile and BOA migrations. Provision the singleton in `bank_profiles.dashen_writer` with the SHA-256 digest of the UTF-8 key text as bytea. Replacing that digest revokes the previous writer. The delivery RPC can insert a Dashen transaction but cannot read or delete history.

The authenticated history RPC keeps the existing BOA snapshot and events, and returns a separate `dashen` object only for Dawit. The old `apollo` bank key still addresses BOA history. Dashen uses its own deletion markers and latest balance. The BOA ledger import reads only the BOA event. The shared Balance view refreshes every 15 seconds while Dawit’s account is selected.
