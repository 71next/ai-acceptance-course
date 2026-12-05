// ============================================================
// 即時問答：學員提問的共用送出流程（ask.html 與簡報提問彈窗共用）
// 資料存 Firestore 頂層 qa 集合，欄位固定為 q、name、uid、ts（見 firestore.rules）
// ============================================================
import { fb, CLOUD, LS, getIdentity } from './app.js';

export const QA_MAX = 200;
export const QA_NAME_MAX = 20;
export const QA_COOLDOWN_MS = 10000;
const NAME_KEY = 'aiw:qa-name';
const LAST_KEY = 'aiw:qa-last';
const SEND_TIMEOUT_MS = 12000;

/** 上次填的暱稱；沒有就用作答時的姓名 */
export const savedName = () => LS.get(NAME_KEY, '') || getIdentity()?.name || '';

/** 距離下一次可送出還有幾毫秒（同一台裝置的所有頁面共用間隔） */
export const cooldownLeft = () => Math.max(0, QA_COOLDOWN_MS - (Date.now() - (Number(LS.get(LAST_KEY, 0)) || 0)));

/** 取得登入者 uid，沒有登入就用匿名登入 */
export async function qaUid() {
  const f = await fb();
  await f.auth.authStateReady();
  return (f.auth.currentUser || (await f.au.signInAnonymously(f.auth)).user).uid;
}

/** 送出一則提問；失敗時丟出可直接顯示給學員的錯誤訊息 */
export async function submitQuestion({ q, name }) {
  const text = String(q || '').trim();
  const nick = String(name || '').trim().slice(0, QA_NAME_MAX);
  if (!CLOUD) throw new Error('尚未設定 Firebase，無法提問。');
  if (!text) throw new Error('請先輸入問題。');
  if (text.length > QA_MAX) throw new Error(`問題請在 ${QA_MAX} 字以內。`);
  const wait = cooldownLeft();
  if (wait > 0) throw new Error(`請等 ${Math.ceil(wait / 1000)} 秒再送出下一題。`);
  try {
    const f = await fb();
    const uid = await qaUid();
    // 離線時 addDoc 會一直等到連上線，所以設逾時，讓學員知道沒送出
    const write = f.fs.addDoc(f.fs.collection(f.db, 'qa'), { q: text, name: nick, uid, ts: f.fs.serverTimestamp() });
    await Promise.race([write, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), SEND_TIMEOUT_MS))]);
  } catch (e) {
    console.error(e);
    throw new Error('送出失敗，請確認網路後再試一次。');
  }
  LS.set(LAST_KEY, Date.now());
  LS.set(NAME_KEY, nick);
}
