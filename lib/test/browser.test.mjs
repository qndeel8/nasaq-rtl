// Runs browser.html in an installed Chrome or Edge, because what counts as a
// block depends on real layout. Set CHROME_PATH if it is not found. The page
// runs in real time and posts its results back: animation frames do not run
// under Chrome's virtual time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].find((path) => path && existsSync(path));

const FILES = {
  '/test/browser.html': 'text/html',
  '/nasaq-rtl.global.js': 'text/javascript',
  '/style.css': 'text/css'
};

async function runPage() {
  const profile = mkdtempSync(join(tmpdir(), 'nasaq-rtl-'));
  let child;
  let timer;
  const server = createServer();
  try {
    return await new Promise((resolve, reject) => {
      server.on('request', (req, res) => {
        if (req.method === 'POST') {
          let body = '';
          req.setEncoding('utf8');
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => { res.end(); resolve(JSON.parse(body)); });
        } else if (FILES[req.url]) {
          res.setHeader('content-type', FILES[req.url]);
          res.end(readFileSync(new URL('..' + req.url, import.meta.url)));
        } else {
          res.writeHead(404).end();
        }
      });
      server.listen(0, '127.0.0.1', () => {
        child = spawn(browser, [
          '--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`,
          `http://127.0.0.1:${server.address().port}/test/browser.html`
        ], { stdio: 'ignore' });
        child.on('error', reject);
      });
      timer = setTimeout(() => reject(new Error('the page did not finish in 50 seconds')), 50000);
    });
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    if (child && child.exitCode === null) {
      const closed = new Promise((r) => child.once('exit', r));
      child.kill();
      await closed;
    }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still locked */ }
  }
}

test('browser', { skip: browser ? false : 'no Chrome or Edge found' }, async (t) => {
  for (const { name, ok, error } of await runPage()) {
    await t.test(name, () => assert.ok(ok, error));
  }
});
