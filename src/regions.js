'use strict';
/**
 * 地区与关键字筛选 —— 抓取完成后在本地对条目做过滤
 * ------------------------------------------------------------------
 * 接口不支持按地区 / 关键字查询，所以这里只在本地筛选。
 *
 * 适用地区（item.region）实测有三种写法（以江苏为例）：
 *   1. 省编码逗号分隔： "BJ,SH,GD"、"JS"、"000"（全国通用）
 *   2. 排除式：         "!GS"、"!AH,!HI"（除所列省外均适用）
 *   3. 地市码（本省资费专用）： "0250,5270"、"5190"（江苏 13 地市）
 *
 * 筛选语义（matchesRegion）：
 *   - 省名/省编码：适用地区覆盖该省即命中 —— 含该省编码的；
 *     仅含地市码的「本省资费」按所属省归属；排除式未排除该省的；
 *     未标注地区的全网资费视为不限制。
 *     「全国通用 000」不并入各省，单独归「全国 (000)」选项。
 *   - 全国 (000)：仅匹配适用地区含 000（及未标注地区的全网资费）的业务。
 *   - 地市码（如 5190）：精确匹配该地市码。
 *
 * 关键字（matchesKeyword）：对全部字段（含长文本说明）做不区分大小写的匹配，
 * 空白分词、词间为「且」。
 */

/** 省编码 → 中文名（与接口返回的 applicableArea 编码一致） */
const REGION_NAMES = {
  AH: '安徽', BJ: '北京', CQ: '重庆', FJ: '福建', GD: '广东', GS: '甘肃',
  GX: '广西', GZ: '贵州', HA: '河南', HB: '湖北', HE: '河北', HI: '海南',
  HL: '黑龙江', HN: '湖南', JL: '吉林', JS: '江苏', JX: '江西', LN: '辽宁',
  NM: '内蒙古', NX: '宁夏', QH: '青海', SC: '四川', SD: '山东', SH: '上海',
  SN: '陕西', SX: '山西', TJ: '天津', XJ: '新疆', XZ: '西藏', YN: '云南',
  ZJ: '浙江',
  '000': '全国',
};

/**
 * 地市码 → 中文名（仅收录已核实的江苏 13 地市；其余地市码原样标注为「地市码」）。
 * 编码规则：区号去掉前缀 0 再补 0，如南京 025 → 0250，苏州 0512 → 5120。
 */
const CITY_NAMES = {
  '0250': '南京', '5100': '无锡', '5110': '镇江', '5120': '苏州', '5130': '南通',
  '5140': '扬州', '5150': '盐城', '5160': '徐州', '5170': '淮安', '5180': '连云港',
  '5190': '常州', '5230': '泰州', '5270': '宿迁',
};

/** 省名全称 / 简称 / 自治区名 → 编码 */
const NAME_TO_CODE = (() => {
  const m = {};
  for (const [code, name] of Object.entries(REGION_NAMES)) {
    m[name] = code;
    if (code === '000') continue;
    m[`${name}市`] = code;
    m[`${name}省`] = code;
  }
  Object.assign(m, {
    广西壮族自治区: 'GX', 内蒙古自治区: 'NM', 宁夏回族自治区: 'NX',
    新疆维吾尔自治区: 'XJ', 西藏自治区: 'XZ',
  });
  return m;
})();

/** 把 "BJ, SH,GD" 解析成去重、大写的编码数组（保留 "!GS" 的 ! 前缀） */
function regionCodes(region) {
  const seen = new Set();
  for (const part of String(region || '').split(/[,，、\s]+/)) {
    const c = part.trim().toUpperCase();
    if (c) seen.add(c);
  }
  return [...seen];
}

function regionName(code) {
  const c = String(code || '').toUpperCase();
  return REGION_NAMES[c] || CITY_NAMES[c] || c;
}

/** 用于界面展示："北京 (BJ)"、"常州 (5190)"；未知编码原样返回 */
function regionLabel(code) {
  const c = String(code || '').toUpperCase();
  const name = REGION_NAMES[c] || CITY_NAMES[c];
  if (name) return `${name} (${c})`;
  return /^\d+$/.test(c) ? `地市码 (${c})` : c;
}

/**
 * 把用户输入的地区归一成编码。
 * 支持 "北京" / "北京市" / "BJ" / "bj" / "广西壮族自治区" / "全国" / 地市码 "5190" / 地市名 "常州"；
 * 认不出返回 null。
 */
