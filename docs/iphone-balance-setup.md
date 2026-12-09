# Bank Track 1.3.7.3 · iPhone balance delivery to the web

An iPhone Shortcut can send available-balance snapshots to Bank Track. In the web app, sign in as Enku and open **Balance**. His cards appear in this order: Bank of Abyssinia, Dashen Bank, Commercial Bank of Ethiopia, Amhara Bank, Abay Bank, and Telebirr. Each shows the latest stored ETB balance and when it was observed, or **No balance yet**. The page checks on open, about five seconds after each request finishes while visible, and when it becomes visible again or the connection returns. The timestamp is shown in the browser's local time.

## First pass and prerequisites

- Enku’s artwork and the six issuer names are configured in [src/enkuBanks.json](../src/enkuBanks.json). Adding an institution also requires adding its stable identifier to the API validation and database allowlist.
- The existing Bank of Abyssinia sender and locked-phone test can continue using their original write token, request shape, and endpoint. Leave the installed automation in place for this release. In a synthetic run, use an isolated test owner and test endpoint.
- Use [Bank Track on the web](https://bank-tracker-three.vercel.app/) to check Enku’s balances. Selecting Enku in the account picker while signed in as someone else only shows the card layout. The database checks the signed-in Enku session before returning an amount.
- We still need redacted examples and verified sender identities for the final institutions. Include debit, deposit, hold, release, posted debit, reversal if available, and messages without an explicit available balance. Keep message structure and field labels and replace names, account identifiers, receipt references, links, and actual amounts. Keep these examples separate from the supplied card artwork.

## Snapshot contract

Submit `POST /balances` over HTTPS with the owner's write bearer token and `Content-Type: application/json`. Send exactly these fields.

| Field | Value |
|---|---|
| `bank` | `bank_of_abyssinia`, `dashen`, `cbe`, `amhara`, `abay`, or `telebirr` |
| `currency` | `ETB` |
| `amount_minor` | Explicit available balance as an integer in cents, from 0 to 99,999,999,999. Zero is valid. |
| `observed_at` | When the balance was observed, as an ISO 8601 timestamp with a timezone |
| `submission_id` | A stable opaque ID for that observation. Preserve the ID and timestamp on retry. |

The Shortcut parses locally. Send only the explicit, trustworthy available balance. If a message has multiple ambiguous values, no available balance, or no trustworthy observation time, stop without sending. A hold, release, or posted debit can each contribute a snapshot only when it states the available balance. Bank Track replaces the displayed amount from the latest observation. It never applies the transaction amount to a previous balance. Older observations are accepted for idempotency and leave the latest value in place. Exact retries return `200 duplicate`, differing payloads with the same owner and ID return `409 submission_conflict`, and new submissions return `201 accepted`. A legacy owner token can still write Bank of Abyssinia. The other five identifiers require the owner UUID linked to enabled profile `enku`.

Keep the original SMS, sender and recipient identities, account details, transaction amounts, and receipt references on the phone. The existing separately scoped `GET /balances/latest` route still returns only Bank of Abyssinia to its original read-token holders. The web reads through the authenticated profile session. It stores no Shortcut token.

## Copyable sample SMS

<pre>
Dear Sample Customer, your account 8*****27 was debited with ETB 125.00. Available Balance: ETB 19,876.54.
Receipt: https://cs.bankofabyssinia.com/slip/?trx=FTEXAMPLEONLY
Feedback: https://cs.bankofabyssinia.com/cs/?trx=DFTEXAMPLEONLY
Link your Fayda: https://cs.bankofabyssinia.com/fayda_connect
For help, call 8397 (24/7 Toll-Free). Bank of Abyssinia.
</pre>

Expected result **ETB 19,876.54**. The API integer is <code>1987654</code>. Format and parse the available balance even when the amount debited is different.

## Build Bank Track – Send Abyssinia Balance

In **Shortcuts → Shortcuts**, tap **+**, tap the name, and select **Rename**. Add actions using **Search Actions**. Where these instructions say to use a variable, pick the blue variable chip with **Select Variable**.

1. In **Files → Browse → On My iPhone**, create a folder named **Bank Track**. The shortcut will save its last normalized submission there for retry.
2. Add **Choose from Menu** with **Paste SMS** and **Retry last submission**. In **Paste SMS**, add **Ask for Input**, type **Text**, with prompt **Paste the complete Bank of Abyssinia debit SMS**.
3. Add **Match Text** using **Provided Input**, with this pattern:

<pre>\A(?![\s\S]*Available Balance:[\s\S]*Available Balance:)Dear [^,\r\n]{1,80},[ \t]+your account [0-9*•]{3,32} was debited with ETB (?:[0-9]{1,9}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})\.[0-9]{2}\.[ \t]+Available Balance:[ \t]+ETB ((?:[0-9]{1,9}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})\.[0-9]{2})\.\s+Receipt:[ \t]+https://cs\.bankofabyssinia\.com/slip/\?trx=([A-Za-z0-9]{6,80})(?:\s+[\s\S]*?)?\s+Bank of Abyssinia\.\s*\z</pre>

