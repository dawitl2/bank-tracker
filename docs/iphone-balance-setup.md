# Bank Track mock balances on iPhone

## See the working Windows demo

From the feature checkout, build the isolated website and start the demo in PowerShell. The demo uses the same Express router and SQL migration as the hosted API, with a fresh in-memory Postgres database and no Supabase credentials or production connections.

<pre>
node scripts/build-mock-balance-preview.cjs
npm --prefix backend run demo:balances -- "&lt;staging directory printed by the build&gt;"
</pre>

Use Node 22 and install dependencies from the root and <code>backend/</code> with <code>npm ci</code> if needed. Leave the demo terminal open. Startup parses all three fake messages, posts their normalized balances, checks that a retry is idempotent, and verifies that a private read returns exactly the expected values.

- Open [local Settings](http://127.0.0.1:4173/settings), enter the disposable website password <code>mock-preview</code>, and look for **Bank Tracker · Version 1.3.5.1**.
- Open [copyable fake SMS and expected amounts](http://127.0.0.1:4173/mock-messages.json), or use [the checked-in fixture file](mock-balance-messages.json) or the table below.
- The loopback API base URL is <code>http://127.0.0.1:4173</code>. This runs on the Windows computer only. For Shortcuts on a physical iPhone, use a separate verified HTTPS mock API as described below.

## API reference and a manual Windows check

| Request | Authorization | Expected response |
|---|---|---|
| <code>GET /healthz</code> | None | <code>200</code> and <code>{"status":"ok"}</code> |
| <code>POST /balances</code> | <code>Authorization: Bearer &lt;write token&gt;</code> and <code>Content-Type: application/json</code> | <code>201 accepted</code>, <code>200 duplicate</code> for the same request, or <code>409</code> for conflicting reuse of the ID |
| <code>GET /balances/latest</code> | <code>Authorization: Bearer &lt;read token&gt;</code> | <code>200</code> with a <code>balances</code> array. Each row has <code>bank</code>, <code>currency</code>, integer <code>amount_minor</code>, and <code>observed_at</code>. |

Both balance routes return <code>401</code> for a missing, unknown, or revoked token, and <code>403</code> for a token of the wrong scope. The API accepts only the five normalized POST fields. For a new manual test, generate a fresh ID and use the current observation time. The Windows demo prints the path to its temporary token file without displaying the tokens. Open a second PowerShell window and use that path as follows.

<pre>
$demoTokens = Get-Content -Raw -LiteralPath '&lt;printed credentials.json path&gt;' | ConvertFrom-Json
$demoApi = 'http://127.0.0.1:4173'
$demoSnapshot = @{
    bank = 'demo_nile'
    currency = 'ETB'
    amount_minor = 1245075
    observed_at = [DateTimeOffset]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'")
    submission_id = [guid]::NewGuid().ToString()
} | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post -Uri "$demoApi/balances" -ContentType 'application/json' -Body $demoSnapshot -Headers @{
    Authorization = "Bearer $($demoTokens.writeToken)"
}
(Invoke-RestMethod -Uri "$demoApi/balances/latest" -Headers @{
    Authorization = "Bearer $($demoTokens.readToken)"
}).balances | Format-Table
</pre>

The demo accepts the new write and lists all three banks. Rerunning the POST with the same <code>$demoSnapshot</code> returns <code>duplicate</code>. Stop the demo with <kbd>Ctrl</kbd>+<kbd>C</kbd>. The in-memory rows and credentials cease to exist when it stops. Delete the generated token file if the terminal was closed before cleanup.

## Before the phone test

There is no verified hosted mock API URL yet. The regular Bank Track website still displays the previously deployed version. Get the exact HTTPS origin of the dedicated mock Express service from the preview operator. In Safari on the iPhone, open its <code>/healthz</code> path and check that it reports <code>{"status":"ok"}</code>. Open <code>/balances/latest</code> without a token and check for <code>unauthorized</code>. Use the same verified origin in both shortcuts. The protected Vercel Settings preview will have a separate URL.

Have the operator share one read token and one write token for the same mock owner through a private channel. Keep them in your password manager. The actions below ask for the appropriate token on each run, so credentials stay out of the shortcut definition and pending file. Paste the 64 hex characters without <code>Bearer</code>. Shortcuts adds that prefix in the header. Keep **Shortcuts → Automation** free of any real SMS trigger for this test.

These are manual assembly instructions. A signed Shortcuts export was not generated on Windows. In **Shortcuts → Shortcuts**, tap **+**, tap the title and choose **Rename**, then add actions with **Search Actions**. Bracketed action variables below are blue variable chips. Insert them with **Select Variable** instead of typing the brackets.

## Bank Track – Send Mock Balance

1. Create a folder named <code>Bank Track Mock</code> in **Files → Browse → On My iPhone**. The pending file holds one normalized submission so a network retry can use the same timestamp and submission ID.
2. Add **Choose from Menu** with **New Mock Message** and **Retry Last Submission**. In **New Mock Message**, add **Ask for Input**, type **Text**, prompt **Paste one demo SMS**. Add three **Match Text** actions, each taking the **Provided Input** variable, and leave case-sensitive matching enabled. Use these complete patterns in this order.

   Demo Nile
   <pre>\A\[DEMO NILE\] Available balance: ETB ((?:[0-9]{1,9}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})\.[0-9]{2})\z</pre>

   Demo Addis
   <pre>\A\[DEMO ADDIS\] Your available balance is ((?:[0-9]{1,9}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})\.[0-9]{2}) ETB\.\z</pre>

   Demo Rift
   <pre>\A\[DEMO RIFT\] Currency ETB; available=((?:[0-9]{1,9}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})\.[0-9]{2})\z</pre>

