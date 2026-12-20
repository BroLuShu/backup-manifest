import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {compare} from '../src/js/tool.mjs';
import {compareManifests, createManifest, readManifest, STATUS, summarize} from '../src/cli/core.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const SHA_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

async function sandbox(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'backup-manifest-'));
  for (const [name, text] of Object.entries(files)) {
    const target = path.join(root, 'data', name);
    await mkdir(path.dirname(target), {recursive: true});
    await writeFile(target, text);
  }
  return {root, data: path.join(root, 'data'), cleanup: () => rm(root, {recursive: true, force: true})};
}
const cliRun = async (...args) => {
  try { const r = await run(process.execPath, [cli, ...args]); return {code: 0, ...r}; }
  catch (e) { return {code: e.code, stdout: e.stdout, stderr: e.stderr}; }
};

test('Manifest uses streamed SHA-256, forward-slash paths and stable order', async () => {
  const s = await sandbox({'b.txt': 'abc', 'dir/a.txt': 'abc', 'dir/sub/z.txt': 'zz'});
  try {
    const {manifest} = await createManifest(s.data);
    assert.deepEqual(manifest.files.map(f => f.path), ['b.txt', 'dir/a.txt', 'dir/sub/z.txt']);
    assert.equal(manifest.files[0].sha256, SHA_ABC);
    assert.equal(manifest.files[2].bytes, 2);
    assert.equal(manifest.version, 1);
    assert.equal(manifest.algorithm, 'SHA-256');
  } finally { await s.cleanup(); }
});

test('--exclude skips folders and patterns at any depth; includeRootName prefixes paths', async () => {
  const s = await sandbox({'keep.txt': 'a', 'node_modules/x.js': 'b', 'logs/app.log': 'c', 'deep/trace.log': 'd', 'deep/ok.txt': 'e'});
  try {
    const {manifest} = await createManifest(s.data, {exclude: ['node_modules', '*.log'], includeRootName: true});
    assert.deepEqual(manifest.files.map(f => f.path), ['data/deep/ok.txt', 'data/keep.txt']);
    const whole = await createManifest(s.data, {exclude: ['deep/**']});
    assert.deepEqual(whole.manifest.files.map(f => f.path), ['keep.txt', 'logs/app.log', 'node_modules/x.js']);
  } finally { await s.cleanup(); }
});

test('Symbolic links are skipped and reported, not followed', async (t) => {
  const s = await sandbox({'real.txt': 'abc'});
  try {
    try { await symlink(path.join(s.data, 'real.txt'), path.join(s.data, 'link.txt')); }
    catch { t.skip('symlinks are not permitted here'); return; }
    const {manifest, skipped} = await createManifest(s.data);
    assert.deepEqual(manifest.files.map(f => f.path), ['real.txt']);
    assert.deepEqual(skipped, [{path: 'link.txt', reason: 'symlink'}]);
  } finally { await s.cleanup(); }
});

test('Core comparison reports changed, missing, extra and same, and agrees with the browser tool', async () => {
  const s = await sandbox({'same.txt': 'abc', 'damage.txt': 'abc', 'missing.txt': 'abc'});
  const t = await sandbox({'same.txt': 'abc', 'damage.txt': 'abd', 'extra.txt': 'abc'});
  try {
    const expected = (await createManifest(s.data)).manifest;
    const actual = (await createManifest(t.data)).manifest;
    const rows = compareManifests(expected, actual);
    assert.deepEqual(rows.map(r => [r.path, r.status]), [
      ['damage.txt', STATUS.CHANGED], ['extra.txt', STATUS.EXTRA], ['missing.txt', STATUS.MISSING], ['same.txt', STATUS.SAME]]);
    assert.deepEqual(summarize(rows), {same: 1, changed: 1, missing: 1, extra: 1});
    const browser = {'Изменён': STATUS.CHANGED, 'Лишний': STATUS.EXTRA, 'Отсутствует': STATUS.MISSING, 'Совпадает': STATUS.SAME};
    assert.deepEqual(compare(expected, actual).map(r => [r.path, browser[r.status]]), rows.map(r => [r.path, r.status]));
  } finally { await s.cleanup(); await t.cleanup(); }
});

