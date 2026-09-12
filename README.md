# 中国移动资费公示专区 · 纯 API 抓取器

把加密网关逆向掉，**不启动浏览器**，纯 HTTP 调接口。抓取指定省份「资费公示专区」的全部业务，按**上线日期从最新到最晚**倒序排列。

既能当命令行工具跑，也能 `require` 进自己的代码里当库用。

---

## 两个版本怎么选

| | 本仓库（纯 API 版） | [cmcc-tariff](https://github.com/cherry10086/cmcc-tariff)（浏览器版） |
|---|---|---|
| 单省耗时 | **28 秒** | 12 分钟 |
| 依赖 | **零依赖**（Node 18+ 内置能力） | puppeteer-core + 本机 Chrome |
| 北京条数 | 4294 | 4292 |
| 站点改版后 | **直接失效** | 大概率仍可用 |
| 原理 | 逆向加密网关，直接调接口 | 驱动浏览器，让页面自己加解密 |

想要**长期稳定**用浏览器版；想要**快**、且能接受「站点一改就失效」用这个。

> **两版会互相印证。** 同一省份的数字应当逐项吻合；对不上就说明有一边出问题了。这是发现「静默失败」最有效的手段 —— 漏数据时脚本通常不报错，只是数字变少。

---

## 安装

```bash
npm install cmcc-tariff-api     # 当库用
# 或
git clone https://github.com/cherry10086/cmcc-tariff-api.git && cd cmcc-tariff-api
```

**无运行时依赖**，Node 18+ 直接可用（用到内置的 `https` 与 `crypto`）。

---

## 命令行

```bash
node src/cli.js --list-provinces     # 省份与编码
node src/cli.js -p 北京市             # 抓取并自动打开报告
node src/cli.js -p 江苏省 -p 上海市   # 多省
```

安装为全局命令后可直接 `cmcc-tariff -p 北京市`。

```
-p, --province <名>   省份名，可多次
--out <目录>          输出目录（默认 ./data）
--top <n>             终端只打印前 n 条
--no-open             不自动打开 HTML
--no-json / --no-html 不导出对应文件
```

输出：

| 文件 | 说明 |
|---|---|
| `data/<省>-report.html` | 可视化报告，倒序排列，预约业务置底 |
| `data/<省>-data.json` | 结构化全量数据（含各组合条数明细） |

---

## 当库用

```js
const { fetchProvince, fetchByType } = require('cmcc-tariff-api');

// 拿全一个省的 16 个组合，已按上线日期倒序
const { items } = await fetchProvince('北京市');
console.log(items.length);                                    // 4294
console.log(items.filter(i => i.tariffType === '加装包').length); // 1551

// 只要某一类
const packs = await fetchByType('北京市', '加装包', { scope: '全网', category: '个人资费' });
```

### 高层接口

#### `fetchProvince(province, opts?)`

拿全一个省的 16 个组合（个人/政企 × 全网/本省 × 四种资费类型），自动合并去重并按上线日期倒序。

```js
const { province, code, items, combos } = await fetchProvince('北京市', {
  onProgress: (label, count, error) => console.log(label, count, error || ''),
});
// code    省级编码
// items   业务条目数组（已排序）
// combos  各组合的条数明细，含失败记录：{ label, count, error? }
```

**单个组合失败不会中断整体** —— 网络抖动是常态，失败项记在 `combos[].error` 里，据此判断数据是否完整。

#### `fetchByType(province, typeName, opts?)`

只取某一类，比跑全量快得多。

```js
await fetchByType('北京市', '套餐');                                     // 43 条，约 1 秒
await fetchByType('北京市', '加装包', { scope: '全网' });                 // 1551 条，约 7 秒
await fetchByType('上海市', '营销活动', { category: '个人资费' });        // 13 条
```

`typeName` 取：`套餐` / `加装包` / `营销活动` / `港澳台/国际资费`
`opts.scope`：`全网` | `本省`；`opts.category`：`个人资费` | `政企资费`

### 中层接口

#### `fetchCombo(provinceCode, combo)`

最小抓取单元，返回原始条目数组（未做字段归一化）。`combo` 从 `COMBOS` 里取。

```js
const { fetchCombo, COMBOS, PROVINCE_CODE } = require('cmcc-tariff-api');
const combo = COMBOS.find(c => c.type2 === '3');           // 营销活动
const raw = await fetchCombo(PROVINCE_CODE['北京市'], combo);
```

#### `call(api, params)`

直接调任意资费接口，自行拼参数。加解密与签名头自动处理。

```js
const r = await call('getTariffListInfo', {
  cellNum: '99999999999', province: '100', isPublic: '1', linkScn: '1',
  tariffAttr: '1', type1: '1', type2: '1', page: 1, limit: 500,
});
```

### 底层加解密

逆向出来的算法原样暴露，可自行调用：

```js
const { encrypt, decrypt, buildAuth, PROVINCE_CODE } = require('cmcc-tariff-api');

encrypt('{"a":1}');                                  // → 大写十六进制密文
decrypt('6B7D915F...');                              // → 明文
buildAuth('/website/nrapigate/...');                 // → { xToken, xSign, xTime, xNonce, xk }
Object.keys(PROVINCE_CODE);                          // → 31 个省份名
```

### 其他导出

`renderHTML(items, province)` 生成报告 HTML ·
`sortByOnlineDate(items)` 排序 ·
`normalize(raw, meta)` 字段归一化 ·
`COMBOS` / `TYPES` / `CATEGORIES` / `SCOPES` 组合定义 ·
`ORIGIN` / `CELL_NUM` 常量

### 数据条目结构

```js
{
  name: '动感地带芒果卡·流量版-59元档',
  code: '25JT215456',                    // 方案编号
  price: '59元/月',
  scope: '全网用户',
  region: 'BJ,SH,...',
  channel: '线上渠道…',
  onlineRaw: '2026-02-09',               // 上线日期
  offlineRaw: '2029-12-31',
  liability: '', overage: '', extraService: '', extraNote: '',
  resources: [{ label: '国内通用流量', value: '20GB' }, …],
  category: '个人资费',                   // 个人资费 / 政企资费
  rangeTab: '全网资费',                   // 全网资费 / 北京资费
  tariffType: '套餐',                     // 套餐 / 加装包 / 营销活动 / 港澳台·国际资费
  // fetchProvince 追加的排序字段：
  onlineTs: 1770566400000,
  isFuture: false,                        // 预约上线（生效日期在未来）
}
```

---

## 逆向结果

站点是加密网关后的 Vue SPA：请求体/响应体为 AES 密文，请求头带 `x-token` / `x-sign` / `x-time` / `x-nonce` 四件套。以下是完整还原，均经真实报文逐字节验证。

### 密钥

源码里不是字面量，而是拼接出来的（直接搜是搜不到的）：

```js
key = "" + "1234" + "1234" + "12" + reverse("FEDCBA")   // → "1234123412ABCDEF"
iv  = "" + reverse("FEDCBA") + "1234" + "1234" + "12"   // → "ABCDEF1234123412"
```

### 加解密

AES-128-CBC + Pkcs7，密文以**大写十六进制**传输。

- 请求体：`encrypt(JSON)` → hex 大写
- 响应体：`{"body":"<hex>"}` → 解密 → JSON

> 之所以是 hex：前端用 `CryptoJS.AES.encrypt(...).ciphertext.toString()`，该方法默认输出 hex。

### 请求头四件套

```js
xk      = UUID()                              // 每次请求新生成
x-time  = Date.now()
x-nonce = 8位数字随机
x-token = AES(xk + "_" + urlPath + "_" + x-time + "_" + x-nonce) → hex 大写
x-sign  = MD5(x-token + "_" + x-time + "_" + x-nonce + "_" + (JSESSIONID || "null"))
```

两个坑：

- `urlPath` 从 `/website` 起算，不含域名
- **JSESSIONID 缺失时拼接的是字符串 `"null"`**，不是空串 —— 照搬源站行为才能对上签名

### TLS：站点要求不安全重协商

部分服务器要求**老式的 TLS 重协商**（`unsafe legacy renegotiation`），现代 OpenSSL 默认拒绝，表现为 `ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED` / `fetch failed`。curl 能通是因为它放宽了这项。

**症状是「时好时坏」** —— 连到哪台服务器全看运气。本库改用 `https` 模块并开启 `SSL_OP_LEGACY_SERVER_CONNECT`（`undici` 不暴露这个 OpenSSL 选项，因此弃用了 `fetch`）。

### 接口参数

```json
{ "cellNum": "99999999999", "province": "<省编码>", "isPublic": "1", "linkScn": "1",
  "tariffAttr": "1", "type1": "1", "type2": "1", "page": 1, "limit": 500 }
```

| 参数 | 含义 |
|---|---|
| `province` | 省级编码 |
| `tariffAttr` | **1=全网资费，2=本省资费** |
| `type1` | 1=个人资费，2=政企资费 |
| `type2` | **1=套餐，2=加装包，3=营销活动，4=港澳台/国际资费**（5 及以后为空） |
| `page` / `limit` | 分页；`limit` 可开到 500，一次拿全 |

响应是三层结构，**两个列表都要收**，只收一个会少数据（北京本省实测少 26 条）：

```
data.beans[]
  ├── nonModuleList[]        直接档位
  └── moduleList[]
        └── tariffList[]     模组内档位
data.page { total, pageNumber, pages, pageSize }
```

### 实测数据

北京 2026-09-12 全量：

| 分类 | 归属 | 套餐 | 加装包 | 营销活动 | 港澳台/国际 |
|---|---|---|---|---|---|
| 个人资费 | 全网资费 | 43 | 1551 | 13 | 1318 |
| 个人资费 | 北京资费 | 771 | 418 | 142 | 36 |
| 政企资费 | 全网资费 | 0 | 2 | 0 | 0 |
| 政企资费 | 北京资费 | 0 | 0 | 0 | 0 |
| | | | | **合计** | **4294** |

与浏览器版逐项吻合（浏览器版 4292 条）。

---

## 项目结构

```
src/
├── api.js      库入口（require 这个）
├── cli.js      命令行
├── crypto.js   密钥、AES、x-token / x-sign 生成
├── client.js   HTTP 客户端（TLS 配置、重试、响应解密、省份编码表）
├── fetch.js    参数组合遍历 + 三层结构展平
└── render.js   HTML 报告
research/       逆向过程存档
```

`research/` 保留完整的逆向路径，**包括走错的路**：

| 脚本 | 作用 |
|---|---|
| `find-scripts.js` | 列出页面加载的全部脚本 |
| `fetch-scripts.js` | 下载脚本并扫描加密特征 |
| `analyze.js` | 定位关键词并打印上下文 |
| `capture-live.js` | 抓实时请求做对照 |
| `call-encryptor.js` | 劫持 webpack 模块加载、自实现 require，**直接调用页面的加密函数**取确凿对照 |
| `selfdecrypt.js` | 用页面自己的解密函数解它自己发的密文 |
| `capture-tab.js` | 抓切页签报文，反推参数语义 |
| `hook-aes.js` | （失败的尝试）hook 全局 CryptoJS —— 模块是私有的，hook 不到 |

**决定性的一步是 `call-encryptor.js`**：与其继续猜测密文编码，不如拿到页面的加密函数直接要答案。有了确凿的输入输出对照，密钥当场验证通过。

---

## 代价与边界

**这套方案与站点的当前实现强绑定**。密钥是拼出来的常量、参数语义靠实测反推、TLS 要放宽、`"null"` 这种细节照搬自源码 —— **站点任何一处改动都会让它失效**，届时需重新走一遍 `research/` 里的流程。

要长期稳定，用浏览器版 [cmcc-tariff](https://github.com/cherry10086/cmcc-tariff)。

## 常见问题

**报 `fetch failed` / `ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED`？**
本库已在 `client.js` 里开启 `SSL_OP_LEGACY_SERVER_CONNECT` 处理。若仍出现，说明站点换了新的 TLS 要求，请提 issue。

**条数和网页上看到的不一样？**
网页默认只显示「套餐」，接口能拿到全部四类。用同一口径对比：网页上切到对应页签和类型再数。

**能一次抓 31 个省吗？**
技术上可以，但**别这么干** —— 会把自己 IP 拖下水。库本身不做限制，请自行控制节奏。

**响应解密失败？**
说明密钥或算法变了（站点改版）。这不是网络问题，重试无用。

## 免责

仅用于个人查询公开公示信息。请控制请求频率，别把站点当压测目标。