3. Add nested **If** actions. If Nile Matches **has any value**, add **Get Group from Matched Text**, group **1**, and **Set Variable** <code>AmountText</code> to the group. Add **Text** <code>demo_nile</code> and **Set Variable** <code>Bank</code> to that text. In **Otherwise**, do the same for Addis Matches and <code>demo_addis</code>. In that **Otherwise**, check Rift Matches for <code>demo_rift</code>. The last **Otherwise** uses **Show Alert** with **Paste exactly one complete demo message**, then **Stop This Shortcut**. The three patterns have distinct prefixes and match the whole input, so a pasted second message or an extra balance fails.
4. After the last **End If**, add **Replace Text**, turn on **Regular Expression**, find <code>[,.]</code>, replace with an empty string, input <code>AmountText</code>. Add **Get Numbers from Input** using the replaced text, then **Get Item from List → First Item**. Set <code>MinorAmount</code> to that numeric item. Removing both separators converts the two decimal digits into minor units without multiplying a rounded decimal.
5. Add **Current Date**. Add **Format Date**, input **Current Date**, format **Custom**, pattern <code>yyyy-MM-dd'T'HH:mm:ss.SSSXXX</code>. Set <code>ObservedAt</code> to that result. For this manual fixture, the time you start the run is the observation time. Add another **Format Date** using the same **Current Date** and custom pattern <code>yyyyMMddHHmmssSSS</code>. Add **Random Number** from **100** to **999**. Add **Text** with <code>[Bank]-[second Formatted Date]-[Random Number]</code>. Set <code>SubmissionId</code> to that text.
6. Add **Dictionary** with the five fields below. Set <code>Submission</code> to that Dictionary. Add **Get Text from Input** on <code>Submission</code>, **Set Name** to <code>pending.json</code>, then **Save File** to **On My iPhone → Bank Track Mock**, with **Ask Where to Save** off and **Overwrite If File Exists** on.

   | Dictionary key | Type | Value |
   |---|---|---|
   | bank | Text | Bank |
   | currency | Text | ETB |
   | amount_minor | Number | MinorAmount |
   | observed_at | Text | ObservedAt |
   | submission_id | Text | SubmissionId |

