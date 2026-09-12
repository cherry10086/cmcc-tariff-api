'use strict';
/**
 * HTML 报告渲染 —— 单文件、零外部依赖，按上线日期倒序，预约业务置底。
 * 与浏览器版保持一致的视觉风格，便于两份报告对照着看。
 */

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function relativeDays(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const t = new Date();
  const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(+m[1], +m[2] - 1, +m[3])) / 86400000);
  if (days < 0) return `${-days} 天后上线`;
  if (days === 0) return '今天上线';
  if (days === 1) return '昨天上线';
  if (days < 30) return `${days} 天前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${(days / 365).toFixed(1)} 年前`;
}

function renderHTML(items, province) {
  const futures = items.filter((i) => i.isFuture);
  const live = items.filter((i) => !i.isFuture);

  const card = (r) => {
    const tags = [
      r.category ? `<span class="tag">${esc(r.category)}</span>` : '',
      r.rangeTab ? `<span class="tag tag-alt">${esc(r.rangeTab)}</span>` : '',
      r.tariffType ? `<span class="tag tag-dim">${esc(r.tariffType)}</span>` : '',
      r.isFuture ? '<span class="tag tag-future">预约上线</span>' : '',
    ].join('');
    const res = (r.resources || []).map((x) => `<div class="res"><span>${esc(x.label)}</span><b>${esc(x.value)}</b></div>`).join('');
    const kv = [
      ['方案编号', r.code], ['资费标准', r.price], ['适用范围', r.scope],
      ['适用地区', r.region], ['下线日期', r.offlineRaw], ['销售渠道', r.channel],
    ].filter(([, v]) => v).map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    const long = [['超出资费说明', r.overage], ['其他服务内容', r.extraService], ['其他说明', r.extraNote]]
      .filter(([, v]) => v).map(([k, v]) => `<details><summary>${esc(k)}</summary><p>${esc(v)}</p></details>`).join('');

    return `<article class="card${r.isFuture ? ' is-future' : ''}" data-name="${esc((r.name + ' ' + r.code + ' ' + r.price).toLowerCase())}">
      <div class="date-col">
        <div class="date">${esc(r.onlineRaw || '未知')}</div>
        <div class="rel">${esc(relativeDays(r.onlineRaw))}</div>
      </div>
      <div class="body">
        <h3>${esc(r.name)}</h3>
        <div class="tags">${tags}</div>
        ${res ? `<div class="res-grid">${res}</div>` : ''}
        <div class="kv-grid">${kv}</div>
        ${long}
      </div>
    </article>`;
  };

  const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(province)} 移动资费公示 · 上线倒序</title>
<style>
  :root{--bg:#0d1117;--panel:#161b22;--line:#30363d;--fg:#e6edf3;--dim:#8b949e;--accent:#58a6ff;--new:#3fb950}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
  header{position:sticky;top:0;z-index:9;background:rgba(13,17,23,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:18px 28px}
  h1{margin:0 0 6px;font-size:19px;font-weight:600}
  .stat{color:var(--dim);font-size:13px}
  .stat b{color:var(--fg)}
  #q{margin-top:12px;width:100%;max-width:420px;padding:8px 12px;background:var(--panel);border:1px solid var(--line);border-radius:6px;color:var(--fg);font-size:14px;outline:none}
  #q:focus{border-color:var(--accent)}
  main{max-width:1180px;margin:0 auto;padding:20px 28px 80px}
  .sect{margin:26px 0 12px;font-size:13px;color:var(--dim);letter-spacing:1px;border-bottom:1px solid var(--line);padding-bottom:8px}
  .card{display:flex;gap:22px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px 22px;margin-bottom:12px}
  .card.is-future{border-color:#d2992255}
  .date-col{flex:0 0 118px;text-align:right;padding-top:2px}
  .date{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
  .rel{font-size:12px;color:var(--dim);margin-top:2px}
  .body{flex:1;min-width:0}
  h3{margin:0 0 8px;font-size:16px;font-weight:600;line-height:1.45}
  .tags{margin-bottom:10px}
  .tag{display:inline-block;font-size:11px;padding:2px 8px;border-radius:4px;background:#1f6feb22;color:var(--accent);border:1px solid #1f6feb55;margin:0 6px 6px 0}
  .tag-alt{background:#8957e522;color:#bc8cff;border-color:#8957e555}
  .tag-dim{background:#6e768122;color:var(--dim);border-color:#6e768155}
  .tag-future{background:#d2992222;color:#d29922;border-color:#d2992255}
  .res-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px 18px;background:#0d1117;border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin-bottom:12px}
  .res,.kv{display:flex;justify-content:space-between;gap:14px;font-size:13px}
  .res span,.kv span{color:var(--dim);flex:0 0 auto}
  .res b,.kv b{font-weight:600;text-align:right;word-break:break-word}
  .res b{color:var(--accent)}
  .kv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:6px 20px;font-size:13px}
  details{margin-top:10px;font-size:13px}
  summary{cursor:pointer;color:var(--dim);outline:none}
  summary:hover{color:var(--accent)}
  details p{margin:8px 0 0;color:#c9d1d9;white-space:pre-wrap;line-height:1.7}
  .empty{color:var(--dim);padding:40px;text-align:center}
</style></head><body>
<header>
  <h1>中国移动 · ${esc(province)}资费公示专区</h1>
  <div class="stat">按<b>上线日期</b>倒序 · 共 <b>${items.length}</b> 条业务${futures.length ? ` · 其中 ${futures.length} 条预约上线已置底` : ''} · 抓取于 ${esc(stamp)}</div>
  <input id="q" placeholder="筛选业务名 / 方案编号 / 资费…">
</header>
<main>
<div class="sect">已上线业务 ${live.length} 条</div>
${live.map(card).join('\n')}
${futures.length ? `<div class="sect">预约上线（生效日期在未来，${futures.length} 条）</div>${futures.map(card).join('\n')}` : ''}
<div class="empty" id="none" style="display:none">没有匹配的业务</div>
</main>
<script>
  const q = document.getElementById('q'), none = document.getElementById('none');
  const cards = [...document.querySelectorAll('.card')];
  q.addEventListener('input', () => {
    const k = q.value.trim().toLowerCase(); let shown = 0;
    for (const c of cards) {
      const hit = !k || c.dataset.name.includes(k);
      c.style.display = hit ? '' : 'none';
      if (hit) shown++;
    }
    none.style.display = shown ? 'none' : 'block';
  });
</script>
</body></html>`;
}

module.exports = { renderHTML };
