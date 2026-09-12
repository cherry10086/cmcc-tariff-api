/**
 * 抓「切到本省资费页签」时发出的请求参数。
 * 请求体是密文，用 src/crypto.js 直接解 —— 密钥已验证无误。
 * 目的是找出「全网 / 本省」两个页签到底差在哪个参数上。
 */
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const { decrypt } = require('../src/crypto');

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
    window.__CAP__ = [];
    const oOpen = XMLHttpRequest.prototype.open;
    const oSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u, ...r) { this.__u = u; return oOpen.call(this, m, u, ...r); };
    XMLHttpRequest.prototype.send = function (b) {
      try {
        if (String(this.__u || '').includes('getTariffListInfo') && typeof b === 'string') {
          window.__CAP__.push({ t: Date.now(), body: b });
        }
      } catch (e) {}
      return oSend.call(this, b);
    };
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(11000);

  const click = (sel, txt) => page.evaluate((s, t) => {
    const e = [...document.querySelectorAll(s)].find((x) => (x.innerText || '').trim() === t);
    if (e) { e.click(); return true; } return false;
  }, sel, txt);

  console.log('当前页签:', await page.evaluate(() => (document.querySelector('.range-tab.active') || {}).innerText || ''));

  // 标记点：清空之前的记录
  await page.evaluate(() => { window.__CAP__ = []; });
  console.log('切到「北京资费」:', await click('.range-tab', '北京资费'));
  await sleep(6000);

  // 再切回全网，抓第二组
  const netCaptures = await page.evaluate(() => window.__CAP__.map((c) => c.body));
  await page.evaluate(() => { window.__CAP__ = []; });
  await click('.range-tab', '全网资费');
  await sleep(6000);
  const netCaptures2 = await page.evaluate(() => window.__CAP__.map((c) => c.body));

  const show = (label, list) => {
    console.log(`\n=== ${label}（${list.length} 个请求）===`);
    for (const body of list) {
      try {
        const plain = decrypt(body);
        console.log('  →', plain.slice(0, 300));
      } catch (e) {
        console.log('  → 解密失败:', e.message, '| 长度', body.length);
      }
    }
  };
  show('切到「北京资费」', netCaptures);
  show('切回「全网资费」', netCaptures2);

  await browser.close();
})();
