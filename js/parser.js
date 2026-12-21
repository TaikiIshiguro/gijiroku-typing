/* 原稿記法のパース
 *  {表記|よみ}            解答=表記 / 読み上げ=よみ（誤読防止）
 *  {表記|よみ|別表記...}  別表記も正解として扱う
 *  [えー、]               読み上げのみ（フィラー。解答には含めない）
 */
window.GT = window.GT || {};

GT.parser = (function () {
  const TOKEN_RE = /\{([^{}]*)\}|\[([^\[\]]*)\]/g;
  const cache = new Map();

  function parseText(t) {
    let answer = '', speech = '', last = 0, m;
    const extras = [];
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(t))) {
      const plain = t.slice(last, m.index);
      answer += plain;
      speech += plain;
      if (m[1] !== undefined) {
        const p = m[1].split('|');
        answer += p[0];
        speech += p.length > 1 && p[1] !== '' ? p[1] : p[0];
        for (let k = 2; k < p.length; k++) extras.push([p[k], p[0]]);
      } else {
        speech += m[2];
      }
      last = TOKEN_RE.lastIndex;
    }
    answer += t.slice(last);
    speech += t.slice(last);
    return { answer, speech, extras };
  }

  function splitSentences(s) {
    return s.split(/(?<=[。？！?!])/).map((x) => x.trim()).filter(Boolean);
  }

  /** シナリオを解析し、話者ごとの発言（連続する同一話者は結合）と解答全文を返す */
  function prepare(scn) {
    if (cache.has(scn.id)) return cache.get(scn.id);
    const turns = [];
    const extras = [];
    for (const line of scn.lines) {
      const p = parseText(line.t);
      extras.push(...p.extras);
      const prev = turns[turns.length - 1];
      const segment = { speech: p.speech, pause: line.pause };
      if (prev && prev.speaker === line.s) {
        prev.answer += p.answer;
        prev.segments.push(segment);
      } else {
        turns.push({ speaker: line.s, answer: p.answer, segments: [segment] });
      }
    }
    const answer = turns.map((t) => t.answer.trim()).join('\n');
    const speechChars = turns.reduce((n, t) => n + t.segments.reduce((k, s) => k + s.speech.length, 0), 0);
    const sentenceCount = turns.reduce((n, t) => n + t.segments.reduce((k, s) => k + splitSentences(s.speech).length, 0), 0);
    // 読み上げ速度 約 330 字/分（読み）＋ 間
    const estSec = (speechChars / 330) * 60 + turns.length * 1.1 + sentenceCount * 0.45;
    const answerChars = answer.replace(/[、，,\s]/g, '').length;
    const result = { scenario: scn, turns, answer, extras, answerChars, estMinutes: estSec / 60 };
    cache.set(scn.id, result);
    return result;
  }

  return { parseText, splitSentences, prepare };
})();
