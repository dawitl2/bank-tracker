# Bank Track 1.3.5.1 · Bank of Abyssinia on iPhone

This setup supports Bank of Abyssinia debit notices in ETB. The iPhone extracts the **available balance**, keeps the SMS and receipt URL on the device, and sends a normalized snapshot. The app version in [Bank Track Settings](https://bank-tracker-three.vercel.app) is **1.3.5.1**.

## Before you build the shortcuts

- The API base URL is <code>https://bank-backend-anhp.onrender.com</code>. Open [the balance read URL](https://bank-backend-anhp.onrender.com/balances/latest) in Safari. A <code>401</code> with <code>{"error":"unauthorized"}</code> means the route is reachable and requires a token. A <code>404</code> or <code>503</code> means the server still needs activation.
- Get separate write and read tokens for the same Bank Track owner from the operator. The shortcuts below prompt for them. Paste the hex token itself and let the shortcut add <code>Bearer</code> in the HTTP header.
- The recipient name inside <code>Dear …</code> is irrelevant to delivery and can change. For automatic triggering, look at the **From** identity at the top of the actual conversation in Messages. Use the supplied Ethiopian number only if it is that sender. In that case save it in international <code>+251…</code> form and select its contact. If the number is your own number, use the actual sender instead. If iOS can't select the bank's sender ID, keep the manual paste workflow.
- Build and run the shortcuts manually first. The first test uses the [synthetic sample](https://bank-tracker-three.vercel.app/mock-balance-messages.json). Its links are examples. Copy the text without opening them. **Match Text** is case-sensitive.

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
6. Add **Current Date**, then **Format Date** set to **Custom** with <code>yyyy-MM-dd'T'HH:mm:ss.SSSXXX</code>. Set variable <code>ObservedAt</code> to that result. If your Messages automation exposes a received date, use that date in **Format Date**. Otherwise the first run time is the observation time.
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

## Build Bank Track – Show Abyssinia Balance

1. Add **Ask for Input** (Text) with prompt **Enter Bank Track read token**, then **URL** with <code>https://bank-backend-anhp.onrender.com/balances/latest</code>. Add **Get Contents of URL** set to **GET**, header <code>Authorization: Bearer [Provided Input]</code>, with no body.
2. Add **Get Dictionary from Input** and **Get Dictionary Value** for <code>balances</code>. If empty, show **No Bank of Abyssinia balance yet** and stop. If the response contains an <code>error</code>, show **Could not read Bank Track balance** and stop.
3. Add **Get Item from List → First Item**. From that dictionary, read <code>amount_minor</code> and <code>observed_at</code>. **Calculate** the amount divided by **100**. Use **Format Number** with **2** decimals. In **Show Result**, display <code>Bank of Abyssinia · ETB [formatted amount]</code> followed by the observation time. ETB 0.00 is a valid balance.
4. Optional tap-to-view Home Screen shortcut. Touch and hold the Home Screen, tap **Edit → Add Widget → Shortcuts**, add the small widget, then long-press it and choose **Edit Widget → Shortcut → Bank Track – Show Abyssinia Balance**.

## Run the test and optionally enable Messages automation

1. Run **Send Abyssinia Balance → Paste SMS** with the synthetic message. Check **accepted**, then run **Show Abyssinia Balance** and check **ETB 19,876.54**. Run **Send Abyssinia Balance → Retry last submission** and check **duplicate**. You can then manually paste a real received Bank of Abyssinia debit message. The raw text remains on the phone.
2. For automation, duplicate the sender shortcut. In the copy, remove the **Choose from Menu** wrapper, its **Retry last submission** branch, and the **Ask for Input** for the SMS while retaining the **Paste SMS** actions. Set **Match Text** to use the **Shortcut Input**, selecting the message body when Shortcuts offers that field. Keep the validation and normalized JSON fields. Keep the write-token prompt for the first automation run.
3. In **Shortcuts → Automation → + → Message**, select the verified **Sender** and set **Message Contains** to <code>Available Balance:</code>. Choose **Run After Confirmation** initially. Add **Run Shortcut** using your automation copy and pass the received **Shortcut Input**. On the first run, check that it receives the body and matches the supported format. If the iPhone doesn't offer the message body or verified sender, use the manual paste shortcut instead.
4. For unattended operation only after the prompted test works, keep the write token in a text file on **On My iPhone → Bank Track**. Replace the token prompt in the automation copy with **Get File from Folder** for that file, **Get Text from Input**, and use its result in the Authorization header. Leave the file out of iCloud and shortcut exports. Choose **Run Immediately** if your iOS version offers it, and verify the behavior with your screen locked using a new legitimate message. The manual **Retry last submission** remains available if delivery fails.
5. To remove access, delete the automation and shortcuts, remove the widget, delete the token file and <code>pending.json</code> from Files, and have the operator revoke the token digests.

[Apple communication triggers](https://support.apple.com/guide/shortcuts/apdd711f9dff/ios)

## API and activation

| Request | Authentication and behavior |
|---|---|
| <code>POST /balances</code> | Write bearer token. JSON with the five fields listed above. Accepts only <code>bank_of_abyssinia</code> and <code>ETB</code>. Returns <code>201</code> for new submissions, <code>200</code> for an exact retry, or <code>409</code> for a changed submission using an existing ID. |
| <code>GET /balances/latest</code> | Read bearer token. Returns <code>{"balances":[]}</code> until there is a snapshot. Then returns one row with the bank, currency, minor-unit amount, and observation timestamp. |

Missing, revoked, and unknown tokens return <code>401</code>. Wrong-scope tokens return <code>403</code>. The payload excludes the SMS, the sender and recipient identities, the masked account number, the debit amount, and the raw receipt reference.

For the existing Render service, apply <code>backend/sql/20261207163142_mock_balances.sql</code> if the original balance schema is absent, then apply <code>backend/sql/20261207174201_bank_of_abyssinia_balances.sql</code>. The upgrade preserves older demo rows and excludes them from the receiver. It does not change ledger or BOA SMS tables.

Provision two independent random 32-byte tokens encoded as 64 lowercase hex characters. Insert only the SHA-256 digests of the token text into <code>public.mock_balance_credentials (token_digest, owner_id, scope)</code>, using the same dedicated UUID with <code>read</code> and <code>write</code> scopes. Revoke by setting <code>revoked_at = now()</code> on the old digest. Share tokens privately.

Keep the existing Render <code>backend/server.js</code> service and <code>main</code> deploy branch. After migrating the intended Bank Track database, set <code>ENABLE_MOCK_BALANCE_ROUTES=1</code>, <code>MOCK_BALANCE_ALLOW_BANK_TRACK_DATABASE=1</code>, and the matching <code>MOCK_BALANCE_PROJECT_REF</code> and <code>MOCK_BALANCE_SUPABASE_URL</code>. The router uses the protected <code>SUPABASE_SERVICE_ROLE_KEY</code> if present, or <code>MOCK_BALANCE_SUPABASE_SERVICE_KEY</code> when explicitly configured. Render must terminate HTTPS at its trusted proxy. Verify the status codes above and use a dedicated test owner to check the synthetic message through both routes before sharing the live setup.

For local verification, run <code>node --test backend/balanceRoutes.test.js</code> after installing backend dependencies. The tests run both migrations in disposable Postgres and use synthetic data.
