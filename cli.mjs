#!/usr/bin/env node
// Backup Manifest command line: create / verify / diff SHA-256 manifests. Never copies or deletes data.
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {STATUS, compareManifests, createManifest, readManifest, summarize} from './src/cli/core.mjs';

const HELP = `Backup Manifest — SHA-256 manifests and backup verification

Usage:
  backup-manifest create <folder> [--out FILE|-] [--force] [--exclude GLOB]... [--include-root-name]
  backup-manifest verify <folder> [--manifest FILE] [--exclude GLOB]... [--include-root-name] [--json] [--show-same]
  backup-manifest diff <expected.json> <actual.json> [--json] [--show-same]
  backup-manifest help

Commands:
  create   Hash every file under <folder> and write a manifest (default: manifest.json; "-" prints to stdout).
           An existing file is never overwritten unless --force is given.
  verify   Compare <folder> with a manifest (default: manifest.json). The manifest file itself is ignored.
  diff     Compare two manifests without touching any data folder.

Options:
  --exclude GLOB        Skip matching files or folders (repeatable). "node_modules" and "*.log" match at any depth;
                        a pattern with "/" matches the relative path. Supports * ? and **.
  --include-root-name   Prefix paths with the folder name, like the browser tool's folder picker does.
  --json                Machine-readable output for verify and diff.
  --show-same           Also list unchanged files.

Exit codes: 0 everything matches, 1 differences found, 2 usage or I/O error.
Symbolic links and special files are skipped and reported.`;

const options = {
  out: {type: 'string', short: 'o'},
  manifest: {type: 'string', short: 'm'},
  exclude: {type: 'string', short: 'x', multiple: true},
  force: {type: 'boolean', short: 'f'},
  'include-root-name': {type: 'boolean'},
  json: {type: 'boolean'},
  'show-same': {type: 'boolean'},
  quiet: {type: 'boolean', short: 'q'},
  help: {type: 'boolean', short: 'h'},
};

const formatBytes = n => n < 1024 ? n + ' B' : n < 1024 ** 2 ? (n / 1024).toFixed(1) + ' KiB' : n < 1024 ** 3 ? (n / 1024 ** 2).toFixed(1) + ' MiB' : (n / 1024 ** 3).toFixed(2) + ' GiB';
const LABEL = {[STATUS.SAME]: 'SAME   ', [STATUS.CHANGED]: 'CHANGED', [STATUS.MISSING]: 'MISSING', [STATUS.EXTRA]: 'EXTRA  '};

function progress(quiet) {
  if (quiet || !process.stderr.isTTY) return undefined;
  return (done, total) => process.stderr.write(`\rHashing ${done}/${total}`);
}
const clearProgress = () => { if (process.stderr.isTTY) process.stderr.write('\r' + ' '.repeat(40) + '\r'); };

function printRows(rows, {showSame, json, extra = {}}) {
  const summary = summarize(rows);
  if (json) {
    console.log(JSON.stringify({summary, rows: showSame ? rows : rows.filter(r => r.status !== STATUS.SAME), ...extra}, null, 2));
  } else {
    for (const row of rows) if (showSame || row.status !== STATUS.SAME) console.log(`${LABEL[row.status]} ${row.path}`);
    console.log(`Checked ${rows.length} paths: ${summary.same} same, ${summary.changed} changed, ${summary.missing} missing, ${summary.extra} extra.`);
  }
  return summary.changed + summary.missing + summary.extra === 0 ? 0 : 1;
}

function reportSkipped(skipped, quiet) {
  if (quiet || !skipped.length) return;
  console.error(`Skipped ${skipped.length} item(s): ${skipped.slice(0, 5).map(s => `${s.path} (${s.reason})`).join(', ')}${skipped.length > 5 ? ', …' : ''}`);
}

async function main(argv) {
  const {values, positionals} = parseArgs({args: argv, options, allowPositionals: true});
  const [command = 'help', ...rest] = positionals;
  if (values.help || command === 'help') { console.log(HELP); return 0; }
  const scanOptions = {exclude: values.exclude ?? [], includeRootName: values['include-root-name'] ?? false};

  if (command === 'create') {
    if (rest.length !== 1) throw new UsageError('create needs exactly one folder');
    const toStdout = values.out === '-';
    const outFile = toStdout ? null : path.resolve(values.out ?? 'manifest.json');
    const {manifest, skipped} = await createManifest(rest[0], {...scanOptions, skipAbsolute: new Set(outFile ? [outFile] : []), onProgress: progress(values.quiet)});
    clearProgress();
    const text = JSON.stringify(manifest, null, 2) + '\n';
    if (toStdout) process.stdout.write(text);
    else {
      try { await writeFile(outFile, text, {flag: values.force ? 'w' : 'wx'}); }
      catch (error) { if (error.code === 'EEXIST') throw new UsageError(`${outFile} already exists; use --force to overwrite`); throw error; }
    }
    if (!values.quiet) {
      const bytes = manifest.files.reduce((sum, f) => sum + f.bytes, 0);
      console.error(`Manifest: ${manifest.files.length} files, ${formatBytes(bytes)}${toStdout ? '' : ' -> ' + outFile}`);
    }
    reportSkipped(skipped, values.quiet);
    return 0;
  }

  if (command === 'verify') {
    if (rest.length !== 1) throw new UsageError('verify needs exactly one folder');
    const manifestFile = path.resolve(values.manifest ?? 'manifest.json');
    const expected = await readManifest(manifestFile);
    const {manifest: actual, skipped} = await createManifest(rest[0], {...scanOptions, skipAbsolute: new Set([manifestFile]), onProgress: progress(values.quiet)});
    clearProgress();
    reportSkipped(skipped, values.quiet);
    return printRows(compareManifests(expected, actual), {showSame: values['show-same'], json: values.json, extra: {skipped}});
  }

  if (command === 'diff') {
    if (rest.length !== 2) throw new UsageError('diff needs two manifest files');
    const [expected, actual] = await Promise.all(rest.map(readManifest));
    return printRows(compareManifests(expected, actual), {showSame: values['show-same'], json: values.json});
  }

  throw new UsageError(`unknown command "${command}"`);
}

class UsageError extends Error {}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
  clearProgress();
  console.error(`backup-manifest: ${error.message}`);
  if (error instanceof UsageError || error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || error.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') console.error('Run "backup-manifest help" for usage.');
  process.exitCode = 2;
});
