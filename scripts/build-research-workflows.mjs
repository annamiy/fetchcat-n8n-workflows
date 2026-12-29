function limits(value) {
  const maxItems = Number(value.maxItems);
  const maxCostUsd = Number(value.maxCostUsd);
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 10) throw new Error('Choose a result limit from 1 to 10.');
  if (!Number.isFinite(maxCostUsd) || maxCostUsd <= 0 || maxCostUsd > 1) throw new Error('Choose an Apify cost cap greater than $0 and at most $1.');
  return { maxItems, maxCostUsd };
}

function builtInInput() {
  const settings = $input.first().json;
  const { maxItems, maxCostUsd } = limits(settings);
  const keyword = String(settings.keyword ?? '').trim();
  const minimumSalary = Number(settings.minimumSalary);
  if (!keyword || keyword.length > 100) throw new Error('Enter a job keyword of 1 to 100 characters.');
  if (!Number.isFinite(minimumSalary) || minimumSalary <= 0) throw new Error('Enter a positive annual salary floor in USD.');
  return [{ json: { minimumSalary, maxCostUsd, actorInput: {
    keyword, remotePreference: 'remote', postedWithinDays: 7, includeDetails: true, maxItems
  } } }];
}

function compensationReport() {
  const { minimumSalary } = $('Validate research settings').first().json;
  const rows = new Map();
  const literal = (value) => {
    const text = String(value ?? '').replace(/[\r\n\t]/g, ' ');
    return /^\s*[=+\-@]/.test(text) ? "'" + text : text;
  };
  for (const { json: job } of $input.all()) {
    if (!job.jobId || !job.title || !/^https:\/\//.test(job.jobUrl ?? '')) continue;
    if (job.salaryCurrency !== 'USD' || !/^(year|annual|annually|yearly)$/i.test(job.salaryPeriod ?? '')) continue;
    if (!Number.isFinite(job.salaryMin) || job.salaryMin < minimumSalary) continue;
    if (job.salaryMax != null && (!Number.isFinite(job.salaryMax) || job.salaryMax < job.salaryMin)) continue;
    if (rows.has(job.jobId)) continue;
    rows.set(job.jobId, {
      Role: literal(job.title), Company: literal(job.companyName),
      'Minimum annual USD': job.salaryMin, 'Maximum annual USD': job.salaryMax ?? '',
      'Posted date': literal(job.postedDate), 'Source listing': job.jobUrl,
      Status: 'Disclosed annual minimum meets floor'
    });
  }
  if (!rows.size) return [{ json: {
    Role: '', Company: '', 'Minimum annual USD': '', 'Maximum annual USD': '',
    'Posted date': '', 'Source listing': '', Status: 'No qualifying listings in this sample.'
  } }];
  return [...rows.values()].sort((a, b) => b['Minimum annual USD'] - a['Minimum annual USD'])
    .map((json) => ({ json }));
}

function aliexpressInput() {
  const settings = $input.first().json;
  const { maxItems, maxCostUsd } = limits(settings);
  const query = String(settings.query ?? '').trim();
  const shipToCountry = String(settings.shipToCountry ?? '').trim().toUpperCase();
  if (!query || query.length > 100) throw new Error('Enter a product keyword of 1 to 100 characters.');
  if (!/^[A-Z]{2}$/.test(shipToCountry)) throw new Error('Enter a two-letter shipping destination such as US.');
  return [{ json: { maxCostUsd, actorInput: { query, shipToCountry, currency: 'USD', maxItems } } }];
}

function buildPriceDigest() {
  const { actorInput } = $('Validate research settings').first().json;
  const offers = new Map();
  const unknown = new Set();
  const slack = (value) => String(value).replace(/[\r\n]/g, ' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const { json: offer } of $input.all()) {
    if (!offer.productId || !offer.title || !/^https:\/\/(?:[a-z0-9-]+\.)*aliexpress\.com\/item\/[0-9]+\.html(?:[?#][^\s]*)?$/i.test(offer.productUrl ?? '')) continue;
    const delivery = typeof offer.shippingPrice === 'string' ? offer.shippingPrice.trim() : '';
    const dollars = delivery.match(/^(?:US\s*\$|USD\s*)\s*(\d+(?:\.\d{1,2})?)$/i)?.[1];
    const shipping = /^free shipping$/i.test(delivery) ? 0 : dollars !== undefined ? Number(dollars) : null;
    if (offer.currency !== 'USD' || !Number.isFinite(offer.price) || offer.price <= 0 || shipping === null) {
      unknown.add(offer.productId);
      continue;
    }
    const total = Math.round(100 * offer.price) + Math.round(100 * shipping);
    const previous = offers.get(offer.productId);
    if (!previous || total < previous.total) offers.set(offer.productId, { ...offer, total, shipping });
  }
  const lines = [...offers.values()].sort((a, b) => a.total - b.total || a.productId.localeCompare(b.productId)).slice(0, 5)
    .map((offer) => `• ${slack(offer.title.slice(0, 160))} — $${(offer.total / 100).toFixed(2)} (shipping $${offer.shipping.toFixed(2)})\n  ${slack(offer.productUrl.split(/[?#]/)[0])}`);
  const unknownCount = [...unknown].filter((id) => !offers.has(id)).length;
  return [{ json: {
    comparableOffers: offers.size, unknownOffers: unknownCount,
    digest: [
      `AliExpress comparison for “${slack(actorInput.query)}” · delivery to ${actorInput.shipToCountry}`,
      ...(lines.length ? lines : ['No offers had comparable USD prices and explicit shipping in this sample.']),
      `${unknownCount} distinct offers lacked a comparable price or shipping amount. Taxes, duties and checkout promotions are excluded.`
    ].join('\n')
  } }];
}

function instagramInput() {
  const settings = $input.first().json;
  const { maxItems, maxCostUsd } = limits(settings);
  const handles = String(settings.handles ?? '').split(',').map((s) => s.trim().replace(/^@/, '').toLowerCase());
  if (new Set(handles).size !== 2 || handles.length !== 2 || handles.some((handle) => !/^[a-z0-9_][a-z0-9_.]{0,29}$/.test(handle))) {
    throw new Error('Enter two different public Instagram handles separated by a comma.');
  }
  if (maxItems < 2) throw new Error('Allow at least two posts to compare two profiles.');
  return [{ json: { maxCostUsd, handles, actorInput: {
    profileUrlsOrHandles: handles, maxProfiles: 2, maxPostsPerProfile: Math.floor(maxItems / 2),
    includePosts: true, includeReels: true, skipPinnedPosts: true
  } } }];
}

function compareFormats() {
  const { handles } = $('Validate research settings').first().json;
  const groups = new Map(handles.map((handle) => [handle, new Map()]));
  const errors = new Set();
  for (const { json: post } of $input.all()) {
    const handle = String(post.username ?? '').toLowerCase();
    if (post.isError || post.errorCode) {
      if (!groups.has(handle)) throw new Error('Instagram returned an error without a recognized profile.');
      errors.add(handle);
      continue;
    }
    if (!groups.has(handle) || !post.postId || post.isPinned || !Number.isFinite(Date.parse(post.timestamp))) continue;
    const posts = groups.get(handle);
    if (!posts.has(post.postId)) posts.set(post.postId, post);
  }
  const report = ['# Recent Instagram post formats', '', 'Counts cover only the returned posts. A missing engagement count is omitted from its median.', ''];
  const labels = new Map([['reel', 'Reels'], ['video', 'Videos'], ['carousel', 'Carousels'], ['sidecar', 'Carousels'], ['image', 'Images'], ['photo', 'Images']]);
  for (const handle of handles) {
    report.push(`## @${handle}`, '');
    const posts = [...groups.get(handle).values()];
    if (errors.has(handle) || !posts.length) {
      report.push(errors.has(handle) ? 'Profile collection returned an error. Format comparison withheld for this profile.' : 'No usable unpinned posts in this sample.', '');
      continue;
    }
    const formats = new Map();
    for (const post of posts) {
      const label = labels.get(String(post.productType ?? '').toLowerCase()) ?? labels.get(String(post.type ?? '').toLowerCase()) ?? 'Other';
      const previous = formats.get(label) ?? { count: 0, likes: [] };
      previous.count += 1;
      if (Number.isFinite(post.likesCount) && post.likesCount >= 0) previous.likes.push(post.likesCount);
      formats.set(label, previous);
    }
    report.push('| Format | Posts | Median likes (known counts) |', '| --- | ---: | ---: |');
    for (const [label, { count, likes }] of [...formats].sort(([a], [b]) => a.localeCompare(b))) {
      likes.sort((a, b) => a - b);
      const mid = Math.floor(likes.length / 2);
      const median = likes.length ? (likes[mid] + likes[Math.floor((likes.length - 1) / 2)]) / 2 : 'Unavailable';
      report.push(`| ${label} | ${count} | ${median} |`);
    }
    report.push('');
  }
  return [{ json: { report: report.join('\n') } }];
}

const definitions = [
  {
    prefix: '88000001', slug: 'builtin-remote-compensation-shortlist', actorId: '3A6bv9mduBwTV3F9x', actor: 'builtin-jobs-scraper',
    title: 'Find remote Built In jobs that meet your salary floor with Apify',
    settings: { keyword: 'data engineer', minimumSalary: 120000, maxItems: 10, maxCostUsd: 0.25 },
    input: builtInInput, report: compensationReport, reportNode: 'Filter Disclosed Annual Pay',
    destination: ['Download Salary Shortlist CSV', 'n8n-nodes-base.convertToFile', 1.1, {
      operation: 'csv', binaryPropertyName: 'data', options: { fileName: 'built-in-compensation.csv', headerRow: true }
    }],
    purpose: 'Shortlist remote Built In jobs with a published annual USD minimum above your floor. The file preserves a source link and any upper bound the employer supplied.',
    behavior: 'Reviews a sample of the past seven days, excludes missing or nonannual pay, collapses duplicate job IDs, and sorts disclosed minimums highest first. A run with zero matches produces a one-row status CSV.',
    setup: 'Set a job keyword, annual USD floor, result cap and Apify cost cap. After a run, open the CSV node’s binary output and download the file.',
    limitation: 'Listings can close or change. Verify the salary and location restrictions on the source listing before applying. Hourly, foreign-currency and undisclosed ranges are left out.',
    extraIntegrations: []
  },
  {
    prefix: '88000002', slug: 'aliexpress-shipping-cost-comparison', actorId: 'b6SKra7F33G1lWdE0', actor: 'aliexpress-products-scraper',
    title: 'Compare AliExpress offers by price plus shipping with Apify and Slack',
    settings: { query: 'usb c cable', shipToCountry: 'US', maxItems: 10, maxCostUsd: 0.25 },
    input: aliexpressInput, report: buildPriceDigest, reportNode: 'Rank Offers with Known Shipping',
    destination: ['Post One Price Comparison to Slack', 'n8n-nodes-base.slack', 2.5, {
      resource: 'message', operation: 'post', select: 'channel', channelId: { __rl: true, mode: 'id', value: 'C0000000000' },
      messageType: 'text', text: '={{ $json.digest }}', otherOptions: { includeLinkToWorkflow: false, unfurl_links: false, unfurl_media: false }
    }],
    purpose: 'Compare a small batch of AliExpress listings for one shipping destination by product price plus explicitly stated shipping.',
    behavior: 'Ranks up to five distinct offers in a single Slack message. It separates listings with unknown costs, keeps source links, and shows when no offers could be compared.',
    setup: 'Set a product keyword, shipping country, result limit and Apify cost cap. Connect Slack and choose a private test channel before your first run.',
    limitation: 'The estimated total excludes tax, duties and checkout promotions. An explicit free-shipping label is treated as zero. Check the listing before making a purchase.',
    extraIntegrations: ['Slack']
  },
  {
    prefix: '88000003', slug: 'instagram-post-format-comparison', actorId: 'IDqOPM6P8vfYZ9sgl', actor: 'instagram-profile-posts-scraper',
    title: 'Compare Instagram post formats with Apify and a Markdown report',
    settings: { handles: 'instagram, creators', maxItems: 10, maxCostUsd: 0.25 },
    input: instagramInput, report: compareFormats, reportNode: 'Compare Formats and Median Likes',
    destination: ['Download Instagram Markdown Report', 'n8n-nodes-base.convertToFile', 1.1, {
      operation: 'toText', sourceProperty: 'report', binaryPropertyName: 'data', options: { fileName: 'instagram-post-formats.md' }
    }],
    purpose: 'Compare the recent format mix of two public Instagram profiles in a Markdown report.',
    behavior: 'Groups up to five unpinned posts per profile by format, counts distinct posts, and calculates median likes only on visible counts. Each profile gets a separate section.',
    setup: 'Enter two public handles separated by a comma and choose a result and cost cap. After a run, download the Markdown file from the final node’s binary output.',
    limitation: 'The report describes a small sample. It cannot establish overall engagement or why a format performed better. Profiles with explicit collection errors get a status message instead of a comparison.',
    extraIntegrations: []
  }
];

function workflowFor(definition) {
  const { input, report, destination } = definition;
  const makeNode = (number, name, type, typeVersion, position, parameters, extra = {}) => ({
    id: `${definition.prefix}-0000-4000-8000-${String(number).padStart(12, '0')}`,
    name, type, typeVersion, position, parameters, ...extra
  });
  const note = (number, name, position, width, height, content, color) =>
    makeNode(number, name, 'n8n-nodes-base.stickyNote', 1, position, { width, height, content, color });
  const [name, type, typeVersion, parameters] = destination;
  const overview = [
    `## ${definition.title}`, '', definition.purpose,
    '', '### How it works', '', definition.behavior,
    'The manual trigger starts one bounded Apify run. The Apify node waits for a successful run before passing its dataset to the report. An Actor error stops the workflow.',
    '', '### Setup', '',
    '1. Import the JSON into n8n and install the verified Apify node if prompted.',
    `2. Add [${definition.actor}](https://apify.com/fetch_cat/${definition.actor}) to your Apify account and select your Apify credential.`,
    `3. Open **1. Configure Research**. ${definition.setup}`,
    '', '### Good to know', '', definition.limitation,
    'The workflow starts only when run manually. Apify charges apply subject to the configured per-run cap.'
  ].join('\n');
  const nodes = [
    makeNode(1, 'Run Manually', 'n8n-nodes-base.manualTrigger', 1, [0, 0], {}),
    makeNode(2, '1. Configure Research', 'n8n-nodes-base.set', 3.4, [240, 0], {
      assignments: { assignments: Object.entries(definition.settings).map(([field, value]) => ({
        id: field, name: field, value, type: typeof value
      })) }, options: {}
    }),
    makeNode(3, 'Validate research settings', 'n8n-nodes-base.code', 2, [480, 0], {
      jsCode: `${limits.toString()}\nreturn (${input.toString()})();`
    }),
    makeNode(4, 'Collect Public Results with Apify', '@apify/n8n-nodes-apify.apify', 2, [720, 0], {
      resource: 'Actors', operation: 'Run actor and get dataset', actorSource: 'store',
      actorId: { __rl: true, mode: 'id', value: definition.actorId }, actorInputMode: 'json',
      customBody: '={{ JSON.stringify($json.actorInput) }}', maxTotalChargeUsd: '={{ $json.maxCostUsd }}',
      timeout: 240, authentication: 'apifyApi'
    }, { alwaysOutputData: true }),
    makeNode(5, definition.reportNode, 'n8n-nodes-base.code', 2, [960, 0], {
      jsCode: `return (${report.toString()})();`
    }),
    makeNode(6, name, type, typeVersion, [1200, 0], parameters)
  ];
  const connections = Object.fromEntries(nodes.slice(0, -1).map((current, index) => [
    current.name, { main: [[{ node: nodes[index + 1].name, type: 'main', index: 0 }]] }
  ]));
  nodes.push(note(20, 'Workflow Overview', [-600, -260], 480, 850, overview, 1));
  nodes.push(note(21, 'Set Up Research', [-48, -220], 672, 400,
    '## Set up the search\n\nUse the numbered settings node. Validation stops incorrect input before Apify starts.', 7));
  nodes.push(note(22, 'Collect and Prepare Results', [672, -220], 672, 400,
    '## Collect and prepare results\n\nWait for the Actor dataset and produce the report from available fields.', 7));
  return { name: definition.title, nodes, connections, pinData: {}, active: false, settings: { executionOrder: 'v1', timezone: 'Europe/Lisbon' } };
}

export function buildResearchWorkflowDefinitions() {
  return definitions.map((definition) => ({
    slug: definition.slug,
    workflow: workflowFor(definition),
    metadata: {
      slug: definition.slug, title: definition.title, workflowKind: 'actor-template', actorId: definition.actorId,
      actorSlug: 'fetch_cat/' + definition.actor, version: '1.0.0', minimumN8nVersion: '2.47.4', apifyNodeVersion: '0.9.0',
      integrations: ['Apify', ...definition.extraIntegrations],
      testLimits: { actorItems: 10, apifyBackedExecutions: 3, budgetUsd: 0.75 }, releaseState: 'development'
    },
    readme: `# ${definition.title}\n\n${definition.purpose}\n\n## How it works\n\n${definition.behavior}\n\n## Setup\n\n1. Import [workflow.json](workflow.json) into n8n 2.47.4 or newer. Install the [verified Apify node](https://n8n.io/integrations/apify/) (tested version for this package is 0.9.0).\n2. Add the [FetchCat Actor](https://apify.com/fetch_cat/${definition.actor}) to your account and select your Apify credential in **Collect Public Results with Apify**.\n3. Open **1. Configure Research**. ${definition.setup}\n4. Execute the workflow manually. The workflow has no schedule and uses a per-run Apify cost cap.\n\n## Limits\n\n${definition.limitation}\n\n## QA\n\nRun the saved-data checks from the repository root with \`node scripts/test-research-workflows.mjs\`. Use a private destination for a credentialed check. Review the real result and one no-match case before sharing or using this workflow regularly.\n`,
    draft: `# ${definition.title}\n\n${definition.purpose}\n\n## How it works\n\n${definition.behavior}\n\n## Setup\n\nImport the workflow, connect the verified Apify node and open **1. Configure Research**. ${definition.setup}\n\n## Good to know\n\n${definition.limitation}\n`
  }));
}
