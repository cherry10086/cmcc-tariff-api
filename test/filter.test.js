'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const {
  filterItems, resolveRegion, regionCodes, matchesRegion, matchesKeyword, searchText, regionLabel,
} = require('../src/regions');
const { renderHTML } = require('../src/render');

const BJ = {
  name: '动感地带芒果卡-59元档', code: '25JT215456', price: '59元/月',
  scope: '全网用户', region: 'BJ', channel: '线上', onlineRaw: '2026-02-09', offlineRaw: '2029-12-31',
  resources: [{ label: '国内通用流量', value: '20GB' }],
  category: '个人资费', rangeTab: '北京资费', tariffType: '套餐', isFuture: false,
};
const NATION = {
  name: '中国移动直播神器专属卡199元档', code: '25JT000001', price: '199元/月',
  scope: '全网用户', region: '000', channel: '线下', onlineRaw: '2026-01-01', offlineRaw: '',
  resources: [{ label: '国内通用流量', value: '100GB' }],
  category: '个人资费', rangeTab: '全网资费', tariffType: '套餐', isFuture: false,
};
const MULTI = {
  name: '5G畅享升级包', code: '25GD888', price: '30元/月',
  scope: '全网用户', region: 'GD,BJ,SH', channel: '短信', onlineRaw: '2025-11-11', offlineRaw: '',
  resources: [{ label: '定向流量', value: '30GB' }],
  overage: '超出后3元/GB', category: '个人资费', rangeTab: '全网资费', tariffType: '加装包', isFuture: false,
};
const ITEMS = [BJ, NATION, MULTI];

test('region codes are upper-cased, trimmed and de-duplicated', () => {
  assert.deepEqual(regionCodes(' bj, SH ,BJ，gd '), ['BJ', 'SH', 'GD']);
  assert.deepEqual(regionCodes(''), []);
  assert.deepEqual(regionCodes(null), []);
});

test('region input accepts province names, full names, codes, autonomous regions and 全国', () => {
  assert.equal(resolveRegion('北京'), 'BJ');
  assert.equal(resolveRegion('北京市'), 'BJ');
  assert.equal(resolveRegion('bj'), 'BJ');
  assert.equal(resolveRegion('广西壮族自治区'), 'GX');
  assert.equal(resolveRegion('内蒙古'), 'NM');
  assert.equal(resolveRegion('全国'), '000');
  assert.equal(resolveRegion('000'), '000');
  assert.equal(resolveRegion('火星'), null);
  assert.equal(resolveRegion(''), null);
});

test('matchesRegion checks membership in the comma-separated area codes', () => {
  assert.equal(matchesRegion(BJ, '北京'), true);
  assert.equal(matchesRegion(BJ, 'BJ'), true);
  assert.equal(matchesRegion(MULTI, 'GD'), true);
  assert.equal(matchesRegion(MULTI, '上海'), true);
  assert.equal(matchesRegion(MULTI, 'JS'), false);
  assert.equal(matchesRegion(BJ, 'JS'), false);
  assert.equal(matchesRegion(BJ, ''), true);
});

test('filterItems filters by region and treats nationwide 000 as its own region', () => {
  assert.deepEqual(filterItems(ITEMS, { region: '北京' }).map((i) => i.code), ['25JT215456', '25GD888']);
  assert.deepEqual(filterItems(ITEMS, { region: 'GD' }).map((i) => i.code), ['25GD888']);
  assert.deepEqual(filterItems(ITEMS, { region: '全国' }).map((i) => i.code), ['25JT000001']);
  assert.deepEqual(filterItems(ITEMS, { region: ['GD', '000'] }).map((i) => i.code), ['25JT000001', '25GD888']);
  assert.equal(filterItems(ITEMS, { region: '火星' }).length, 0);
});