7. In **Retry Last Submission**, add **Get File from Folder**, choose **On My iPhone → Bank Track Mock**, enter <code>pending.json</code> for its relative path, then **Get Dictionary from Input** on that file. Set <code>Submission</code> to the result. Retry before starting another new message, which replaces the pending file.
8. After **End Menu**, use five **Get Dictionary Value** actions with the keys in the table and <code>Submission</code> as the dictionary. Name each result after its key. Add **Ask for Input** (Text) with prompt **Enter mock write token**. Add **URL** with the verified mock origin followed by <code>/balances</code>. Add **Get Contents of URL** using that URL, tap **Show More** and set **Method** to **POST**. Add headers <code>Authorization</code> with value <code>Bearer [Provided Input from the write-token prompt]</code> and <code>Content-Type</code> with value <code>application/json</code>. Set **Request Body** to **JSON**, add the same five keys with the types in the table, and use the five dictionary values as inputs. In particular select **Number** for <code>amount_minor</code>.
9. Add **Get Dictionary from Input** using the response, then **Get Dictionary Value** for <code>status</code>. Add **Show Result** with <code>Mock balance: [status]</code> for <code>accepted</code> or <code>duplicate</code>. In the **Otherwise** branch show **Submission failed. Check the mock origin and write token.** If iOS interrupts the URL action on a network or HTTP error, it displays its own error. After a timeout choose **Retry Last Submission**. A confirmed <code>409</code> means the same ID was used with different values. Check the pending file and start a new submission only for a new observation.

## Bank Track – Show Balances

1. Add **Ask for Input** (Text), prompt **Enter mock read token**. Add **URL** with the same verified mock origin followed by <code>/balances/latest</code>. Add **Get Contents of URL**, set **Method** to **GET**, and add <code>Authorization</code> with value <code>Bearer [Provided Input from the read-token prompt]</code>. Leave the request body empty.
2. Use **Get Dictionary from Input** on the response, then **Get Dictionary Value** for <code>balances</code>. If <code>balances</code> has no value, check the response dictionary for <code>error</code> and show **Could not read mock balances** if present, otherwise **No mock balances yet**. Stop the shortcut after showing either result.
3. Add **Repeat with Each** on the balances. Inside, use **Get Dictionary Value** on **Repeat Item** for <code>bank</code>, <code>currency</code>, <code>amount_minor</code>, and <code>observed_at</code>. Map the bank to its label using the table below. **Calculate** <code>amount_minor ÷ 100</code>, then **Format Number** with **2** decimal places. End each iteration with a **Text** action containing <code>[label] · [currency] [formatted number]</code> and, on the next line, <code>[observed_at]</code>. This shows the server timestamp with its timezone. After **End Repeat**, **Combine Text** using **Repeat Results** separated by **New Lines** and **Show Result** with the combined text. A zero balance displays as <code>ETB 0.00</code>.

## First iPhone run

Run **Bank Track – Send Mock Balance** three times, selecting **New Mock Message** each time. Paste one message exactly as shown. Approve the connection prompt for the verified mock host if prompted.

| Bank ID | Label | Paste this text | Expected |
|---|---|---|---|
| <code>demo_nile</code> | Demo Nile | <code>[DEMO NILE] Available balance: ETB 12,450.75</code> | ETB 12,450.75 (1245075) |
| <code>demo_addis</code> | Demo Addis | <code>[DEMO ADDIS] Your available balance is 8,200.00 ETB.</code> | ETB 8,200.00 (820000) |
| <code>demo_rift</code> | Demo Rift | <code>[DEMO RIFT] Currency ETB; available=3,075.20</code> | ETB 3,075.20 (307520) |

Run **Bank Track – Show Balances** and check the three labeled amounts and observation times. Then touch and hold an empty area on the Home Screen, tap **Edit → Add Widget** (or **+** on older iOS), search for **Shortcuts**, and add the small widget. Touch and hold the widget, choose **Edit Widget**, tap **Shortcut**, and select **Bank Track – Show Balances**. Tapping the widget runs the shortcut and shows the balances after you enter the read token.

A glanceable balance widget would require a signed iOS app with a WidgetKit extension, a scoped read credential stored on-device, and a timeline that respects system refresh scheduling. The install route would be a signed app build, for example via TestFlight. For a later Messages automation, use sanitized examples to check the exact sender filter and **Run Immediately** availability on Dave's iOS version. Use the message's observation time and a stable submission ID derived on-device from the normalized bank, amount and observation time or a stable message identifier. Send only the five normalized fields.

