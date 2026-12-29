# Compare Instagram post formats with Apify and a Markdown report

Compare the recent format mix of two public Instagram profiles in a Markdown report.

## How it works

Groups up to five unpinned posts per profile by format, counts distinct posts, and calculates median likes only on visible counts. Each profile gets a separate section.

## Setup

Import the workflow, connect the verified Apify node and open **1. Configure Research**. Enter two public handles separated by a comma and choose a result and cost cap. After a run, download the Markdown file from the final node’s binary output.

## Good to know

The report describes a small sample. It cannot establish overall engagement or why a format performed better. Profiles with explicit collection errors get a status message instead of a comparison.
