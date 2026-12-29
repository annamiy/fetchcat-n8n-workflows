# Find remote Built In jobs that meet your salary floor with Apify

Shortlist remote Built In jobs with a published annual USD minimum above your floor. The file preserves a source link and any upper bound the employer supplied.

## How it works

Reviews a sample of the past seven days, excludes missing or nonannual pay, collapses duplicate job IDs, and sorts disclosed minimums highest first. A run with zero matches produces a one-row status CSV.

## Setup

Import the workflow, connect the verified Apify node and open **1. Configure Research**. Set a job keyword, annual USD floor, result cap and Apify cost cap. After a run, open the CSV node’s binary output and download the file.

## Good to know

Listings can close or change. Verify the salary and location restrictions on the source listing before applying. Hourly, foreign-currency and undisclosed ranges are left out.
