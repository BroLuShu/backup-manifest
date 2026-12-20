// Backup Manifest — command-line core. No dependencies; Node.js 22+.
// The manifest format is the same as in the browser tool (version 1, SHA-256).
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, readdir, readFile} from 'node:fs/promises';
import path from 'node:path';

export const STATUS = Object.freeze({SAME: 'same', CHANGED: 'changed', MISSING: 'missing', EXTRA: 'extra'});

/** Streams a file through SHA-256 and returns the digest with the number of bytes actually read. */
export function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let bytes = 0;
    const stream = createReadStream(file);
    stream.on('error', reject);
    stream.on('data', chunk => { bytes += chunk.length; hash.update(chunk); });
    stream.on('end', () => resolve({sha256: hash.digest('hex'), bytes}));
  });
}

const toPosix = value => value.split(path.sep).join('/');

function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { source += '.*'; i++; } else source += '[^/]*';
    } else if (c === '?') source += '[^/]';
    else source += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + source + '$');
}

/**
 * Builds a predicate for exclude globs. A pattern without "/" matches any path segment
 * (so "node_modules" or "*.log" work at every depth); a pattern with "/" matches the whole relative path.
 */
export function makeExcluder(patterns = []) {
  const rules = patterns.map(pattern => ({whole: pattern.includes('/'), regexp: globToRegExp(pattern)}));
  return relative => rules.some(rule => rule.whole ? rule.regexp.test(relative) : relative.split('/').some(part => rule.regexp.test(part)));
}

/** Lists regular files below `root` (sorted, symlinks and special files skipped and reported). */
export async function listFiles(root, {exclude = [], skipAbsolute = new Set()} = {}) {
  const excluded = makeExcluder(exclude);
  const files = [];
  const skipped = [];
  async function walk(directory, prefix) {
    const names = (await readdir(directory)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const name of names) {
      const absolute = path.join(directory, name);
      const relative = prefix ? prefix + '/' + name : name;
      if (excluded(relative) || skipAbsolute.has(absolute)) continue;
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) skipped.push({path: relative, reason: 'symlink'});
      else if (info.isDirectory()) await walk(absolute, relative);
      else if (info.isFile()) files.push({relative, absolute});
      else skipped.push({path: relative, reason: 'not a regular file'});
    }
  }
  await walk(root, '');
  return {files, skipped};
}

/**
 * Creates a version 1 manifest. `includeRootName` prefixes every path with the folder name,
 * which is how the browser tool names files picked through its folder chooser.
 */
export async function createManifest(root, {exclude = [], includeRootName = false, skipAbsolute = new Set(), onProgress} = {}) {
  const absoluteRoot = path.resolve(root);
  const info = await lstat(absoluteRoot);
  if (!info.isDirectory()) throw new Error(`Not a folder: ${root}`);
  const {files, skipped} = await listFiles(absoluteRoot, {exclude, skipAbsolute});
  const prefix = includeRootName ? path.basename(absoluteRoot) + '/' : '';
  const entries = [];
  for (const [index, file] of files.entries()) {
    const {sha256, bytes} = await hashFile(file.absolute);
    entries.push({path: prefix + file.relative, bytes, sha256});
    onProgress?.(index + 1, files.length, file.relative);
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {manifest: {version: 1, algorithm: 'SHA-256', files: entries}, skipped};
}

/** Throws on anything that is not a well-formed version 1 SHA-256 manifest. */
export function validateManifest(manifest, label = 'manifest') {
  if (!manifest || manifest.version !== 1 || manifest.algorithm !== 'SHA-256' || !Array.isArray(manifest.files)) {
    throw new Error(`${label}: expected a version 1 SHA-256 manifest`);
  }
  const seen = new Set();
  for (const record of manifest.files) {
    if (typeof record?.path !== 'string' || !record.path || !Number.isSafeInteger(record.bytes) || record.bytes < 0
      || typeof record.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(record.sha256) || seen.has(record.path)) {
      throw new Error(`${label}: invalid or duplicate entry`);
    }
    seen.add(record.path);
  }
  return manifest;
}

export async function readManifest(file) {
  let text;
  try { text = await readFile(file, 'utf8'); } catch (error) { throw new Error(`Cannot read ${file}: ${error.code ?? error.message}`); }
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error(`${file}: not valid JSON`); }
  return validateManifest(data, file);
}

/** Compares an expected manifest with an actual one. Returns rows sorted by path. */
export function compareManifests(expected, actual) {
  validateManifest(expected, 'expected manifest');
  validateManifest(actual, 'actual manifest');
  const before = new Map(expected.files.map(record => [record.path, record]));
  const after = new Map(actual.files.map(record => [record.path, record]));
  return [...new Set([...before.keys(), ...after.keys()])].sort().map(file => {
    const old = before.get(file);
    const now = after.get(file);
    const status = !old ? STATUS.EXTRA : !now ? STATUS.MISSING
      : old.sha256 !== now.sha256 || old.bytes !== now.bytes ? STATUS.CHANGED : STATUS.SAME;
    return {path: file, status};
  });
}

export function summarize(rows) {
  const total = {same: 0, changed: 0, missing: 0, extra: 0};
  for (const row of rows) total[row.status]++;
  return total;
}
