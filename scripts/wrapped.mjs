#!/usr/bin/env node
// Builds your Engineer Wrapped: data.json, an IG carousel, a tap-through story, and PNGs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { collect } from './collect.mjs';
import { carouselPage, storyPage, singleSlidePage, exportSlides } from './render.mjs';

const REPO_URL = 'github.com/ellenrchen/engineer-wrapped';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

if (flag('help')) {
  console.log(`Usage: node scripts/wrapped.mjs [options]
  --year 2026          year to wrap (default: this year)
  --handle @you        name shown on the slides (default: your GitHub login)
  --out <folder>       where to save (default: ~/engineer-wrapped)
  --data <file>        rebuild pages from a saved data.json without rescanning
  --no-github          skip GitHub pull request counts
  --no-ccusage         count tokens from raw logs instead of ccusage
  --no-png             skip PNG export
  --no-open            don't open the story page when done`);
  process.exit(0);
}

const year = Number(opt('year', new Date().getFullYear()));
const outDir = path.resolve(opt('out', path.join(os.homedir(), 'engineer-wrapped')));
const log = (m) => console.error(m);

function defaultHandle() {
  for (const [cmd, args] of [['gh', ['api', 'user', '--jq', '.login']], ['git', ['config', '--global', 'user.name']]]) {
    try {
      const v = execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (v) return cmd === 'gh' ? `@${v}` : v;
    } catch { /* try the next one */ }
  }
  return os.userInfo().username;
}

function findChrome() {
  const candidates = process.platform === 'darwin'
    ? ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`)
    : process.platform === 'win32'
      ? [`${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`]
      : [];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    try { return execFileSync('which', [bin], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* keep looking */ }
  }
  return null;
}

function exportPngs(data, dir) {
  const chrome = findChrome();
  if (!chrome) return { ok: false, reason: 'No Chrome, Chromium, Edge or Brave found, so PNGs were skipped. Screenshot the carousel page instead.' };
  const pngDir = path.join(dir, 'png');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-'));
  fs.mkdirSync(pngDir, { recursive: true });
  const made = [];
  for (const s of exportSlides(data, REPO_URL)) {
    const htmlPath = path.join(tmp, s.name.replace('.png', '.html'));
    fs.writeFileSync(htmlPath, singleSlidePage(s.html, s.height));
    const target = path.join(pngDir, s.name);
    try {
      execFileSync(chrome, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
        `--window-size=1080,${s.height}`, '--virtual-time-budget=6000', `--screenshot=${target}`, `file://${htmlPath}`,
      ], { stdio: 'ignore', timeout: 60000 });
      made.push(target);
    } catch { /* report below */ }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return made.length ? { ok: true, dir: pngDir, count: made.length } : { ok: false, reason: 'Chrome could not render the slides.' };
}

const data = flag('data') || opt('data')
  ? JSON.parse(fs.readFileSync(path.resolve(opt('data')), 'utf8'))
  : await collect({ year, handle: opt('handle') || defaultHandle(), skipGithub: flag('no-github'), useCcusage: !flag('no-ccusage'), log });
if (opt('handle')) data.handle = opt('handle');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'data.json'), JSON.stringify(data, null, 2));
fs.writeFileSync(path.join(outDir, 'carousel.html'), carouselPage(data, REPO_URL));
const storyPath = path.join(outDir, 'story.html');
fs.writeFileSync(storyPath, storyPage(data, REPO_URL));

const png = flag('no-png') ? { ok: false, reason: 'skipped' } : (log('Exporting PNGs…'), exportPngs(data, outDir));

const result = {
  outDir,
  story: storyPath,
  carousel: path.join(outDir, 'carousel.html'),
  png,
  personality: data.personality.name,
  claudeTokensPartial: data.claude.tokensPartial,
  github: data.github.found ? 'ok' : data.github.reason,
  tokenSource: data.tokenSource,
};
console.log(JSON.stringify(result, null, 2));

if (!flag('no-open')) {
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(opener, [storyPath], { detached: true, stdio: 'ignore' }).unref();
}
