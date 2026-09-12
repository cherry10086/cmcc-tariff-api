/**
 * 直接调用页面自己的加密函数，拿到确凿的输入输出对照。
 *
 * 做法：劫持 webpack chunk 数组的 push，从中截获 __webpack_require__，
 * 再用它取出模块 0xaa31（加密模块），直接调用 _f / _yl。
 * 这条路绕开了所有猜测 —— 与其反复推理密文是什么编码，不如让加密函数自己开口。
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
    window.__REQ__ = null;
    window.__CHUNKS__ = [];
    window.__MODULES__ = {};

    // 用 setter 拦截数组的创建本身。轮询 hook 会漏 —— webpack 在页面脚本
    // 执行的最初几毫秒内就完成了 push，等不到下一次轮询。
    const CHUNK_NAME = 'webpackChunkcmcc_app';
    const installPushHook = (arr) => {
      const orig = arr.push.bind(arr);
      arr.push = function (...args) {
        try {
          // 收下每个 chunk 携带的模块表，稍后自己拼一个 require 把它们串起来。
          // 这个工程 push 的是 [chunkIds, modules]，不带 runtime 函数，
          // 所以拿不到官方的 __webpack_require__，但模块工厂的第三个参数
          // 正是 require 本身 —— 自己实现一个同签名的即可。
          for (const a of args) {
            if (a && typeof a === 'object' && !Array.isArray(a)) Object.assign(window.__MODULES__, a);
            if (Array.isArray(a) && a.length >= 2 && a[1] && typeof a[1] === 'object') {
              Object.assign(window.__MODULES__, a[1]);
            }
          }
          window.__CHUNK_COUNT__ = (window.__CHUNK_COUNT__ || 0) + 1;
        } catch (e) { window.__REQ_ERR__ = String(e); }
        return orig(...args);
      };
      return arr;
    };

    let stored;
    Object.defineProperty(window, CHUNK_NAME, {
      configurable: true,
      get() { return stored; },
      set(v) {
        stored = installPushHook(v);
      },
    });
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(12000);

  const info = await page.evaluate(() => ({
    chunks: window.__CHUNKS__ || [],
    hasReq: !!window.__REQ__,
    err: window.__REQ_ERR__ || null,
  }));
  console.log('webpack chunk 数组:', JSON.stringify(info.chunks));
  console.log('拿到 __webpack_require__:', info.hasReq, info.err ? '(错误: ' + info.err + ')' : '');

  const result = await page.evaluate(() => {
    const modules = window.__MODULES__ || {};
    const ids = Object.keys(modules);
    const cache = {};
    // 自实现 require：模块工厂的第三个参数就是它自己，签名完全一致。
    // 但 webpack 的工厂还会用到 require.d / .r / .n / .o / .g 这些辅助方法，
    // 缺一个就会 TypeError，所以把标准实现补齐。
    const req = (id) => {
      if (cache[id]) return cache[id].exports;
      const mod = (cache[id] = { exports: {}, id });
      const factory = modules[id];
      if (typeof factory !== 'function') throw new Error('模块 ' + id + ' 未收集到');
      factory.call(mod.exports, mod, mod.exports, req);
      return mod.exports;
    };
    req.d = (exports, definition) => {
      for (const key in definition) {
        if (Object.prototype.hasOwnProperty.call(definition, key) && !Object.prototype.hasOwnProperty.call(exports, key)) {
          Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
        }
      }
    };
    req.r = (exports) => {
      if (typeof Symbol !== 'undefined' && Symbol.toStringTag) Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
      Object.defineProperty(exports, '__esModule', { value: true });
    };
    req.n = (module) => {
      const getter = module && module.__esModule ? () => module['default'] : () => module;
      req.d(getter, { a: getter });
      return getter;
    };
    req.o = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop);
    req.g = (() => {
      if (typeof globalThis === 'object') return globalThis;
      try { return this || new Function('return this')(); } catch (e) { return window; }
    })();
    req.p = '';
    req.hmd = (m) => m;

    const out = { moduleCount: ids.length, chunkPushes: window.__CHUNK_COUNT__ || 0, hasTarget: !!modules[0xaa31], tests: [] };
    try {
      const mod = req(0xaa31);
      out.exportKeys = Object.keys(mod);
      out.jG_sample = (() => { try { return mod.jG(8); } catch (e) { return 'ERR ' + e.message; } })();
      out.wc_sample = (() => { try { return mod.wc(); } catch (e) { return 'ERR ' + e.message; } })();
      for (const t of ['a', 'hello', 'abcdefghijklmnop']) {
        try {
          const enc = mod._f(t);
          out.tests.push({ input: t, output: enc, outLen: String(enc).length, isHex: /^[0-9A-Fa-f]+$/.test(String(enc)), isB64: /^[A-Za-z0-9+/=]+$/.test(String(enc)) });
        } catch (e) { out.tests.push({ input: t, err: String(e) }); }
      }
      // 往返测试：加密后立刻解密
      try {
        const enc = mod._f('roundtrip-test-中文');
        out.roundtrip = { enc, decBy_yl: mod.yl(enc), decBy_F6: (() => { try { return mod.F6(enc); } catch (e) { return 'ERR ' + e.message; } })() };
      } catch (e) { out.roundtrip = { err: String(e) }; }
    } catch (e) { out.err = String(e); }
    return out;
  });

  console.log('\n模块总数:', result.moduleCount, '| chunk push 次数:', result.chunkPushes, '| 目标模块 0xaa31:', result.hasTarget);
  if (result.err) console.log('调用出错:', result.err);
  console.log('\n=== 模块 0xaa31 导出 ===');
  console.log(JSON.stringify(result.exportKeys));
  console.log('\n=== 随机函数 ===');
  console.log('jG(8) =', JSON.stringify(result.jG_sample));
  console.log('wc()  =', JSON.stringify(result.wc_sample));
  console.log('\n=== _f() 加密输出格式 ===');
  for (const t of result.tests) {
    if (t.err) { console.log(`  输入 ${JSON.stringify(t.input)} → 错误: ${t.err}`); continue; }
    console.log(`  输入 ${JSON.stringify(t.input)} (${t.input.length}字符)`);
    console.log(`    输出 (${t.outLen}字符, hex=${t.isHex}, b64=${t.isB64}): ${t.output}`);
  }
  if (result.roundtrip) {
    console.log('\n=== 往返测试 ===');
    console.log('  _f 输出:', result.roundtrip.enc);
    console.log('  yl 解密:', JSON.stringify(result.roundtrip.decBy_yl));
    console.log('  F6 解密:', JSON.stringify(result.roundtrip.decBy_F6));
  }

  fs.writeFileSync(__dirname + '/encryptor-probe.json', JSON.stringify(result, null, 2), 'utf8');
  await browser.close();
})();
