#!/usr/bin/env node
'use strict';
/**
 * 中国移动资费公示专区 · 纯 API 抓取器
 * ------------------------------------------------------------------
 * 与浏览器版的区别：
 *   - 不启动浏览器，直接调 HTTP 接口，单省约 10 秒（浏览器版要 4-8 分钟）
 *   - 能拿到页面默认筛选掉的数据（页面固定只看「套餐」，接口可以要全部）
 *   - 代价：算法与密钥写死在 src/crypto.js 里，站点一改版就失效
 *
 * 用法:
 *   node src/index.js -p 北京市
 *   node src/index.js -p 北京市 -p 上海市
 *   node src/index.js --list-provinces
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { fetchProvince } = require('./fetch');
const { PROVINCE_CODE } = require('./client');
const { renderHTML } = require('./render');

const OUT_DIR = path.join(__dirname, '..', 'data');
const PROVINCE_GAP = 1500;   // 省份之间的间隔，避免连省抓取时请求过于密集
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (c, s) => (COLOR ? `\x1b[${c}m${s}\x1b[0m` : s);
const log = (m) => console.log(m);
const logStep = (m) => console.log(`${paint(36, '▸')} ${m}`);
const logOk = (m) => console.log(`${paint(32, '✓')} ${m}`);
const logWarn = (m) => console.log(`${paint(33, '!')} ${m}`);

function openPath(file) {
  const cmd = process.platform === 'win32' ? `start "" "${file}"`
    : process.platform === 'darwin' ? `open "${file}"` : `xdg-open "${file}"`;
  exec(cmd, { shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh' }, () => {});
}

function parseArgs(argv) {
  const cfg = { provinces: [], outDir: OUT_DIR, open: true, json: true, html: true, top: 0 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '-p': case '--province': cfg.provinces.push(next()); break;
      case '--out': cfg.outDir = path.resolve(next()); break;
      case '--top': cfg.top = parseInt(next(), 10) || 0; break;
      case '--no-open': cfg.open = false; break;
      case '--no-json': cfg.json = false; break;
      case '--no-html': cfg.html = false; break;
      case '--list-provinces':
        log(`可选省份 (${Object.keys(PROVINCE_CODE).length}):`);
        for (const [name, code] of Object.entries(PROVINCE_CODE)) log(`  ${code}  ${name}`);
        return null;
      case '-h': case '--help': log(HELP); return null;
      default: if (!a.startsWith('-')) cfg.provinces.push(a);
    }
  }
  return cfg;
}

/** 上线日期倒序；未来生效的预约业务沉底，无日期的更靠后。 */
function sortItems(items) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const ts = (s) => {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null;
  };
  return items
    .map((it) => {
      const t = ts(it.onlineRaw);
      return { ...it, onlineTs: t, isFuture: t !== null && t > today.getTime() };
    })
    .sort((a, b) => {
      if (a.isFuture !== b.isFuture) return a.isFuture ? 1 : -1;
      if (a.onlineTs === null && b.onlineTs === null) return 0;
      if (a.onlineTs === null) return 1;
      if (b.onlineTs === null) return -1;
      return b.onlineTs - a.onlineTs || String(a.name).localeCompare(String(b.name), 'zh');
    });
}

function dispWidth(s) { let w = 0; for (const ch of String(s)) w += /[⺀-￿]/.test(ch) ? 2 : 1; return w; }
function padDisp(s, width) {
  s = String(s ?? '');
  if (dispWidth(s) <= width) return s + ' '.repeat(width - dispWidth(s));
  let out = '';
  for (const ch of s) { const cw = /[⺀-￿]/.test(ch) ? 2 : 1; if (dispWidth(out) + cw > width - 1) break; out += ch; }
  return out + '…';
}

function renderConsole(items, province, cfg) {
  const cols = [
    { k: '上线日期', w: 12, get: (r) => (r.onlineRaw || '未知') + (r.isFuture ? '*' : '') },
    { k: '业务名称', w: 40, get: (r) => r.name },
    { k: '方案编号', w: 12, get: (r) => r.code },
    { k: '资费标准', w: 16, get: (r) => r.price },
    { k: '归属', w: 18, get: (r) => r.rangeTab },
  ];
  const sep = '+' + cols.map((c) => '-'.repeat(c.w + 2)).join('+') + '+';
  const row = (cs) => '| ' + cs.map((c, i) => padDisp(c, cols[i].w) + ' ').join('|') + '|';
  const limit = cfg.top > 0 ? cfg.top : items.length;
  const out = ['', `═══ ${province} · 全量业务（按上线日期倒序） ═══`, sep, row(cols.map((c) => c.k)), sep];
  for (const r of items.slice(0, limit)) out.push(row(cols.map((c) => c.get(r))));
  out.push(sep);
  out.push(`共 ${items.length} 条 · 预约上线 ${items.filter((i) => i.isFuture).length} 条`);
  if (limit < items.length) out.push(`（终端仅显示前 ${limit} 条，完整数据见 HTML 与 JSON）`);
  out.push('* = 生效日期在未来（预约业务，已置底）');
  return out.join('\n');
}

const HELP = `中国移动资费公示专区 · 纯 API 抓取器（按上线日期倒序）

用法:
  node src/index.js -p 北京市              抓取北京全部业务
  node src/index.js -p 江苏省 -p 上海市    抓多个省
  node src/index.js --list-provinces       列出省份与编码

选项:
  -p, --province <名>   省份名，可多次
  --out <目录>          输出目录（默认 ./data）
  --top <n>             终端只打印前 n 条
  --no-open             不自动打开 HTML
  --no-json / --no-html 不导出对应文件

输出:
  data/<省>-report.html   可视化报告（倒序，预约业务置底）
  data/<省>-data.json     结构化全量数据`;

(async () => {
  const cfg = parseArgs(process.argv);
  if (!cfg) return;
  if (!cfg.provinces.length) { log('缺少 --province。\n'); log(HELP); return; }

  fs.mkdirSync(cfg.outDir, { recursive: true });

  for (const prov of cfg.provinces) {
    logStep(`抓取 ${prov} …`);
    let result;
    try {
      result = await fetchProvince(prov, {
        onProgress: (label, n, err) => log(err
          ? `    ${label.padEnd(24)} ${paint(33, '失败')}  ${err.slice(0, 60)}`
          : `    ${label.padEnd(24)} ${n} 条`),
      });
    } catch (e) {
      logWarn(`${prov}: ${e.message}`);
      continue;
    }

    const items = sortItems(result.items);
    const failed = result.combos.filter((c) => c.error);
    logOk(`${prov}: 共 ${items.length} 条业务${failed.length ? `（${failed.length} 个组合失败，数据不完整）` : ''}`);

    if (cfg.json) {
      const jf = path.join(cfg.outDir, `${prov}-data.json`);
      fs.writeFileSync(jf, JSON.stringify({
        province: prov, provinceCode: result.code,
        scrapedAt: new Date().toISOString(),
        total: items.length, combos: result.combos,
        items,
      }, null, 2), 'utf8');
      logOk(`JSON → ${jf}`);
    }
    if (cfg.html) {
      const hf = path.join(cfg.outDir, `${prov}-report.html`);
      fs.writeFileSync(hf, renderHTML(items, prov), 'utf8');
      logOk(`HTML → ${hf}`);
      if (cfg.open) openPath(hf);
    }
    log(renderConsole(items, prov, cfg));
    if (prov !== cfg.provinces[cfg.provinces.length - 1]) await sleep(PROVINCE_GAP);
  }
})();
