/* 会議室の背景（SVG）と参加者シルエットの描画 */
window.GT = window.GT || {};

GT.room = (function () {
  const TABLE_Y = 410; // 机の奥の縁（ノートPCの上端とほぼ同じ高さ）
  const PERSON_SCALE = 0.95;
  let svg = null;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function blinds() {
    let s = '';
    for (let y = 132; y < 400; y += 14) s += `<rect x="72" y="${y}" width="276" height="9" fill="#e9e3d6" opacity="0.55"/>`;
    return s;
  }

  function background() {
    return `
<defs>
  <linearGradient id="g-wall" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#cfc6b6"/><stop offset="1" stop-color="#b7ac99"/>
  </linearGradient>
  <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#7d96b8"/><stop offset="0.6" stop-color="#e7b98a"/><stop offset="1" stop-color="#f3d3a4"/>
  </linearGradient>
  <linearGradient id="g-table" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#7a5a42"/><stop offset="0.08" stop-color="#5e4331"/><stop offset="1" stop-color="#3d2b20"/>
  </linearGradient>
  <linearGradient id="g-light" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fffaf0" stop-opacity="0.55"/><stop offset="1" stop-color="#fffaf0" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="g-person" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#343b48"/><stop offset="1" stop-color="#252a33"/>
  </linearGradient>
  <radialGradient id="g-vignette" cx="0.5" cy="0.45" r="0.75">
    <stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/>
  </radialGradient>
</defs>
<rect width="1600" height="900" fill="url(#g-wall)"/>
<rect width="1600" height="50" fill="#9d9282"/>
<rect x="250" y="12" width="240" height="18" rx="4" fill="#fff8e8" opacity="0.8"/>
<rect x="1110" y="12" width="240" height="18" rx="4" fill="#fff8e8" opacity="0.8"/>
<polygon points="250,30 490,30 570,400 170,400" fill="url(#g-light)" opacity="0.45"/>
<polygon points="1110,30 1350,30 1430,400 1030,400" fill="url(#g-light)" opacity="0.45"/>
<!-- 窓 -->
<rect x="56" y="114" width="308" height="300" rx="4" fill="#8a8172"/>
<rect x="68" y="126" width="284" height="288" fill="url(#g-sky)"/>
<rect x="90" y="320" width="40" height="94" fill="#5d6a80" opacity="0.6"/>
<rect x="140" y="290" width="56" height="124" fill="#56627a" opacity="0.6"/>
<rect x="210" y="340" width="36" height="74" fill="#5d6a80" opacity="0.6"/>
<rect x="260" y="305" width="60" height="109" fill="#4f5b72" opacity="0.6"/>
${blinds()}
<rect x="206" y="126" width="8" height="288" fill="#8a8172"/>
<!-- ホワイトボード（会議名） -->
<rect x="490" y="58" width="620" height="60" rx="5" fill="#9aa1a8"/>
<rect x="498" y="64" width="604" height="48" fill="#f7f8f6"/>
<text id="wb-title" x="800" y="98" text-anchor="middle" class="wb-text wb-head"></text>
<!-- 時計 -->
<circle cx="1520" cy="170" r="30" fill="#f4f1ea" stroke="#6f6658" stroke-width="6"/>
<line x1="1520" y1="170" x2="1520" y2="148" stroke="#333" stroke-width="4" stroke-linecap="round"/>
<line id="clock-min" x1="1520" y1="170" x2="1542" y2="180" stroke="#333" stroke-width="3" stroke-linecap="round"/>
<!-- 観葉植物 -->
<path d="M1530 ${TABLE_Y} q-40 -120 -10 -200 q20 60 18 120 q10 -110 60 -150 q-10 90 -40 160 q50 -60 80 -60 q-40 60 -80 130z" fill="#4c6b4a"/>
<!-- 参加者 -->
<g id="people"></g>
<!-- 机 -->
<polygon points="110,${TABLE_Y} 1490,${TABLE_Y} 1900,900 -300,900" fill="url(#g-table)"/>
<polygon points="110,${TABLE_Y} 1490,${TABLE_Y} 1500,${TABLE_Y + 6} 100,${TABLE_Y + 6}" fill="#8b6a50"/>
<!-- 机上の小物 -->
<g opacity="0.9">
  <rect x="150" y="470" width="120" height="80" rx="3" fill="#ecebe6" transform="rotate(-8 210 510)"/>
  <rect x="1330" y="480" width="110" height="78" rx="3" fill="#ecebe6" transform="rotate(6 1385 520)"/>
  <ellipse cx="300" cy="590" rx="26" ry="9" fill="#2b211a"/>
  <rect x="276" y="556" width="48" height="36" rx="5" fill="#f1efe9"/>
  <ellipse cx="1290" cy="610" rx="26" ry="9" fill="#2b211a"/>
  <rect x="1266" y="576" width="48" height="36" rx="5" fill="#2f4a6b"/>
</g>
<rect width="1600" height="900" fill="url(#g-vignette)" pointer-events="none"/>
<!-- 名前 -->
<g id="labels"></g>`;
  }

  /* ---- シルエット（原点＝机の縁の中心、上が負） ---- */
  function bodyPath(w) {
    return `M${-w - 8} 14 L${-w - 3} -50 C${-w} -88 ${-w + 14} -104 ${-w + 40} -113 ` +
      `C${-w + 62} -120 -36 -124 -23 -134 L-17 -160 L17 -160 L23 -134 ` +
      `C36 -124 ${w - 62} -120 ${w - 40} -113 C${w - 14} -104 ${w} -88 ${w + 3} -50 L${w + 8} 14 Z`;
  }
  const HEAD = 'M0 -258 C30 -258 46 -236 46 -206 C46 -192 44 -182 41 -174 C36 -160 22 -150 0 -148 ' +
    'C-22 -150 -36 -160 -41 -174 C-44 -182 -46 -192 -46 -206 C-46 -236 -30 -258 0 -258 Z';
  const EARS = '<ellipse cx="-46" cy="-200" rx="7" ry="13"/><ellipse cx="46" cy="-200" rx="7" ry="13"/>';
  const HAIR = {
    short: 'M-48 -198 C-52 -246 -24 -268 2 -266 C32 -265 52 -244 48 -198 C46 -214 40 -226 30 -232 C10 -240 -16 -238 -34 -228 C-42 -222 -46 -212 -48 -198 Z',
    young: 'M-50 -194 C-60 -252 -26 -280 6 -274 C40 -272 60 -246 50 -194 C46 -220 30 -230 16 -226 C4 -238 -10 -236 -20 -226 C-34 -224 -44 -214 -50 -194 Z',
    older: 'M-47 -186 C-51 -210 -46 -226 -38 -230 L-39 -186 Z M47 -186 C51 -210 46 -226 38 -230 L39 -186 Z M-30 -246 C-14 -256 14 -256 30 -246 C14 -251 -14 -251 -30 -246 Z',
    long: 'M-54 -200 C-58 -256 -28 -278 0 -278 C28 -278 58 -256 54 -200 C54 -170 60 -140 68 -104 C40 -94 -40 -94 -68 -104 C-60 -140 -54 -170 -54 -200 Z',
    bob: 'M-54 -198 C-58 -256 -28 -276 0 -276 C28 -276 58 -256 54 -198 C54 -178 56 -160 59 -144 C40 -137 -40 -137 -59 -144 C-56 -160 -54 -178 -54 -198 Z',
    bun: 'M-49 -200 C-52 -248 -26 -268 0 -268 C26 -268 52 -248 49 -200 C46 -222 30 -238 0 -240 C-30 -238 -46 -222 -49 -200 Z',
  };
  const GLASSES = '<g fill="none" stroke="#a7b1c2" stroke-width="2.5" opacity="0.8"><rect x="-34" y="-214" width="26" height="17" rx="6"/><rect x="8" y="-214" width="26" height="17" rx="6"/><path d="M-8 -207 h16"/></g>';

  function person(look) {
    const female = look.startsWith('f-');
    const w = female ? 92 : 106;
    let back = '', front = '', detail = '';
    switch (look) {
      case 'f-long': back = `<path d="${HAIR.long}"/>`; break;
      case 'f-bob': back = `<path d="${HAIR.bob}"/>`; break;
      case 'f-bun': back = '<circle cx="0" cy="-270" r="22"/>'; front = `<path d="${HAIR.bun}"/>`; break;
      case 'm-older': front = `<path d="${HAIR.older}"/>`; detail = GLASSES; break;
      case 'm-glasses': front = `<path d="${HAIR.short}"/>`; detail = GLASSES; break;
      case 'm-young': front = `<path d="${HAIR.young}"/>`; break;
      default: front = `<path d="${HAIR.short}"/>`;
    }
    // 襟元（男性はシャツの襟とネクタイ、女性は襟ぐり）
    const collar = female
      ? '<path d="M-26 -134 C-14 -116 14 -116 26 -134 L18 -134 C8 -124 -8 -124 -18 -134 Z" fill="#4b5363"/>'
      : '<path d="M-24 -134 L-4 -100 L0 -108 L4 -100 L24 -134 L15 -138 L0 -118 L-15 -138 Z" fill="#5b6373"/><path d="M-5 -116 L5 -116 L8 -60 L0 -48 L-8 -60 Z" fill="#1f242c"/>';
    const lapel = female ? '' : `<path d="M-24 -134 L-40 -70 M24 -134 L40 -70" stroke="#3f4756" stroke-width="3" fill="none"/>`;
    const arms = `<path d="M${-w + 22} -66 L${-w + 26} 14 M${w - 22} -66 L${w - 26} 14" stroke="#1e2229" stroke-width="3" fill="none" opacity="0.7"/>`;
    return `${back}<path d="${bodyPath(w)}"/>${arms}${lapel}${collar}${EARS}<path d="${HEAD}"/>${front}${detail}`;
  }

  function init(el) {
    svg = el;
    svg.setAttribute('viewBox', '0 0 1600 900');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.innerHTML = background();
    const d = new Date();
    const ang = (d.getMinutes() / 60) * Math.PI * 2;
    const m = svg.querySelector('#clock-min');
    m.setAttribute('x2', 1520 + Math.sin(ang) * 26);
    m.setAttribute('y2', 170 - Math.cos(ang) * 26);
  }

  function setBoard(title) {
    svg.querySelector('#wb-title').textContent = title || '';
  }

  /** speakers: [{id, plate, look}] */
  function setPeople(speakers) {
    const n = speakers.length;
    const left = n >= 5 ? 240 : 300, right = 1600 - left;
    let html = '', labels = '';
    speakers.forEach((sp, i) => {
      const x = n === 1 ? 800 : left + ((right - left) * i) / (n - 1);
      html += `<g class="person" data-id="${esc(sp.id)}" transform="translate(${x.toFixed(1)} ${TABLE_Y + 6}) scale(${PERSON_SCALE})">
        <rect x="-70" y="-176" width="140" height="190" rx="18" fill="#585d66"/>
        <g class="figure" fill="url(#g-person)">${person(sp.look || 'm-short')}</g>
      </g>`;
      const text = sp.plate || '';
      if (text.trim()) {
        const wLabel = Math.max(70, [...text].length * 18 + 26);
        const y = TABLE_Y + 6 - 278 * PERSON_SCALE - 26;
        labels += `<g class="label" data-id="${esc(sp.id)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
          <rect x="${-wLabel / 2}" y="-16" width="${wLabel}" height="32" rx="16"/>
          <text y="7" text-anchor="middle">${esc(text)}</text>
        </g>`;
      }
    });
    svg.querySelector('#people').innerHTML = html;
    svg.querySelector('#labels').innerHTML = labels;
  }

  function setActive(id) {
    if (!svg) return;
    svg.querySelectorAll('.speaking').forEach((e) => e.classList.remove('speaking'));
    if (!id) return;
    svg.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((e) => e.classList.add('speaking'));
  }

  return { init, setBoard, setPeople, setActive };
})();
