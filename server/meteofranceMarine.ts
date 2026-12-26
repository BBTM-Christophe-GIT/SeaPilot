import { chromium, type Browser } from 'playwright-core';
import type { BmsZone } from '../src/features/home/vessels/weather/bmsCatalog.js';
import { marineBulletin } from './marineBulletin.js';

// The public marine pages populate their BMS section after the initial HTML.
// Read the structured bulletin loaded by the page itself, never a forecast,
// an archived daily file, or the department's separate vigilance level.
async function launch() {
  if (!process.env.VERCEL) return chromium.launch();
  const { default: binary } = await import('@sparticuz/chromium');
  const executablePath = await binary.executablePath();
  const { PATH, LD_LIBRARY_PATH, FONTCONFIG_PATH } = process.env;
  return chromium.launch({
    executablePath, timeout: 8000, env: { PATH, LD_LIBRARY_PATH, FONTCONFIG_PATH, HOME: '/tmp' },
    args: ['--disable-gpu', '--disable-webgl', '--no-zygote'],
  });
}

let browser: Promise<Browser> | undefined;
let users = 0;

// Concurrent zones share the executable for one batch, with isolated pages.
// Only fixed catalogue URLs can be opened. No session or vessel data is sent.
export async function readMarinePage(zone: BmsZone) {
  if (users >= 5) throw new Error('BMS capacity');
  users++;
  try {
    browser ??= launch();
    const page = await (await browser).newPage({ locale: 'fr-FR', serviceWorkers: 'block', acceptDownloads: false });
    try {
      const url = 'https://meteofrance.com' + zone.path;
      const domain = zone.id.startsWith('BMSCOTE-02-') ? 'BMSCOTE-02' : zone.id;
      const type = zone.id.startsWith('BMSCOTE') ? 'BMS_cote_fr' : 'BMS_large_fr';
      await page.route('**/*', route => {
        const request = route.request();
        const target = new URL(request.url());
        const allowed = request.url() === url
          || (target.origin === 'https://meteofrance.com' && request.resourceType() === 'script')
          || (target.origin === 'https://rwg.meteofrance.com' && ['xhr', 'fetch'].includes(request.resourceType()));
        return allowed ? route.continue() : route.abort();
      });
      const [response, navigation] = await Promise.all([
        page.waitForResponse(item => {
          const { origin, searchParams } = new URL(item.url());
          return origin === 'https://rwg.meteofrance.com' && item.request().method() === 'GET'
            && searchParams.get('domain') === domain && searchParams.get('report_subtype') === type;
        }, { timeout: 12_000 }),
        page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12_000 }),
      ]);
      if (!navigation?.ok() || page.url() !== url || !response.ok()) throw new Error('BMS page unavailable');
      if (response.status() === 204) return null;
      return marineBulletin(await response.json(), zone.id, Date.now());
    } finally { await page.close(); }
  } finally {
    if (--users === 0) {
      const current = browser;
      browser = undefined;
      await current?.then(instance => instance.close(), () => {});
    }
  }
}