function resolveRegion(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (Object.hasOwn(REGION_NAMES, up) || Object.hasOwn(CITY_NAMES, up)) return up;
  if (NAME_TO_CODE[s]) return NAME_TO_CODE[s];
  for (const [code, name] of Object.entries(CITY_NAMES)) {
    if (s === name || s === `${name}市`) return code;
  }
  return null;
}

/** 本省资费的归属省名（"江苏资费" → "江苏"）；全网资费或空返回 null */
function localProvinceOf(item) {
  const tab = String((item && item.rangeTab) || '');
  if (!tab || tab === '全网资费' || !tab.endsWith('资费')) return null;
  return tab.slice(0, -2);
}

/** 一条业务是否适用于某个地区（地区输入可为省名/省编码/地市名/地市码） */
function matchesRegion(item, region) {
  const input = String(region || '').trim();
  if (!input) return true;
  const code = resolveRegion(input) || input.toUpperCase();
  const tokens = regionCodes(item && item.region);
  const negatives = tokens.filter((t) => t.startsWith('!')).map((t) => t.slice(1));
  const positives = tokens.filter((t) => !t.startsWith('!'));

  // 明确排除所选地区（如 "!GS" 不含甘肃）
  if (negatives.includes(code)) return false;

  // 地市码查询（纯数字，000 除外）：只按编码精确匹配
  if (/^\d+$/.test(code) && code !== '000') return positives.includes(code);

  // 未标注适用地区的业务：本省资费按所属省归属，全网资费视为不限制
  if (tokens.length === 0) {
    const local = localProvinceOf(item);
    if (local) return code !== '000' && Boolean(REGION_NAMES[code]) && local === REGION_NAMES[code];
    return true;
  }

  // 排除式（如 "!GS"）：除所列省外都适用；它不属于「全国通用」
  if (positives.length === 0) return code !== '000';

  if (positives.includes(code)) return true;

  // 全国通用（000）单独归「全国」选项，不并入各省
  if (positives.includes('000')) return code === '000';

  // 仅含地市码的本省资费：归属其所在省
  if (positives.every((t) => /^\d+$/.test(t))) {
    const local = localProvinceOf(item);
    return Boolean(local) && code !== '000' && local === REGION_NAMES[code];
  }

  return false;
}

/** 一条业务的可搜索文本（全部字段小写拼接；地区编码同时带上中文名，方便搜"北京"） */
function searchText(item) {
  if (!item) return '';
  const parts = [
    item.name, item.code, item.price, item.scope, item.region, item.city,
    ...regionCodes(item.region).map((c) => regionName(c.replace(/^!/, ''))),
    item.channel, item.category, item.rangeTab, item.tariffType,
    item.onlineRaw, item.offlineRaw,
    item.liability, item.overage, item.extraService, item.extraNote,
    item.validPeriod, item.duration, item.unsubscribe, item.otherFees, item.rights, item.bandwidth,
  ];
  for (const r of item.resources || []) parts.push(r && r.label, r && r.value);
  // 兜底：条目上任何字符串字段都纳入搜索，避免以后新增字段被漏掉
  for (const v of Object.values(item)) if (typeof v === 'string') parts.push(v);
  return parts.filter((x) => x !== null && x !== undefined && x !== '').join(' ').toLowerCase();
}

/** 关键字按空白拆词（多词为「且」关系） */
function keywordTerms(keyword) {
  return String(keyword || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function matchesKeyword(item, keyword) {
  const terms = keywordTerms(keyword);
  if (!terms.length) return true;
  const hay = searchText(item);
  return terms.every((t) => hay.includes(t));
}

/**
 * 本地筛选。
 * @param {Array} items
 * @param {object} opts
 *   region  地区（编码或中文名），可传数组（数组内为「或」）
 *   keyword 关键字（空白分词，词间「且」），可传数组（数组内每个都须命中）
 * @returns {Array} 保持原有顺序
 */
function filterItems(items, opts = {}) {
  const regions = (Array.isArray(opts.region) ? opts.region : [opts.region]).filter(Boolean);
  const keywords = (Array.isArray(opts.keyword) ? opts.keyword : [opts.keyword]).filter(Boolean);
  return (items || []).filter((it) =>
    (regions.length === 0 || regions.some((r) => matchesRegion(it, r)))
    && (keywords.length === 0 || keywords.every((k) => matchesKeyword(it, k))));
}

module.exports = {
  REGION_NAMES,
  CITY_NAMES,
  regionCodes,
  regionName,
  regionLabel,
  resolveRegion,
  localProvinceOf,
  matchesRegion,
  searchText,
  keywordTerms,
  matchesKeyword,
  filterItems,
};
