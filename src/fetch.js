'use strict';
/**
 * 全量抓取：把 API 的分层结构展平成业务条目列表
 * ------------------------------------------------------------------
 * 响应结构（实测）：
 *   beans[]                        资费系列分组
 *     ├── nonModuleList[]          直接档位
 *     └── moduleList[]
 *           └── tariffList[]       模组内档位
 * 两个列表都要收，否则会少掉一部分（北京本省实测少 26 条）。
 *
 * 参数语义（由页面切页签时的报文反推）：
 *   tariffAttr  1=全网资费  2=本省资费
 *   type1       1=个人资费  2=政企资费
 *   type2       1=套餐      2=非套餐
 */

const { call, PROVINCE_CODE } = require('./client');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COMBOS = [
  { tariffAttr: '1', type1: '1', type2: '1', label: '个人资费 · 全网资费 · 套餐' },
  { tariffAttr: '1', type1: '1', type2: '2', label: '个人资费 · 全网资费 · 非套餐' },
  { tariffAttr: '2', type1: '1', type2: '1', label: '个人资费 · 本省资费 · 套餐' },
  { tariffAttr: '2', type1: '1', type2: '2', label: '个人资费 · 本省资费 · 非套餐' },
  { tariffAttr: '1', type1: '2', type2: '1', label: '政企资费 · 全网资费 · 套餐' },
  { tariffAttr: '1', type1: '2', type2: '2', label: '政企资费 · 全网资费 · 非套餐' },
  { tariffAttr: '2', type1: '2', type2: '1', label: '政企资费 · 本省资费 · 套餐' },
  { tariffAttr: '2', type1: '2', type2: '2', label: '政企资费 · 本省资费 · 非套餐' },
];

/** 把 20260209 这种紧凑日期转成 2026-02-09 */
function isoFromCompact(s) {
  const m = String(s || '').match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/** 把一条 API 条目转成统一结构 */
function normalize(raw, meta) {
  const fees = raw.fees != null && raw.fees !== '' ? `${raw.fees}${raw.feesUnit || ''}` : '';
  const resources = [];
  const push = (label, val, unit) => {
    if (val === null || val === undefined || val === '' || val === '-') return;
    resources.push({ label, value: `${val}${unit || ''}` });
  };
  push('国内通话', raw.call, '分钟');
  push('国内通用流量', raw.data, raw.dataUnit || 'GB');
  push('定向流量', raw.orientTraffic, raw.orientTrafficUnit || 'GB');
  push('短信', raw.sms, '条');
  push('国际通话', raw.internationCall, '分钟');
  push('宽带', raw.iptv, '');
  if (raw.benefits) resources.push({ label: '权益', value: String(raw.benefits) });

  return {
    name: raw.name || raw.tariffName || '',
    code: raw.reportNo || raw.seqno || '',
    price: fees,
    scope: raw.applicablePeople || '',
    region: raw.applicableArea || '',
    channel: raw.channel || '',
    onlineRaw: isoFromCompact(raw.onlineDay),
    offlineRaw: isoFromCompact(raw.offineDay),
    liability: raw.breachDuty || '',
    overage: raw.beyondFees || '',
    extraService: raw.otherService || '',
    extraNote: raw.otherNote || '',
    resources,
    category: meta.category,   // 个人资费 / 政企资费
    rangeTab: meta.rangeTab,   // 全网资费 / 本省资费
    tariffType: meta.tariffType,
    // 保留原始字段，避免遗漏站点新增的内容
    _raw: raw,
  };
}

/** 拉一个参数组合的全部数据（分页） */
async function fetchCombo(provinceCode, combo) {
  const all = [];
  let page = 1;
  for (;;) {
    const r = await call('getTariffListInfo', {
      cellNum: '99999999999',
      province: provinceCode,
      isPublic: '1',
      linkScn: '1',
      tariffAttr: combo.tariffAttr,
      type1: combo.type1,
      type2: combo.type2,
      page,
      limit: 500,
    });
    const data = r && r.data;
    if (!data || !Array.isArray(data.beans)) break;

    for (const bean of data.beans) {
      for (const x of bean.nonModuleList || []) all.push(x);
      for (const mod of bean.moduleList || []) {
        for (const x of mod.tariffList || []) all.push(x);
      }
    }

    const p = data.page || {};
    if (!p.pages || page >= p.pages) break;
    page++;
    await sleep(300);
  }
  return all;
}

/**
 * 抓取一个省份的全部业务。
 * @returns {{ province, items, combos: Array }}
 */
async function fetchProvince(provinceName, opts = {}) {
  const code = PROVINCE_CODE[provinceName];
  if (!code) throw new Error(`未知省份「${provinceName}」，可用 --list-provinces 查看`);

  const combos = opts.combos || COMBOS;
  const items = [];
  const report = [];

  for (const combo of combos) {
    const raw = await fetchCombo(code, combo);
    const meta = {
      category: combo.type1 === '2' ? '政企资费' : '个人资费',
      // 页面上本省页签写作「北京资费」「江苏资费」，不带「市/省」后缀
      rangeTab: combo.tariffAttr === '2' ? `${provinceName.replace(/[省市]$/, '')}资费` : '全网资费',
      tariffType: combo.type2 === '2' ? '非套餐' : '套餐',
    };
    for (const r of raw) items.push(normalize(r, meta));
    report.push({ label: combo.label, count: raw.length });
    if (opts.onProgress) opts.onProgress(combo.label, raw.length);
  }

  return { province: provinceName, code, items, combos: report };
}

module.exports = { fetchProvince, fetchCombo, normalize, isoFromCompact, COMBOS };
