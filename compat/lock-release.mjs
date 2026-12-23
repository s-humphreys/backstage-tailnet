// Locks a new app to the exact packages of its Backstage release.
//
// create-app writes ranges, so an older version of it installs a mix of that
// release and newer packages, which often doesn't even start. An app that was
// made at the time has a lockfile, and this makes the same one.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const app = process.argv[2];
const read = file => readFileSync(join(app, file), 'utf8');
const write = (file, text) => writeFileSync(join(app, file), text);
const { version } = JSON.parse(read('backstage.json'));

const url = `https://raw.githubusercontent.com/backstage/versions/main/v1/releases/${version}/manifest.json`;
const response = await fetch(url);
if (!response.ok) throw new Error(`${url}: ${response.status}`);
const { packages } = await response.json();
const release = new Map(packages.map(p => [p.name, p.version]));

// Pinning them in package.json would hold back what the plugin needs too. So
// only do that to get a lockfile, then let its entries answer to the ranges.
const manifest = read('package.json');
const pinned = JSON.parse(manifest);
pinned.resolutions = { ...pinned.resolutions, ...Object.fromEntries(release) };
write('package.json', JSON.stringify(pinned, null, 2));
execFileSync('yarn', ['install', '--mode=update-lockfile'], {
  cwd: app,
  stdio: 'inherit',
});
write('package.json', manifest);

const lock = read('yarn.lock');
const ranges = new Map();
for (const [, name, range] of lock.matchAll(
  /^ {4}"?([^\s":]+)"?: "?([^"\n]+)"?$/gm,
)) {
  if (!release.has(name)) continue;
  const known = ranges.get(name) ?? new Set();
  ranges.set(name, known.add(`${name}@${range}`));
}
write(
  'yarn.lock',
  lock.replace(/^"(@backstage\/[^@"]+)@npm:([^",]+)":$/gm, (key, name, at) =>
    release.get(name) === at && ranges.has(name)
      ? `"${[...ranges.get(name)].sort().join(', ')}":`
      : key,
  ),
);
console.log(`Locked to Backstage ${version}`);
