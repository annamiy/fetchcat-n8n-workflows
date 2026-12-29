# Compare AliExpress offers by price plus shipping with Apify and Slack

Compare a small batch of AliExpress listings for one shipping destination by product price plus explicitly stated shipping.

## How it works

Ranks up to five distinct offers in a single Slack message. It separates listings with unknown costs, keeps source links, and shows when no offers could be compared.

## Setup

Import the workflow, connect the verified Apify node and open **1. Configure Research**. Set a product keyword, shipping country, result limit and Apify cost cap. Connect Slack and choose a private test channel before your first run.

## Good to know

The estimated total excludes tax, duties and checkout promotions. An explicit free-shipping label is treated as zero. Check the listing before making a purchase.
