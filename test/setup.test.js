import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { addToClaude, envText } from '../scripts/setup.js';

test('passwords survive .env', () => {
  for (const P of ['a#b $x', "it's", '"q"', 'back\\nslash', 'סיסמה', ' pad ', `'"mix`]) {
    assert.equal(parseEnv(envText({ P })).P, P);
  }
  assert.throws(() => envText({ P: '\'"`' }));
});
test('Claude settings are kept and backed up', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'pb-')), 'c.json');
  const before = '\uFEFF{"theme":"x","mcpServers":{"other":{"command":"a"}}}';
  writeFileSync(file, before);
  addToClaude(file, { command: 'node' });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { theme: 'x', mcpServers: { other: { command: 'a' }, priority: { command: 'node' } } });
  assert.equal(readFileSync(`${file}.priority-backup`, 'utf8'), before);
});