test('keyword search covers all fields, is case-insensitive and supports multi-term AND', () => {
  assert.equal(matchesKeyword(BJ, '芒果卡'), true);
  assert.equal(matchesKeyword(BJ, '25jt215456'), true);
  assert.equal(matchesKeyword(BJ, '59元'), true);
  assert.equal(matchesKeyword(BJ, '20gb'), true);
  assert.equal(matchesKeyword(BJ, '北京'), true);          // 地区编码同时索引中文名
  assert.equal(matchesKeyword(MULTI, '5g'), true);
  assert.equal(matchesKeyword(MULTI, '超出后3元'), true);   // 超出资费说明
  assert.equal(matchesKeyword(BJ, '流量 20GB'), true);      // 多词都命中
  assert.equal(matchesKeyword(BJ, '流量 100GB'), false);    // 任一词未命中即排除
  assert.equal(matchesKeyword(BJ, ''), true);
  assert.equal(searchText(BJ).includes('国内通用流量'), true);
});

test('region and keyword filters combine with AND semantics', () => {
  const hits = filterItems(ITEMS, { region: '北京', keyword: '流量 30' });
  assert.deepEqual(hits.map((i) => i.code), ['25GD888']);
  assert.deepEqual(filterItems(ITEMS, { region: 'GD', keyword: ['5g', '升级包'] }).map((i) => i.code), ['25GD888']);
  assert.equal(filterItems(ITEMS, { region: 'GD', keyword: ['5g', '芒果'] }).length, 0);
  assert.equal(filterItems(ITEMS, {}).length, ITEMS.length);
});

test('nationwide 000 is listed under 全国 only, not merged into province results', () => {
  assert.equal(matchesRegion(NATION, '北京'), false);
  assert.equal(matchesRegion(NATION, '江苏'), false);
  assert.equal(matchesRegion(NATION, '000'), true);
  assert.equal(matchesRegion(NATION, '全国'), true);
});

test('exclusion areas like !GS apply to every province except the excluded ones', () => {
  const neg = { ...BJ, region: '!GS' };
  const neg2 = { ...BJ, region: '!AH,!HI' };
  assert.equal(matchesRegion(neg, '江苏'), true);
  assert.equal(matchesRegion(neg, '甘肃'), false);
  assert.equal(matchesRegion(neg, '全国'), false);
  assert.equal(matchesRegion(neg, 'BJ'), true);
  assert.equal(matchesRegion(neg2, '安徽'), false);
  assert.equal(matchesRegion(neg2, '海南'), false);
  assert.equal(matchesRegion(neg2, '江苏'), true);
  assert.equal(matchesRegion(neg2, '5190'), false);
});

test('city-code 本省资费 items belong to their province and match their city code exactly', () => {
  const city = { ...BJ, region: '5190', city: '5190', rangeTab: '江苏资费' };
  const cityMulti = { ...BJ, region: '0250,5270', city: '0250,5270', rangeTab: '江苏资费' };
  assert.equal(resolveRegion('常州'), '5190');
  assert.equal(resolveRegion('常州市'), '5190');
  assert.equal(regionLabel('5190'), '常州 (5190)');
  assert.equal(regionLabel('!GS'), '!GS');
  assert.equal(matchesRegion(city, '江苏'), true);
  assert.equal(matchesRegion(city, 'JS'), true);
  assert.equal(matchesRegion(city, '广东'), false);
  assert.equal(matchesRegion(city, '常州'), true);
  assert.equal(matchesRegion(city, '5190'), true);
  assert.equal(matchesRegion(city, '5270'), false);
  assert.equal(matchesRegion(city, '全国'), false);
  assert.equal(matchesRegion(cityMulti, '南京'), true);
  assert.equal(matchesRegion(cityMulti, '宿迁'), true);
  assert.equal(matchesRegion(cityMulti, '无锡'), false);
  assert.equal(matchesRegion(cityMulti, '江苏'), true);
  assert.equal(matchesRegion(city, '浙江'), false);
  // 地市码只归属对应省的本省资费，不归属别的省
  assert.equal(matchesRegion({ ...city, rangeTab: '浙江资费' }, '江苏'), false);
});