test('CLI create then verify: exit 0 when identical, 1 after a change, manifest ignores itself', async () => {
  const s = await sandbox({'a.txt': 'abc', 'sub/b.txt': 'hello'});
  const manifestFile = path.join(s.data, 'manifest.json'); // deliberately inside the folder
  try {
    const created = await cliRun('create', s.data, '--out', manifestFile, '--quiet');
    assert.equal(created.code, 0, created.stderr);
    const manifest = await readManifest(manifestFile);
    assert.deepEqual(manifest.files.map(f => f.path), ['a.txt', 'sub/b.txt']);

    const ok = await cliRun('verify', s.data, '--manifest', manifestFile, '--quiet');
    assert.equal(ok.code, 0, ok.stderr + ok.stdout);
    assert.match(ok.stdout, /2 same, 0 changed, 0 missing, 0 extra/);

    await writeFile(path.join(s.data, 'a.txt'), 'abd');
    await writeFile(path.join(s.data, 'new.txt'), 'x');
    await rm(path.join(s.data, 'sub', 'b.txt'));
    const bad = await cliRun('verify', s.data, '--manifest', manifestFile, '--quiet');
    assert.equal(bad.code, 1);
    assert.match(bad.stdout, /CHANGED a\.txt/);
    assert.match(bad.stdout, /EXTRA +new\.txt/);
    assert.match(bad.stdout, /MISSING sub\/b\.txt/);

    const json = JSON.parse((await cliRun('verify', s.data, '--manifest', manifestFile, '--json', '--quiet')).stdout);
    assert.deepEqual(json.summary, {same: 0, changed: 1, missing: 1, extra: 1});
  } finally { await s.cleanup(); }
});

test('create never overwrites an existing file without --force', async () => {
  const s = await sandbox({'a.txt': 'abc'});
  const out = path.join(s.root, 'm.json');
  try {
    await writeFile(out, 'keep me');
    const refused = await cliRun('create', s.data, '--out', out, '--quiet');
    assert.equal(refused.code, 2);
    assert.match(refused.stderr, /already exists/);
    assert.equal(await readFile(out, 'utf8'), 'keep me');
    assert.equal((await cliRun('create', s.data, '--out', out, '--force', '--quiet')).code, 0);
    assert.equal(JSON.parse(await readFile(out, 'utf8')).files[0].sha256, SHA_ABC);
  } finally { await s.cleanup(); }
});

test('diff compares two manifests; bad input and unknown commands exit with 2', async () => {
  const s = await sandbox({'a.txt': 'abc'});
  try {
    const a = path.join(s.root, 'a.json');
    const b = path.join(s.root, 'b.json');
    await cliRun('create', s.data, '--out', a, '--quiet');
    await writeFile(path.join(s.data, 'a.txt'), 'abd');
    await cliRun('create', s.data, '--out', b, '--quiet');
    const diff = await cliRun('diff', a, b);
    assert.equal(diff.code, 1);
    assert.match(diff.stdout, /CHANGED a\.txt/);
    assert.equal((await cliRun('diff', a, a)).code, 0);

    await writeFile(path.join(s.root, 'bad.json'), '{"version":2}');
    const bad = await cliRun('diff', a, path.join(s.root, 'bad.json'));
    assert.equal(bad.code, 2);
    assert.match(bad.stderr, /version 1 SHA-256/);
    assert.equal((await cliRun('verify', s.data, '--manifest', path.join(s.root, 'missing.json'))).code, 2);
    assert.equal((await cliRun('frobnicate')).code, 2);
    assert.equal((await cliRun('create')).code, 2);
  } finally { await s.cleanup(); }
});
