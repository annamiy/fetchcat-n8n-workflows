# Find remote Built In jobs that meet your salary floor with Apify

Shortlist remote Built In jobs with a published annual USD minimum above your floor. The file preserves a source link and any upper bound the employer supplied.

## How it works

Reviews a sample of the past seven days, excludes missing or nonannual pay, collapses duplicate job IDs, and sorts disclosed minimums highest first. A run with zero matches produces a one-row status CSV.

## Setup

1. Import [workflow.json](workflow.json) into n8n 2.47.4 or newer. Install the [verified Apify node](https://n8n.io/integrations/apify/) (tested version for this package is 0.9.0).
2. Add the [FetchCat Actor](https://apify.com/fetch_cat/builtin-jobs-scraper) to your account and select your Apify credential in **Collect Public Results with Apify**.
3. Open **1. Configure Research**. Set a job keyword, annual USD floor, result cap and Apify cost cap. After a run, open the CSV node’s binary output and download the file.
4. Execute the workflow manually. The workflow has no schedule and uses a per-run Apify cost cap.

## Limits

Listings can close or change. Verify the salary and location restrictions on the source listing before applying. Hourly, foreign-currency and undisclosed ranges are left out.

## QA

Run the saved-data checks from the repository root with `node scripts/test-research-workflows.mjs`. Use a private destination for a credentialed check. Review the real result and one no-match case before sharing or using this workflow regularly.
