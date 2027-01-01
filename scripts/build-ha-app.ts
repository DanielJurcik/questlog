// Packs the prebuilt server bundle and web app into ha-app/rootfs/app, ready to copy to
// Home Assistant's /local_apps folder (or to publish). Run: npm run build:ha-app
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'ha-app/rootfs/app');

execSync('npm run build -w backend && npm run build -w web', { cwd: root, stdio: 'inherit' });

rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'backend/build'), out, { recursive: true });
cpSync(join(root, 'web/dist'), join(out, 'web'), { recursive: true });

const size = (dir: string): number =>
  readdirSync(dir).reduce((sum, name) => {
    const path = join(dir, name);
    return sum + (statSync(path).isDirectory() ? size(path) : statSync(path).size);
  }, 0);

if (!existsSync(join(out, 'server.mjs')) || !existsSync(join(out, 'web/index.html'))) throw new Error('build output missing');
const version = readFileSync(join(root, 'ha-app/config.yaml'), 'utf8').match(/^version: "(.+)"/m)?.[1];
console.log(`\nha-app ready: version ${version}, ${(size(out) / 1024 / 1024).toFixed(1)} MB in ha-app/rootfs/app`);
console.log('Copy the whole ha-app folder to /local_apps/questlog on Home Assistant (the local apps folder).');
