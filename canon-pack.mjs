// Read selected blobs at a single local branch tip. Never fetch, checkout or write Git.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import canon from './src/chronicle-canon.js';

export function makeSnapshot(repoDir, branch, selection) {
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.\/-]{0,119}$/.test(branch)) throw Error('Use an explicit local branch name.');
  if (!Array.isArray(selection) || !selection.length || selection.length > 32 ||
      selection.some(row => !canon.sourcePath(row?.path) || !canon.roles.includes(row?.role))) {
    throw Error('Selection must list 1 to 32 {path, role} objects.');
  }
  const cwd = resolve(repoDir);
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8', maxBuffer:canon.maxBytes, windowsHide:true});
  const remote = git('config', '--local', '--get', 'remote.origin.url').trim();
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(remote.replace(/\.git$/, ''));
  if (!match) throw Error('Expected a GitHub origin without URL credentials.');
  const ref = 'refs/heads/' + branch;
  git('check-ref-format', ref);
  const commit = git('rev-parse', '--verify', ref + '^{commit}').trim();
  const sources = selection.map(({path, role}) => {
    const object = commit + ':' + path;
    if (git('cat-file', '-t', object).trim() !== 'blob' ||
        Number(git('cat-file', '-s', object)) > canon.maxDoc * 4) throw Error('Not a small committed text blob: ' + path);
    return {path, role, text:git('cat-file', 'blob', object)};
  });
  return canon.validate({format:canon.format, repository:match[1], branch, commit, sources});
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [repo, branch, selection, output, ...extra] = process.argv.slice(2);
    if (!output || extra.length) throw Error('Usage: node canon-pack.mjs <repository directory> <local branch> <selection.json> <new snapshot.json>');
    const text = JSON.stringify(makeSnapshot(repo, branch, JSON.parse(readFileSync(selection, 'utf8'))), null, 2);
    writeFileSync(output, text + '\n', {flag:'wx'});
    console.log('Snapshot created from the local branch only. Review it before import.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
