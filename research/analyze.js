/**
 * 在脚本里定位关键词并打印上下文。
 * 用法: node analyze.js <文件> <关键词...>
 */
const fs = require('fs');

const file = process.argv[2] || 'scripts/chunk-common.js';
const kws = process.argv.slice(3);
const js = fs.readFileSync(file, 'utf8');
console.log(`文件: ${file} | 长度: ${js.length}`);

for (const kw of kws) {
  let i = -1, n = 0;
  while ((i = js.indexOf(kw, i + 1)) !== -1 && n < 4) {
    n++;
    console.log(`\n${'='.repeat(72)}\n【${kw}】位置 ${i}\n${'='.repeat(72)}`);
    console.log(js.slice(Math.max(0, i - 900), i + 350));
  }
  if (!n) console.log(`\n【${kw}】未找到`);
}
