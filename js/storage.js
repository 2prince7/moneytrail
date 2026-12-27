// What is kept on the phone: a copy of the last loaded data, for when there is
// no signal, and the last account used.
const KEYS = { cache: 'moneytrail-cache', account: 'moneytrail-account' };

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage full or not available: the app works anyway */ }
}

export const readCache = () => read(KEYS.cache);
export const writeCache = data => write(KEYS.cache, data);
export const readLastAccount = () => read(KEYS.account);
export const writeLastAccount = id => write(KEYS.account, id);
