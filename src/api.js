'use strict';
/**
 * 库入口 —— 把抓取能力作为可编程接口暴露出来
 * ------------------------------------------------------------------
 * 命令行用法见 src/cli.js；这里供 require 引入后在自己的代码里调用。
 *
 * 三层接口，按需取用：
 *   高层  fetchProvince  一次拿全一个省（16 个组合，自动合并去重）
 *         fetchCombo     只拿单个组合
 *   中层  call           直接调任意资费接口，自行拼参数
 *   底层  encrypt/decrypt 加解密、buildAuth 生成签名头
 *
 * 例：
 *   const { fetchProvince, filterItems } = require('cmcc-tariff-api');
 *   const { items } = await fetchProvince('北京市');
 *   console.log(items.filter(i => i.tariffType === '套餐').length);
 *   // 本地筛选：适用北京且含关键字的业务
 *   const hits = filterItems(items, { region: '北京', keyword: '流量 30' });
 */

const { fetchProvince, fetchCombo, normalize, isoFromCompact, COMBOS, TYPES, CATEGORIES, SCOPES } = require('./fetch');
const { call, PROVINCE_CODE, ORIGIN, CELL_NUM } = require('./client');
const { renderHTML } = require('./render');
const { encrypt, decrypt, md5, uuid, nonce, buildAuth, KEY, IV } = require('./crypto');
const { filterItems, matchesRegion, matchesKeyword, searchText, resolveRegion, regionCodes, regionName, regionLabel, localProvinceOf, REGION_NAMES, CITY_NAMES } = require('./regions');

/** 省份名列表（31 个） */
const PROVINCES = Object.keys(PROVINCE_CODE);

/**
 * 按上线日期倒序排列，未来的预约业务沉底 —— 与 CLI 输出保持一致的排序口径。
 */
function sortByOnlineDate(items) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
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

/**
 * 拿全一个省的 16 个组合，排好序返回。
 * @param {string} province 省份名，须与 PROVINCES 一致
 * @param {object} opts { onProgress(label, count, error) }
 */
async function fetchProvinceSorted(province, opts) {
  const r = await fetchProvince(province, opts);
  return { ...r, items: sortByOnlineDate(r.items) };
}

/**
 * 只取某个资费类型（高层便捷方法）。
 * @param {string} province   省份名
 * @param {string} typeName   资费类型：套餐 / 加装包 / 营销活动 / 港澳台·国际资费
 * @param {object} opts       { scope: '全网'|'本省', category: '个人资费'|'政企资费' }
 */
async function fetchByType(province, typeName, opts = {}) {
  if (!Object.hasOwn(PROVINCE_CODE, province)) throw new Error(`未知省份「${province}」`);
  if (opts.scope && !['全网', '本省'].includes(opts.scope)) {
    throw new Error(`未知范围 scope「${opts.scope}」`);
  }
  if (opts.category && !CATEGORIES.some((c) => c.name === opts.category)) {
    throw new Error(`未知分类 category「${opts.category}」`);
  }
  const t = TYPES.find((x) => x.name === typeName);
  if (!t) throw new Error(`未知资费类型「${typeName}」，可选：${TYPES.map((x) => x.name).join(' / ')}`);

  const combos = COMBOS.filter((c) =>
    c.type2 === t.type2
    && (!opts.scope || (opts.scope === '本省' ? c.tariffAttr === '2' : c.tariffAttr === '1'))
    && (!opts.category || c.category === opts.category));

  const all = [];
  for (const combo of combos) {
    const rows = await fetchCombo(PROVINCE_CODE[province], combo);
    const meta = {
      category: combo.category,
      rangeTab: combo.tariffAttr === '2' ? `${province.replace(/[省市]$/, '')}资费` : '全网资费',
      tariffType: combo.tariffType,
    };
    for (const r of rows) all.push(normalize(r, meta));
  }
  return sortByOnlineDate(all);
}

module.exports = {
  // 高层
  fetchProvince: fetchProvinceSorted,
  fetchByType,
  // 中层
  fetchCombo,
  call,
  // 渲染与工具
  renderHTML,
  sortByOnlineDate,
  isoFromCompact,
  normalize,
  // 本地筛选（地区 / 关键字）
  filterItems,
  matchesRegion,
  matchesKeyword,
  searchText,
  resolveRegion,
  regionCodes,
  regionName,
  regionLabel,
  localProvinceOf,
  // 常量
  REGION_NAMES,
  CITY_NAMES,
  PROVINCES,
  PROVINCE_CODE,
  COMBOS,
  TYPES,
  CATEGORIES,
  SCOPES,
  ORIGIN,
  CELL_NUM,
  // 底层加解密
  encrypt, decrypt, md5, uuid, nonce, buildAuth, KEY, IV,
};
