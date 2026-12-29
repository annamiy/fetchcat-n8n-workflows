# Compare Instagram post formats with Apify and a Markdown report

Compare the recent format mix of two public Instagram profiles in a Markdown report.

## How it works

Groups up to five unpinned posts per profile by format, counts distinct posts, and calculates median likes only on visible counts. Each profile gets a separate section.

## Setup

1. Import [workflow.json](workflow.json) into n8n 2.47.4 or newer. Install the [verified Apify node](https://n8n.io/integrations/apify/) (tested version for this package is 0.9.0).
2. Add the [FetchCat Actor](https://apify.com/fetch_cat/instagram-profile-posts-scraper) to your account and select your Apify credential in **Collect Public Results with Apify**.
3. Open **1. Configure Research**. Enter two public handles separated by a comma and choose a result and cost cap. After a run, download the Markdown file from the final node’s binary output.
4. Execute the workflow manually. The workflow has no schedule and uses a per-run Apify cost cap.

## Limits

The report describes a small sample. It cannot establish overall engagement or why a format performed better. Profiles with explicit collection errors get a status message instead of a comparison.

## QA

Run the saved-data checks from the repository root with `node scripts/test-research-workflows.mjs`. Use a private destination for a credentialed check. Review the real result and one no-match case before sharing or using this workflow regularly.
