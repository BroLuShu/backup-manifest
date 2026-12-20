#!/usr/bin/env node
// Removes regenerable junk from this project. Dry run by default; nothing is deleted without --apply.
// Self-contained: depends on nothing outside this folder. Never touches .git or files tracked by git.
import {execFileSync} from 'node:child_process';
import {lstat, readdir, rmdir, rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

export const JUNK_DIRS = ['node_modules', 'runtime', 'coverage', '.cache', 'tmp'];
export const JUNK_FILES = ['.DS_Store', 'Thumbs.db', 'npm-debug.log', '*.log', '*.tmp'];
export const FOLDER_ICON_FILES = ['desktop.ini', '.folder-icon-backup.json'];

const toRegExp = glob => new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');

function trackedFiles(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '-z'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
    return new Set(out.split('\0').filter(Boolean));
  } catch { return null; } // not a git checkout, or git is not installed
}

/** Finds junk files below `root`. Returns {remove, keptTracked, skippedLinks, directories}. */
export async function findJunk(root, {folderIcons = false} = {}) {
  const tracked = trackedFiles(root);
  const filePatterns = [...JUNK_FILES, ...(folderIcons ? FOLDER_ICON_FILES : [])].map(toRegExp);
  const result = {remove: [], keptTracked: [], skippedLinks: [], directories: []};
  async function collect(directory, relative, insideJunk) {
    for (const name of (await readdir(directory)).sort()) {
      if (!relative && name === '.git') continue;
      const absolute = path.join(directory, name);
      const rel = relative ? relative + '/' + name : name;
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) { if (insideJunk || JUNK_DIRS.includes(name)) result.skippedLinks.push(rel); continue; }
      if (info.isDirectory()) {
        const junkDir = insideJunk || JUNK_DIRS.includes(name);
        if (junkDir && !insideJunk) result.directories.push(rel);
        await collect(absolute, rel, junkDir);
      } else if (info.isFile() && (insideJunk || filePatterns.some(re => re.test(name)))) {
        if (tracked?.has(rel)) result.keptTracked.push(rel);
        else result.remove.push({path: rel, absolute, bytes: info.size});
      }
    }
  }
  await collect(root, '', false);
  return result;
}

export async function applyCleanup(root, found) {
  for (const file of found.remove) await rm(file.absolute);
  // Remove junk directories that became empty, deepest first. Non-empty ones (tracked files) stay.
  for (const dir of [...found.directories].sort((a, b) => b.length - a.length)) {
    const absolute = path.join(root, ...dir.split('/'));
    const prune = async directory => {
      for (const entry of await readdir(directory, {withFileTypes: true})) if (entry.isDirectory()) await prune(path.join(directory, entry.name));
      try { await rmdir(directory); } catch { /* not empty: keep */ }
    };
    await prune(absolute).catch(() => {});
  }
}

const formatBytes = n => n < 1024 ? n + ' B' : n < 1024 ** 2 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1024 ** 2).toFixed(1) + ' MiB';

async function main() {
  const {values} = parseArgs({options: {apply: {type: 'boolean'}, 'folder-icons': {type: 'boolean'}, help: {type: 'boolean', short: 'h'}}});
  if (values.help) {
    console.log('Usage: node scripts/clean.mjs [--apply] [--folder-icons]\n  (no flags)      list what would be removed; deletes nothing\n  --apply         actually delete the listed files\n  --folder-icons  also treat desktop.ini and .folder-icon-backup.json as junk (resets the custom folder icon)\nRemoves only: ' + [...JUNK_DIRS.map(d => d + '/'), ...JUNK_FILES].join(', ') + '. Git-tracked files are never removed.');
    return;
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const found = await findJunk(root, {folderIcons: values['folder-icons']});
  const total = found.remove.reduce((sum, f) => sum + f.bytes, 0);
  for (const file of found.remove) console.log((values.apply ? 'removed  ' : 'would remove  ') + file.path);
  for (const file of found.keptTracked) console.log('kept (tracked by git)  ' + file);
  for (const link of found.skippedLinks) console.log('skipped (symbolic link)  ' + link);
  if (values.apply) await applyCleanup(root, found);
  console.log(`${values.apply ? 'Removed' : 'Would remove'} ${found.remove.length} file(s), ${formatBytes(total)}.${values.apply || !found.remove.length ? '' : ' Run with --apply to delete.'}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('clean: ' + error.message); process.exitCode = 2; });
}
