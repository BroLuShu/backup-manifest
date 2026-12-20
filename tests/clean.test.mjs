import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {access, mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {applyCleanup, findJunk} from '../scripts/clean.mjs';

const exists = p => access(p).then(() => true, () => false);

async function project() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'backup-manifest-clean-'));
  execFileSync('git', ['init', '-q', root]);
  const put = async (rel, text = 'x') => { const f = path.join(root, rel); await mkdir(path.dirname(f), {recursive: true}); await writeFile(f, text); };
  await put('src/app.mjs', 'keep'); await put('README.md', 'keep');
  await put('node_modules/pkg/index.js'); await put('runtime/state.json'); await put('debug.log'); await put('src/trace.log'); await put('Thumbs.db'); await put('desktop.ini');
  await put('runtime/tracked.txt', 'tracked');
  execFileSync('git', ['-C', root, 'add', 'src/app.mjs', 'README.md', 'runtime/tracked.txt']);
  return {root, put, cleanup: () => rm(root, {recursive: true, force: true})};
}

test('Dry run lists junk and deletes nothing; tracked files and sources are never listed for removal', async () => {
  const p = await project();
  try {
    const found = await findJunk(p.root);
    const listed = found.remove.map(f => f.path).sort();
    assert.deepEqual(listed, ['Thumbs.db', 'debug.log', 'node_modules/pkg/index.js', 'runtime/state.json', 'src/trace.log']);
    assert.deepEqual(found.keptTracked, ['runtime/tracked.txt']);
    assert.ok(await exists(path.join(p.root, 'debug.log')));
  } finally { await p.cleanup(); }
});

test('Apply removes junk, keeps tracked files and sources, and leaves desktop.ini unless asked', async () => {
  const p = await project();
  try {
    await applyCleanup(p.root, await findJunk(p.root));
    assert.equal(await exists(path.join(p.root, 'node_modules')), false);
    assert.equal(await exists(path.join(p.root, 'debug.log')), false);
    assert.equal(await exists(path.join(p.root, 'runtime/state.json')), false);
    for (const keep of ['src/app.mjs', 'README.md', 'runtime/tracked.txt', 'desktop.ini', '.git']) assert.ok(await exists(path.join(p.root, keep)), keep);
    const icons = await findJunk(p.root, {folderIcons: true});
    assert.deepEqual(icons.remove.map(f => f.path), ['desktop.ini']);
  } finally { await p.cleanup(); }
});

test('Symbolic links inside junk folders are skipped, never followed', async (t) => {
  const p = await project();
  try {
    try { await symlink(p.root, path.join(p.root, 'node_modules', 'loop')); } catch { t.skip('symlinks are not permitted here'); return; }
    const found = await findJunk(p.root);
    assert.deepEqual(found.skippedLinks, ['node_modules/loop']);
    assert.ok(!found.remove.some(f => f.path.startsWith('node_modules/loop')));
  } finally { await p.cleanup(); }
});
