/**
 * 抓 XMLHttpRequest.send 的调用栈，定位请求体究竟在哪里被加密。
 * 已知 postData 是纯 hex 而 _f() 输出 base64，两者对不上，
 * 所以加密点一定在别处 —— 用调用栈把它揪出来，好过继续穷举。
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
    window.__TRACE__ = [];
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      try {
        const b = typeof body === 'string' ? body : '';
        // 只关心像密文的请求体：长且纯十六进制
        if (b.length > 100 && /^[0-9A-Fa-f]+$/.test(b)) {
          const stack = (new Error().stack || '').split('\n').slice(1, 20).map((s) => s.trim().slice(0, 160));
          window.__TRACE__.push({
            url: (this.__u || '').split('/').pop(),
            bodyLen: b.length,
            isHex: true,
            head: b.slice(0, 48),
            stack,
          });
        }
      } catch (e) {}
      return origSend.call(this, body);
    };
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(12000);

  const traces = await page.evaluate(() => window.__TRACE__ || []);
  console.log(`捕获 ${traces.length} 条密文请求\n`);
  for (const t of traces.slice(0, 2)) {
    console.log('═'.repeat(72));
    console.log('接口:', t.url, '| 密文长度:', t.bodyLen, '| 开头:', t.head);
    console.log('调用栈:');
    t.stack.forEach((s, i) => console.log(`  ${i}. ${s}`));
    console.log();
  }
  fs.writeFileSync(__dirname + '/trace-send.json', JSON.stringify(traces, null, 2), 'utf8');
  console.log('→ trace-send.json');
  await browser.close();
})();
