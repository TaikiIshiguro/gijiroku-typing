/* 画面遷移とゲーム進行 */
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const GRACE_SEC = 60;

  const state = {
    settings: GT.storage.loadSettings(),
    voices: [],
    scenario: null,
    prepared: null,
    assignment: null,
    phase: 'idle', // idle | countdown | live | grace | done
    player: null,
    startAt: 0,
    firstInputAt: 0,
    speechEndAt: 0,
    timer: null,
    view: 'menu',
  };

  const scenarios = (GT.scenarios || []).slice();
  const editor = $('#editor');

  // ---------- 共通 ----------
  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
    state.view = name;
    if (name === 'menu') { renderMenu(); setRoomDefault(); }
    if (name === 'records') renderRecords();
    if (name === 'settings') renderSettings();
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }
  const pct = (v) => `${(v * 100).toFixed(1)}%`;
  const stars = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  const fmtDate = (iso) => {
    const d = new Date(iso);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function confirmDialog(msg, okLabel = 'OK', alertOnly = false) {
    return new Promise((resolve) => {
      const m = $('#modal');
      $('#modal-cancel').hidden = alertOnly;
      $('#modal-msg').textContent = msg;
      $('#modal-ok').textContent = okLabel;
      m.hidden = false;
      const close = (v) => {
        m.hidden = true;
        $('#modal-ok').onclick = $('#modal-cancel').onclick = null;
        document.removeEventListener('keydown', onKey, true);
        resolve(v);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(false); } };
      document.addEventListener('keydown', onKey, true);
      $('#modal-ok').onclick = () => close(true);
      $('#modal-cancel').onclick = () => close(false);
      (alertOnly ? $('#modal-ok') : $('#modal-cancel')).focus();
    });
  }

  function saveSettings() { GT.storage.saveSettings(state.settings); }

  function applyHighlight() { document.body.classList.toggle('hl', !!state.settings.highlight); }

  // ---------- 会議室 ----------
  const DEFAULT_PEOPLE = [
    { id: 'a', name: '', plate: '', look: 'm-older' },
    { id: 'b', name: '', plate: '', look: 'f-bob' },
    { id: 'c', name: '', plate: '', look: 'm-glasses' },
    { id: 'd', name: '', plate: '', look: 'f-long' },
  ];
  function setRoomDefault() {
    GT.room.setPeople(DEFAULT_PEOPLE.map((p) => Object.assign({}, p, { plate: '　' })));
    GT.room.setBoard('議事録タイピング', '本日の会議を選んでください');
    GT.room.setActive(null);
  }
  function setRoomScenario(scn) {
    GT.room.setPeople(scn.speakers.map((s) => ({ id: s.id, plate: s.plate || s.name, look: s.look })));
    GT.room.setBoard(scn.board || scn.title, scn.boardSub || '');
    GT.room.setActive(null);
  }

  // ---------- メニュー ----------
  function renderMenu() {
    const best = GT.storage.bestByScenario();
    $('#scenario-list').innerHTML = scenarios.map((scn) => {
      const p = GT.parser.prepare(scn);
      const b = best[scn.id];
      return `<li><button class="scn" data-id="${esc(scn.id)}">
        <span class="scn-title"><span class="scn-cat">${esc(scn.category)}</span>${esc(scn.title)}</span>
        <span class="scn-stars" aria-label="難易度 ${scn.difficulty}">${stars(scn.difficulty)}</span>
        <span class="scn-meta">出席者 ${scn.speakers.length} 名・約 ${Math.round(p.estMinutes)} 分・${p.answerChars.toLocaleString()} 字</span>
        <span class="scn-best">${b ? `ベスト ${b.rank}（正確性 ${pct(b.accuracy)}）` : '未プレイ'}</span>
      </button></li>`;
    }).join('');
  }

  function updateVoiceWarning() {
    const w = $('#voice-warning');
    if (!GT.speech.supported) {
      w.textContent = 'このブラウザは音声読み上げ（Web Speech API）に対応していません。Microsoft Edge または Google Chrome をご利用ください。';
      w.hidden = false;
    } else if (!state.voices.length) {
      w.textContent = '日本語の読み上げ音声が見つかりません。Windows の設定で日本語の音声を追加するか、Microsoft Edge をご利用ください。';
      w.hidden = false;
    } else {
      w.hidden = true;
    }
  }

  // ---------- 準備画面 ----------
  function openBrief(scn) {
    state.scenario = scn;
    state.prepared = GT.parser.prepare(scn);
    setRoomScenario(scn);
    $('#brief-cat').textContent = `${scn.category}　${stars(scn.difficulty)}`;
    $('#brief-title').textContent = scn.title;
    $('#brief-meta').textContent = `出席者 ${scn.speakers.length} 名・約 ${Math.round(state.prepared.estMinutes)} 分・${state.prepared.answerChars.toLocaleString()} 字　${scn.summary || ''}`;
    $('#brief-rate').textContent = `${Number(state.settings.rate).toFixed(1)} 倍`;
    renderBriefSpeakers();
    $('#btn-start').disabled = !GT.speech.supported || !state.voices.length;
    showView('brief');
  }

  function currentOverride() {
    return (state.settings.voiceOverrides || {})[state.scenario.id] || {};
  }

  function renderBriefSpeakers() {
    const scn = state.scenario;
    state.assignment = GT.speech.assign(scn.speakers, state.voices, state.settings, currentOverride());
    const ov = currentOverride();
    const rows = scn.speakers.map((sp) => {
      const a = state.assignment[sp.id];
      const autoName = a && a.voice && !ov[sp.id] ? `自動（${GT.speech.shortName(a.voice)}）` : '自動';
      const opts = [`<option value="">${esc(autoName)}</option>`]
        .concat(state.voices.map((v) => `<option value="${esc(v.voiceURI)}"${ov[sp.id] === v.voiceURI ? ' selected' : ''}>${esc(GT.speech.shortName(v))}</option>`))
        .join('');
      return `<tr>
        <td><strong>${esc(sp.name)}</strong><br><span class="note">${esc(sp.role || '')}</span></td>
        <td><select data-speaker="${esc(sp.id)}" aria-label="${esc(sp.name)}の音声">${opts}</select></td>
        <td><button class="btn btn-sm" data-sample="${esc(sp.id)}">試聴</button></td>
      </tr>`;
    }).join('');
    $('#brief-speakers').innerHTML = `<tr><th>出席者</th><th>音声</th><th></th></tr>${rows}`;
  }

  // ---------- プレイ ----------
  async function startGame() {
    if (!state.scenario) return;
    const scn = state.scenario;
    state.assignment = GT.speech.assign(scn.speakers, state.voices, state.settings, currentOverride());
    const queue = GT.speech.buildQueue(state.prepared, state.assignment, Number(state.settings.rate) || 1);
    GT.speech.cancel();
    editor.value = '';
    editor.disabled = true;
    state.firstInputAt = 0;
    state.speechEndAt = 0;
    $('#doc-title').textContent = `議事録_${scn.title}.txt - メモ帳`;
    setStatusState('準備中', '');
    updateStatus();
    showView('play');
    state.phase = 'countdown';

    const cd = $('#countdown');
    cd.hidden = false;
    for (let n = 3; n >= 1; n--) {
      cd.innerHTML = `<div>${n}<small>まもなく会議が始まります</small></div>`;
      await new Promise((r) => setTimeout(r, 1000));
      if (state.phase !== 'countdown') { cd.hidden = true; return; }
    }
    cd.hidden = true;

    state.phase = 'live';
    state.startAt = performance.now();
    editor.disabled = false;
    editor.focus();
    setStatusState('会議中', 'live');
    state.player = GT.speech.play(queue, {
      volume: Number(state.settings.volume),
      onSpeaker: (id) => GT.room.setActive(id),
      onEnd: onSpeechEnd,
      onError: onSpeechError,
    });
    clearInterval(state.timer);
    state.timer = setInterval(tick, 250);
  }

  async function onSpeechError() {
    if (state.phase !== 'live') return;
    state.phase = 'idle';
    clearInterval(state.timer);
    state.player = null;
    GT.room.setActive(null);
    editor.disabled = true;
    await confirmDialog('音声を再生できませんでした。\nスピーカーの接続や音量、ブラウザの設定を確認してから、もう一度お試しください。', '準備画面に戻る', true);
    openBrief(state.scenario);
  }

  function onSpeechEnd() {
    if (state.phase !== 'live') return;
    state.phase = 'grace';
    state.speechEndAt = performance.now();
    GT.room.setActive(null);
    tick();
  }

  function setStatusState(text, cls) {
    const el = $('#st-state');
    el.textContent = text;
    el.className = `st-state ${cls}`;
  }

  function tick() {
    if (state.phase !== 'live' && state.phase !== 'grace') return;
    const now = performance.now();
    $('#st-time').textContent = `経過 ${fmtTime((now - state.startAt) / 1000)}`;
    if (state.phase === 'grace') {
      const left = GRACE_SEC - (now - state.speechEndAt) / 1000;
      setStatusState(`会議終了　残り ${Math.ceil(Math.max(0, left))} 秒`, left <= 10 ? 'urgent' : 'grace');
      if (left <= 0) finishGame('timeout');
    }
  }

  function updateStatus() {
    const v = editor.value;
    const pos = editor.selectionStart || 0;
    const before = v.slice(0, pos);
    const line = before.split('\n').length;
    const col = pos - before.lastIndexOf('\n');
    $('#st-pos').textContent = `行 ${line}、列 ${col}`;
    $('#st-count').textContent = `${v.replace(/\n/g, '').length.toLocaleString()} 文字`;
  }

  async function requestSubmit() {
    if (state.phase !== 'live' && state.phase !== 'grace') return;
    const msg = state.phase === 'live'
      ? '会議はまだ続いています。\nここで議事録を提出して終了しますか？'
      : '議事録を提出して採点しますか？';
    const ok = await confirmDialog(msg, '提出する');
    if (ok) finishGame('manual');
    else if (state.phase === 'live' || state.phase === 'grace') editor.focus();
  }

  function finishGame(reason) {
    if (state.phase !== 'live' && state.phase !== 'grace') return;
    state.phase = 'done';
    clearInterval(state.timer);
    if (state.player) state.player.stop();
    state.player = null;
    GT.room.setActive(null);
    $('#modal').hidden = true;
    editor.blur();
    editor.disabled = true;

    const endAt = performance.now();
    const input = editor.value;
    const typingMin = state.firstInputAt ? (endAt - state.firstInputAt) / 60000 : 0;
    const p = state.prepared;
    const r = GT.scoring.evaluate(p.answer, input, p.extras, typingMin);
    const prevBest = GT.storage.bestByScenario()[state.scenario.id];
    const rec = {
      id: `${Date.now()}`,
      playedAt: new Date().toISOString(),
      scenarioId: state.scenario.id,
      scenarioTitle: state.scenario.title,
      rate: Number(state.settings.rate),
      accuracy: r.accuracy,
      coverage: r.coverage,
      precision: r.precision,
      cpm: r.cpm,
      correctCpm: r.correctCpm,
      newlineHit: r.nlHit,
      newlineTotal: r.nlTotal,
      score: r.score,
      rank: r.rank,
      durationSec: Math.round((endAt - state.startAt) / 1000),
      endReason: reason,
      input,
    };
    GT.storage.addRecord(rec);
    renderResult(r, rec, !prevBest || r.score > prevBest.score);
  }

  // ---------- 結果 ----------
  function renderResult(r, rec, isBest) {
    $('#res-title').textContent = `${state.scenario.title}（速度 ${rec.rate.toFixed(1)} 倍）`;
    const rank = $('#res-rank');
    rank.textContent = r.rank;
    rank.className = `rank ${r.rank}`;
    $('#res-score').textContent = r.score.toLocaleString();
    $('#res-new').hidden = !isBest;
    $('#res-metrics').innerHTML = `
      <dt class="main">正確性（一致率）</dt><dd class="main">${pct(r.accuracy)}</dd>
      <dt class="sub">カバー率</dt><dd class="sub">${pct(r.coverage)}</dd>
      <dt class="sub">入力精度</dt><dd class="sub">${pct(r.precision)}</dd>
      <dt>入力速度</dt><dd>${Math.round(r.cpm)} 字/分</dd>
      <dt>正確入力速度</dt><dd>${Math.round(r.correctCpm)} 字/分</dd>
      <dt>話者交代の改行</dt><dd>${r.nlHit} / ${r.nlTotal}</dd>
      <dt>一致文字数</dt><dd>${r.matches.toLocaleString()} / ${r.answerLen.toLocaleString()}</dd>
      <dt>所要時間</dt><dd>${fmtTime(rec.durationSec)}</dd>`;
    $('#res-diff').innerHTML = r.html;
    $('#res-diff').scrollTop = 0;
    showView('result');
  }

  // ---------- 記録 ----------
  function renderRecords() {
    const best = GT.storage.bestByScenario();
    const hist = GT.storage.loadHistory();
    $('#rec-best').innerHTML = `<tr><th>会議</th><th>ランク</th><th class="num">正確性</th><th class="num">スコア</th></tr>` +
      scenarios.map((s) => {
        const b = best[s.id];
        return `<tr><td>${esc(s.title)}</td><td>${b ? b.rank : '-'}</td><td class="num">${b ? pct(b.accuracy) : '-'}</td><td class="num">${b ? b.score.toLocaleString() : '-'}</td></tr>`;
      }).join('');
    $('#rec-history').innerHTML = `<tr><th>日時</th><th>会議</th><th>ランク</th><th class="num">正確性</th><th class="num">正確入力速度</th></tr>` +
      (hist.length
        ? hist.map((h) => `<tr><td>${fmtDate(h.playedAt)}</td><td>${esc(h.scenarioTitle)}</td><td>${h.rank}</td><td class="num">${pct(h.accuracy)}</td><td class="num">${Math.round(h.correctCpm)} 字/分</td></tr>`).join('')
        : '<tr><td class="empty" colspan="5">まだ記録がありません</td></tr>');
  }

  // ---------- 設定 ----------
  function renderSettings() {
    const s = state.settings;
    $('#set-rate').value = String(Number(s.rate));
    $('#set-volume').value = Math.round(s.volume * 100);
    $('#set-volume-val').textContent = `${Math.round(s.volume * 100)}%`;
    $('#set-highlight').checked = !!s.highlight;
    const disabled = new Set(s.voiceDisabled || []);
    const rows = state.voices.map((v) => {
      const g = (s.voiceGender || {})[v.voiceURI] || '';
      const auto = GT.speech.guessGender(v);
      const autoLabel = auto === 'male' ? '男性' : auto === 'female' ? '女性' : '不明';
      return `<tr>
        <td><label class="check"><input type="checkbox" data-use="${esc(v.voiceURI)}"${disabled.has(v.voiceURI) ? '' : ' checked'}> ${esc(GT.speech.shortName(v))}</label></td>
        <td>${GT.speech.isNatural(v) ? '高品質（オンライン）' : '標準'}</td>
        <td><select data-gender="${esc(v.voiceURI)}" aria-label="${esc(v.name)}の性別">
          <option value="">自動（${autoLabel}）</option>
          <option value="male"${g === 'male' ? ' selected' : ''}>男性</option>
          <option value="female"${g === 'female' ? ' selected' : ''}>女性</option>
        </select></td>
        <td><button class="btn btn-sm" data-try="${esc(v.voiceURI)}">試聴</button></td>
      </tr>`;
    }).join('');
    $('#set-voices').innerHTML = `<tr><th>使用する音声</th><th>種類</th><th>性別</th><th></th></tr>` +
      (rows || '<tr><td class="empty" colspan="4">日本語の音声が見つかりません</td></tr>');
  }

  // ---------- イベント ----------
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { GT.speech.cancel(); showView(nav.dataset.nav); return; }
    const scn = e.target.closest('.scn');
    if (scn) { openBrief(scenarios.find((s) => s.id === scn.dataset.id)); return; }
    const sample = e.target.closest('[data-sample]');
    if (sample) {
      const a = state.assignment && state.assignment[sample.dataset.sample];
      if (a) GT.speech.sample(a.voice, a.pitch, a.rate * Number(state.settings.rate), Number(state.settings.volume));
      return;
    }
    const tryV = e.target.closest('[data-try]');
    if (tryV) {
      const v = state.voices.find((x) => x.voiceURI === tryV.dataset.try);
      GT.speech.sample(v, 1, Number(state.settings.rate), Number(state.settings.volume), 'この音声で会議の発言を読み上げます。');
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.speaker !== undefined) {
      const all = state.settings.voiceOverrides || (state.settings.voiceOverrides = {});
      const ov = all[state.scenario.id] || (all[state.scenario.id] = {});
      if (t.value) ov[t.dataset.speaker] = t.value; else delete ov[t.dataset.speaker];
      saveSettings();
      renderBriefSpeakers();
    } else if (t.dataset.use !== undefined) {
      const set = new Set(state.settings.voiceDisabled || []);
      if (t.checked) set.delete(t.dataset.use); else set.add(t.dataset.use);
      state.settings.voiceDisabled = [...set];
      saveSettings();
    } else if (t.dataset.gender !== undefined) {
      const g = state.settings.voiceGender || (state.settings.voiceGender = {});
      if (t.value) g[t.dataset.gender] = t.value; else delete g[t.dataset.gender];
      saveSettings();
    } else if (t.id === 'set-rate') {
      state.settings.rate = Number(t.value);
      saveSettings();
    } else if (t.id === 'set-highlight') {
      state.settings.highlight = t.checked;
      saveSettings();
      applyHighlight();
    }
  });

  $('#set-volume').addEventListener('input', (e) => {
    state.settings.volume = Number(e.target.value) / 100;
    $('#set-volume-val').textContent = `${e.target.value}%`;
    saveSettings();
  });

  $('#btn-random').addEventListener('click', () => {
    openBrief(scenarios[Math.floor(Math.random() * scenarios.length)]);
  });
  $('#btn-start').addEventListener('click', startGame);
  $('#btn-submit').addEventListener('click', requestSubmit);
  $('#btn-retry').addEventListener('click', () => { if (state.scenario) openBrief(state.scenario); });
  $('#btn-clear').addEventListener('click', async () => {
    if (await confirmDialog('すべての記録を削除します。\nこの操作は元に戻せません。よろしいですか？', '削除する')) {
      GT.storage.clearHistory();
      renderRecords();
      toast('記録を削除しました');
    }
  });

  editor.addEventListener('input', () => {
    if (!state.firstInputAt && (state.phase === 'live' || state.phase === 'grace')) state.firstInputAt = performance.now();
    updateStatus();
  });
  ['keyup', 'click', 'select'].forEach((ev) => editor.addEventListener(ev, updateStatus));
  editor.addEventListener('paste', (e) => { e.preventDefault(); toast('貼り付けはできません'); });
  editor.addEventListener('drop', (e) => { e.preventDefault(); toast('ドロップでの入力はできません'); });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.phase === 'live' || state.phase === 'grace' || state.phase === 'countdown') {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ---------- 初期化 ----------
  GT.room.init($('#room'));
  applyHighlight();
  showView('menu');
  GT.speech.loadVoices().then((v) => {
    state.voices = v;
    updateVoiceWarning();
    if (state.view === 'brief' && state.scenario) openBrief(state.scenario);
  });
})();