4. Add **If → Matches does not have any value**, then **Show Alert** with **Unsupported Bank of Abyssinia debit message**, followed by **Stop This Shortcut**. After **End If**, add **Get Group from Matched Text → Group 1**. Use **Replace Text** with **Regular Expression** on, replace <code>[,.]</code> with nothing, then **Get Numbers from Input** and **Get Item from List → First Item**. Set variable <code>MinorAmount</code> to that Number.
5. Add another **Get Group from Matched Text → Group 2** using the original **Matches**. Add **Text** with <code>bank_of_abyssinia:</code> immediately followed by the group variable. Add **Generate Hash** with **SHA-256** on that text. Set variable <code>SubmissionId</code> to the hash. Use the original reference only as hash input on the iPhone.
6. Add **Current Date**, then **Format Date** set to **Custom** with <code>yyyy-MM-dd'T'HH:mm:ss.SSSXXX</code>. Set variable <code>ObservedAt</code> to that result. If your Messages automation exposes a received date, use that date in **Format Date**. Use the first run time for the synthetic manual test or a fresh message processed immediately. An older message without a trustworthy observation time is not eligible for a live update.
7. Add **Dictionary** with the fields below, then **Set Variable** <code>Submission</code> to the Dictionary. Use **Get Text from Input** on <code>Submission</code>, **Set Name** to <code>pending.json</code>, and **Save File** to **On My iPhone → Bank Track** with **Ask Where to Save** off and **Overwrite If File Exists** on.

   | Key | Type | Value |
   |---|---|---|
   | bank | Text | bank_of_abyssinia |
   | currency | Text | ETB |
   | amount_minor | Number | MinorAmount |
   | observed_at | Text | ObservedAt |
   | submission_id | Text | SubmissionId |

8. Under **Retry last submission**, add **Get File from Folder** for <code>pending.json</code>, then **Get Dictionary from Input**, and set that result to <code>Submission</code>. This keeps the original timestamp and ID. Retry before pasting another SMS, which replaces the file.
9. After **End Menu**, add five **Get Dictionary Value** actions on <code>Submission</code>, one per key. Add **Ask for Input**, type **Text**, with prompt **Enter Bank Track write token**. Add **URL** with <code>https://bank-backend-anhp.onrender.com/balances</code>, then **Get Contents of URL → Show More → Method: POST**. Add headers <code>Authorization: Bearer [Provided Input]</code> and <code>Content-Type: application/json</code>. Set **Request Body → JSON**. Add the five keys from the table with the corresponding dictionary values and types. Set <code>amount_minor</code> to **Number**.
10. Add **Get Dictionary from Input**, then **Get Dictionary Value** for <code>status</code>. Use **Show Result** to show the status. The first send returns <code>accepted</code>. An exact retry returns <code>duplicate</code>. iOS may show HTTP failures directly. If the network fails, run **Retry last submission**. If a message was already accepted, pasting it again as a new observation can return <code>409</code> because its reference hash stays the same.

