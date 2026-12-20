import test from 'node:test';
import assert from 'node:assert/strict';
import {access, readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';

const file = name => fileURLToPath(new URL('../' + name, import.meta.url));

// Runs sw.js in a stub and returns the list it passes to cache.addAll() for a given scope.
async function cachedPaths(scope) {
  const handlers = {};
  let added;
  const self = {registration: {scope}, addEventListener: (type, fn) => { handlers[type] = fn; }};
  const caches = {open: async () => ({addAll: async list => { added = list; }}), keys: async () => [], delete: async () => true};
  runInNewContext(await readFile(file('sw.js'), 'utf8'), {self, caches, URL});
  let pending;
  handlers.install({waitUntil: promise => { pending = promise; }});
  await pending;
  return Array.from(added); // copy out of the vm realm so deepEqual compares plain arrays
}

test('Service worker caches by scope, so the app also works under a sub-path (GitHub Pages)', async () => {
  const local = await cachedPaths('http://127.0.0.1:8824/');
  const pages = await cachedPaths('https://brolushu.github.io/backup-manifest/');
  assert.ok(local.every(p => p.startsWith('/') && !p.startsWith('/backup-manifest/')));
  assert.deepEqual(pages, local.map(p => '/backup-manifest' + p));
  assert.ok(pages.includes('/backup-manifest/') && pages.includes('/backup-manifest/index.html'));
});

test('Every cached path exists in the repository', async () => {
  for (const p of await cachedPaths('http://127.0.0.1:8824/')) await access(file(p === '/' ? 'index.html' : p.slice(1)));
});

test('Pages needs no Jekyll processing and the manifest uses relative URLs', async () => {
  await access(file('.nojekyll'));
  const webmanifest = JSON.parse(await readFile(file('manifest.webmanifest'), 'utf8'));
  assert.equal(webmanifest.start_url, './');
  assert.equal(webmanifest.scope, './');
  assert.ok(webmanifest.icons.every(icon => !icon.src.startsWith('/')));
});