test('blank applicable area: 本省资费 falls back to its province, 全网资费 is unrestricted', () => {
  const blankLocal = { ...BJ, region: '', rangeTab: '江苏资费' };
  const blankNat = { ...BJ, region: '', rangeTab: '全网资费' };
  assert.equal(matchesRegion(blankLocal, '江苏'), true);
  assert.equal(matchesRegion(blankLocal, '广东'), false);
  assert.equal(matchesRegion(blankLocal, '全国'), false);
  assert.equal(matchesRegion(blankLocal, '5190'), false);
  assert.equal(matchesRegion(blankNat, '江苏'), true);
  assert.equal(matchesRegion(blankNat, '全国'), true);
});

test('keyword search covers long-text raw fields such as others / otherContent', () => {
  const it = { ...BJ, extraNote: 'WAP20封顶用户、CMWAP免费类客户无法参与', extraService: '含 5G 致享服务' };
  assert.equal(matchesKeyword(it, 'wap'), true);
  assert.equal(matchesKeyword(it, 'cmwap'), true);
  assert.equal(matchesKeyword(it, '5g 致享'), true);
  assert.equal(matchesKeyword({ ...BJ, rights: '移动云盘基础功能' }, '移动云盘'), true);
  assert.equal(matchesKeyword({ ...BJ, extraNote: '国内被叫免费' }, '被叫免费'), true);
});

test('normalize keeps long-text fields, resources and legacy field names', () => {
  const { normalize } = require('../src/fetch');
  const raw = {
    name: '测试套餐', reportNo: 'NO1', fees: '59', feesUnit: '元/月',
    applicablePeople: '全网用户', applicableArea: 'JS', channel: '线上',
    onlineDay: '20260101', offineDay: '20301231',
    call: 600, data: 50, dataUnit: 'GB', orientTraffic: 30, orientTrafficUnit: 'GB',
    sms: 100, internationCall: 50, brandwidth: '1000M（最高可达）', iptv: '2台',
    rights: '移动云盘基础功能',
    responsibility: '违约金', extraFees: '流量3元/GB', otherContent: '其他服务内容文本',
    others: 'WAP20封顶用户无法参与', validPeriod: '有效期3年', duration: '24个月',
    unsubscribe: '中国移动APP', otherFees: '不涉及',
  };
  const it = normalize(raw, { category: '个人资费', rangeTab: '江苏资费', tariffType: '套餐' });
  assert.equal(it.price, '59元/月');
  assert.equal(it.liability, '违约金');
  assert.equal(it.overage, '流量3元/GB');
  assert.equal(it.extraService, '其他服务内容文本');
  assert.equal(it.extraNote, 'WAP20封顶用户无法参与');
  assert.equal(it.validPeriod, '有效期3年');
  assert.equal(it.duration, '24个月');
  assert.equal(it.unsubscribe, '中国移动APP');
  assert.equal(it.otherFees, '不涉及');
  assert.equal(it.bandwidth, '1000M（最高可达）');
  assert.equal(matchesKeyword(it, 'wap'), true);
  assert.equal(matchesKeyword(it, '其他服务内容'), true);
  assert.equal(matchesKeyword(it, '1000m'), true);
  assert.equal(matchesKeyword(it, '移动云盘'), true);
  assert.deepEqual(it.resources.find((r) => r.label === '宽带'), { label: '宽带', value: '1000M（最高可达）' });
  assert.deepEqual(it.resources.find((r) => r.label === 'IPTV'), { label: 'IPTV', value: '2台' });
  assert.deepEqual(it.resources.find((r) => r.label === '权益'), { label: '权益', value: '移动云盘基础功能' });
});

test('library entry point exports the filtering helpers', () => {
  const api = require('../src/api');
  assert.equal(api.filterItems, filterItems);
  assert.equal(typeof api.matchesRegion, 'function');
  assert.equal(typeof api.matchesKeyword, 'function');
  assert.equal(api.resolveRegion('上海市'), 'SH');
  assert.deepEqual(api.filterItems(ITEMS, { region: '北京', keyword: '流量' }).length, 2);
});

