// Agent-facing endpoints: Markdown negotiation, Link headers, MCP Server Card and a read-only MCP server.
const fs = require('fs');
const path = require('path');

const PUB = path.join(__dirname, 'public');
const ORIGIN = 'https://moodpals.com';
const VERSION = require('./package.json').version;
const PROTOCOL = '2025-06-18';
const APP_STORE = 'https://apps.apple.com/us/app/moodpals-tracker/id6823441439';

const read = (f) => { try { return fs.readFileSync(path.join(PUB, f), 'utf8'); } catch { return null; } };

function mdFile(urlPath) {
  const p = decodeURIComponent(urlPath).replace(/\/+$/, '') || '/index';
  if (p.includes('..')) return null;
  for (const f of [`${p}.md`, `${p}/index.md`, p.endsWith('.html') ? p.replace(/\.html$/, '.md') : null]) {
    if (f && fs.existsSync(path.join(PUB, f))) return f;
  }
  return null;
}

const wantsMarkdown = (req) => /text\/markdown/i.test(req.get('accept') || '');

const TOOLS = [
  {
    name: 'get_overview',
    title: 'MoodPals overview',
    description: 'What MoodPals is: the stress app for Apple Watch, screen time control for you and your family, the Voice Diary and Circle. Returns Markdown.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => read('index.md'),
  },
  {
    name: 'get_pricing',
    title: 'MoodPals pricing',
    description: 'Current MoodPals Free and MoodPals Plus prices in US dollars, plus talk-minute packs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => (read('index.md') || '').split('## Pricing')[1]?.split('\n## ')[0].trim() || null,
  },
  {
    name: 'list_pages',
    title: 'List site pages',
    description: 'Lists the main pages and how-to guides on moodpals.com with one-line summaries (the llms.txt index).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => read('llms.txt'),
  },
  {
    name: 'get_page',
    title: 'Get a page as Markdown',
    description: 'Returns a moodpals.com page as Markdown when a Markdown version exists, for example "/", "/about".',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Site path, e.g. "/about"' } }, required: ['path'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: ({ path: p } = {}) => { const f = mdFile(String(p || '/')); return f ? read(f) : null; },
  },
  {
    name: 'get_download_link',
    title: 'App Store link',
    description: 'The App Store link for MoodPals on iPhone, iPad and Apple Watch.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => `MoodPals on the App Store: ${APP_STORE}`,
  },
];

const serverInfo = { name: 'com.moodpals/site', title: 'MoodPals', version: VERSION };

function serverCard() {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json',
    version: '1.0',
    protocolVersion: PROTOCOL,
    serverInfo,
    description: 'Read-only MoodPals site info: what the app does, pricing, pages and guides as Markdown, and the App Store link.',
    documentationUrl: `${ORIGIN}/llms.txt`,
    transport: { type: 'streamable-http', endpoint: `${ORIGIN}/mcp` },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false, schemes: [] },
    tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })),
  };
}

function rpc(msg) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return err(-32600, 'Invalid Request');
  if (id === undefined) return null; // notification
  switch (method) {
    case 'initialize':
      return ok({ protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo, instructions: 'Read-only information about MoodPals. Start with get_overview.' });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: serverCard().tools });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return err(-32602, `Unknown tool: ${params?.name}`);
      const text = tool.run(params.arguments || {});
      return ok(text ? { content: [{ type: 'text', text }] } : { content: [{ type: 'text', text: 'Not found.' }], isError: true });
    }
    default:
      return err(-32601, `Method not found: ${method}`);
  }
}

module.exports = function agentReady(app) {
  // Markdown for agents that ask for it, and a Link header pointing at llms.txt and the Markdown alternate.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const f = mdFile(req.path);
    const isPage = !path.extname(req.path) || req.path.endsWith('.html');
    if (isPage) {
      const links = [`<${ORIGIN}/llms.txt>; rel="describedby"; type="text/plain"`, `<${ORIGIN}/.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/json"`];
      if (f) links.unshift(`<${ORIGIN}${f}>; rel="alternate"; type="text/markdown"`);
      res.setHeader('Link', links.join(', '));
      res.setHeader('Vary', 'Accept');
    }
    if (isPage && f && wantsMarkdown(req)) {
      res.type('text/markdown; charset=utf-8').setHeader('Cache-Control', 'no-cache');
      return res.send(read(f));
    }
    next();
  });

  app.get(['/llms.txt', '/llms-full.txt'], (_req, res) => res.type('text/plain; charset=utf-8').send(read('llms.txt')));
  app.get(/\.md$/, (req, res, next) => { const f = mdFile(req.path); if (!f) return next(); res.type('text/markdown; charset=utf-8').send(read(f)); });

  app.get(['/.well-known/mcp/server-card.json', '/.well-known/mcp.json'], (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json(serverCard());
  });

  app.options('/mcp', (_req, res) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version' }).sendStatus(204);
  });
  app.get('/mcp', (_req, res) => res.set('Allow', 'POST').status(405).json({ error: 'Use POST with JSON-RPC (MCP Streamable HTTP).' }));
  app.post('/mcp', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const body = req.body;
    if (Array.isArray(body)) {
      const out = body.map(rpc).filter(Boolean);
      return out.length ? res.json(out) : res.sendStatus(202);
    }
    const out = rpc(body);
    return out ? res.json(out) : res.sendStatus(202);
  });
};
