/**
 * 找出页面真正加载的全部脚本资源。
 * 上一次抓包用 URL 关键词过滤，把不含 "tariff" 的资源全滤掉了 ——
 * 加密模块很可能就在那些被滤掉的 chunk 里。
 */
const fs = require('fs');
const path = require('path');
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

  const resources = [];
  page.on('response', async (resp) => {
    const url = resp.url();
    const type = resp.request().resourceType();
    if (!['script', 'xhr', 'fetch', 'document'].includes(type)) return;
    const len = parseInt(resp.headers()['content-length'] || '0', 10);
    resources.push({ type, status: resp.status(), url, len });
  });

  await page.goto(PAGE_URL, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => {});
  await sleep(10000);

  // 顺便看看运行时加载的 webpack chunk
  const runtime = await page.evaluate(() => {
    const out = { scripts: [], chunkHints: [] };
    out.scripts = [...document.querySelectorAll('script[src]')].map((s) => s.src);
    // webpack 运行时通常把 chunk 映射挂在 window 上
    for (const k of Object.keys(window)) {
      try {
        const v = window[k];
        if (v && typeof v === 'object' && v.u && typeof v.u === 'function') {
          out.chunkHints.push(k + ' (webpack runtime)');
        }
      } catch (e) {}
    }
    return out;
  });

  console.log('=== 加载的脚本 / 接口 ===');
  for (const r of resources.sort((a, b) => b.len - a.len)) {
    console.log(`  ${String(r.type).padEnd(9)} ${String(r.status).padEnd(4)} ${String(r.len).padStart(7)}B  ${r.url.slice(0, 130)}`);
  }
  console.log('\n=== DOM 中的 script 标签 ===');
  runtime.scripts.forEach((s) => console.log('  ' + s));
  console.log('\n=== webpack 运行时线索 ===');
  runtime.chunkHints.forEach((c) => console.log('  ' + c));

  fs.writeFileSync(path.join(__dirname, 'resources.json'), JSON.stringify({ resources, runtime }, null, 2), 'utf8');
  console.log(`\n共 ${resources.length} 条，已存 resources.json`);
  await browser.close();
})();
