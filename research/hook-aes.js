/**
 * 在页面运行时 hook CryptoJS 的加密/解密函数，抓取真实的
 * 「明文 → 密文」以及所用的 key / iv / mode。
 * 有了确凿的对照组，才能在 Node 里复现并逐字节验证。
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
    window.__AES_LOG__ = [];
    window.__CRYPTO_SEEN__ = [];

    const patch = () => {
      const C = window.CryptoJS;
      if (!C || !C.AES) return false;
      window.__CRYPTO_SEEN__.push('CryptoJS detected @' + Date.now());
      if (!C.__patched) {
        const oe = C.AES.encrypt;
        C.AES.encrypt = function (msg, key, cfg) {
          const r = oe.apply(this, arguments);
          try {
            window.__AES_LOG__.push({
              op: 'encrypt',
              msg: msg && msg.toString ? msg.toString(C.enc.Utf8) : String(msg),
              key: key && key.toString ? key.toString(C.enc.Utf8) : String(key),
              iv: cfg && cfg.iv ? cfg.iv.toString(C.enc.Utf8) : null,
              mode: cfg && cfg.mode ? (cfg.mode === C.mode.CBC ? 'CBC' : cfg.mode === C.mode.ECB ? 'ECB' : 'other') : 'default',
              out: r.toString(),
            });
          } catch (e) { window.__AES_LOG__.push({ op: 'encrypt', err: String(e) }); }
          return r;
        };
        const od = C.AES.decrypt;
        C.AES.decrypt = function (ct, key, cfg) {
          const r = od.apply(this, arguments);
          try {
            window.__AES_LOG__.push({
              op: 'decrypt',
              ct: ct && ct.toString ? ct.toString(C.enc.Utf8) : String(ct),
              key: key && key.toString ? key.toString(C.enc.Utf8) : String(key),
              iv: cfg && cfg.iv ? cfg.iv.toString(C.enc.Utf8) : null,
              out: (() => { try { return r.toString(C.enc.Utf8).slice(0, 200); } catch (e) { return '(binary)'; } })(),
            });
          } catch (e) { window.__AES_LOG__.push({ op: 'decrypt', err: String(e) }); }
          return r;
        };
        C.__patched = true;
      }
      return true;
    };

    const timer = setInterval(() => { if (patch()) clearInterval(timer); }, 30);
    setTimeout(() => clearInterval(timer), 30000);
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(12000);

  // 触发一次带加密的请求：切省份
  await page.click('.prov-entry').catch(() => {});
  await sleep(1500);
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('.select-item')].find((e) => (e.innerText || '').trim() === '江苏省');
    if (el) el.click();
  });
  await sleep(10000);

  const log = await page.evaluate(() => window.__AES_LOG__ || []);
  const seen = await page.evaluate(() => window.__CRYPTO_SEEN__ || []);
  console.log('CryptoJS 探测:', seen.length ? seen[0] : '未检测到全局 CryptoJS');
  console.log('捕获条目:', log.length, '\n');

  const encs = log.filter((l) => l.op === 'encrypt');
  const decs = log.filter((l) => l.op === 'decrypt');
  console.log(`加密 ${encs.length} 条 / 解密 ${decs.length} 条\n`);

  console.log('=== 加密样本 (最多5条) ===');
  for (const e of encs.slice(0, 5)) {
    console.log('  明文:', JSON.stringify(String(e.msg).slice(0, 120)));
    console.log('  key :', JSON.stringify(e.key), '| 长度', (e.key || '').length);
    console.log('  iv  :', JSON.stringify(e.iv), '| mode:', e.mode);
    console.log('  密文:', String(e.out).slice(0, 120));
    console.log('  密文长度:', String(e.out).length, '| 是否纯hex:', /^[0-9A-Fa-f]+$/.test(String(e.out)));
    console.log();
  }
  console.log('=== 解密样本 (最多3条) ===');
  for (const d of decs.slice(0, 3)) {
    console.log('  密文入:', String(d.ct).slice(0, 100));
    console.log('  key   :', JSON.stringify(d.key), '| iv:', JSON.stringify(d.iv));
    console.log('  明文出:', JSON.stringify(String(d.out).slice(0, 150)));
    console.log();
  }

  fs.writeFileSync(__dirname + '/aes-log.json', JSON.stringify(log, null, 2), 'utf8');
  console.log('完整日志 → aes-log.json');
  await browser.close();
})();