test('HTML report has a region dropdown, full-text search data and combined filtering script', () => {
  const html = renderHTML(ITEMS, '北京市', { note: '筛选：地区 北京 (BJ)' });
  assert.match(html, /<select id="region"/);
  assert.match(html, /<option value="">全部地区<\/option>/);
  assert.match(html, /<option value="BJ">北京 \(BJ\) · 2<\/option>/);
  assert.match(html, /<option value="000">全国 \(000\) · 1<\/option>/);
  assert.match(html, /<option value="GD">广东 \(GD\) · 1<\/option>/);
  assert.match(html, /data-regions="BJ,GD,SH"/);
  assert.match(html, /data-search="[^"]*芒果卡/);
  assert.match(html, /id="q"[^>]*type="search"|type="search"[^>]*id="q"/);
  assert.match(html, /sel\.addEventListener\('change', apply\)/);
  assert.match(html, /c\.regions\.indexOf\(/);
  assert.match(html, /terms\.every/);
  assert.match(html, /筛选：地区 北京 \(BJ\)/);
  assert.doesNotMatch(html, /data-name=/);
});

test('HTML omits trivial/absent detail sections instead of rendering undefined', () => {
  const sparse = { name: '稀疏条目', code: 'S1', region: 'JS', rangeTab: '江苏资费', tariffType: '套餐', onlineRaw: '2026-01-01', isFuture: false };
  const html = renderHTML([sparse], '江苏省');
  assert.doesNotMatch(html, /<details>/);
  assert.doesNotMatch(html, />undefined</);
  const full = { ...sparse, validPeriod: '有效期3年', duration: '24个月', unsubscribe: '中国移动APP', otherFees: '不涉及', extraNote: '无' };
  const html2 = renderHTML([full], '江苏省');
  assert.match(html2, /<summary>有效期<\/summary><p>有效期3年<\/p>/);
  assert.match(html2, /<summary>合约期<\/summary><p>24个月<\/p>/);
  assert.match(html2, /<summary>退订方式<\/summary><p>中国移动APP<\/p>/);
  assert.doesNotMatch(html2, /<summary>其他费用<\/summary>/);
  assert.doesNotMatch(html2, /<summary>其他说明<\/summary>/);
});

test('HTML region options and card applicability use the same predicate as the library', () => {
  const jsLocal = { ...BJ, name: '江苏本省地市业务', code: 'A1', region: '5190', rangeTab: '江苏资费' };
  const jsNeg = { ...BJ, name: '除甘肃外业务', code: 'A2', region: '!GS', rangeTab: '全网资费' };
  const jsBlank = { ...BJ, name: '江苏未标注地区', code: 'A3', region: '', rangeTab: '江苏资费' };
  const items = [BJ, NATION, MULTI, jsLocal, jsNeg, jsBlank];
  const html = renderHTML(items, '江苏省');
  // 江苏 = jsLocal(地市码本省资费) + jsNeg(!GS) + jsBlank(本省资费未标注) = 3（不含 BJ / MULTI / NATION）
  assert.match(html, /<option value="JS">江苏 \(JS\) · 3<\/option>/);
  // 全国 = NATION + 未标注地区的全网资费? 本例 jsBlank 属本省资费，不计入
  assert.match(html, /<option value="000">全国 \(000\) · 1<\/option>/);
  // 地市码选项：常州只命中 jsLocal
  assert.match(html, /<option value="5190">常州 \(5190\) · 1<\/option>/);
  // 排除项 !GS 不应生成甘肃选项
  assert.doesNotMatch(html, /<option value="GS">/);
  // 卡片 data-regions 是预计算的可命中地区：jsLocal 含 JS 与 5190，不含 000
  const cardOf = (name) => {
    const i = html.indexOf(`>${name}</h3>`);
    const start = html.lastIndexOf('<article', i);
    return html.slice(start, i);
  };
  assert.match(cardOf('江苏本省地市业务'), /data-regions="[^"]*\bJS\b[^"]*"/);
  assert.match(cardOf('江苏本省地市业务'), /data-regions="[^"]*5190[^"]*"/);
  assert.doesNotMatch(cardOf('江苏本省地市业务'), /data-regions="[^"]*000/);
  assert.match(cardOf('除甘肃外业务'), /data-regions="[^"]*JS[^"]*"/);
  assert.doesNotMatch(cardOf('除甘肃外业务'), /data-regions="[^"]*000/);
  assert.doesNotMatch(cardOf('中国移动直播神器专属卡199元档'), /data-regions="[^"]*JS/);
  assert.doesNotMatch(cardOf('中国移动直播神器专属卡199元档'), /data-regions="[^"]*GD/);
});

