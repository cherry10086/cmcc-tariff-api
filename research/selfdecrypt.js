/**
 * 用页面自己的解密函数，去解它自己发出的密文。
 *
 * 思路：与其继续推断 postData 是怎么编码出来的，不如在 send 拦截点拿到密文后，
 * 直接交给页面模块 0xaa31 的 yl / F6 / _f 去尝试还原。
 * 页面自己能解，就说明这条路走得通，并且顺带告出正确的输入编码。
 */
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const PAGE_URL = 'https://h.app.coc.10086.cn/cmcc-app/pc-pages/tariffZonePers.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function findBrowser() {
  for (const p of ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']) if (fs.existsSync(p)) return p;
  throw new Error('no browser');
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1200 });

  await page.evaluateOnNewDocument(() => {
    // 复用 call-encryptor 的思路：收集模块 + 自实现 require
    window.__MODULES__ = {};
    const CHUNK_NAME = 'webpackChunkcmcc_app';
    const install = (arr) => {
      const orig = arr.push.bind(arr);
      arr.push = function (...args) {
        for (const a of args) {
          if (a && typeof a === 'object' && !Array.isArray(a)) Object.assign(window.__MODULES__, a);
          if (Array.isArray(a) && a.length >= 2 && a[1] && typeof a[1] === 'object') Object.assign(window.__MODULES__, a[1]);
        }
        return orig(...args);
      };
      return arr;
    };
    let stored;
    Object.defineProperty(window, CHUNK_NAME, { configurable: true, get() { return stored; }, set(v) { stored = install(v); } });

    window.__PROBE__ = [];
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      try {
        if (typeof body === 'string' && body.length > 100 && /^[0-9A-Fa-f]+$/.test(body)) {
          window.__PROBE__.push({ url: String(this.__u || '').split('/').pop(), body });
        }
      } catch (e) {}
      return origSend.call(this, body);
    };
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(12000);

  const result = await page.evaluate(() => {
    const modules = window.__MODULES__ || {};
    const cache = {};
    const req = (id) => {
      if (cache[id]) return cache[id].exports;
      const mod = (cache[id] = { exports: {}, id });
      modules[id].call(mod.exports, mod, mod.exports, req);
      return mod.exports;
    };
    req.d = (e, d) => { for (const k in d) if (Object.prototype.hasOwnProperty.call(d, k) && !Object.prototype.hasOwnProperty.call(e, k)) Object.defineProperty(e, k, { enumerable: true, get: d[k] }); };
    req.r = (e) => { if (Symbol.toStringTag) Object.defineProperty(e, Symbol.toStringTag, { value: 'Module' }); Object.defineProperty(e, '__esModule', { value: true }); };
    req.n = (m) => { const g = m && m.__esModule ? () => m['default'] : () => m; req.d(g, { a: g }); return g; };
    req.o = (o, p) => Object.prototype.hasOwnProperty.call(o, p);
    req.g = (() => { if (typeof globalThis === 'object') return globalThis; try { return this || new Function('return this')(); } catch (e) { return window; } })();
    req.p = ''; req.hmd = (m) => m;

    const mod = req(0xaa31);
    const probe = window.__PROBE__[0];
    if (!probe) return { err: '没有捕获到密文请求' };

    const hex = probe.body;
    const bytes = [];
    for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
    const b64 = btoa(String.fromCharCode.apply(null, bytes));

    const attempts = [];
    const tryIt = (name, fn) => {
      try { const r = fn(); attempts.push({ name, ok: true, out: String(r).slice(0, 200) }); }
      catch (e) { attempts.push({ name, ok: false, err: String(e.message || e).slice(0, 120) }); }
    };
    tryIt('yl(hex)', () => mod.yl(hex));
    tryIt('yl(base64)', () => mod.yl(b64));
    tryIt('F6(hex)', () => mod.F6(hex));
    tryIt('F6(base64)', () => mod.F6(b64));

    // 反向验证：拿 _f 的输出喂给 yl
    tryIt('_f("同一条明文往返")', () => {
      const enc = mod._f('{"t":"roundtrip"}');
      return 'enc=' + enc + ' | dec=' + mod.yl(enc);
    });

    return { url: probe.url, bodyLen: hex.length, headHex: hex.slice(0, 48), asB64: b64.slice(0, 48), attempts };
  });

  console.log(JSON.stringify(result, null, 2));
  fs.writeFileSync(__dirname + '/selfdecrypt.json', JSON.stringify(result, null, 2), 'utf8');
  await browser.close();
})();
