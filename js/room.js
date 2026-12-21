/* 会議室の背景（SVG）と参加者シルエットの描画 */
window.GT = window.GT || {};

GT.room = (function () {
  const NS = 'http://www.w3.org/2000/svg';
  const TABLE_Y = 470;
  let svg = null;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function blinds() {
    let s = '';
    for (let y = 122; y < 430; y += 14) s += `<rect x="72" y="${y}" width="276" height="9" fill="#e9e3d6" opacity="0.55"/>`;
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
  <radialGradient id="g-vignette" cx="0.5" cy="0.45" r="0.75">
    <stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/>
  </radialGradient>
</defs>
<rect width="1600" height="900" fill="url(#g-wall)"/>
<rect width="1600" height="56" fill="#9d9282"/>
<rect x="300" y="14" width="260" height="20" rx="4" fill="#fff8e8" opacity="0.8"/>
<rect x="1040" y="14" width="260" height="20" rx="4" fill="#fff8e8" opacity="0.8"/>
<polygon points="300,34 560,34 640,420 220,420" fill="url(#g-light)" opacity="0.5"/>
<polygon points="1040,34 1300,34 1380,420 960,420" fill="url(#g-light)" opacity="0.5"/>
<!-- 窓 -->
<rect x="56" y="104" width="308" height="340" rx="4" fill="#8a8172"/>
<rect x="68" y="116" width="284" height="316" fill="url(#g-sky)"/>
<rect x="90" y="330" width="40" height="102" fill="#5d6a80" opacity="0.6"/>
<rect x="140" y="300" width="56" height="132" fill="#56627a" opacity="0.6"/>
<rect x="210" y="350" width="36" height="82" fill="#5d6a80" opacity="0.6"/>
<rect x="260" y="315" width="60" height="117" fill="#4f5b72" opacity="0.6"/>
${blinds()}
<rect x="206" y="116" width="8" height="316" fill="#8a8172"/>
<!-- ホワイトボード -->
<rect x="548" y="84" width="504" height="262" rx="6" fill="#9aa1a8"/>
<rect x="558" y="94" width="484" height="242" fill="#f7f8f6"/>
<rect x="580" y="340" width="440" height="10" rx="3" fill="#8a9097"/>
<rect x="620" y="334" width="28" height="7" rx="2" fill="#2d5fa8"/>
<rect x="656" y="334" width="28" height="7" rx="2" fill="#b33a3a"/>
<text id="wb-title" x="800" y="150" text-anchor="middle" class="wb-text wb-head"></text>
<text id="wb-sub" x="800" y="196" text-anchor="middle" class="wb-text wb-sub"></text>
<path d="M600 246 q40 -12 80 0 t80 0 M600 282 q30 -10 60 0 t60 0 t60 0 M860 252 l120 0 M860 286 l90 0" stroke="#7b8fb3" stroke-width="3" fill="none" opacity="0.45"/>
<!-- 時計 -->
<circle cx="1300" cy="150" r="38" fill="#f4f1ea" stroke="#6f6658" stroke-width="6"/>
<line x1="1300" y1="150" x2="1300" y2="124" stroke="#333" stroke-width="4" stroke-linecap="round"/>
<line id="clock-min" x1="1300" y1="150" x2="1322" y2="160" stroke="#333" stroke-width="3" stroke-linecap="round"/>
<!-- 観葉植物 -->
<path d="M1500 470 q-40 -120 -10 -200 q20 60 18 120 q10 -110 60 -150 q-10 90 -40 160 q50 -60 80 -60 q-40 60 -80 130z" fill="#4c6b4a"/>
<rect x="1470" y="440" width="80" height="60" rx="6" fill="#6d5a48"/>
<!-- 参加者 -->
<g id="people"></g>
<!-- 机 -->
<polygon points="110,${TABLE_Y} 1490,${TABLE_Y} 1900,900 -300,900" fill="url(#g-table)"/>
<polygon points="110,${TABLE_Y} 1490,${TABLE_Y} 1500,${TABLE_Y + 6} 100,${TABLE_Y + 6}" fill="#8b6a50"/>
<g id="plates"></g>
<!-- 机上の小物 -->
<g opacity="0.9">
  <rect x="150" y="510" width="120" height="80" rx="3" fill="#ecebe6" transform="rotate(-8 210 550)"/>
  <rect x="1330" y="520" width="110" height="78" rx="3" fill="#ecebe6" transform="rotate(6 1385 560)"/>
  <ellipse cx="300" cy="610" rx="26" ry="9" fill="#2b211a"/>
  <rect x="276" y="576" width="48" height="36" rx="5" fill="#f1efe9"/>
  <ellipse cx="1290" cy="630" rx="26" ry="9" fill="#2b211a"/>
  <rect x="1266" y="596" width="48" height="36" rx="5" fill="#2f4a6b"/>
</g>
<rect width="1600" height="900" fill="url(#g-vignette)" pointer-events="none"/>`;
  }

  /** シルエット 1 人分（原点＝机の縁の中心） */
  function person(look) {
    const body = 'M-80 6 C-80 -52 -56 -80 -20 -86 L20 -86 C56 -80 80 -52 80 6 Z';
    const neck = '<rect x="-15" y="-106" width="30" height="26" rx="8"/>';
    const head = '<ellipse cx="0" cy="-142" rx="33" ry="39"/>';
    let back = '', front = '', extra = '';
    switch (look) {
      case 'f-long':
        back = '<path d="M-40 -146 C-44 -196 44 -196 40 -146 L46 -82 C20 -74 -20 -74 -46 -82 Z"/>';
        break;
      case 'f-bob':
        back = '<path d="M-41 -146 C-44 -196 44 -196 41 -146 L42 -108 C20 -100 -20 -100 -42 -108 Z"/>';
        break;
      case 'f-bun':
        back = '<circle cx="0" cy="-190" r="20"/>';
        front = '<path d="M-35 -150 C-36 -188 36 -188 35 -150 C28 -170 -28 -170 -35 -150 Z"/>';
        break;
      case 'm-older':
        front = '<path d="M-35 -136 C-38 -150 -34 -160 -30 -158 L-30 -132 Z M35 -136 C38 -150 34 -160 30 -158 L30 -132 Z"/>';
        extra = '<path d="M-22 -146 h16 M6 -146 h16" stroke="#9aa6b8" stroke-width="2.5" opacity="0.7"/>';
        break;
      case 'm-glasses':
        front = '<path d="M-35 -146 C-38 -190 38 -190 35 -146 C30 -168 -30 -168 -35 -146 Z"/>';
        extra = '<rect x="-25" y="-150" width="20" height="12" rx="4" fill="none" stroke="#9aa6b8" stroke-width="2.5" opacity="0.75"/><rect x="5" y="-150" width="20" height="12" rx="4" fill="none" stroke="#9aa6b8" stroke-width="2.5" opacity="0.75"/>';
        break;
      case 'm-young':
        front = '<path d="M-36 -142 C-42 -194 40 -200 37 -146 C30 -176 -6 -170 -36 -142 Z"/>';
        break;
      default: // m-short
        front = '<path d="M-35 -146 C-38 -190 38 -190 35 -146 C30 -168 -30 -168 -35 -146 Z"/>';
    }
    return `${back}${body}${neck}${head}${front}${extra}`;
  }

  function init(el) {
    svg = el;
    svg.setAttribute('viewBox', '0 0 1600 900');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.innerHTML = background();
    const d = new Date();
    const ang = (d.getMinutes() / 60) * Math.PI * 2;
    const m = svg.querySelector('#clock-min');
    m.setAttribute('x2', 1300 + Math.sin(ang) * 30);
    m.setAttribute('y2', 150 - Math.cos(ang) * 30);
  }

  function setBoard(title, sub) {
    svg.querySelector('#wb-title').textContent = title || '';
    svg.querySelector('#wb-sub').textContent = sub || '';
  }

  /** speakers: [{id, name, look}] */
  function setPeople(speakers) {
    const g = svg.querySelector('#people');
    const plates = svg.querySelector('#plates');
    const n = speakers.length;
    const left = 250, right = 1350;
    let html = '', ph = '';
    speakers.forEach((sp, i) => {
      const x = n === 1 ? 800 : left + ((right - left) * i) / (n - 1);
      const s = 1.22 - (Math.abs(x - 800) / 800) * 0.12;
      const tone = ['#2c333f', '#2f3542', '#2a303b', '#313846', '#2d3340'][i % 5];
      html += `<g class="person" data-id="${esc(sp.id)}" transform="translate(${x} ${TABLE_Y + 2}) scale(${s.toFixed(3)})">
        <rect x="-64" y="-150" width="128" height="160" rx="16" fill="#5a5f68"/>
        <g class="figure" fill="${tone}">${person(sp.look)}</g>
      </g>`;
      ph += `<g class="plate" data-id="${esc(sp.id)}" transform="translate(${x} ${TABLE_Y + 34})">
        <polygon points="-62,-16 62,-16 66,16 -66,16" fill="#f4f1ea"/>
        <polygon points="-66,16 66,16 66,20 -66,20" fill="#cfc8ba"/>
        <text y="7" text-anchor="middle" class="plate-text">${esc(sp.plate || sp.name)}</text>
      </g>`;
    });
    g.innerHTML = html;
    plates.innerHTML = ph;
  }

  function setActive(id) {
    if (!svg) return;
    svg.querySelectorAll('.person.speaking, .plate.speaking').forEach((e) => e.classList.remove('speaking'));
    if (!id) return;
    svg.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((e) => e.classList.add('speaking'));
  }

  return { init, setBoard, setPeople, setActive };
})();
