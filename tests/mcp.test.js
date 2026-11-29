/**
 * MCP Server Tests
 * Connects an in-memory MCP client to the portfolio server and exercises each tool.
 */

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { createServer } = require('../mcp/server');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

async function call(client, name, args = {}) {
  const res = await client.callTool({ name, arguments: args });
  return JSON.parse(res.content[0].text);
}

async function run() {
  console.log('\n🧪 Running MCP Server Tests...\n');

  const server = createServer();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const tests = [
    ['lists all tools', async () => {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      const expected = ['get_certifications', 'get_profile', 'list_experience', 'list_publications', 'search_profile', 'search_projects'];
      assert(JSON.stringify(names) === JSON.stringify(expected), `Got ${names}`);
    }],
    ['get_profile returns name and roles', async () => {
      const p = await call(client, 'get_profile');
      assert(p.name === 'Ankit Raj', 'name mismatch');
      assert(p.roles.length > 0, 'no roles');
    }],
    ['list_experience filters by company', async () => {
      const jobs = await call(client, 'list_experience', { company: 'h&m' });
      assert(jobs.length > 0 && jobs.every((j) => j.company === 'H&M Group'), 'company filter failed');
    }],
    ['list_experience can omit highlights', async () => {
      const jobs = await call(client, 'list_experience', { include_highlights: false });
      assert(jobs.length > 0 && jobs.every((j) => !('highlights' in j)), 'highlights present');
    }],
    ['search_projects matches keywords', async () => {
      const projects = await call(client, 'search_projects', { query: 'serverless' });
      assert(projects.some((p) => /Serverless/.test(p.title)), 'serverless project not found');
    }],
    ['get_certifications filters by provider', async () => {
      const certs = await call(client, 'get_certifications', { provider: 'aws' });
      assert(certs.length >= 2 && certs.every((c) => c.provider === 'AWS'), 'provider filter failed');
    }],
    ['search_profile finds evidence', async () => {
      const r = await call(client, 'search_profile', { query: 'finops' });
      assert(r.count > 0, 'no finops results');
    }],
    ['exposes profile resource', async () => {
      const r = await client.readResource({ uri: 'profile://candidate' });
      assert(r.contents[0].text.includes('Ankit Raj'), 'resource missing content');
    }],
  ];

  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ✅ ${name}`);
      passed++;
    } catch (err) {
      console.log(`  ❌ ${name}: ${err.message}`);
      failed++;
    }
  }

  await client.close();
  console.log(`\n📊 MCP Results: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
