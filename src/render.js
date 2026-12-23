'use strict';
/**
 * HTML 报告渲染 —— 单文件、零外部依赖，按上线日期倒序，预约业务置底。
 * 与浏览器版保持一致的视觉风格，便于两份报告对照着看。
 *
 * 内置两个联动筛选器（纯前端，不重新请求）：
 *   - 地区下拉：按「适用地区」筛选，选项由本省数据里实际出现的省编码生成
 *   - 关键字框：全字段匹配，空白分词、词间为「且」关系
 */

const { regionCodes, regionLabel, searchText, matchesRegion, localProvinceOf, resolveRegion, REGION_NAMES } = require('./regions');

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

/**
 * 地区下拉选项：候选编码取数据中出现过的正向编码（去掉 ! 排除项），
 * 计数和卡片可匹配地区都用 matchesRegion 计算，保证与库 / CLI 语义完全一致。
 */
function buildRegionIndex(items) {
  const candidates = new Set();
  const provinces = Object.keys(REGION_NAMES).filter((c) => c !== '000');
  for (const r of items) {
    const tokens = regionCodes(r.region);
    const positives = tokens.filter((t) => !t.startsWith('!'));
    const negatives = tokens.filter((t) => t.startsWith('!')).map((t) => t.slice(1));
    for (const t of positives) candidates.add(t);
    // 本省资费（含地市码 / 未标注地区）归属其所在省
    const local = localProvinceOf(r);
    if (local) { const c = resolveRegion(local); if (c) candidates.add(c); }
    // 仅排除式（如 !GS）覆盖所有未被排除的省
    if (tokens.length > 0 && positives.length === 0) {
      for (const c of provinces) if (!negatives.includes(c)) candidates.add(c);
    }
  }
  const counts = new Map([...candidates].map((c) => [c, 0]));
  const cardRegions = new Map();
  for (const r of items) {
    const hits = [...candidates].filter((c) => matchesRegion(r, c));
    cardRegions.set(r, hits.join(','));
    for (const c of hits) counts.set(c, counts.get(c) + 1);
  }
  const options = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, n]) => `<option value="${esc(code)}">${esc(regionLabel(code))} · ${n}</option>`)
    .join('');
  return { options, cardRegions };
}

function renderHTML(items, province, opts = {}) {
  const futures = items.filter((i) => i.isFuture);
  const live = items.filter((i) => !i.isFuture);
  const { options: regionOpts, cardRegions } = buildRegionIndex(items);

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
    const trivial = (v) => { if (v === null || v === undefined) return true; const s = String(v).trim(); return !s || s === '无' || s === '不涉及'; };
    const long = [
      ['超出资费说明', r.overage], ['其他服务内容', r.extraService], ['其他说明', r.extraNote],
      ['有效期', r.validPeriod], ['合约期', r.duration], ['退订方式', r.unsubscribe], ['其他费用', r.otherFees],
    ].filter(([, v]) => !trivial(v)).map(([k, v]) => `<details><summary>${esc(k)}</summary><p>${esc(v)}</p></details>`).join('');
    const hay = searchText(r).replace(/\s+/g, ' ');

    return `<article class="card${r.isFuture ? ' is-future' : ''}" data-search="${esc(hay)}" data-regions="${esc(cardRegions.get(r) || '')}">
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

  const group = (label, list) => (list.length
    ? `<section class="group" data-total="${list.length}">
<div class="sect">${label} <b>${list.length}</b> 条</div>
${list.map(card).join('\n')}
</section>`
    : '');

  const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
  const note = opts.note ? ` · ${esc(opts.note)}` : '';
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
  .toolbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}
  #q{flex:1 1 280px;max-width:420px;padding:8px 12px;background:var(--panel);border:1px solid var(--line);border-radius:6px;color:var(--fg);font-size:14px;outline:none}
  #q:focus,#region:focus{border-color:var(--accent)}
  #region{padding:8px 10px;background:var(--panel);border:1px solid var(--line);border-radius:6px;color:var(--fg);font-size:14px;outline:none;max-width:260px}
  #reset{padding:8px 14px;background:var(--panel);border:1px solid var(--line);border-radius:6px;color:var(--dim);font-size:13px;cursor:pointer}
  #reset:hover{color:var(--fg);border-color:var(--accent)}
  .hint{color:var(--dim);font-size:13px;font-variant-numeric:tabular-nums}
  main{max-width:1180px;margin:0 auto;padding:20px 28px 80px}
  .sect{margin:26px 0 12px;font-size:13px;color:var(--dim);letter-spacing:1px;border-bottom:1px solid var(--line);padding-bottom:8px}
  .sect b{color:var(--fg)}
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
  <div class="stat">按<b>上线日期</b>倒序 · 共 <b>${items.length}</b> 条业务${futures.length ? ` · 其中 ${futures.length} 条预约上线已置底` : ''} · 抓取于 ${esc(stamp)}${note}</div>
  <div class="toolbar">
    <input id="q" type="search" placeholder="搜索业务名 / 方案编号 / 资费 / 适用地区 / 说明…">
    <select id="region" aria-label="筛选地区"><option value="">全部地区</option>${regionOpts}</select>
    <button id="reset" type="button">重置</button>
    <span class="hint" id="hint"></span>
  </div>
</header>
<main>
${group('已上线业务', live)}
${futures.length ? group(`预约上线（生效日期在未来）`, futures) : ''}
<div class="empty" id="none" style="display:none">没有匹配的业务，试试换个关键字或地区</div>
</main>
<script>
(function () {
  var q = document.getElementById('q');
  var sel = document.getElementById('region');
  var hint = document.getElementById('hint');
  var none = document.getElementById('none');
  var groups = Array.prototype.map.call(document.querySelectorAll('.group'), function (el) {
    return {
      el: el,
      total: Number(el.dataset.total),
      counter: el.querySelector('.sect b'),
      cards: Array.prototype.slice.call(el.querySelectorAll('.card')).map(function (c) {
        return { el: c, search: c.dataset.search || '', regions: '|' + (c.dataset.regions || '').split(',').join('|') + '|' };
      }),
    };
  });
  var all = groups.reduce(function (n, g) { return n + g.total; }, 0);
  function apply() {
    var terms = q.value.trim().toLowerCase().split(/\\s+/).filter(Boolean);
    var region = sel.value;
    var shown = 0;
    groups.forEach(function (g) {
      var n = 0;
      g.cards.forEach(function (c) {
        var hit = (!region || c.regions.indexOf('|' + region + '|') !== -1)
          && terms.every(function (t) { return c.search.indexOf(t) !== -1; });
        c.el.style.display = hit ? '' : 'none';
        if (hit) n++;
      });
      g.counter.textContent = n === g.total ? String(g.total) : n + ' / ' + g.total;
      g.el.style.display = n ? '' : 'none';
      shown += n;
    });
    none.style.display = shown ? 'none' : 'block';
    hint.textContent = (terms.length || region) ? '筛选后 ' + shown + ' / ' + all + ' 条' : '共 ' + all + ' 条';
  }
  q.addEventListener('input', apply);
  sel.addEventListener('change', apply);
  document.getElementById('reset').addEventListener('click', function () {
    q.value = ''; sel.value = ''; apply(); q.focus();
  });
  apply();
})();
</script>
</body></html>`;
}

module.exports = { renderHTML };
