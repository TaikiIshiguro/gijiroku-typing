/* LocalStorage への設定・記録の保存 */
window.GT = window.GT || {};

GT.storage = (function () {
  const KEY_SETTINGS = 'gijiroku.settings';
  const KEY_HISTORY = 'gijiroku.history';
  const MAX_HISTORY = 100;
  const DEFAULTS = {
    version: 1,
    rate: 1.0,
    volume: 1.0,
    highlight: true,
    voiceOverrides: {}, // { scenarioId: { speakerId: voiceURI } }
    voiceGender: {},    // { voiceURI: 'male' | 'female' }
    voiceDisabled: [],  // [voiceURI]
  };

  function read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadSettings() {
    return Object.assign({}, DEFAULTS, read(KEY_SETTINGS, {}));
  }

  function saveSettings(s) { write(KEY_SETTINGS, s); }

  function loadHistory() {
    const h = read(KEY_HISTORY, []);
    return Array.isArray(h) ? h : [];
  }

  function addRecord(rec) {
    const h = loadHistory();
    h.unshift(Object.assign({ version: 1 }, rec));
    if (h.length > MAX_HISTORY) h.length = MAX_HISTORY;
    if (!write(KEY_HISTORY, h)) {
      // 容量超過時は入力全文を省いて再保存
      h.forEach((r, i) => { if (i > 0) delete r.input; });
      write(KEY_HISTORY, h);
    }
  }

  function clearHistory() { write(KEY_HISTORY, []); }

  /** 会議ごとの自己ベスト（スコア最大） */
  function bestByScenario() {
    const best = {};
    for (const r of loadHistory()) {
      if (!best[r.scenarioId] || r.score > best[r.scenarioId].score) best[r.scenarioId] = r;
    }
    return best;
  }

  return { loadSettings, saveSettings, loadHistory, addRecord, clearHistory, bestByScenario };
})();