## Configure the multi-bank Shortcut later

1. Duplicate the existing working sender for an isolated test. Verify each bank's actual Messages sender against the redacted samples and implement one local parser per supported format. Leave unknown or ambiguous messages unsent.
2. Use the explicitly labeled available balance, the message's observation time, and a stable local ID namespaced by bank and observation. Keep a pending normalized snapshot with its original timestamp and ID until it is accepted or recognized as an exact retry. Keep any token or pending file out of iCloud and exports.
3. Start with manual runs using synthetic inputs. In the test environment, send one snapshot per bank and verify the corresponding card and timestamp on the web. Send a duplicate, send an older value, and run a hold, release, and posted debit sequence. Confirm that a transaction-only message sends nothing, a second owner's token cannot populate Enku's cards, and selecting Enku while signed in as someone else reveals no amounts.
4. When sender identities and formats are confirmed, test a copy with the Messages trigger using **Run After Confirmation** if available. After the prompted run works, verify **Run Immediately** with a controlled test send and the screen locked. Keep the current Bank of Abyssinia locked-phone path as a regression case. If iOS does not expose the sender or message body, use the manual path. No automation changes are needed for this first pass.

[Apple communication triggers](https://support.apple.com/guide/shortcuts/apdd711f9dff/ios)

## Activate the backend

1. Verify the existing Bank Track Supabase project has the profile schema and the two balance migrations. For a fresh test database, apply [app_profiles.sql](../backend/sql/app_profiles.sql), [20261207163142_mock_balances.sql](../backend/sql/20261207163142_mock_balances.sql), and [20261207174201_bank_of_abyssinia_balances.sql](../backend/sql/20261207174201_bank_of_abyssinia_balances.sql) in that order. Then apply [20261209144640_enku_bank_balances.sql](../backend/sql/20261209144640_enku_bank_balances.sql) and [20261209155249_enku_amhara_bank.sql](../backend/sql/20261209155249_enku_amhara_bank.sql) as the database owner. These migrations do not create a profile or issue a credential.
2. Link the verified Enku-only owner UUID in `bank_profiles.enku_balance_owner (username, owner_id)` with username `enku`. Reuse a UUID only after verifying ownership and the access held by its existing tokens. For a new test owner, provision a dedicated random UUID and a write token of 32 random bytes encoded as 64 lowercase hex characters. Store only the token's SHA-256 digest in `public.mock_balance_credentials` with scope `write`. Provision a separate read token only if the existing Bank of Abyssinia verification path needs it. Revoke tokens by setting `revoked_at` on the corresponding digest. Share any token privately.
3. Keep the existing Render `backend/server.js` service and `main` deploy branch. Point the receiver and the web profile RPC at the same database. After the SQL upgrade, deploy the updated receiver with `ENABLE_MOCK_BALANCE_ROUTES=1`, `MOCK_BALANCE_ALLOW_BANK_TRACK_DATABASE=1`, `MOCK_BALANCE_PROJECT_REF`, and `MOCK_BALANCE_SUPABASE_URL` as appropriate for the intended environment. Keep the existing server-side `SUPABASE_SERVICE_ROLE_KEY` or explicitly configured `MOCK_BALANCE_SUPABASE_SERVICE_KEY`. Deploy the web app from `main` and verify in an isolated environment before sending family data.
4. Check that an unauthenticated GET to `/balances/latest` returns `401` and that the original Bank of Abyssinia sender still works. After linking the test UUID, sign in to the synthetic Enku profile on the web and verify snapshots with the page open. Record submission-to-display latency and environment. Poll timing can vary with network latency, browser scheduling, and whether the page is visible.

The migration and normalized flow can be exercised with `node --test backend/balanceRoutes.test.js` after installing backend dependencies. Run `npm test -- --watchAll=false --runInBand src/BalanceAccounts.test.js src/ProfileSession.test.js` for the web entry point, profile binding, and observed refresh timing with synthetic data.
