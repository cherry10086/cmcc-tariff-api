# 中国移动资费公示专区 · 纯 API 抓取器

直接把加密网关逆向掉，**不启动浏览器**，纯 HTTP 调接口。

抓取指定省份「资费公示专区」的全部业务，按**上线日期从最新到最晚**倒序排列。

| | 本版本（纯 API） | 浏览器版（cmcc-tariff） |
|---|---|---|
| 单省耗时 | **约 30 秒** | 4–8 分钟 |
| 依赖 | **无**（Node 内置能力） | puppeteer-core + 本机 Chrome |
| 北京条数 | **2785 条** | 816 条 |
| 站点改版后 | **直接失效** | 大概率仍可用 |

条数差距不是谁抓漏了——**页面默认只看「套餐」类**，接口能把「非套餐」那部分也要出来。如果你的目标只是复现页面所见，用浏览器版；想要全量，用这个。

---

## 快速开始

```bash
node src/index.js --list-provinces     # 省份与编码
node src/index.js -p 北京市             # 抓取并自动打开报告
node src/index.js -p 江苏省 -p 上海市   # 多省
```

**无依赖，不用 npm install**（Node 18+ 自带 `fetch` 与 `crypto`）。

输出：
- `data/<省>-report.html` — 可视化报告，倒序排列，预约业务置底
- `data/<省>-data.json` — 结构化全量数据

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
- **JSESSIONID 缺失时拼接的是字符串 `"null"`**，不是空串——照搬源站行为才能对上签名

### 接口参数

```json
{ "cellNum": "99999999999", "province": "<省编码>", "isPublic": "1", "linkScn": "1",
  "tariffAttr": "1", "type1": "1", "type2": "1", "page": 1, "limit": 500 }
```

| 参数 | 含义 |
|---|---|
| `province` | 省级编码（见 `--list-provinces`） |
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

---

## 项目结构

```
src/
├── crypto.js   密钥、AES、x-token / x-sign 生成
├── client.js   HTTP 客户端（重试、响应解密、省份编码表）
├── fetch.js    参数组合遍历 + 三层结构展平
├── render.js   HTML 报告
└── index.js    命令行入口
research/       逆向过程存档（抓包、hook、逐层定位的脚本）
```

`research/` 里保留了完整的逆向路径，包括走错的路：

| 脚本 | 作用 |
|---|---|
| `find-scripts.js` | 列出页面加载的全部脚本 |
| `fetch-scripts.js` | 下载脚本并扫描加密特征 |
| `analyze.js` | 定位关键词并打印上下文 |
| `capture-live.js` | 抓实时请求做对照 |
| `call-encryptor.js` | 劫持 webpack 模块加载、自实现 require，**直接调用页面的加密函数**取确凿对照 |
| `selfdecrypt.js` | 用页面自己的解密函数解它自己发的密文 |
| `capture-tab.js` | 抓切页签报文，反推参数语义 |

---

## 代价

**这套方案与站点的当前实现强绑定**。密钥是拼出来的常量、参数语义靠实测反推、`"null"` 这种细节照搬自源码——**站点任何一处改动都会让它失效**，届时需要重新走一遍 `research/` 里的流程。

要长期稳定，用浏览器版 [cmcc-tariff](https://github.com/cherry10086/cmcc-tariff)。

---

## 免责

仅用于个人查询公开公示信息。请控制请求频率，别把站点当压测目标。
