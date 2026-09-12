/**
 * 下载页面加载的全部脚本，并扫描加密特征，定位加密模块所在文件。
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'scripts');
fs.mkdirSync(OUT, { recursive: true });

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
  Referer: 'https://h.app.coc.10086.cn/cmcc-app/pc-pages/tariffZonePers.html',
};

// 加密特征词。命中越多，越可能是加密模块所在。
const FEATURES = [
  'CryptoJS', 'crypto-js', 'AES', 'aes', 'ECB', 'CBC', 'Pkcs7', 'WordArray',
  'btoa', 'atob', 'encrypt', 'decrypt', 'Encrypt', 'Decrypt',
  'MD5', 'md5', 'SHA256', 'sha256', 'HmacSHA', 'HmacMD5',
  'subtle', 'importKey', 'createCipher',
  'x-sign', 'x-nonce', 'x-token', 'X-Sign', 'X-Nonce', 'X-Token',
  'sign(', 'nonce', 'timestamp',
];

function scan(name, text) {
  const hits = [];
  for (const f of FEATURES) {
    const n = text.split(f).length - 1;
    if (n) hits.push(`${f}×${n}`);
  }
  return { name, size: text.length, hits };
}

(async () => {
  const res = JSON.parse(fs.readFileSync(path.join(__dirname, 'resources.json'), 'utf8'));
  const urls = new Set();
  for (const r of res.resources) if (r.type === 'script' && r.url.startsWith('http')) urls.add(r.url);
  for (const s of res.runtime.scripts || []) if (s.startsWith('http')) urls.add(s);

  const report = [];
  for (const url of urls) {
    const base = url.split('/').pop().split('?')[0] || 'index.js';
    try {
      const resp = await fetch(url, { headers: HEADERS });
      if (!resp.ok) { console.log(`  ✗ ${resp.status} ${base}`); continue; }
      const text = await resp.text();
      const file = path.join(OUT, base);
      fs.writeFileSync(file, text, 'utf8');
      const r = scan(base, text);
      report.push(r);
      console.log(`  ✓ ${String(text.length).padStart(8)}B  ${base.padEnd(32)} ${r.hits.length ? r.hits.join(' ') : '—'}`);
    } catch (e) {
      console.log(`  ✗ ${base}: ${e.message}`);
    }
  }

  report.sort((a, b) => b.hits.length - a.hits.length);
  console.log('\n=== 按加密特征命中数排序 ===');
  for (const r of report.slice(0, 8)) {
    console.log(`\n${r.name}  (${r.size}B)`);
    console.log(`  ${r.hits.join('  ') || '(无命中)'}`);
  }
  fs.writeFileSync(path.join(__dirname, 'scan-report.json'), JSON.stringify(report, null, 2), 'utf8');
})();
