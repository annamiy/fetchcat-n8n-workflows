# Compare AliExpress offers by price plus shipping with Apify and Slack

Compare a small batch of AliExpress listings for one shipping destination by product price plus explicitly stated shipping.

## How it works

Ranks up to five distinct offers in a single Slack message. It separates listings with unknown costs, keeps source links, and shows when no offers could be compared.

## Setup

1. Import [workflow.json](workflow.json) into n8n 2.47.4 or newer. Install the [verified Apify node](https://n8n.io/integrations/apify/) (tested version for this package is 0.9.0).
2. Add the [FetchCat Actor](https://apify.com/fetch_cat/aliexpress-products-scraper) to your account and select your Apify credential in **Collect Public Results with Apify**.
3. Open **1. Configure Research**. Set a product keyword, shipping country, result limit and Apify cost cap. Connect Slack and choose a private test channel before your first run.
4. Execute the workflow manually. The workflow has no schedule and uses a per-run Apify cost cap.

## Limits

The estimated total excludes tax, duties and checkout promotions. An explicit free-shipping label is treated as zero. Check the listing before making a purchase.

## QA

Run the saved-data checks from the repository root with `node scripts/test-research-workflows.mjs`. Use a private destination for a credentialed check. Review the real result and one no-match case before sharing or using this workflow regularly.
