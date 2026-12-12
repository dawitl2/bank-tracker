# Family balances and SMS history

Yiss uses the existing Yiss portrait and the Enku BOA and CBE artwork. Only Dawit can switch between balance owners. The server checks the session for every history read, removal and Yiss upload. Dawit can view Yiss's history. Only the owner can remove entries. Enku retains balance snapshots only.

## Android

Use the `yiss` build of the Android companion for Yiss, and the original build for Dawit. These builds share the package name and local signing identity. Installing one over the other replaces the active receiver. Verify the destination phone before installing. The Yiss manifest excludes the Apollo and Telebirr receivers, launcher and jobs.

Run `gradle :app:assembleYiss :app:testYissUnitTest :app:testDebugUnitTest` from the Android project. Sign in on the phone and review the sharing notice before granting SMS access. To disable future sync, tap **Stop sharing and sign out**. Web and phone sessions are independent.

The first reading for each bank seeds its balance. Opening readings omit transaction amounts, raw SMS, account identifiers, references and message fingerprints. Only alerts arriving after the phone's session starts contribute to history. The phone checks for new messages after a bank broadcast and periodically when online. A saved timestamp and overlapping scan recover missed deliveries. Each new event carries a SHA-256 fingerprint, bank, time, transaction type, optional amount and final balance. The server ignores old transactions and duplicates. A removed event leaves a fingerprint to prevent replay. Deleting history leaves the latest balance, phone SMS and the receipt ledger unchanged.

## Rollout

1. Apply the profile and BOA base SQL, then the Yiss history and first-sync migrations. Bind a separately generated bcrypt hash when provisioning the account with `provision_yiss.sql`. Never put the password in client code.
2. Apply the Apollo delivery migration. Provision the single private writer row with a bcrypt hash matching the Render BOA SMS token. Test the delivery RPC with null payloads before deploying.
3. Deploy the web app and Render. The public account-state probe returns only the delivery version for existing phones. The web app reads Apollo using the profile session.
4. Apply the Apollo privacy migration after confirming the new server is active. It removes direct public access to both legacy SMS tables.
5. Run `node backend/sql/verify-yiss.cjs` with PGlite installed under backend. Use synthetic fixtures for deletion and replay tests.

The older shared receipt and people APIs are separate from bank SMS data. These changes do not migrate their access model.
