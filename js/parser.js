/* 原稿記法のパース
 *  {表記|よみ}            解答=表記 / 読み上げ=よみ（誤読防止）
 *  {表記|よみ|別表記...}  別表記も正解として扱う
 *  [えー、]               読み上げのみ（フィラー。解答には含めない）
 */
window.GT = window.GT || {};

GT.parser = (function () {
  const TOKEN_RE = /\{([^{}]*)\}|\[([^\[\]]*)\]/g;
  const cache = new Map();

  /* 読み上げ時に共通で読みを置き換える語（文脈によらず読みが決まるもの）。
   * 原稿側で {表記|よみ} が指定されている箇所には適用しない。長いものから順に置換する。 */
  const SPEECH_YOMI = [
    ['今日', 'きょう'], ['明日', 'あした'], ['昨日', 'きのう'], ['今年', 'ことし'], ['去年', 'きょねん'],
    ['大人', 'おとな'], ['一人', 'ひとり'], ['二人', 'ふたり'], ['何人', 'なんにん'],
    ['一番', 'いちばん'], ['一度', 'いちど'], ['一旦', 'いったん'], ['一緒', 'いっしょ'],
    ['入って', 'はいって'], ['入る', 'はいる'], ['入れない', 'はいれない'], ['入れません', 'はいれません'],
    ['入った', 'はいった'], ['以上', 'いじょう'], ['気に入', 'きにい'], ['入口', 'いりぐち'], ['入り口', 'いりぐち'],
    ['担当者の方', 'たんとうしゃのかた'], ['の方々', 'のかたがた'], ['方々', 'かたがた'],
    ['当日', 'とうじつ'], ['翌日', 'よくじつ'], ['前日', 'ぜんじつ'], ['同日', 'どうじつ'],
    ['今週中', 'こんしゅうちゅう'], ['今月中', 'こんげつちゅう'], ['来週中', 'らいしゅうちゅう'],
    ['来月中', 'らいげつちゅう'], ['年度内', 'ねんどない'], ['今年度', 'こんねんど'], ['来年度', 'らいねんど'],
    ['上で', 'うえで'], ['細かい', 'こまかい'], ['細かく', 'こまかく'], ['残り', 'のこり'],
    ['見積もり', 'みつもり'], ['見積り', 'みつもり'], ['人手', 'ひとで'], ['手間', 'てま'],
    ['行います', 'おこないます'], ['行いました', 'おこないました'], ['行う', 'おこなう'], ['行われ', 'おこなわれ'],
    ['行い', 'おこない'],
    ['最中', 'さいちゅう'], ['重複', 'ちょうふく'], ['早急', 'さっきゅう'], ['施策', 'しさく'],
    ['市場', 'しじょう'], ['工場', 'こうじょう'], ['一部', 'いちぶ'], ['全部', 'ぜんぶ'],
    ['お手元', 'おてもと'], ['ご承知', 'ごしょうち'], ['承知', 'しょうち'], ['大勢', 'おおぜい'],
  ].sort((a, b) => b[0].length - a[0].length);

  /* 読みをかなで差し込むと、直後の助詞「は」「へ」が語の一部とみなされ「ハ」「ヘ」と読まれやすい。
   * 差し込み位置に印を付け、直後の助詞を発音どおり「わ」「え」に置き換える。 */
  const MARK = '\u0001';
  function fixParticles(s) {
    return s
      .replace(new RegExp(MARK + '([はへ])', 'g'), (m, c) => (c === 'は' ? 'わ' : 'え'))
      .split(MARK).join('');
  }

  function applyYomi(text) {
    let out = '';
    let i = 0;
    outer: while (i < text.length) {
      for (const [k, v] of SPEECH_YOMI) {
        if (text.startsWith(k, i)) { out += v + MARK; i += k.length; continue outer; }
      }
      out += text[i++];
    }
    return out;
  }

  function parseText(t) {
    let answer = '', speech = '', last = 0, m;
    const extras = [];
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(t))) {
      const plain = t.slice(last, m.index);
      answer += plain;
      speech += applyYomi(plain);
      if (m[1] !== undefined) {
        const p = m[1].split('|');
        answer += p[0];
        speech += p.length > 1 && p[1] !== '' ? p[1] + MARK : p[0];
        for (let k = 2; k < p.length; k++) extras.push([p[k], p[0]]);
      } else {
        speech += m[2];
      }
      last = TOKEN_RE.lastIndex;
    }
    answer += t.slice(last);
    speech += applyYomi(t.slice(last));
    return { answer, speech: fixParticles(speech), extras };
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

  return { parseText, splitSentences, prepare, applyYomi };
})();
