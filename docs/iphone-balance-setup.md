# Bank Track · iPhone balance delivery to the web

An iPhone Shortcut can send available-balance snapshots to Bank Track. In the web app, sign in as Enku and open **Balance**. Dawit can also sign in with his own profile, open **Balance**, and choose **Enku Atnafu** from the account selector. His cards default to this order: Bank of Abyssinia, Dashen Bank, Commercial Bank of Ethiopia, Amhara Bank, Abay Bank, Hibret Bank, Tsehay Bank, Berhan Bank, and Telebirr. Each shows a stored ETB balance and observation date when known, or **No balance yet**. The page checks on open, about five seconds after each request finishes while visible, and when it becomes visible again or the connection returns. The timestamp is shown in the browser's local time. **Settings → Bank cards** lets you choose a profile and change how its cards appear for your login on this device. Hidden cards still receive snapshots and contribute to the overview.

Under **Settings → Balance accounts**, each profile can hide the other profile on this device. Turning the option off returns Balance to the signed-in profile and removes the selector. Turning it back on restores the selector. This preference only changes the display.

## Repair the three existing iPhone automations

Use the [downloadable guide](../public/Bank-Tracker-iPhone.txt) or open the [iPhone setup page](https://bank-tracker-three.vercel.app/iphone-setup.html) in Safari. It contains copyable expressions, settings and offline test messages. The page never asks for the write token or any bank message. Use the matching tab for each automation.

| Automation | Sender | Message contains | Bank in both JSON fields | Text prefix before Group 2 |
| --- | --- | --- | --- | --- |
| BankBalance Auto 2 | BOA | Available Balance: | `bank_of_abyssinia` | `bank_of_abyssinia:` |
| BankBalance Auto 3 | CBE | balance is | `cbe` | `cbe:` |
| BankBalance Auto 4 | 127 | balance is | `telebirr` | `telebirr:` |

The trigger controls when a shortcut starts. The Match Text action and the outgoing JSON separately control which balance it can read and which card it updates. Check all three, even if the running banner appears. In iOS 27, open each shortcut and choose Edit → Automation. Enable its existing Message trigger, choose Run Immediately where offered, and disable Notify When Run if available. Under Edit → Info → Privacy, enable Allow Running When Locked. See [Apple’s automation guide](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios). Pass Message Content to the parser. Remove the device-specific pending file steps if they block the request. Doing so disables the saved retry copy. With the file steps retained, reselect a writable folder and give each bank its own filename.

The [bank patterns](../public/iphone-banks.json) extract the balance and receipt reference locally. Test using `node --test backend/balanceRoutes.test.js`. Keep the authorization value on the phone. Stop sharing any iCloud copies containing it and replace exposed credentials. Use the response status and the next new alert to confirm delivery. Do not replay messages already recorded manually.

## CBE history

**Balance → Enku → Commercial Bank of Ethiopia** shows recent records under the card. The first synced balance starts a timeline. Subsequent balances show net increases or decreases, which may include fees, holds or multiple transfers. Verified entries can show the actual transfer and fees separately. No old messages are imported. Enku and Dawit can read Enku's history. Hide the card's balance to hide its history. Each card previews the latest three records. Choose **Show all transactions** to see the rest, then **Show fewer** to collapse the list.

When Dawit is signed in, a red dot on the Balance account selector indicates unseen transactions on Enku's visible cards. Open the selector to see the dot beside Enku. On mobile, tap a bank name above the cards or swipe to that card. On desktop, select its artwork. Each card clears independently. This browser remembers just the latest viewed transaction ID per bank. A starting balance alone never triggers a dot.

### CBE setup notes

1. Open **BankBalance Auto 3 → Edit → Automation**. Keep **Sender** set to **CBE**, **Message Contains** set to `balance is`, and **Run Immediately** enabled. Pass the incoming **Message → Content** as Shortcut Input to **BankBalance Auto 3**. Use only one CBE automation.
2. Open the shortcut in **Edit**. Replace the BOA **Match Text** expression with the [CBE pattern](https://bank-tracker-three.vercel.app/iphone-setup.html#cbe). Its input must be the message text. Keep regular expression matching enabled. If there is no match, stop silently. Do not send a guessed value.
3. Get **Group 1** from the match. In **Replace Text**, turn on Regular Expression and replace `[,.]` with nothing. Use **Get Numbers from Input → First Item** as **MinorAmount**. Get **Group 2** from the original match and hash the text `cbe:` followed by that group using **SHA-256**. Keep the result as **SubmissionId**. Only the hash leaves the phone.
4. Keep the original date-formatting step. In **both** the Dictionary and **Get Contents of URL → Request Body → JSON**, set bank to lowercase `cbe`. Check the five fields and types in the snapshot contract below. Use the existing private write authorization only on the phone. Save any pending copy as `pending-cbe.json` instead of the BOA filename. Temporarily bypass the Save File step if it asks for a folder or blocks unattended runs.
5. Keep the final status lookup without displaying the result. Allow the network request on the unlocked phone when prompted. Verify the next new balance on the card. iOS may still show permissions or errors.
6. To test parsing offline, use a separate shortcut without a trigger or network request and inspect MinorAmount in the editor. Expect **123456**.

> You have received ETB 500.00. Your current balance is ETB 1,234.56. Thanks for Banking with CBE. https://mbreciept.cbe.com.et/v2-SAMPLE123

Do not post the synthetic example or reprocess old alerts against the live account. For the next new message, look for **accepted** and check the card. **duplicate** means the identical submission already exists. A running notification only confirms the trigger started. If no value is extracted, check the incoming text and receipt format. This expression expects a CBE receipt URL. It does not open the link. If there is a pending file but the card stays unchanged, inspect the POST response. A 400 means to check the five fields, number type and timestamp. A 401 or 403 calls for checking the local authorization and the bank identifier. A 409 indicates a reused ID with different data.

## Issuer checklist

Record the exact Messages sender displayed on the device, the account alias it maps to, the explicit available-balance field in each format, and the reliable source of observation time. Keep names, account details, links, real amounts, and receipt references out of shared samples. Provide separate redacted examples for debits, deposits, holds, releases, posted debits, reversals and messages with no available balance when those formats exist.

| Issuer | Bank identifier | Needed before enabling a live trigger |
|---|---|---|
| Bank of Abyssinia | `bank_of_abyssinia` | Keep the original trigger in place. Use the existing synthetic debit fixture first. Confirm sender and supported formats for Enku. |
| Dashen Bank | `dashen` | On this iPhone, select the **DashenBank** contact in the Messages automation. Confirm the actual incoming sender matches that contact and verify the available-balance field in a redacted sample before turning the trigger on. |
| Commercial Bank of Ethiopia | `cbe` | Use the CBE steps above for current-balance alerts containing a CBE receipt link. |
| Amhara Bank | `amhara` | Verify sender and available-balance field from redacted samples. |
| Abay Bank | `abay` | Verify sender and available-balance field from redacted samples. |
| Hibret Bank | `hibret` | Confirm the Messages sender and available-balance field from a redacted sample. |
| Tsehay Bank | `tsehay` | Confirm the Messages sender and available-balance field from a redacted sample. |
| Berhan Bank | `berhan` | Confirm the Messages sender and available-balance field from a redacted sample. |
| Telebirr | `telebirr` | Use sender 127 and the transaction number in the message body. Both current balance and E-Money Account balance formats work without a link. Enable Auto 4. |

The web cards use [src/enkuBanks.json](../src/enkuBanks.json). The receiver currently uses one bank identifier per configured account under Enku's owner ID. An additional bank requires a client card definition and matching server and database allowlists. Supporting multiple accounts from one bank needs distinct stable account aliases. The web reader checks a valid Dawit or Enku profile session and returns the latest balances linked to Enku. Guests can preview the layout.

The **Total ETB** overview adds the latest known ETB amount for each bank, including manual starting balances and older readings. Other currencies have separate totals. A bank counts as live when it has an automatic reading from the last 24 hours. All other banks count as not live. The receiver currently accepts ETB.

## Snapshot contract

For production, submit to `https://bank-backend-anhp.onrender.com/balances` using `POST`, `Authorization: Bearer <Enku write token>`, and `Content-Type: application/json`. Keep the 64-character hexadecimal token in the Shortcut's private on-device configuration. The server derives the owner from the token. The JSON body accepts exactly these five fields.

| Field | Value |
|---|---|
| `bank` | `bank_of_abyssinia`, `dashen`, `cbe`, `amhara`, `abay`, `hibret`, `tsehay`, `berhan`, or `telebirr` |
| `currency` | `ETB` |
| `amount_minor` | Explicit available balance as an integer in cents, from 0 to 99,999,999,999. Zero is valid. |
| `observed_at` | When the balance was observed, as an ISO 8601 timestamp with a timezone and optional millisecond precision. The receiver allows five minutes of future clock skew. |
| `submission_id` | A stable opaque ID of 1–64 ASCII characters using letters, digits, underscores or hyphens, starting with a letter or digit. Preserve the ID and timestamp on retry. |

The Shortcut parses locally. Send only the explicit, trustworthy available balance. If a message has multiple ambiguous values, no available balance, or no trustworthy observation time, stop without sending. A hold, release, or posted debit can each contribute a snapshot only when it states the available balance. Bank Track replaces the displayed amount from the latest observation. It never applies the transaction amount to a previous balance. Older observations and distinct submissions at the same timestamp are acknowledged for idempotency and leave the latest value in place. Exact retries return `200 duplicate`, differing payloads with the same owner and ID return `409 submission_conflict`, and new submissions return `201 accepted`. A legacy owner token can still write Bank of Abyssinia. The other identifiers require the owner UUID linked to enabled profile `enku`.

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

## Optional manual BOA debit and retry workflow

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

## Verify one bank with the phone locked

1. After the unlocked manual run, confirm that the isolated Bank of Abyssinia card shows **ETB 19,876.54** and its observation time. Use the synthetic Enku profile on the test web app and keep the Balance tab visible. Check **Retry last submission** before sending another message. It should reuse the timestamp and ID and return `duplicate`.
2. In the copy, replace interactive menus, prompts, and result alerts with the received message as input and a pre-authorized local test token file. Use a test-only sender you control. In **Shortcuts → Automation → Message**, select that sender, set the trigger to run the copy, and choose **Run Immediately** if offered. On versions that offer **Ask Before Running**, turn it off. Disable **Notify When Run** where offered and remove custom notifications. Run the actions unlocked once to grant any URL and file permissions.
3. Lock the phone and send one new synthetic fixture from the selected sender. Replace the synthetic receipt reference `FTEXAMPLEONLY` with a new synthetic reference such as `FTLOCKEDTEST01` so the preflight cannot mask the result. Confirm whether the run completed without unlocking, prompts, or custom notifications. If the trigger or an action needs confirmation while locked, record that and keep the manual test path.
4. Record the message receipt, the receiver arrival, the HTTP acknowledgement, and the first visible web update. Report receipt-to-arrival, request-to-acknowledgement, and acknowledgement-to-display separately. Keep raw message text, tokens, and identifiers out of logs. Render cold starts, network conditions, and browser background scheduling can add time. The visible web poll starts about five seconds after each request completes.
5. In the isolated test, resend the exact pending JSON, then submit a distinct older snapshot. Confirm neither changes the displayed value or observation time. Try a message with no explicit available balance and confirm it produces no request. Before expanding beyond the first bank, test independent updates for every account, the second-owner boundary, and a hold, release, and posted debit sequence. Provide explicit balances in the fixtures and compare each displayed amount directly with the newest balance.

Keep each pending observation's original timestamp and ID on network failure or an unknown outcome. Retry that payload after connectivity returns. A locally recognized exact replay can skip sending after a prior acknowledgement. A newly observed identical amount still needs to advance the observation timestamp so an intervening delayed message cannot replace it. The first accepted value for an observation timestamp remains current until an observation with a later timestamp arrives.

[Apple Shortcuts automation settings](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios)

## Activate the backend after production approval

1. Verify the existing Bank Track Supabase project has the profile schema and the existing balance migrations. For a fresh test database, apply [app_profiles.sql](../backend/sql/app_profiles.sql), [20261207163142_mock_balances.sql](../backend/sql/20261207163142_mock_balances.sql), and [20261207174201_bank_of_abyssinia_balances.sql](../backend/sql/20261207174201_bank_of_abyssinia_balances.sql) in that order. Then apply [20261209144640_enku_bank_balances.sql](../backend/sql/20261209144640_enku_bank_balances.sql), [20261209155249_enku_amhara_bank.sql](../backend/sql/20261209155249_enku_amhara_bank.sql), and [20261210163424_allow_dawit_enku_balance_read.sql](../backend/sql/20261210163424_allow_dawit_enku_balance_read.sql) as the database owner. Continue with [strict observation ordering](../backend/sql/20261211091041_require_newer_balance_observation.sql), [manual starting observations](../backend/sql/20261212113222_enku_manual_balance_observations.sql), and the [Hibret, Tsehay and Berhan migration](../backend/sql/20261212124236_enku_hibret_tsehay_berhan_balances.sql). The balance migrations leave profile and credential provisioning to the operator.
2. Link the verified Enku-only owner UUID in `bank_profiles.enku_balance_owner (username, owner_id)` with username `enku`. Reuse a UUID only after verifying ownership and the access held by its existing tokens. For a new test owner, provision a dedicated random UUID and a write token of 32 random bytes encoded as 64 lowercase hex characters. Store only the token's SHA-256 digest in `public.mock_balance_credentials` with scope `write`. Provision a separate read token only if the existing Bank of Abyssinia verification path needs it. Revoke tokens by setting `revoked_at` on the corresponding digest. Share any token privately.
3. Keep the existing Render `backend/server.js` service and `main` deploy branch. Point the receiver and the web profile RPC at the same database. After the SQL upgrade, deploy the updated receiver with `ENABLE_MOCK_BALANCE_ROUTES=1`, `MOCK_BALANCE_ALLOW_BANK_TRACK_DATABASE=1`, `MOCK_BALANCE_PROJECT_REF`, and `MOCK_BALANCE_SUPABASE_URL` as appropriate for the intended environment. Keep the existing server-side `SUPABASE_SERVICE_ROLE_KEY` or explicitly configured `MOCK_BALANCE_SUPABASE_SERVICE_KEY`. Deploy the web app from `main` and verify in an isolated environment before sending family data.
4. Check that an unauthenticated GET to `/balances/latest` returns `401`. To check a newly provisioned production write credential without storing a balance, send an authenticated POST to `/balances` with no body and no JSON content type. Expect `415 json_required`, which means the receiver resolved the credential and accepted its write scope before validating the body. After linking the isolated test UUID, sign in to the synthetic Enku profile on the web and verify snapshots with the page open. Record submission-to-display latency and environment. Poll timing can vary with network latency, browser scheduling, and whether the page is visible.

The migration and normalized flow can be exercised with `node --test backend/balanceRoutes.test.js` after installing backend dependencies. Run `npm test -- --watchAll=false --runInBand src/BalanceAccounts.test.js src/ProfileSession.test.js` for the web entry point, profile binding, and observed refresh timing with synthetic data.