[Apple Shortcuts User Guide](https://support.apple.com/guide/shortcuts/welcome/ios) · [Apple WidgetKit](https://developer.apple.com/documentation/widgetkit/)

## Remove access

Touch and hold the Home Screen widget and choose **Remove Widget**. In Shortcuts, touch and hold each shortcut and choose **Delete**. Delete <code>pending.json</code> in Files and remove the two mock tokens from your password manager. Ask the preview operator to revoke both credentials in the mock database. For rotation, issue a fresh digest for the same owner and scope, switch the phone to the new token, and revoke the old digest.

## Preview operator checklist

1. Verify the GitHub remote is private and its feature branch cannot update either live deployment. Use a separate Supabase project with no production data. Apply only <code>backend/sql/20261207163142_mock_balances.sql</code> to that project. Confirm the <code>public</code> schema is available to the Data API and the scoped service role can use the explicitly granted objects.
2. Generate two independent 32-byte random tokens encoded as 64 hex characters, one per scope. Calculate SHA-256 of the exact token text. Insert the digests into <code>public.mock_balance_credentials (token_digest, owner_id, scope)</code> with the same freshly generated UUID for that owner and scopes <code>read</code> and <code>write</code>. When revoking a token, set <code>revoked_at = now()</code> on the row identified by its digest in the mock database only. Transfer tokens privately and keep them out of query history, URLs, deployment logs, and shortcut exports.
3. Use a dedicated Render test service or equivalent, with <code>backend/</code> as the root, Node 22, build <code>npm ci --omit=dev</code> and start <code>npm run start:mock-balances</code>. Set <code>NODE_ENV=production</code>, <code>MOCK_BALANCE_PROJECT_REF</code>, <code>MOCK_BALANCE_SUPABASE_URL</code> and protected <code>MOCK_BALANCE_SUPABASE_SERVICE_KEY</code> from the mock project. This service assumes one trusted TLS ingress that terminates HTTPS, sets <code>X-Forwarded-Proto</code>, and prevents direct internet access to the Express port. Verify that ingress setup and HTTP-to-HTTPS enforcement on the provider. Keep request body and header logging disabled. The API limits each connecting peer to 120 requests per minute per instance. The isolated entry point serves only the balance routes and health check.
4. Build the Settings preview from the repo root with <code>node scripts/build-mock-balance-preview.cjs</code>. From the printed staging directory, link to a dedicated Vercel project with deployment protection enabled and no live Git or environment links. Deploy the staged static output with <code>vercel deploy --prebuilt</code> as a Preview deployment. Confirm the URL requires Vercel access. Use the disposable app password <code>mock-preview</code> after Vercel authentication and check **Settings → Bank Tracker · Version 1.3.5.1**. The static export removes known live frontend API configuration and blocks browser API traffic with <code>connect-src 'none'</code>. It has no receipt functions. Shortcuts uses the separate mock API directly.
5. On the mock host, check unauthenticated reads and writes return <code>401</code>, test read/write scope separation, and run the three fixture messages. Record both exact verified HTTPS URLs before handing them to Dave. Keep the regular Vercel and Render services outside this preview setup.

Local verification uses <code>node --test backend/balanceRoutes.test.js</code> with disposable Postgres via PGlite. To check the Supabase Data API boundary locally, start a separate Supabase CLI sandbox, apply only this migration, set <code>MOCK_BALANCE_PROJECT_REF=local</code> and <code>MOCK_BALANCE_SUPABASE_URL=http://127.0.0.1:54321</code> with its local service key, then run <code>npm run start:mock-balances</code> from <code>backend/</code> with <code>NODE_ENV</code> unset. This starts the API on loopback port 5001 for desktop tests.

The legacy BOA balance endpoint and its checked-in public-read policy are outside the mock flow. Live transaction authorization has not been verified. The preview uses neither surface.

[Render preview environments](https://render.com/docs/preview-environments) · [Vercel environment variables](https://vercel.com/docs/environment-variables)
