/**
 * 最小验证：用纯 Node 客户端直接调资费接口。
 * 跑通即证明整套加密与签名复现无误。
 */
const { call } = require('../src/client');

(async () => {
  console.log('=== 1. getTariffListInfo（北京，第1页5条）===');
  try {
    const r = await call('getTariffListInfo', {
      cellNum: '99999999999', province: '100', isPublic: '1',
      linkScn: '1', tariffAttr: '1', type1: '1', type2: '1',
      page: 1, limit: 5,
    });
    console.log(JSON.stringify(r, null, 2).slice(0, 2000));
  } catch (e) {
    console.log('失败:', e.message);
  }

  console.log('\n=== 2. getStandardlist ===');
  try {
    const r = await call('getStandardlist', { province: '100', isPublic: '1' });
    console.log(JSON.stringify(r, null, 2).slice(0, 800));
  } catch (e) {
    console.log('失败:', e.message);
  }
})();
