const API = 'https://api.apify.com/v2';
const RUN_LIMIT_SECONDS = 300;

const checkRun = `const run = $input.first().json.data;
const id = run?.id;
if (typeof id !== 'string' || !/^[a-zA-Z0-9]+$/.test(id)) {
  throw new Error('Apify did not return a valid run ID.');
}
if (run.status === 'SUCCEEDED') {
  const statusMessage = String(run.statusMessage ?? '');
  const stoppedEarly = /^(?:Run time budget reached|Stopped before your run timeout|Stopped at your (?:[$][0-9.]+ )?(?:max cost limit|maximum cost per run))/.test(statusMessage);
  if (stoppedEarly) {
    throw new Error('Apify run ' + id + ' reached a time or cost limit before it could finish. Check its run details before starting another.');
  }
  if (typeof run.defaultDatasetId !== 'string' || !/^[a-zA-Z0-9]+$/.test(run.defaultDatasetId)) {
    throw new Error('Apify run ' + id + ' succeeded without a valid dataset ID.');
  }
} else {
  if (!['READY', 'RUNNING'].includes(run.status)) {
    throw new Error('Apify run ' + id + ' returned status ' + (run.status ?? 'unknown') + '. Check the run in Apify.');
  }
  const started = Date.parse(run.startedAt ?? run.createdAt);
  if (!Number.isFinite(started) || Date.now() - started >= ${RUN_LIMIT_SECONDS * 1000}) {
    throw new Error('Apify run ' + id + ' has no usable start time or is still running after five minutes. Check the existing run in Apify before starting another.');
  }
}
return $input.all();`;

const edge = (node) => ({ node, type: 'main', index: 0 });

export function guardApifyHttpRuns(workflow) {
  const starts = workflow.nodes.filter(({ parameters }) => parameters?.method === 'POST'
    && parameters.url?.startsWith(API + '/acts/') && parameters.url.endsWith('/runs'));
  const bottom = Math.max(...workflow.nodes.map(({ position, parameters }) => position[1] + (parameters?.height ?? 96)));
  for (const [index, start] of starts.entries()) {
    const links = workflow.connections[start.name]?.main?.[0] ?? [];
    const dataset = workflow.nodes.find(({ name }) => name === links[0]?.node);
    if (links.length !== 1 || dataset?.parameters?.method !== 'GET' || !dataset.parameters.url?.includes('defaultDatasetId')) {
      throw new Error(`${start.name} must connect directly to its dataset request.`);
    }

    const suffix = starts.length === 1 ? '' : index === 0 ? ' (primary)' : ' (secondary)';
    const check = 'Validate Apify run status' + suffix;
    const finished = 'Apify run succeeded?' + suffix;
    const batch = 'Collect completed Vinted searches';
    const multipleSearches = start.name === 'Start FetchCat Vinted Search';
    const poll = 'Poll Apify run' + suffix;
    const manual = Number.parseInt(start.id.slice(-12), 10);
    const id = (offset) => start.id.slice(0, -12) + String(10000 + manual * 8 + offset).padStart(12, '0');
    const [x] = start.position;
    const y = bottom + 232 + index * 592;

    const wait = start.parameters.queryParameters.parameters.find(({ name }) => name === 'waitForFinish');
    wait.value = '60';
    start.parameters.queryParameters.parameters.push({ name: 'timeout', value: String(RUN_LIMIT_SECONDS) });
    start.parameters.options.timeout = 75000;

    const readOptions = {
      authentication: start.parameters.authentication,
      genericAuthType: start.parameters.genericAuthType
    };
    workflow.nodes.push(
      {
        id: id(4), name: 'Wait for Apify completion' + suffix, type: 'n8n-nodes-base.stickyNote',
        typeVersion: 1, position: [x - 48, y - 208],
        parameters: {
          width: multipleSearches ? 672 : 432, height: 528, color: 7,
          content: '## Wait for Apify completion\n\nUse the same Apify credential in the poll. Only a successful Actor run goes to the dataset. Polling retries reads, without starting another run.'
        }
      },
      {
        id: id(1), name: check, type: 'n8n-nodes-base.code', typeVersion: 2, position: [x, y],
        parameters: { jsCode: checkRun }
      },
      {
        id: id(2), name: finished, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x + 240, y],
        parameters: {
          conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
            conditions: [{ id: id(0), leftValue: '={{ $json.data.status }}', rightValue: 'SUCCEEDED', operator: { type: 'string', operation: 'equals' } }],
            combinator: 'and'
          },
          options: {}
        }
      },
      {
        id: id(3), name: poll, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.3, position: [x + 240, y + 200],
        retryOnFail: true, maxTries: 3, waitBetweenTries: 5000,
        parameters: {
          ...readOptions, method: 'GET', url: '=https://api.apify.com/v2/actor-runs/{{ $json.data.id }}',
          sendQuery: true, queryParameters: { parameters: [{ name: 'waitForFinish', value: '30' }] },
          options: { timeout: 45000, response: { response: { responseFormat: 'json' } } }
        }
      }
    );

    if (multipleSearches) {
      workflow.nodes.push({
        id: id(5), name: batch, type: 'n8n-nodes-base.splitInBatches', typeVersion: 3,
        position: [x + 480, y], parameters: { batchSize: 1, options: {} }
      });
      // Feed the normalizer once, after all configured searches succeed.
      workflow.connections[batch] = { main: [[edge(dataset.name)], [edge(check)]] };
      dataset.alwaysOutputData = true;
    }

    dataset.retryOnFail = true;
    dataset.maxTries = 3;
    dataset.waitBetweenTries = 5000;
    workflow.connections[start.name] = { main: [[edge(multipleSearches ? batch : check)]] };
    workflow.connections[check] = { main: [[edge(finished)]] };
    workflow.connections[finished] = { main: [[edge(multipleSearches ? batch : dataset.name)], [edge(poll)]] };
    workflow.connections[poll] = { main: [[edge(check)]] };
  }
  return workflow;
}
