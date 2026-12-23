// node /tmp/shot.mjs <out> <w>x<h> <dpr> <hash> <waitms> [theme] [js]
import { serve, browser } from '/home/user/overshoot/tools/lib.mjs';
const [out, size, dpr, hash, wait, theme, js] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const site = await serve('/home/user/overshoot/dist');
const b = await browser();
const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +dpr, hasTouch: w < 700, isMobile: w < 700 });
const p = await c.newPage(); p.setDefaultTimeout(240000);
p.on('console', m => /error|warn/.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text()));
p.on('pageerror', e => console.log('ERR', e.stack));
await p.goto(site.url + '/' + (hash && hash !== '-' ? '#' + hash : ''));
if (theme && theme !== '-') await p.evaluate(t => document.documentElement.dataset.theme = t, theme);
await p.waitForTimeout(+wait);
if (js) { console.log(JSON.stringify(await p.evaluate(js))); await p.waitForTimeout(1500); }
await p.screenshot({ path: out, timeout: 240000 });
await b.close(); site.close();
