/* 読み上げエンジン：日本語音声の取得・話者への割り当て・抑揚と間を付けた再生キュー */
window.GT = window.GT || {};

GT.speech = (function () {
  const synth = window.speechSynthesis;
  const supported = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
  const FEMALE = /nanami|aoi|mayu|shiori|haruka|ayumi|sayaka|kyoko|o-ren|female|女性/i;
  const MALE = /keita|daichi|naoki|ichiro|otoya|hattori|male|男性/i;

  let voicesPromise = null;

  function loadVoices() {
    if (!supported) return Promise.resolve([]);
    if (voicesPromise) return voicesPromise;
    voicesPromise = new Promise((resolve) => {
      let done = false;
      const finish = () => {
        const list = synth.getVoices().filter((v) => /^ja/i.test(v.lang));
        if (list.length || done) {
          done = true;
          resolve(sortVoices(list));
          return true;
        }
        return false;
      };
      if (finish()) return;
      synth.addEventListener('voiceschanged', function h() {
        if (finish()) synth.removeEventListener('voiceschanged', h);
      });
      setTimeout(() => { done = true; finish(); }, 3000);
    });
    return voicesPromise;
  }

  const isNatural = (v) => /natural|online/i.test(v.name);

  function sortVoices(list) {
    return list.slice().sort((a, b) => (isNatural(b) - isNatural(a)) || a.name.localeCompare(b.name));
  }

  function guessGender(v) {
    if (FEMALE.test(v.name)) return 'female';
    if (MALE.test(v.name)) return 'male';
    return '';
  }

  function shortName(v) {
    return v.name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Japanese \(Japan\)/i, '').replace(/\s*\(Natural\)/i, '');
  }

  /** シナリオの話者へ音声を割り当てる。override: {speakerId: voiceURI} */
  function assign(speakers, voices, settings, override) {
    const disabled = new Set(settings.voiceDisabled || []);
    const genderOf = (v) => (settings.voiceGender || {})[v.voiceURI] || guessGender(v);
    const pool = voices.filter((v) => !disabled.has(v.voiceURI));
    const usable = pool.length ? pool : voices;
    const usage = new Map();
    const result = {};
    for (const sp of speakers) {
      let voice = null;
      const want = override && override[sp.id];
      if (want) voice = voices.find((v) => v.voiceURI === want) || null;
      if (!voice && usable.length) {
        const ranked = usable.slice().sort((a, b) => {
          const ua = usage.get(a.voiceURI) || 0, ub = usage.get(b.voiceURI) || 0;
          if (ua !== ub) return ua - ub;
          const ga = genderOf(a) === sp.gender ? 0 : genderOf(a) === '' ? 1 : 2;
          const gb = genderOf(b) === sp.gender ? 0 : genderOf(b) === '' ? 1 : 2;
          if (ga !== gb) return ga - gb;
          return isNatural(b) - isNatural(a);
        });
        // 同じ使用回数なら性別一致を優先するが、性別一致の未使用音声がない場合は一致する音声の再利用も検討
        voice = ranked[0];
        const sameGenderReuse = usable
          .filter((v) => genderOf(v) === sp.gender)
          .sort((a, b) => (usage.get(a.voiceURI) || 0) - (usage.get(b.voiceURI) || 0))[0];
        if (voice && genderOf(voice) && genderOf(voice) !== sp.gender && sameGenderReuse) voice = sameGenderReuse;
      }
      const used = voice ? usage.get(voice.voiceURI) || 0 : 0;
      if (voice) usage.set(voice.voiceURI, used + 1);
      // 同じ音声を使い回す場合はピッチ・速度をずらして別人らしくする
      const pitchShift = [0, 0.14, -0.12, 0.24, -0.2][used] ?? 0;
      const rateShift = [0, -0.06, 0.06, -0.03, 0.04][used] ?? 0;
      let pitch = (sp.pitch ?? 1) + pitchShift;
      if (voice && genderOf(voice) === 'female' && sp.gender === 'male') pitch -= 0.25;
      if (voice && genderOf(voice) === 'male' && sp.gender === 'female') pitch += 0.25;
      result[sp.id] = {
        voice,
        pitch: clamp(pitch, 0.5, 1.6),
        rate: clamp((sp.rate ?? 1) + rateShift, 0.7, 1.4),
        reused: used > 0,
      };
    }
    return result;
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  /** 長い文は読点で分割（間を入れて自然に） */
  function splitLong(sentence) {
    if (sentence.length <= 64) return [sentence];
    const mid = sentence.length / 2;
    let best = -1;
    for (let i = 0; i < sentence.length; i++) {
      if (sentence[i] === '、' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
    }
    if (best < 12 || best > sentence.length - 12) return [sentence];
    return [...splitLong(sentence.slice(0, best + 1)), ...splitLong(sentence.slice(best + 1))];
  }

  /** 再生キューを作成 */
  function buildQueue(prepared, assignment, globalRate) {
    const q = [];
    prepared.turns.forEach((turn, ti) => {
      const a = assignment[turn.speaker];
      turn.segments.forEach((seg, si) => {
        if (ti > 0 || si > 0) {
          const ms = seg.pause ?? (si === 0 ? rand(700, 1500) : rand(400, 800));
          q.push({ type: 'pause', ms, turn: si === 0 });
        }
        const sentences = GT.parser.splitSentences(seg.speech);
        sentences.forEach((sentence, k) => {
          if (k > 0) q.push({ type: 'pause', ms: rand(250, 600) });
          const parts = splitLong(sentence);
          parts.forEach((part, pi) => {
            if (pi > 0) q.push({ type: 'pause', ms: rand(120, 260) });
            const question = /[？?]$/.test(part);
            const short = part.replace(/[。、？！]/g, '').length <= 6;
            q.push({
              type: 'speak',
              speaker: turn.speaker,
              text: part,
              voice: a.voice,
              rate: clamp(a.rate * globalRate * rand(0.95, 1.05) * (short ? 1.07 : 1), 0.5, 2),
              pitch: clamp(a.pitch * rand(0.95, 1.05) * (question ? 1.06 : 1), 0, 2),
            });
          });
        });
      });
    });
    return q;
  }

  function speakOne(item, volume, keep) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(item.text);
      if (item.voice) u.voice = item.voice;
      u.lang = (item.voice && item.voice.lang) || 'ja-JP';
      u.rate = item.rate;
      u.pitch = item.pitch;
      u.volume = volume;
      keep.push(u); // Chrome でのガベージコレクションによる onend 不発対策
      let settled = false;
      const t0 = performance.now();
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        resolve(performance.now() - t0);
      };
      u.onend = done;
      u.onerror = done;
      // onend が発火しない不具合への保険
      const est = (item.text.length / (5 * item.rate)) * 1000;
      const watchdog = setTimeout(() => { synth.cancel(); done(); }, est * 3 + 5000);
      synth.speak(u);
    });
  }

  /* ---- 発言冒頭の音切れ対策 ----
   * 1) 再生中はごく小さな低周波音を流し続け、OS のオーディオ出力が省電力で休止しないようにする
   * 2) 話者（音声）が切り替わる前の間に、次の音声で無音（音量0）の短い発話を行い、音声エンジンを準備させる
   */
  let audioCtx = null, keepNode = null;
  function prime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* 失敗しても読み上げ自体は可能 */ }
  }
  function startKeepAlive() {
    prime();
    if (!audioCtx || keepNode) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 25;
      gain.gain.value = 0.002;
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      keepNode = osc;
    } catch (e) { keepNode = null; }
  }
  function stopKeepAlive() {
    if (keepNode) { try { keepNode.stop(); } catch (e) { /* noop */ } keepNode = null; }
  }

  function warmup(voice) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance('ん。');
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'ja-JP';
      u.volume = 0;
      u.rate = 1.5;
      const t = setTimeout(resolve, 1500);
      u.onend = u.onerror = () => { clearTimeout(t); resolve(); };
      warmup.keep = u;
      synth.speak(u);
    });
  }

  /** キューを再生。stop() で中断 */
  function play(queue, { volume = 1, onSpeaker, onEnd, onError } = {}) {
    let stopped = false;
    let timer = null;
    let wake = null;
    const keep = [];
    synth.cancel();
    const sleep = (ms) => new Promise((r) => { wake = r; timer = setTimeout(r, ms); });
    let spoken = 0, instant = 0;
    startKeepAlive();
    const nextVoice = (i) => { for (let k = i; k < queue.length; k++) if (queue[k].type === 'speak') return queue[k].voice; return null; };
    (async () => {
      await Promise.all([sleep(400), warmup(nextVoice(0))]);
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        if (stopped) return;
        if (item.type === 'pause') {
          if (item.turn && onSpeaker) onSpeaker(null);
          if (item.turn) await Promise.all([sleep(item.ms), warmup(nextVoice(i + 1))]);
          else await sleep(item.ms);
        } else {
          if (onSpeaker) onSpeaker(item.speaker);
          const ms = await speakOne(item, volume, keep);
          // 最初の数文が一瞬で終わる場合は音声が出ていないとみなす
          if (spoken < 3) {
            spoken++;
            if (ms < 80 && item.text.length > 4) instant++;
            if (spoken === 3 && instant === 3 && !stopped) {
              stopped = true;
              stopKeepAlive();
              synth.cancel();
              if (onError) onError();
              return;
            }
          }
          if (keep.length > 20) keep.splice(0, keep.length - 20);
        }
      }
      stopKeepAlive();
      if (!stopped) {
        if (onSpeaker) onSpeaker(null);
        if (onEnd) onEnd();
      }
    })();
    return {
      stop() {
        stopped = true;
        clearTimeout(timer);
        if (wake) wake();
        stopKeepAlive();
        synth.cancel();
      },
    };
  }

  /** 試聴 */
  function sample(voice, pitch, rate, volume, text) {
    if (!supported) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text || 'こちらの声で発言します。よろしくお願いいたします。');
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'ja-JP';
    u.pitch = pitch ?? 1;
    u.rate = rate ?? 1;
    u.volume = volume ?? 1;
    synth.speak(u);
  }

  function cancel() { if (supported) synth.cancel(); }

  return { supported, prime, loadVoices, guessGender, isNatural, shortName, assign, buildQueue, play, sample, cancel };
})();
