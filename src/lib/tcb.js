// src/lib/tcb.js
import cloudbase from '@cloudbase/js-sdk';

const envId = process.env.REACT_APP_TCB_ENV_ID;

// 初始化TCB应用（容错：envId 缺失时不阻断渲染）
let app = null;
let db = null;
let auth = null;

if (!envId) {
  console.warn('[TCB] REACT_APP_TCB_ENV_ID 未配置，云端写入将被跳过。');
} else {
  try {
    app = cloudbase.init({ env: envId });
    db = app.database();
    auth = app.auth();
  } catch (e) {
    console.error('[TCB] 初始化失败：', e);
  }
}

// 如需匿名登录，可调用此函数（与Firebase逻辑兼容）
const loginAnonymously = async () => {
  if (!auth) return;
  if (!auth.hasLoginState()) {
    await auth.signInAnonymously();
  }
};

// 导出所需的方法和对象
export { db, auth, loginAnonymously };