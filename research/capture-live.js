/**
 * 抓一次实时请求，确认 x-token / postData 的真实编码形态。
 * 之前的 reqs.json 是旧样本，且不清楚当时是否经过处理。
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

  await page.setRequestInterception(true);
  const hits = [];
  page.on('request', (r) => {
    if (/getTariffListInfo|getStandardlist|contact\/list/.test(r.url())) {
      const h = r.headers();
      hits.push({
        url: r.url().split('/').pop(),
        xToken: h['x-token'] || '',
        xSign: h['x-sign'] || '',
        xNonce: h['x-nonce'] || '',
        xTime: h['x-time'] || '',
        xQen: h['x-qen'] || '',
        pageType: h['pagetype'] || '',
        postData: r.postData() || '',
      });
    }
    r.continue();
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(12000);

  console.log(`捕获 ${hits.length} 个请求\n`);
  for (const h of hits.slice(0, 3)) {
    console.log('─'.repeat(70));
    console.log('接口:', h.url);
    console.log('x-time :', h.xTime, '| x-nonce:', h.xNonce, '| x-qen:', h.xQen || '(无)', '| pagetype:', h.pageType || '(无)');
    console.log('x-sign :', h.xSign, `(${h.xSign.length}字符)`);
    console.log('x-token:', h.xToken.slice(0, 80) + (h.xToken.length > 80 ? '...' : ''), `(${h.xToken.length}字符)`);
    const isHex = /^[0-9A-Fa-f]+$/.test(h.xToken);
    const isB64 = /^[A-Za-z0-9+/=]+$/.test(h.xToken);
    console.log('         hex=' + isHex, 'base64=' + isB64);
    console.log('postData:', h.postData.slice(0, 80), `(${h.postData.length}字符)`);
    console.log('         hex=' + /^[0-9A-Fa-f]+$/.test(h.postData), 'base64=' + /^[A-Za-z0-9+/=]+$/.test(h.postData));
  }

  fs.writeFileSync(__dirname + '/live-capture.json', JSON.stringify(hits, null, 2), 'utf8');
  console.log('\n→ live-capture.json');
  await browser.close();
})();
