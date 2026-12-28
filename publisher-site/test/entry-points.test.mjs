import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';

const source = fileURLToPath(new URL('../', import.meta.url));
async function fixture(t) {
  const cwd = await mkdtemp(join(dirname(source.replace(/[\\/]$/, '')), '.publisher space # '));
  t.after(() => rm(cwd, { recursive: true, force: true, maxRetries: 3 }));
  for (const path of ['server.mjs', 'scripts', 'public']) {
    await cp(join(source, path), join(cwd, path), { recursive: true });
  }
  return cwd;
}

for (const script of ['check-txt.mjs', 'integration-check.mjs']) {
  test(script + ' runs directly from a path with spaces and #', async (t) => {
    const cwd = await fixture(t);
    const env = { ...process.env };
    delete env.CRAWLCLICK_SITE_CHALLENGE;
    assert.throws(() => execFileSync(process.execPath, ['scripts/' + script], {
      cwd, env, timeout: 5000, encoding: 'utf8', stdio: 'pipe',
    }), (error) => error.status === 2 && /^usage:/.test(error.stderr));
  });
}

test('the publisher CLI answers HTTP from a path with spaces and #', async (t) => {
  const cwd = await fixture(t);
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const closed = once(child, 'close');
  // Always stop and reap the process before the fixture cleanup.
  try {
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    const deadline = Date.now() + 5000;
    let match;
    while (!(match = /http:\/\/localhost:(\d+)\//.exec(output))) {
      assert.equal(child.exitCode, null, 'publisher exited without listening');
      assert.ok(Date.now() < deadline, 'publisher did not announce a port');
      await delay(25);
    }
    assert.ok(Number(match[1]) > 0, 'the actual ephemeral port must be printed');
    const res = await fetch('http://127.0.0.1:' + match[1] + '/', { signal: AbortSignal.timeout(3000) });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Field Notes Weekly/);
  } finally {
    if (child.exitCode === null) child.kill();
    await closed;
  }
});
