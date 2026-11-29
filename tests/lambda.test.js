/**
 * Lambda Handler Tests
 * Invokes the Lambda handler with API Gateway HTTP API (v2) events
 */

const { handler } = require('../lambda');

// Test runner
const tests = [];
let passed = 0;
let failed = 0;

function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

async function runTests() {
  console.log('\n🧪 Running Lambda Handler Tests...\n');

  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`  ✅ ${name}`);
      passed++;
    } catch (error) {
      console.log(`  ❌ ${name}`);
      console.log(`     Error: ${error.message}`);
      failed++;
    }
  }

  console.log(`\n📊 Results: ${passed} passed, ${failed} failed\n`);

  process.exit(failed > 0 ? 1 : 0);
}

// Helper to build an API Gateway HTTP API (payload v2.0) event
function apiGatewayEvent(method, path, host = 'www.ankitraj.cloud') {
  return {
    version: '2.0',
    routeKey: 'ANY /{proxy+}',
    rawPath: path,
    rawQueryString: '',
    headers: { host, accept: '*/*' },
    requestContext: {
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1' },
      domainName: host,
      stage: '$default',
      requestId: 'test',
      timeEpoch: Date.now(),
    },
    isBase64Encoded: false,
  };
}

function invoke(method, path, host) {
  return handler(apiGatewayEvent(method, path, host), {
    getRemainingTimeInMillis: () => 30000,
  });
}

function contentLength(res) {
  const key = Object.keys(res.headers || {}).find((k) => k.toLowerCase() === 'content-length');
  return key ? res.headers[key] : undefined;
}

// POST a JSON-RPC message to /mcp through the Lambda handler
async function invokeMcp(message) {
  const event = apiGatewayEvent('POST', '/mcp');
  event.headers['content-type'] = 'application/json';
  event.headers.accept = 'application/json, text/event-stream';
  event.body = JSON.stringify(message);
  const res = await handler(event, { getRemainingTimeInMillis: () => 30000 });
  const body = res.isBase64Encoded ? Buffer.from(res.body, 'base64').toString('utf8') : res.body;
  return { res, body: body ? JSON.parse(body) : null };
}

test('POST /mcp initialize succeeds via Lambda', async () => {
  const { res, body } = await invokeMcp({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
  });
  assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
  assert(body.result.serverInfo.name === 'ankit-raj-portfolio', 'Wrong server name');
});

test('POST /mcp tools/call returns profile via Lambda', async () => {
  const { res, body } = await invokeMcp({
    jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_profile', arguments: {} },
  });
  assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
  assert(JSON.parse(body.result.content[0].text).name === 'Ankit Raj', 'Profile name mismatch');
});

test('GET /mcp returns 405', async () => {
  const res = await invoke('GET', '/mcp');
  assert(res.statusCode === 405, `Expected 405, got ${res.statusCode}`);
});

// Tests
test('GET / returns landing page with Content-Length', async () => {
  const res = await invoke('GET', '/');
  assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
  assert(contentLength(res) !== undefined, 'GET should keep Content-Length');
});

// API Gateway's front end returns 502 when a HEAD response carries the GET
// Content-Length alongside an empty body.
for (const path of ['/', '/health', '/landing.html', '/nonexistent-page']) {
  test(`HEAD ${path} returns 200 without Content-Length`, async () => {
    const res = await invoke('HEAD', path);
    assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
    assert(!res.body, 'HEAD should have an empty body');
    assert(contentLength(res) === undefined, `HEAD should not send Content-Length (got ${contentLength(res)})`);
  });
}

test('HEAD keeps other headers', async () => {
  const res = await invoke('HEAD', '/health');
  const type = Object.keys(res.headers).find((k) => k.toLowerCase() === 'content-type');
  assert(type && res.headers[type].includes('application/json'), 'Should keep Content-Type');
});

// Run tests
runTests();
