'use strict';
/**
 * 资费接口客户端 —— 纯 HTTP，不依赖浏览器
 * ------------------------------------------------------------------
 * 请求体与响应体都是 AES 密文，请求头带 x-token / x-sign / x-time / x-nonce 四件套。
 * 全部由 src/crypto.js 本地计算，无需页面、无需渲染、毫秒级往返。
 */

const { encrypt, decrypt, buildAuth } = require('./crypto');

const ORIGIN = 'https://h.app.coc.10086.cn';
const PAGE_REFERER = `${ORIGIN}/cmcc-app/pc-pages/tariffZonePers.html`;

// 未登录态的固定占位值，照抄页面行为
const CELL_NUM = '99999999999';

/** 省份名 → 省级编码。从页面 tariffZonePers.js 的省份列表定义中提取，共 31 项。 */
const PROVINCE_CODE = {
  北京市: '100', 广东省: '200', 上海市: '210', 天津市: '220',
  重庆市: '230', 辽宁省: '240', 江苏省: '250', 湖北省: '270',
  四川省: '280', 陕西省: '290', 河北省: '311', 山西省: '351',
  河南省: '371', 吉林省: '431', 黑龙江省: '451', 内蒙古: '471',
  山东省: '531', 安徽省: '551', 浙江省: '571', 福建省: '591',
  湖南省: '731', 广西: '771', 江西省: '791', 贵州省: '851',
  云南省: '871', 西藏: '891', 海南省: '898', 甘肃省: '931',
  宁夏: '951', 青海省: '971', 新疆: '991',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 调用一个资费接口。
 * @param {string} api    接口名，如 'getTariffListInfo'
 * @param {object} params 业务参数（会被塞进 reqBody）
 * @param {object} opts   { sessionId, retries }
 */
async function call(api, params = {}, opts = {}) {
  const urlPath = `/website/nrapigate/nrtariff/new/Tariff/${api}`;
  const url = ORIGIN + urlPath;
  const retries = opts.retries ?? 2;

  for (let attempt = 0; ; attempt++) {
    const auth = buildAuth(urlPath, opts.sessionId);
    const body = encrypt(JSON.stringify({ ...params, xk: auth.xk }));

    let resp;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=UTF-8',
          accept: 'application/json, text/plain, */*',
          origin: ORIGIN,
          referer: PAGE_REFERER,
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
          'x-app-version': '1.0.1',
          'x-apptoken': 'JSESSIONID=;UID=;ticketID=;Comment=SessionServer-unity',
          'x-group-env': '',
          pagetype: '',
          'x-token': auth.xToken,
          'x-sign': auth.xSign,
          'x-time': auth.xTime,
          'x-nonce': auth.xNonce,
          trace: `${auth.xk}_${urlPath}_${auth.xTime}_${auth.xNonce}`,
        },
        body,
      });
    } catch (e) {
      if (attempt < retries) { await sleep(800 * (attempt + 1)); continue; }
      throw new Error(`请求 ${api} 失败: ${e.message}`);
    }

    const text = await resp.text();
    if (!resp.ok) {
      if (attempt < retries && resp.status >= 500) { await sleep(800 * (attempt + 1)); continue; }
      throw new Error(`${api} HTTP ${resp.status}: ${text.slice(0, 200)}`);
    }

    // 响应体是 {"body":"<hex密文>"}；个别接口直接返回明文
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      return text;
    }
    if (payload && typeof payload.body === 'string') {
      try {
        return JSON.parse(decrypt(payload.body));
      } catch (e) {
        if (attempt < retries) { await sleep(800 * (attempt + 1)); continue; }
        throw new Error(`${api} 响应解密失败: ${e.message}`);
      }
    }
    return payload;
  }
}

/** 省份编码 → 名称（用于反向展示） */
const CODE_PROVINCE = Object.fromEntries(Object.entries(PROVINCE_CODE).map(([k, v]) => [v, k]));

module.exports = { call, PROVINCE_CODE, CODE_PROVINCE, ORIGIN, CELL_NUM };