function loadCli(mocks, extra = {}) {
  const filename = path.join(__dirname, '..', 'src', 'cli.js');
  const realRequire = createRequire(filename);
  const context = {
    module: { exports: {} }, Buffer, URL,
    setTimeout: (fn) => { queueMicrotask(fn); return 0; },
    clearTimeout() {}, __dirname: path.dirname(filename),
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : realRequire(name),
    ...extra,
  };
  let source = fs.readFileSync(filename, 'utf8');
  source = source.replace('(async () => {', 'globalThis.mainPromise = (async () => {');
  vm.runInNewContext(source, context, { filename });
  return context;
}

async function runCli(result, argv) {
  const writes = [];
  const processMock = { argv, stdout: { isTTY: false }, env: {}, platform: 'win32' };
  const context = loadCli({
    fs: { mkdirSync() {}, writeFileSync: (...args) => writes.push(args) },
    './api': { fetchProvince: async () => result },
  }, { process: processMock, console: { log() {}, error() {} } });
  await context.mainPromise;
  return { writes, process: processMock };
}

test('CLI --region and --keyword filter JSON, HTML and console output', async () => {
  const result = await runCli(
    { code: '100', items: ITEMS, combos: [] },
    ['node', 'cli', '-p', '北京市', '--no-open', '-r', '北京', '-k', '流量'],
  );
  assert.notEqual(result.process.exitCode, 1);
  assert.equal(result.writes.length, 2);
  const json = JSON.parse(result.writes[0][1]);
  assert.equal(json.total, 3);
  assert.equal(json.matched, 2);
  assert.deepEqual(json.filters, { regions: ['北京'], keywords: ['流量'] });
  assert.deepEqual(json.items.map((i) => i.code), ['25JT215456', '25GD888']);
  const html = result.writes[1][1];
  assert.match(html, /已筛选|筛选：地区 北京 \(BJ\)/);
  assert.match(html, /25GD888/);
  assert.doesNotMatch(html, /25JT000001/);
});

test('CLI output without filters stays compatible (full JSON, no filters key)', async () => {
  const result = await runCli(
    { code: '100', items: ITEMS, combos: [] },
    ['node', 'cli', '-p', '北京市', '--no-open'],
  );
  const json = JSON.parse(result.writes[0][1]);
  assert.equal(json.total, 3);
  assert.equal(json.matched, undefined);
  assert.equal(json.filters, undefined);
  assert.equal(json.items.length, 3);
});

test('CLI rejects unknown region names before fetching', async () => {
  let fetched = 0;
  const writes = [];
  const processMock = { argv: ['node', 'cli', '-p', '北京市', '--no-open', '-r', '火星'], stdout: { isTTY: false }, env: {}, platform: 'win32' };
  const context = loadCli({
    fs: { mkdirSync() {}, writeFileSync: (...args) => writes.push(args) },
    './api': { fetchProvince: async () => { fetched++; return { code: '100', items: [], combos: [] }; } },
  }, { process: processMock, console: { log() {}, error() {} } });
  await context.mainPromise;
  assert.equal(fetched, 0);
  assert.equal(writes.length, 0);
  assert.equal(processMock.exitCode, 1);
});
