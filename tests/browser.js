// What the browser tests share: the app served on this machine and a browser.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
export const root = new URL('../', import.meta.url);
const CDN = {
  'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js': 'node_modules/d3/dist/d3.min.js',
  'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js':
    'node_modules/topojson-client/dist/topojson-client.min.js',
};
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp' };

/** { base, browser, close() }: the app at `base`; the address blank.html is an empty page. */
export async function start() {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    try {
      const body = path === '/blank.html' ? '<!doctype html><title>…</title>'
        : await readFile(new URL(`app${path === '/' ? '/index.html' : path}`, root));
      response.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'text/html' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch();
  return { base: `http://127.0.0.1:${server.address().port}/`, browser,
    close: async () => { await browser.close(); server.close(); } };
}

/** Serve the libraries from node_modules and nothing else from outside. */
export const offline = (page) => page.route('https://**/*', async (route) => {
  const local = CDN[route.request().url()];
  if (local) return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(local, root)) });
  return route.fulfill({ contentType: 'text/css', body: '' }); // fonts
});
