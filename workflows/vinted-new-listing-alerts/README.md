# Vinted New-Listing Alerts to Telegram

Runs the [FetchCat Vinted Search Scraper](https://apify.com/fetch_cat/vinted-search-scraper)
(`fetch_cat/vinted-search-scraper`) on a configurable schedule and sends only
previously unseen matching listings to Telegram. It supports audience, brand,
size, color-keyword, and price controls for buyers and
collectors who want to monitor one focused Vinted search without repeatedly
refreshing saved results.

The workflow defaults to one run per hour and 10 results. Users can change the
Schedule Trigger to run every 15 or 30 minutes, every 1, 6, or 12 hours, or once
per day. The result limit accepts 1 through 50. More frequent runs, more results,
or multiple copies of the workflow increase Apify usage.

It works on n8n Cloud or self-hosted n8n, uses only built-in n8n nodes, and does
not require OpenAI.

## Setup

1. Import `workflow.json` into an n8n project where you can create and write
   Data Tables. The first manual run creates `FetchCat Delivery Ledger` in
   that project before contacting Apify.
2. Open `Hourly Alert Trigger`. Keep the hourly default or select an
   interval from 15 minutes through one day.
3. Open `Set Vinted Search Parameters` and set:
   - `searchText`: the product, style, or model to find.
   - `audience`: `Any`, `Women`, `Men`, `Girls`, or `Boys`. The workflow adds
     this term to the Vinted search query.
   - `domain`: the relevant public marketplace, such as `www.vinted.fr`,
     `www.vinted.de`, or `www.vinted.co.uk`.
   - `minimumPrice` and `maximumPrice`: numeric price limits in the marketplace
     currency.
   - `allowedBrands`: optional comma-separated brand names, matched
     case-insensitively against Vinted's brand field. Without `brandIds`, each
     name also creates a focused Vinted search so matching brands are actually
     retrieved rather than filtered from an unrelated broad result page.
   - `allowedSizes`: optional comma-separated sizes. A value such as `M`, `38`,
     or `10` matches Vinted's combined size `M / 38 / 10`.
   - `allowedColors`: optional comma-separated color words matched against the
     listing title. Multiple values use OR logic and recognized colors appear
     in Telegram. Colors never exclude listings because sellers often omit
     them from titles.
   - `brandIds`: optional comma-separated numeric Vinted brand IDs for exact
     marketplace-side filtering.
   - `catalogIds`: optional comma-separated numeric Vinted catalog IDs. Use
     these when you need strict category or audience filtering.
   - `maxResults`: an integer from 1 to 50; the default is 10.

The included example monitors women's MAAP cycling jerseys up to EUR 150 in
sizes S or XS. Since its default marketplace is `www.vinted.fr`, the
color list includes English and French terms such as `black, noir` and
`yellow, jaune`. Replace these examples with words used by sellers in your
selected marketplace.

Brand-name searches divide `maxResults` across the configured names and require
one Actor run per name. For example, 10 results across three names requests up
to four listings from each search and caps the combined output at 10. Numeric
`brandIds` are more efficient because Vinted can apply several IDs in one Actor
run.
4. Create an HTTP Header Auth credential with header `Authorization` and value
   `Bearer YOUR_APIFY_TOKEN`. Select it in every Apify HTTP Request node, including the status poll.
5. Connect a Telegram Bot credential in `Send New Listings to Telegram` and
   enter the private chat or group ID that should receive alerts:
   - Open `@BotFather` in Telegram, send `/newbot`, and follow its prompts.
   - Copy the resulting bot token into a new Telegram credential in n8n.
   - Start a private chat with the bot, or add it to the destination group, and
     send one message so Telegram creates the conversation.
   - Enter that conversation's chat ID in the Telegram node. You can obtain it
     from a temporary Telegram Trigger execution or Telegram's `getUpdates`
     response. Keep the bot token private.
6. Run the workflow manually and confirm that current matching listings arrive
   in Telegram.
7. Run it again to verify that unchanged listings do not send duplicate alerts,
   then activate the schedule.

## Behavior

```mermaid
flowchart LR
  T[Manual or scheduled trigger] --> C[Validate one Vinted search]
  C --> A[Run FetchCat Vinted Search Scraper]
  A --> F[Apply audience, price, brand, size, and color filters]
  F --> D[Keep IDs absent from delivery ledger]
  D --> M[Send Telegram alerts in groups of five]
  M --> L[Commit IDs after delivery]
```

- Delivery keys are scoped to the complete configuration. Changing the domain,
  query, audience, price range, or any allowlist allows matching results for the
  new configuration to be delivered.
- The first run sends current matching listings immediately. Later runs send
  only listing IDs that have not already been delivered for that configuration.
- Telegram messages contain title, price, brand, size, condition, seller,
  engagement counters when available, and a direct listing link.
- Vinted's public catalogue commonly reports `viewCount: 0` even on listings
  with favorites. The workflow treats non-positive views as unavailable and
  omits that misleading counter from Telegram.
- Listings are grouped five per message to stay readable and within Telegram's
  message limits.
- After each successful Telegram message, the workflow saves that message's
  listing IDs to `FetchCat Delivery Ledger` before sending the next one.
  A later message failure leaves its listings retryable.
- Empty searches and fully delivered reruns create no Telegram messages.
- A valid search with zero filtered matches ends at `Show No-Match Details`
  and reports the likely blocking filter, stage counts, returned
  brands and sizes, and a suggested next step.
- The workflow never buys an item, contacts a seller, or signs into Vinted.

## Cost Guidance

The Actor currently charges USD 0.005 per Actor start plus USD 0.00058 per
listing saved on Apify's Free pricing tier. One Actor run every hour returning
10 listings is approximately USD 7.78 per 30-day month: 720 runs and up to 7,200
dataset rows. Once daily is approximately USD 0.32; every 30 minutes is USD
15.55; and every 15 minutes is USD 31.10.

Each additional brand name creates another Actor run unless numeric `brandIds`
are supplied, so adding brands increases the estimate. These are estimates, not
a guarantee; check the Actor page for current pricing before activation.

n8n Cloud also counts every scheduled workflow run as an execution, even when
there are no new listings. Hourly uses about 720 executions per 30-day month;
every 30 minutes uses about 1,440; every 15 minutes uses about 2,880.

## Limitations

- Vinted does not expose an authoritative listing creation timestamp through
  this Actor. "New" means that the listing ID was not present in a previous
  successful workflow run.
- A result limit that is lower than the number of listings added between runs
  can miss older additions that fall outside the newest returned page.
- Audience terms improve Vinted search relevance, but exact audience/category
  filtering requires the optional Vinted `catalogIds` field.
- Brand names use Vinted's structured brand field. Sizes use its structured
  size field with token-aware matching. Color is not returned as structured
  metadata by this Actor, so recognized colors come from whole words in titles
  and are labels rather than exclusion filters.
- The Actor returns and charges for dataset rows before n8n removes previously
  delivered IDs.
- Each configured brand name creates one Actor run unless numeric `brandIds`
  are supplied. More brand names therefore increase run-start charges.

## QA

Use at most three Apify-backed executions: one first-run delivery, one duplicate
rerun, and one negative path. Confirm that the first run sends readable links,
a duplicate rerun sends nothing, and a failed Telegram call does not commit IDs.

Synthetic Actor-shaped input and deterministic assertions are stored under
`fixtures/`. They contain no real listings or personal information.
