'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { EventEmitter } = require('node:events');

function load(file, mocks = {}, extra = {}) {
  const filename = path.join(__dirname, '..', 'src', file);
  const realRequire = createRequire(filename);
  const context = {
    module: { exports: {} }, Buffer, URL, console,
    setTimeout: (fn) => { queueMicrotask(fn); return 0; },
    clearTimeout() {}, __dirname: path.dirname(filename),
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : realRequire(name),
    ...extra,
  };
  let source = fs.readFileSync(filename, 'utf8');
  if (file === 'cli.js') source = source.replace('(async () => {', 'globalThis.mainPromise = (async () => {');
  vm.runInNewContext(source, context, { filename });
  return { exports: context.module.exports, context };
}

test('business errors are failures, not valid empty tariff lists', async () => {
  const { exports: api } = load('fetch.js', { './client': {
    call: async () => ({ code: '500', message: 'gateway unavailable' }),
    PROVINCE_CODE: {}, CELL_NUM: '',
  } });
  await assert.rejects(api.fetchCombo('100', {}), /响应|数据/);
});

test('an explicitly empty beans array remains a successful empty result', async () => {
  const { exports: api } = load('fetch.js', { './client': {
    call: async () => ({ data: { beans: [] } }), PROVINCE_CODE: {}, CELL_NUM: '',
  } });
  assert.equal((await api.fetchCombo('100', {})).length, 0);
});

test('pagination limit cannot silently label a truncated list as complete', async () => {
  const { exports: api } = load('fetch.js', { './client': {
    call: async () => ({ data: { beans: [{ nonModuleList: [{ name: 'plan' }] }], page: { pages: 11 } } }),
    PROVINCE_CODE: {}, CELL_NUM: '',
  } });
  await assert.rejects(api.fetchCombo('100', {}), /分页|上限|完整/);
});

test('fetchByType rejects unknown provinces before any request', async () => {
  let requests = 0;
  const fakeFetch = {
    fetchCombo: async () => { requests++; return []; }, normalize: (v) => v,
    TYPES: [{ name: '套餐', type2: '1' }],
    COMBOS: [{ type2: '1', category: '个人资费', tariffAttr: '1' }],
  };
  const { exports: api } = load('api.js', { './fetch': fakeFetch });
  await assert.rejects(api.fetchByType('不存在省', '套餐'), /省份/);
  assert.equal(requests, 0);
});

test('fetchByType rejects invalid scope/category instead of querying the wrong set', async () => {
  const realFetch = require('../src/fetch');
  const { exports: api } = load('api.js', { './fetch': {
    ...realFetch, fetchCombo: async () => { throw new Error('network forbidden in tests'); },
  } });
  await assert.rejects(api.fetchByType('北京市', '套餐', { scope: 'invalid' }), /scope|范围/);
  await assert.rejects(api.fetchByType('北京市', '套餐', { category: 'invalid' }), /category|分类/);
});

test('documented scope names still select the correct tariff attribute', async () => {
  const realFetch = require('../src/fetch');
  const requested = [];
  const { exports: api } = load('api.js', { './fetch': {
    ...realFetch,
    fetchCombo: async (province, combo) => { requested.push(combo.tariffAttr); return []; },
  } });
  await api.fetchByType('北京市', '套餐', { scope: '本省', category: '个人资费' });
  await api.fetchByType('北京市', '套餐', { scope: '全网', category: '个人资费' });
  assert.deepEqual(requested, ['2', '1']);
});

test('aborted HTTP responses reject rather than leaving the request pending', async () => {
  const fakeHttps = {
    Agent: class {},
    request(options, callback) {
      const req = new EventEmitter();
      req.setTimeout = req.write = () => {};
      req.end = () => queueMicrotask(() => {
        const response = new EventEmitter();
        response.setEncoding = () => {};
        response.statusCode = 200;
        callback(response);
        response.emit('aborted');
      });
      return req;
    },
  };
  const { exports: client } = load('client.js', { https: fakeHttps });
  let timer;
  try {
    await assert.rejects(Promise.race([
      client.call('getTariffListInfo'),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('request stayed pending')), 100); }),
    ]), /中断|aborted/);
  } finally { clearTimeout(timer); }
});

async function runCli(result, argv = ['node', 'cli', '-p', '北京市', '--no-open']) {
  const writes = [];
  const processMock = { argv, stdout: { isTTY: false }, env: {}, platform: 'win32' };
  const { context } = load('cli.js', {
    fs: { mkdirSync() {}, writeFileSync: (...args) => writes.push(args) },
    './api': { fetchProvince: async () => result },
  }, { process: processMock, console: { log() {}, error() {} } });
  await context.mainPromise;
  return { writes, process: processMock };
}

test('incomplete results preserve previous report files and fail the command', async () => {
  const result = await runCli({ items: [], combos: [{ error: 'timeout' }] });
  assert.equal(result.writes.length, 0);
  assert.equal(result.process.exitCode, 1);
});

test('complete results still produce JSON and HTML reports', async () => {
  const result = await runCli({ items: [], combos: [] });
  assert.equal(result.writes.length, 2);
  assert.notEqual(result.process.exitCode, 1);
});
