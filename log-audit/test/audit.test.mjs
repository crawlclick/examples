import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { auditLines, parseCombinedLine } from '../audit.mjs';

const fixture = fileURLToPath(new URL('./fixtures/access.log', import.meta.url));
const registry = {
  last_reviewed: '2026-12-01',
  agents: [{
    id: 'examplebot', vendor: 'Example', product: 'ExampleBot', phase: 'search_index',
    ad_eligible: false, ua_match: ['examplebot'], rdns_suffixes: [],
    ip_range_source: 'https://ranges.example.test/example.json', supports_signature: false,
    signature_agent: null, key_directory: null, docs: 'https://example.test/docs',
  }],
};
const rangeDocument = JSON.stringify({ prefixes: [{ ipv4Prefix: '203.0.113.0/24' }] });
const offlineFetch = async (url) => {
  if (String(url) === 'https://docs.crawlclick.com/crawlers.json') {
    return new Response(JSON.stringify(registry), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (String(url) === 'https://ranges.example.test/example.json') {
    return new Response(rangeDocument, { status: 200 });
  }
  throw new Error(`Unexpected network request: ${url}`);
};

test('parses combined logs including IPv4 and quoted user agents', () => {
  const parsed = parseCombinedLine('203.0.113.10 - - [15/Dec/2026:10:00:00 +0000] "GET /robots.txt HTTP/1.1" 200 123 "-" "ExampleBot/1.0"');
  assert.equal(parsed.ip, '203.0.113.10');
  assert.equal(parsed.userAgent, 'ExampleBot/1.0');
  assert.equal(parseCombinedLine('broken line'), null);
});

test('audits fixture offline and separates verified, refuted and unclaimed traffic', async () => {
  const text = await readFile(fixture, 'utf8');
  const report = await auditLines(text.split(/\r?\n/).filter(Boolean), { fetch: offlineFetch });
  assert.deepEqual(report.summary, { parsed: 4, malformed: 1, claimed: 2 });
  assert.deepEqual(report.agents, [{
    agent: 'examplebot', hits: 2, ip_range: 1, refuted: 1, 'no-evidence': 0,
  }]);
});

test('parses nginx dash requests without inventing a method or path', () => {
  assert.deepEqual(parseCombinedLine('203.0.113.10 - - [15/Dec/2026:10:00:00 +0000] "-" 400 0 "-" "-"'), {
    ip: '203.0.113.10', timestamp: '15/Dec/2026:10:00:00 +0000',
    method: null, path: null, userAgent: '-',
  });
  for (const request of ['', 'GET /', 'garbage', '- extra']) {
    assert.equal(parseCombinedLine(`203.0.113.10 - - [15/Dec/2026:10:00:00 +0000] "${request}" 400 0 "-" "-"`), null);
  }
});

test('an injected registry skips the remote registry download', async () => {
  const calls = [];
  const text = await readFile(fixture, 'utf8');
  const report = await auditLines(text.split(/\r?\n/).filter(Boolean), {
    registry,
    fetch: async (url) => {
      calls.push(String(url));
      if (String(url) !== registry.agents[0].ip_range_source) throw new Error('registry download forbidden');
      return new Response(rangeDocument, { status: 200 });
    },
  });
  assert.deepEqual(calls, [registry.agents[0].ip_range_source]);
  assert.deepEqual(report.agents, [{ agent: 'examplebot', hits: 2, ip_range: 1, refuted: 1, 'no-evidence': 0 }]);
});

test('an injected registry degrades to no-evidence when range downloads fail', async () => {
  const errors = [];
  const text = await readFile(fixture, 'utf8');
  const report = await auditLines(text.split(/\r?\n/).filter(Boolean), {
    registry, fetch: async () => { throw new Error('offline'); },
    onError: (url, error) => errors.push([url, error.message]),
  });
  assert.deepEqual(errors, [[registry.agents[0].ip_range_source, 'offline']]);
  assert.deepEqual(report.agents, [{ agent: 'examplebot', hits: 2, ip_range: 0, refuted: 0, 'no-evidence': 2 }]);
});

test('CLI accepts local registry files and reports file failures', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'log-audit-registry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'registry.json');
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../audit.mjs', import.meta.url)), ...args], {
    encoding: 'utf8', input: '', timeout: 5000,
  });
  await writeFile(path, JSON.stringify({ last_reviewed: '2026-12-01', agents: [] }));
  for (const args of [['-', '--registry', path, '--json'], ['--registry', path, '--json', fixture]]) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).agents, []);
  }
  for (const content of ['{', '{}']) {
    await writeFile(path, content);
    const result = run(fixture, '--registry', path);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^log audit failed: /);
    assert.equal(result.stdout, '');
  }
  const missing = run(fixture, '--registry', join(dir, 'missing.json'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^log audit failed: .*ENOENT/);
  const noValue = run(fixture, '--registry');
  assert.equal(noValue.status, 2);
  assert.match(noValue.stderr, /Usage:/);
});
