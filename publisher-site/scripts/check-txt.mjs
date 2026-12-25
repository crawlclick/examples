// Check your _crawlclick TXT record before you click Verify in the CrawlClick console.
//
//   CRAWLCLICK_SITE_CHALLENGE=<64 hex from the console> node scripts/check-txt.mjs www.fieldnotes.example
//
// Rules from https://docs.crawlclick.com/publishers/verify-domain/:
// - the record is TXT at `_crawlclick.` + your host;
// - its value is `crawlclick-site-verification=` + the challenge (64 hex characters);
// - CrawlClick reads it from Cloudflare's public DNS-over-HTTPS resolver, so this script asks the
//   same resolver;
// - it matches when one TXT answer, with surrounding quotes removed, equals the expected value
//   exactly. Other TXT records at the same name are ignored.
//
// The challenge is shown once by the console. Read it from the environment; never commit it.

import { pathToFileURL } from 'node:url';

export const RESOLVER = 'https://cloudflare-dns.com/dns-query';
export const PREFIX = 'crawlclick-site-verification=';

/** Accept the site URL copied from a browser or a bare DNS host. */
export function normaliseHost(input) {
  const invalid = () => new Error('provide a valid host or HTTP(S) URL');
  if (typeof input !== 'string' || !input.trim() || /\s/.test(input.trim())) {
    throw invalid();
  }
  const value = input.trim();
  let url;
  try {
    url = new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    throw invalid();
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw invalid();
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (host.length > 253 || !host.split('.').every(
    (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
  )) {
    throw invalid();
  }
  return host;
}

export function recordName(host) {
  return `_crawlclick.${host}`;
}

export function expectedValue(challenge) {
  if (!/^[0-9a-f]{64}$/i.test(challenge)) {
    throw new Error('the challenge is 64 hexadecimal characters; copy it from the console');
  }
  return `${PREFIX}${challenge}`;
}

/** TXT answers arrive quoted, and long ones split into several quoted strings. */
export function unquote(data) {
  const parts = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  return parts.length > 0 ? parts.join('') : data;
}

export async function checkTxt({ host, challenge, fetch: fetchImpl = fetch }) {
  const name = recordName(normaliseHost(host));
  const expected = expectedValue(challenge);
  const response = await fetchImpl(`${RESOLVER}?name=${encodeURIComponent(name)}&type=TXT`, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`resolver answered ${response.status}`);
  const body = await response.json();
  const answers = (body.Answer ?? []).filter((a) => a.type === 16).map((a) => unquote(a.data));
  return { name, expected, answers, matches: answers.includes(expected) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.argv[2];
  const challenge = process.env.CRAWLCLICK_SITE_CHALLENGE ?? '';
  if (!host || !challenge) {
    console.error('usage: CRAWLCLICK_SITE_CHALLENGE=<challenge> node scripts/check-txt.mjs <host>');
    process.exit(2);
  }
  try {
    const result = await checkTxt({ host, challenge });
    console.log(result.matches ? `ok: ${result.name} has the expected value` : `not yet: ${result.name}`);
    if (!result.matches) console.log(`answers seen: ${JSON.stringify(result.answers)}`);
    process.exitCode = result.matches ? 0 : 1;
  } catch (error) {
    console.error(`check-txt: ${error.message}`);
    process.exitCode = 2;
  }
}
