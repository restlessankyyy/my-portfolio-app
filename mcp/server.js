#!/usr/bin/env node

/**
 * Portfolio MCP Server
 *
 * Exposes the candidate profile (scripts/agent/candidate-profile.yaml) as
 * read-only MCP tools and resources, so AI assistants can answer questions
 * about Ankit's experience, skills, projects and certifications.
 *
 * Transport: stdio (for Claude Code / Claude Desktop).
 *   node mcp/server.js
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');

const PROFILE_PATH = path.join(__dirname, '..', 'scripts', 'agent', 'candidate-profile.yaml');

function loadProfile(profilePath = PROFILE_PATH) {
  return yaml.load(fs.readFileSync(profilePath, 'utf8'));
}

// ── Helpers ──

const norm = (s) => String(s || '').toLowerCase();

function matches(query, ...fields) {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  const haystack = fields.flat(Infinity).map(norm).join(' ');
  return terms.every((t) => haystack.includes(t));
}

function json(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function formatExperience(job, includeBullets = true) {
  const out = {
    title: job.title,
    company: job.company,
    location: job.location,
    dates: job.dates,
    tags: job.tags || [],
  };
  if (includeBullets) out.highlights = (job.bullets || []).map((b) => b.text);
  return out;
}

// ── Server factory (exported for tests) ──

function createServer(profile = loadProfile()) {
  const server = new McpServer({ name: 'ankit-raj-portfolio', version: '1.0.0' });

  server.registerResource(
    'candidate-profile',
    'profile://candidate',
    {
      title: 'Full candidate profile',
      description: 'Complete structured profile (experience, skills, projects, certifications) as YAML',
      mimeType: 'application/yaml',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/yaml', text: yaml.dump(profile) }],
    }),
  );

  server.registerTool(
    'get_profile',
    {
      title: 'Get profile overview',
      description:
        'Basic overview: name, location, contact links, skill categories, education, and a short list of roles.',
      inputSchema: {},
    },
    async () =>
      json({
        name: profile.name,
        location: profile.location,
        email: profile.email,
        website: profile.website,
        linkedin: profile.linkedin,
        github: profile.github,
        skill_categories: profile.skill_categories || [],
        education: profile.education || [],
        roles: (profile.experience || []).map((j) => `${j.title} @ ${j.company} (${j.dates})`),
      }),
  );

  server.registerTool(
    'list_experience',
    {
      title: 'List work experience',
      description:
        'Work history with highlights. Optionally filter by company name or by a keyword/tag (e.g. "finops", "azure").',
      inputSchema: {
        company: z.string().optional().describe('Filter by company (case-insensitive substring)'),
        keyword: z.string().optional().describe('Filter by keyword in title, tags, or highlights'),
        include_highlights: z.boolean().optional().describe('Include bullet highlights (default true)'),
      },
    },
    async ({ company, keyword, include_highlights = true }) => {
      let jobs = profile.experience || [];
      if (company) jobs = jobs.filter((j) => norm(j.company).includes(norm(company)));
      if (keyword) {
        jobs = jobs.filter((j) =>
          matches(keyword, j.title, j.tags || [], (j.bullets || []).map((b) => [b.text, b.tags || []])),
        );
      }
      return json(jobs.map((j) => formatExperience(j, include_highlights)));
    },
  );

  server.registerTool(
    'search_projects',
    {
      title: 'Search projects',
      description: 'Search notable projects by keyword (matches title, company, description, tags). Omit query to list all.',
      inputSchema: { query: z.string().optional().describe('Keywords, e.g. "serverless migration"') },
    },
    async ({ query }) => {
      const projects = (profile.projects || []).filter(
        (p) => !query || matches(query, p.title, p.company, p.description, p.tags || []),
      );
      return json(projects);
    },
  );

  server.registerTool(
    'get_certifications',
    {
      title: 'Get certifications',
      description: 'Professional certifications, optionally filtered by provider (e.g. "AWS", "Microsoft").',
      inputSchema: { provider: z.string().optional().describe('Filter by provider') },
    },
    async ({ provider }) => {
      const certs = (profile.certifications || []).filter(
        (c) => !provider || norm(c.provider).includes(norm(provider)),
      );
      return json(certs);
    },
  );

  server.registerTool(
    'list_publications',
    {
      title: 'List publications',
      description: 'Articles and blog posts with links.',
      inputSchema: {},
    },
    async () => json(profile.publications || []),
  );

  server.registerTool(
    'search_profile',
    {
      title: 'Search entire profile',
      description:
        'Find evidence for a skill or topic across experience highlights, projects, certifications and publications. ' +
        'Use this to answer "has Ankit worked with X?" questions.',
      inputSchema: { query: z.string().min(1).describe('Skill or topic, e.g. "kubernetes" or "cost optimisation"') },
    },
    async ({ query }) => {
      const results = [];
      for (const job of profile.experience || []) {
        for (const b of job.bullets || []) {
          if (matches(query, b.text, b.tags || [], job.tags || [])) {
            results.push({ type: 'experience', role: job.title, company: job.company, dates: job.dates, text: b.text });
          }
        }
      }
      for (const p of profile.projects || []) {
        if (matches(query, p.title, p.description, p.tags || [])) {
          results.push({ type: 'project', title: p.title, company: p.company, text: p.description });
        }
      }
      for (const c of profile.certifications || []) {
        if (matches(query, c.name, c.provider)) results.push({ type: 'certification', title: c.name });
      }
      for (const pub of profile.publications || []) {
        if (matches(query, pub.title, pub.description, pub.tags || [])) {
          results.push({ type: 'publication', title: pub.title, url: pub.url });
        }
      }
      return json({ query, count: results.length, results });
    },
  );

  return server;
}

async function main() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  // stdout is the MCP channel — log to stderr only
  console.error('Portfolio MCP server running on stdio');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal:', err);
    process.exit(1);
  });
}

module.exports = { createServer, loadProfile };
