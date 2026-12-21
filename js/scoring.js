/* 採点：正規化・表記揺れの吸収・編集距離によるアラインメント・指標計算・差分表示 */
window.GT = window.GT || {};

GT.scoring = (function () {
  const COMMAS = new Set(['、', ',', '，', '､']);
  const DROP = new Set([' ', '\t', '\u3000', '\u00a0', '「', '」', '『', '』', '"', "'", '“', '”', '‘', '’']);
  const CHARMAP = {
    '.': '。', '?': '？', '!': '！', '~': '〜', '〜': '〜',
    '-': 'ー', '‐': 'ー', '−': 'ー', '–': 'ー', '—': 'ー', '―': 'ー',
  };
  const NUM_RE = /[0-9〇零一二三四五六七八九十百千万億]/;
  const KDIGIT = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const SMALL = { '十': 10, '百': 100, '千': 1000 };
  const BIG = { '万': 1e4, '億': 1e8 };

  const prep = (s) => s.normalize('NFKC').toLowerCase();

  /** 漢数字・算用数字の混在表記を算用数字の文字列に変換 */
  function parseNum(s) {
    if (/^[0-9]+$/.test(s)) return String(Number(s));
    if (s.includes('.')) return s;
    let total = 0, section = 0, digits = null;
    for (const ch of s) {
      let d = null;
      if (ch >= '0' && ch <= '9') d = ch.charCodeAt(0) - 48;
      else if (ch in KDIGIT) d = KDIGIT[ch];
      if (d !== null) { digits = (digits ?? 0) * 10 + d; continue; }
      if (ch in SMALL) { section += (digits ?? 1) * SMALL[ch]; digits = null; continue; }
      if (ch in BIG) {
        section += digits ?? 0;
        if (section === 0) section = 1;
        total += section * BIG[ch];
        section = 0; digits = null;
      }
    }
    return String(total + section + (digits ?? 0));
  }

  /** テキストを比較用に正規化。tokens は表示用に元の表記を保持する */
  function normalize(text, dict) {
    const s = prep(text).replace(/\r\n?/g, '\n');
    const tokens = [];
    const n = s.length;
    let i = 0;
    while (i < n) {
      const ch = s[i];
      if (ch === '\n') { tokens.push({ orig: '\n', norm: '\n' }); i++; continue; }
      if (dict) {
        const cands = dict.get(ch);
        if (cands) {
          let hit = null;
          for (const c of cands) { if (s.startsWith(c[0], i)) { hit = c; break; } }
          if (hit) { tokens.push({ orig: hit[0], norm: hit[1] }); i += hit[0].length; continue; }
        }
      }
      if (NUM_RE.test(ch)) {
        let j = i;
        while (j < n) {
          const c = s[j];
          if (NUM_RE.test(c)) j++;
          else if ((c === ',' || c === '.') && /[0-9]/.test(s[j - 1]) && /[0-9]/.test(s[j + 1] || '')) j++;
          else break;
        }
        const sub = s.slice(i, j);
        tokens.push({ orig: sub, norm: parseNum(sub.replace(/,/g, '')) });
        i = j;
        continue;
      }
      if (COMMAS.has(ch)) { tokens.push({ orig: '、', norm: '' }); i++; continue; }
      if (DROP.has(ch)) { i++; continue; }
      tokens.push({ orig: ch, norm: CHARMAP[ch] ?? ch });
      i++;
    }
    // 空行・先頭/末尾の改行を除去
    let lastChar = '\n';
    for (const t of tokens) {
      if (t.norm === '\n') {
        if (lastChar === '\n') t.norm = '';
        else lastChar = '\n';
      } else if (t.norm) {
        lastChar = t.norm[t.norm.length - 1];
      }
    }
    for (let k = tokens.length - 1; k >= 0; k--) {
      if (tokens[k].norm === '') continue;
      if (tokens[k].norm === '\n') tokens[k].norm = '';
      else break;
    }
    let norm = '';
    const tokIdx = [];
    tokens.forEach((t, ti) => {
      for (let k = 0; k < t.norm.length; k++) tokIdx.push(ti);
      norm += t.norm;
    });
    return { norm, tokens, tokIdx };
  }

  let baseMap = null;
  function getBaseMap() {
    if (baseMap) return baseMap;
    baseMap = new Map();
    for (const group of GT.variants) {
      const canon = normalize(group[0], null).norm;
      for (const v of group) { const k = prep(v); if (k) baseMap.set(k, canon); }
    }
    return baseMap;
  }

  function indexDict(map) {
    const byFirst = new Map();
    for (const [k, v] of map) {
      if (!byFirst.has(k[0])) byFirst.set(k[0], []);
      byFirst.get(k[0]).push([k, v]);
    }
    for (const arr of byFirst.values()) arr.sort((a, b) => b[0].length - a[0].length);
    return byFirst;
  }

  let baseDict = null;
  function getDict(extras) {
    if (!baseDict) baseDict = indexDict(getBaseMap());
    if (!extras || !extras.length) return baseDict;
    const map = new Map(getBaseMap());
    for (const [alt, canon] of extras) {
      const c = normalize(canon, baseDict).norm;
      map.set(prep(canon), c);
      map.set(prep(alt), c);
    }
    return indexDict(map);
  }

  const OP_M = 0, OP_S = 1, OP_D = 2, OP_I = 3;

  /** Levenshtein 距離によるアラインメント（a=原稿, b=入力） */
  function align(a, b) {
    const n = a.length, m = b.length, W = m + 1;
    const dir = new Uint8Array((n + 1) * W);
    let prev = new Int32Array(W), cur = new Int32Array(W);
    for (let j = 0; j <= m; j++) { prev[j] = j; dir[j] = 3; }
    for (let i = 1; i <= n; i++) {
      cur[0] = i;
      const row = i * W;
      dir[row] = 2;
      const ai = a.charCodeAt(i - 1);
      for (let j = 1; j <= m; j++) {
        let v = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1), d = 1;
        const del = prev[j] + 1;
        if (del <= v) { v = del; d = 2; }
        const ins = cur[j - 1] + 1;
        if (ins < v) { v = ins; d = 3; }
        cur[j] = v;
        dir[row + j] = d;
      }
      const t = prev; prev = cur; cur = t;
    }
    const ops = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
      const d = dir[i * W + j];
      if (d === 1) { ops.push([a[i - 1] === b[j - 1] ? OP_M : OP_S, i - 1, j - 1]); i--; j--; }
      else if (d === 2) { ops.push([OP_D, i - 1, -1]); i--; }
      else { ops.push([OP_I, -1, j - 1]); j--; }
    }
    ops.reverse();
    return { ops, distance: prev[m] };
  }

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function renderIns(str) {
    return `<span class="d-extra" title="余分な入力">${esc(str).replace(/\n/g, '↵')}</span>`;
  }

  function renderChar(c, st, sub) {
    if (c === '\n') {
      if (st === OP_M) return '<br>';
      return `<span class="d-miss d-nl" title="改行（話者交代）が抜けています">↵</span><br>`;
    }
    if (st === OP_M) return esc(c);
    if (st === OP_S) return `<span class="d-sub" title="入力：${esc(sub === '\n' ? '（改行）' : sub)}">${esc(c)}</span>`;
    return `<span class="d-miss">${esc(c)}</span>`;
  }

  function renderDiff(A, status, subs, insBefore) {
    let html = '';
    let idx = 0;
    for (const tok of A.tokens) {
      const len = tok.norm.length;
      const s = idx, e = idx + len;
      idx = e;
      if (len === 0) {
        if (tok.orig === '、') html += '<span class="d-punct">、</span>';
        continue;
      }
      if (insBefore[s]) html += renderIns(insBefore[s]);
      let allM = true, allD = true;
      for (let k = s; k < e; k++) {
        if (k > s && insBefore[k]) { allM = false; allD = false; break; }
        if (status[k] !== OP_M) allM = false;
        if (status[k] !== OP_D) allD = false;
      }
      if (allM) { html += tok.norm === '\n' ? '<br>' : esc(tok.orig); continue; }
      if (allD && tok.norm !== '\n') { html += `<span class="d-miss">${esc(tok.orig)}</span>`; continue; }
      for (let k = s; k < e; k++) {
        if (k > s && insBefore[k]) html += renderIns(insBefore[k]);
        html += renderChar(A.norm[k], status[k], subs[k]);
      }
    }
    if (insBefore[A.norm.length]) html += renderIns(insBefore[A.norm.length]);
    return html;
  }

  /**
   * @param {string} answerText 原稿（話者ごとに改行）
   * @param {string} inputText  入力
   * @param {Array} extras      シナリオ個別の別表記 [別表記, 表記]
   * @param {number} typingMinutes 入力時間（分）
   */
  function evaluate(answerText, inputText, extras, typingMinutes) {
    const dict = getDict(extras);
    const A = normalize(answerText, dict);
    const B = normalize(inputText, dict);
    const a = A.norm;
    let b = B.norm;
    const LIMIT = 80e6;
    if ((a.length + 1) * (b.length + 1) > LIMIT) b = b.slice(0, Math.floor(LIMIT / (a.length + 1)) - 1);

    const { ops, distance } = align(a, b);
    const status = new Uint8Array(a.length);
    const subs = new Array(a.length);
    const insBefore = new Array(a.length + 1).fill('');
    let matches = 0, cursor = 0;
    for (const [op, ai, bj] of ops) {
      if (op === OP_I) { insBefore[cursor] += b[bj]; continue; }
      status[ai] = op;
      if (op === OP_M) matches++;
      if (op === OP_S) subs[ai] = b[bj];
      cursor = ai + 1;
    }
    let nlTotal = 0, nlHit = 0;
    for (let k = 0; k < a.length; k++) {
      if (a[k] === '\n') { nlTotal++; if (status[k] === OP_M) nlHit++; }
    }
    const aLen = a.length, bLen = b.length;
    const accuracy = aLen ? Math.max(0, 1 - distance / aLen) : 0;
    const coverage = aLen ? matches / aLen : 0;
    const precision = bLen ? matches / bLen : 0;
    const mins = Math.max(typingMinutes || 0, 1 / 60);
    const cpm = bLen && typingMinutes > 0 ? bLen / mins : 0;
    const correctCpm = matches && typingMinutes > 0 ? matches / mins : 0;
    const score = Math.round(accuracy * 100 * 100 + correctCpm * 10);
    const rank = accuracy >= 0.9 ? 'S' : accuracy >= 0.75 ? 'A' : accuracy >= 0.55 ? 'B' : accuracy >= 0.35 ? 'C' : 'D';
    return {
      accuracy, coverage, precision, cpm, correctCpm, score, rank,
      matches, distance, answerLen: aLen, inputLen: bLen, nlTotal, nlHit,
      html: renderDiff(A, status, subs, insBefore),
    };
  }

  return { normalize, parseNum, getDict, align, evaluate };
})();
