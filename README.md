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
node src/cli.js -p 北京市 -r 北京 -k 流量   # 只要适用北京且含"流量"的业务
```

安装为全局命令后可直接 `cmcc-tariff -p 北京市`。

```
-p, --province <名>   省份名，可多次
-r, --region <地区>   按适用地区筛选：省名（北京/北京市）或省编码（BJ；000=全国），
                      可多次，任一命中即可
-k, --keyword <词>    关键字搜索：匹配全部字段（名称/编号/资费/适用范围/适用地区/
                      销售渠道/资源/说明等），空白分词、词间为"且"（如 -k "流量 30"）；
                      可多次，所有关键字都须命中
--out <目录>          输出目录（默认 ./data）
--top <n>             终端只打印前 n 条
--no-open             不自动打开 HTML
--no-json / --no-html 不导出对应文件
```

> 接口**不支持**按地区或关键字查询，`-r` / `-k` 是抓完全量数据后**本地筛选**，
> 请求量不变。JSON 里 `total` 为全量条数，筛选时额外带 `matched` 与 `filters`，
> `items` 为筛选结果；未筛选时输出与旧版完全一致。

输出：

| 文件 | 说明 |
|---|---|
| `data/<省>-report.html` | 可视化报告，倒序排列，预约业务置底；内置地区下拉与关键字搜索框 |
| `data/<省>-data.json` | 结构化数据（含各组合条数明细） |

---

## 筛选地区与关键字

**在 HTML 报告里**（不需要重新抓取，纯前端即时筛选）：

- **地区下拉**：候选及其计数由数据的「适用地区」字段生成，如 `江苏 (JS) · 2257`、`全国 (000) · 2396`、
  `常州 (5190) · 51`。卡片的可命中地区在渲染时用与库相同的 `matchesRegion` 预计算，前端只做集合判断，
  因此报告、CLI、库三处结果完全一致。
- **关键字框**：搜索范围覆盖**全部字段**：名称、方案编号、资费、适用范围、适用地区（编码和中文名都能搜）、
  销售渠道、各类资源、超出资费、其他服务内容、其他说明、有效期、合约期、退订方式、其他费用、权益等长文本；
  不区分大小写，空格分词、词间为「且」。
- 两个条件**联动生效**；每个分组的计数会变成 `命中 / 总数`，无命中时给出空状态提示，「重置」一键清空。

**在命令行里**：见上面的 `-r` / `-k`，同样作用于终端表格、HTML 与 JSON。

### 地区筛选语义

接口返回的 `applicableArea` 实测有三种写法，筛选逻辑全部覆盖：

| 写法 | 例子 | 含义 | 筛选归属 |
|---|---|---|---|
| 省编码，逗号分隔 | `BJ,SH,GD`、`JS`、`000` | 适用省列表；`000` = 全国通用 | 列出哪个省就命中哪个省；`000` 单独归「全国 (000)」，不并入各省 |
| 排除式 | `!GS`、`!AH,!HI` | 除所列省外均适用 | 未被排除的省都命中；不归「全国」 |
| 地市码（本省资费专用） | `0250,5270`、`5190` | 江苏 13 地市（南京 0250、无锡 5100、镇江 5110、苏州 5120、南通 5130、扬州 5140、盐城 5150、徐州 5160、淮安 5170、连云港 5180、常州 5190、泰州 5230、宿迁 5270） | 归其所在省（如「江苏 (JS)」），同时可按地市名/地市码精确筛选 |

- 选择**省名/省编码**（`江苏` / `江苏省` / `JS`）：命中该省所有适用业务 —— 含该省编码的、标注本省地市码的
  「本省资费」、排除式未排除该省的、以及未标注地区的全网资费（视为不限制）；**不含**仅标注 `000` 的全国通用业务，
  它们归「全国 (000)」。
- 选择**全国 (`000` / `全国`)**：仅全国通用业务（及未标注地区的全网资费）。
- 选择**地市**（如 `常州` / `5190`）：精确匹配该地市码。
- 以江苏实测（2026-12-23，4649 条）为例：`江苏` 命中 2257 条（其中 151 条为仅标地市码的本省资费、3 条为 `!` 排除式），
  `全国` 命中 2396 条，`常州` 命中 51 条。

**当库用**：

```js
const { fetchProvince, filterItems, matchesRegion, matchesKeyword } = require('cmcc-tariff-api');

const { items } = await fetchProvince('江苏省');

// 适用江苏且含关键字的业务
const hits = filterItems(items, { region: '江苏', keyword: 'WAP' });

// region 可传数组（任一命中）：江苏或全国通用
filterItems(items, { region: ['JS', '000'] });

matchesRegion(items[0], '江苏');   // true / false
matchesKeyword(items[0], 'wap');   // true / false（匹配全部字段，不区分大小写）
```

`region` 接受省名（`江苏`）、全称（`江苏省`）、编码（`JS`，不区分大小写）、
自治区全称（`广西壮族自治区`）、地市名/地市码（`常州` / `5190`）以及 `全国` / `000`，
认不出时 `resolveRegion` 返回 `null`。

> 注意：`normalize` 已对齐接口当前的字段名（`others` / `otherContent` / `extraFees` / `responsibility` /
> `rights` / `brandwidth` / `validPeriod` / `duration` / `unsubscribe` / `otherFees` 等），旧字段名仍作兼容回退。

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

`renderHTML(items, province, opts?)` 生成报告 HTML（`opts.note` 显示在统计行）·
`sortByOnlineDate(items)` 排序 ·
`normalize(raw, meta)` 字段归一化 ·
`filterItems(items, { region, keyword })` 本地筛选 ·
`matchesRegion` / `matchesKeyword` / `searchText` / `resolveRegion` / `regionCodes` / `regionName` / `regionLabel` / `localProvinceOf` / `REGION_NAMES` / `CITY_NAMES` 筛选辅助 ·
`COMBOS` / `TYPES` / `CATEGORIES` / `SCOPES` 组合定义 ·
`ORIGIN` / `CELL_NUM` 常量

### 数据条目结构

```js
{
  name: '动感地带芒果卡·流量版-59元档',
  code: '25JT215456',                    // 方案编号
  price: '59元/月',
  scope: '全网用户',
  region: 'BJ,SH,...',                   // 适用地区：省编码列表 / 000=全国 / !XX=排除 / 地市码
  city: '0250,5270',                     // 本省资费的地市码（可能为空）
  channel: '线上渠道…',
  onlineRaw: '2026-02-09',               // 上线日期
  offlineRaw: '2029-12-31',
  liability: '',                         // 违约责任（responsibility / breachDuty）
  overage: '',                           // 超出资费说明（extraFees / beyondFees）
  extraService: '',                      // 其他服务内容（otherContent / otherService）
  extraNote: '',                         // 其他说明（others / otherNote）
  validPeriod: '', duration: '',         // 有效期 / 合约期
  unsubscribe: '', otherFees: '',        // 退订方式 / 其他费用
  rights: '', bandwidth: '',             // 权益 / 宽带带宽（原始字段 brandwidth）
  resources: [{ label: '国内通用流量', value: '20GB' }, …], // 含 宽带 / IPTV / 权益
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
├── regions.js  地区编码表 + 本地筛选（地区 / 关键字）
└── render.js   HTML 报告（内置地区下拉与关键字搜索）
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
