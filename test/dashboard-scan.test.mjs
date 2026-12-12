import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-scan-'));
const { runScan, scanState } = await import('../dashboard/lib/scan.mjs');

test('a scan whose process cannot start ends as failed and frees the runner for the next scan', async () => {
  const node = process.execPath;
  process.execPath = path.join(process.env.JH_DATA, 'no-such-node');
  let summary;
  try {
    summary = await new Promise((resolve) => runScan({ dryRun: true }, resolve));
  } finally {
    process.execPath = node;
  }
  assert.notEqual(summary.code, 0);
  assert.match(summary.output.join('\n'), /Could not start the scan/);
  assert.equal(scanState().running, false);
});
