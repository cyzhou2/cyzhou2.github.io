/* 投掷五子棋 —— 游戏主程序（Canvas 渲染 / 投掷动画 / 对局流程） */
(function () {
  'use strict';

  const E = window.TGEngine;
  const $ = (id) => document.getElementById(id);

  const ui = {
    scoreYou: $('scoreYou'), scoreAi: $('scoreAi'), scoreDraws: $('scoreDraws'),
    soundToggle: $('soundToggle'), soundIcon: $('soundIcon'), soundWave: $('soundWave'),
    roundChip: $('roundChip'), turnPill: $('turnPill'), turnStone: $('turnStone'), turnText: $('turnText'),
    metaThrows: $('metaThrows'), metaCollisions: $('metaCollisions'),
    canvasShell: $('canvasShell'), canvas: $('boardCanvas'), canvasTip: $('canvasTip'),
    toast: $('toast'), nextInline: $('nextInline'),
    statusTitle: $('statusTitle'), statusSub: $('statusSub'), liveDot: $('liveDot'),
    youCard: $('youCard'), youDisc: $('youDisc'), youColor: $('youColor'), youFirst: $('youFirst'),
    aiCard: $('aiCard'), aiDisc: $('aiDisc'), aiColor: $('aiColor'), aiFirst: $('aiFirst'),
    throwBtn: $('throwBtn'), throwHint: $('throwHint'),
    seriesLine: $('seriesLine'), settingsBtn: $('settingsBtn'), settingsBtnFoot: $('settingsBtnFoot'),
    settingsOverlay: $('settingsOverlay'), settingsCloseBtn: $('settingsCloseBtn'),
    settingsResumeBtn: $('settingsResumeBtn'), settingsClearStats: $('settingsClearStats'),
    settingsAvgRadius: $('settingsAvgRadius'), settingsAiBase: $('settingsAiBase'),
    statsSample: $('statsSample'), difficultyHint: $('difficultyHint'),
    difficultyBtns: Array.from(document.querySelectorAll('.difficulty-btn')),
    overlay: $('resultOverlay'), resultKicker: $('resultKicker'), resultMedal: $('resultMedal'),
    resultTitle: $('resultTitle'), resultDesc: $('resultDesc'), resultYou: $('resultYou'), resultAi: $('resultAi'),
    nextRoundBtn: $('nextRoundBtn'), nextRoundHint: $('nextRoundHint'), inspectBtn: $('inspectBtn'),
    pauseBtn: $('pauseBtn'), restartBtn: $('restartBtn'),
    pauseBtnSide: $('pauseBtnSide'), restartBtnSide: $('restartBtnSide'), compactRound: $('compactRound'),
    pauseOverlay: $('pauseOverlay'), pauseTitle: $('pauseTitle'), pauseDesc: $('pauseDesc'),
    pauseMenu: $('pauseMenu'), pauseConfirm: $('pauseConfirm'),
    pauseResumeBtn: $('pauseResumeBtn'), pauseResumeHint: $('pauseResumeHint'),
    pauseRestartBtn: $('pauseRestartBtn'), pauseConfirmBtn: $('pauseConfirmBtn'),
    pauseCancelBtn: $('pauseCancelBtn'), pauseShortcuts: $('pauseShortcuts'),
    cheatOverlay: $('cheatOverlay'), cheatCloseBtn: $('cheatCloseBtn'),
    cheatResumeBtn: $('cheatResumeBtn'), cheatRadius: $('cheatRadius'),
    cheatRadiusValue: $('cheatRadiusValue'), cheatDefaultLabel: $('cheatDefaultLabel'),
  };

  const ctx = ui.canvas.getContext('2d');
  const boardLayer = document.createElement('canvas');
  const LETTERS = 'ABCDEFGHJKLMNOPQRST';
  const STORAGE_SERIES = 'throw-gomoku-series-v1';
  const STORAGE_SOUND = 'throw-gomoku-sound-v1';
  const STORAGE_DIFFICULTY = 'throw-gomoku-difficulty-v1';
  const DIFFICULTIES = {
    novice: { label: '新手', hint: '现有启发式', radiusFactor: 1.0 },
    veteran: { label: '老手', hint: '标准五子棋 AI', radiusFactor: 0.8 },
    master: { label: '大师', hint: '更深层搜索', radiusFactor: 0.65 },
  };
  let difficulty = loadDifficulty();

  let CW = 600, CH = 600, DPR = 1, pad = 38, cell = 29;
  let boardLayerReady = false;

  const G = {
    board: E.createBoard(),
    round: 1,
    humanColor: E.BLACK,
    aiColor: E.WHITE,
    turn: 'human',
    phase: 'aim',
    lastMove: null,
    winInfo: null,
    result: null,
    stats: { throws: 0, collisions: 0, hits: 0 },
    session: 0,
    aiMove: null,
    paused: false,
    pauseStarted: 0,
    cheatOpen: false,
    throwRadius: E.AIM_RING,
    charging: false,
    chargeStart: 0,
    aimRadius: E.AIM_RING,
    settingsOpen: false,
    settingsWasPaused: false,
  };

  const pointer = {
    x: 0, y: 0, over: false, active: false, id: null,
    last: { x: 9, y: 9 },
  };

  const view = {
    aim: null,       // {x,y,who,visible}
    aiAim: null,
    showTip: true,
  };

  const fx = {
    flight: null,
    fall: null,
    thrown: null,
    offsets: new Map(),
    particles: [],
    rings: [],
    shake: null,
  };

  const series = loadSeries();

  /* ---------------- audio ---------------- */
  const Sound = (() => {
    let ac = null;
    let master = null;
    let noiseBuf = null;
    let muted = loadSoundMuted();

    function ensure() {
      if (muted) return null;
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = 0.55;
        master.connect(ac.destination);
        const len = Math.floor(ac.sampleRate * 1.2);
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    }

    function tone(freq, dur, type, vol, slideTo, delay) {
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + (delay || 0);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }

    function noise(dur, vol, type, freq, delay, q) {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const t0 = c.currentTime + (delay || 0);
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const f = c.createBiquadFilter();
      f.type = type || 'bandpass';
      f.frequency.setValueAtTime(freq || 1000, t0);
      if (q) f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f).connect(g).connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
    }

    return {
      unlock: ensure,
      isMuted: () => muted,
      setMuted(v) {
        muted = !!v;
        try { localStorage.setItem(STORAGE_SOUND, muted ? '1' : '0'); } catch (e) {}
        if (!muted) ensure();
      },
      whoosh() {
        noise(0.34, 0.12, 'bandpass', 620, 0, 1.4);
        tone(180, 0.3, 'sine', 0.05, 420);
      },
      thud(power) {
        const p = power == null ? 1 : power;
        tone(112, 0.2, 'sine', 0.2 * p, 48);
        noise(0.09, 0.14 * p, 'lowpass', 900);
      },
      clack(power) {
        const p = power == null ? 1 : power;
        noise(0.045, 0.12 * p, 'highpass', 1500);
        tone(780, 0.05, 'triangle', 0.05 * p, 500);
      },
      crash() {
        noise(0.22, 0.22, 'bandpass', 700, 0, 0.8);
        tone(90, 0.3, 'sine', 0.2, 40);
        noise(0.06, 0.12, 'highpass', 2400, 0.02);
        noise(0.07, 0.09, 'highpass', 2000, 0.11);
      },
      miss() {
        tone(260, 0.34, 'sine', 0.07, 90);
      },
      win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.6, 'sine', 0.1, null, i * 0.1));
      },
      lose() {
        [392, 329.63, 261.63].forEach((f, i) => tone(f, 0.7, 'triangle', 0.08, null, i * 0.14));
      },
      draw() {
        [392, 493.88].forEach((f, i) => tone(f, 0.6, 'sine', 0.07, null, i * 0.16));
      },
      ui() { tone(640, 0.05, 'sine', 0.03); },
    };
  })();

  function loadSeries() {
    const fallback = { you: 0, ai: 0, draws: 0, round: 1, radiusSum: 0, radiusCount: 0 };
    try {
      const raw = localStorage.getItem(STORAGE_SERIES);
      if (!raw) return fallback;
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return fallback;
      return {
        you: clampInt(s.you, 0, 999),
        ai: clampInt(s.ai, 0, 999),
        draws: clampInt(s.draws, 0, 999),
        round: clampInt(s.round, 1, 999),
        radiusSum: Math.max(0, Number(s.radiusSum) || 0),
        radiusCount: clampInt(s.radiusCount, 0, 999999),
      };
    } catch (e) { return fallback; }
  }

  function loadDifficulty() {
    try {
      const v = localStorage.getItem(STORAGE_DIFFICULTY);
      return DIFFICULTIES[v] ? v : 'novice';
    } catch (e) { return 'novice'; }
  }

  function saveDifficulty() {
    try { localStorage.setItem(STORAGE_DIFFICULTY, difficulty); } catch (e) {}
  }

  function playerAvgRadius() {
    if (!series.radiusCount) return E.AIM_RING;
    return series.radiusSum / series.radiusCount;
  }

  function aiBaseRadius() {
    const factor = (DIFFICULTIES[difficulty] || DIFFICULTIES.novice).radiusFactor;
    return clamp(playerAvgRadius() * factor, 0.55, 2.2);
  }

  function recordHumanRadius(radius) {
    if (!Number.isFinite(radius) || radius <= 0) return;
    series.radiusSum += radius;
    series.radiusCount += 1;
    saveSeries();
  }

  function loadSoundMuted() {
    try { return localStorage.getItem(STORAGE_SOUND) === '1'; } catch (e) { return false; }
  }

  function clampInt(v, lo, hi) {
    v = Math.floor(Number(v));
    if (!Number.isFinite(v)) return lo;
    return Math.min(hi, Math.max(lo, v));
  }

  /* ---------------- small helpers ---------------- */
  function isLandscape() {
    return window.innerWidth > window.innerHeight;
  }

  /** 暂停感知的等待：暂停期间不计时，不触发后续动作 */
  function delay(ms) {
    return new Promise((resolve) => {
      let remaining = ms;
      let last = performance.now();
      function tick(now) {
        if (!G.paused) remaining -= now - last;
        last = now;
        if (remaining <= 0) resolve();
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const keyOf = (x, y) => x + ',' + y;
  const pxOf = (gx) => pad + gx * cell;
  const pyOf = (gy) => pad + gy * cell;
  const coordName = (x, y) => LETTERS[x] + (y + 1);

  function tween(duration, update) {
    return new Promise((resolve) => {
      let elapsed = 0;
      let last = performance.now();
      function step(now) {
        if (!G.paused) elapsed += now - last;
        last = now;
        const t = Math.min(1, elapsed / duration);
        update(t, now);
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      }
      requestAnimationFrame(step);
    });
  }

  function roundedPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  /* ---------------- canvas size / static board ---------------- */
  function resizeCanvas() {
    const rect = ui.canvasShell.getBoundingClientRect();
    const size = Math.max(260, Math.floor(rect.width));
    if (size === CW && boardLayerReady) return;
    CW = size;
    CH = size;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    ui.canvas.width = Math.round(CW * DPR);
    ui.canvas.height = Math.round(CH * DPR);
    pad = Math.max(26, Math.round(CW * 0.061));
    cell = (CW - pad * 2) / (E.SIZE - 1);
    buildBoardLayer();
  }

  function buildBoardLayer() {
    boardLayer.width = Math.round(CW * DPR);
    boardLayer.height = Math.round(CH * DPR);
    const b = boardLayer.getContext('2d');
    b.setTransform(DPR, 0, 0, DPR, 0, 0);
    b.clearRect(0, 0, CW, CH);

    // 木纹底色
    const wood = b.createLinearGradient(0, 0, CW, CH);
    wood.addColorStop(0, '#e9c893');
    wood.addColorStop(0.42, '#dcb173');
    wood.addColorStop(0.74, '#cf9d5c');
    wood.addColorStop(1, '#c08a4c');
    b.fillStyle = wood;
    b.fillRect(0, 0, CW, CH);

    const glow = b.createRadialGradient(CW * 0.42, CH * 0.32, CW * 0.05, CW * 0.5, CH * 0.45, CW * 0.78);
    glow.addColorStop(0, 'rgba(255, 239, 204, .34)');
    glow.addColorStop(0.55, 'rgba(255, 226, 175, .08)');
    glow.addColorStop(1, 'rgba(98, 58, 20, .16)');
    b.fillStyle = glow;
    b.fillRect(0, 0, CW, CH);

    // 木纹线条
    b.save();
    roundedPath(b, 0, 0, CW, CH, 18);
    b.clip();
    const rnd = mulberry32(918273);
    for (let i = 0; i < 74; i++) {
      const y0 = rnd() * CH;
      const amp = 2 + rnd() * 10;
      const slope = (rnd() - 0.5) * 20;
      b.beginPath();
      b.moveTo(-20, y0);
      b.bezierCurveTo(CW * 0.3, y0 + amp + slope, CW * 0.62, y0 - amp * 0.7 + slope, CW + 20, y0 + slope * 0.6);
      b.strokeStyle = 'rgba(92, 55, 20, ' + (0.03 + rnd() * 0.07).toFixed(3) + ')';
      b.lineWidth = 0.6 + rnd() * 1.3;
      b.stroke();
    }
    b.restore();

    // 四周暗角
    const vign = b.createRadialGradient(CW * 0.5, CH * 0.5, CW * 0.3, CW * 0.5, CH * 0.5, CW * 0.78);
    vign.addColorStop(0, 'rgba(56, 31, 8, 0)');
    vign.addColorStop(0.76, 'rgba(56, 31, 8, .04)');
    vign.addColorStop(1, 'rgba(45, 24, 6, .3)');
    b.fillStyle = vign;
    b.fillRect(0, 0, CW, CH);

    // 棋盘格线
    const gx0 = pad, gy0 = pad, gx1 = pad + 18 * cell, gy1 = pad + 18 * cell;
    b.strokeStyle = 'rgba(74, 45, 19, .52)';
    b.lineWidth = 1;
    for (let i = 0; i < E.SIZE; i++) {
      const x = pad + i * cell;
      const y = pad + i * cell;
      b.beginPath(); b.moveTo(x, gy0); b.lineTo(x, gy1); b.stroke();
      b.beginPath(); b.moveTo(gx0, y); b.lineTo(gx1, y); b.stroke();
    }
    b.strokeStyle = 'rgba(62, 37, 13, .8)';
    b.lineWidth = 1.6;
    b.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);

    // 外框
    b.strokeStyle = 'rgba(72, 43, 16, .3)';
    b.lineWidth = 1;
    b.strokeRect(gx0 - cell * 0.42, gy0 - cell * 0.42, (gx1 - gx0) + cell * 0.84, (gy1 - gy0) + cell * 0.84);
    b.strokeStyle = 'rgba(255, 241, 214, .2)';
    b.strokeRect(gx0 - cell * 0.5, gy0 - cell * 0.5, (gx1 - gx0) + cell, (gy1 - gy0) + cell);

    // 星位
    const stars = [[3, 3], [9, 3], [15, 3], [3, 9], [9, 9], [15, 9], [3, 15], [9, 15], [15, 15]];
    b.fillStyle = 'rgba(61, 37, 14, .78)';
    for (const [sx, sy] of stars) {
      b.beginPath();
      b.arc(pad + sx * cell, pad + sy * cell, Math.max(2, cell * 0.085), 0, Math.PI * 2);
      b.fill();
    }

    // 坐标
    const font = Math.max(8, Math.round(cell * 0.31));
    b.font = '500 ' + font + 'px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
    b.textAlign = 'center';
    b.textBaseline = 'middle';
    b.fillStyle = 'rgba(73, 45, 18, .56)';
    for (let i = 0; i < E.SIZE; i++) {
      b.fillText(LETTERS[i], pad + i * cell, pad * 0.45);
      b.fillText(String(i + 1), pad * 0.42, pad + i * cell);
    }

    // 内侧柔光
    const inner = b.createLinearGradient(0, 0, 0, CH);
    inner.addColorStop(0, 'rgba(255,255,255,.08)');
    inner.addColorStop(0.1, 'rgba(255,255,255,0)');
    b.fillStyle = inner;
    b.fillRect(0, 0, CW, CH);

    boardLayerReady = true;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- drawing primitives ---------------- */
  function drawStone(c, cx, cy, color, opt) {
    opt = opt || {};
    const r = cell * 0.445;
    const scale = opt.scale == null ? 1 : opt.scale;
    const alpha = opt.alpha == null ? 1 : opt.alpha;
    if (alpha <= 0.001) return;
    c.save();
    c.globalAlpha *= alpha;
    c.translate(cx, cy);
    if (opt.rot) c.rotate(opt.rot);
    c.scale(scale, scale);

    if (!opt.flat) {
      const sh = c.createRadialGradient(0, r * 0.48, r * 0.1, 0, r * 0.48, r * 1.25);
      sh.addColorStop(0, 'rgba(52, 31, 11, .34)');
      sh.addColorStop(0.65, 'rgba(52, 31, 11, .14)');
      sh.addColorStop(1, 'rgba(52, 31, 11, 0)');
      c.fillStyle = sh;
      c.beginPath();
      c.ellipse(0.5, r * 0.48, r * 1.08, r * 0.58, 0, 0, Math.PI * 2);
      c.fill();
    }

    if (opt.glow) {
      const gl = c.createRadialGradient(0, 0, r * 0.65, 0, 0, r * 2.2);
      gl.addColorStop(0, 'rgba(247, 206, 136, .52)');
      gl.addColorStop(0.55, 'rgba(247, 206, 136, .16)');
      gl.addColorStop(1, 'rgba(247, 206, 136, 0)');
      c.fillStyle = gl;
      c.beginPath();
      c.arc(0, 0, r * 2.2, 0, Math.PI * 2);
      c.fill();
    }

    const g = c.createRadialGradient(-r * 0.36, -r * 0.4, r * 0.04, 0, 0, r * 1.12);
    if (color === E.BLACK) {
      g.addColorStop(0, '#68727f');
      g.addColorStop(0.16, '#3f4650');
      g.addColorStop(0.48, '#1e2229');
      g.addColorStop(0.82, '#080a0d');
      g.addColorStop(1, '#040507');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, '#fbf6eb');
      g.addColorStop(0.66, '#efe4d1');
      g.addColorStop(0.9, '#d8c7ab');
      g.addColorStop(1, '#c4b091');
    }
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    c.lineWidth = Math.max(1, cell * 0.022);
    c.strokeStyle = color === E.BLACK ? 'rgba(196, 209, 226, .16)' : 'rgba(102, 78, 45, .4)';
    c.stroke();

    // 右下缘的反光
    c.beginPath();
    c.arc(0, 0, r * 0.88, Math.PI * 0.16, Math.PI * 0.84);
    c.strokeStyle = color === E.BLACK ? 'rgba(200, 218, 240, .12)' : 'rgba(255, 255, 255, .5)';
    c.lineWidth = Math.max(1, cell * 0.035);
    c.stroke();

    // 高光
    const hg = c.createRadialGradient(-r * 0.34, -r * 0.4, 0, -r * 0.34, -r * 0.4, r * 0.56);
    hg.addColorStop(0, color === E.BLACK ? 'rgba(208, 222, 240, .3)' : 'rgba(255, 255, 255, .92)');
    hg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = hg;
    c.beginPath();
    c.ellipse(-r * 0.35, -r * 0.4, r * 0.43, r * 0.27, -0.6, 0, Math.PI * 2);
    c.fill();

    if (opt.glow) {
      c.beginPath();
      c.arc(0, 0, r * 1.08, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(255, 224, 164, .82)';
      c.lineWidth = Math.max(1.4, cell * 0.055);
      c.shadowColor = 'rgba(255, 199, 108, .85)';
      c.shadowBlur = cell * 0.45;
      c.stroke();
    }

    if (opt.ghost) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.setLineDash([3, 4]);
      c.strokeStyle = 'rgba(55, 32, 11, .52)';
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(255, 248, 230, .9)';
      c.lineWidth = 1;
      c.stroke();
    }
    c.restore();
  }

  function drawAim(c, aim, now) {
    if (!aim) return;
    const x = pxOf(aim.x);
    const y = pyOf(aim.y);
    const displayRadius = Number.isFinite(aim.radius) ? aim.radius : (aim.who === 'ai' ? G.throwRadius : (G.charging ? G.aimRadius : G.throwRadius));
    const ring = displayRadius * cell;
    const isAI = aim.who === 'ai';
    const chargeInfo = !isAI && G.charging
      ? E.throwRangeInfo(performance.now() - G.chargeStart, G.throwRadius)
      : null;
    const atMin = !!(chargeInfo && chargeInfo.phase === 'min');
    const atMax = !!(chargeInfo && chargeInfo.phase === 'max');
    const rgb = isAI ? '131, 192, 173' : (atMin ? '131, 216, 183' : (atMax ? '228, 132, 100' : '240, 190, 109'));
    const danger = !isAI && E.collisionRisk(G.board, aim.x, aim.y);
    const nearEdge = !isAI && (aim.x < 0.7 || aim.x > 18.3 || aim.y < 0.7 || aim.y > 18.3);

    c.save();
    c.translate(x, y);

    // 淡淡的内部区域 + 明显的环带，让它看起来像“散布范围”而不是预测点
    const fill = c.createRadialGradient(0, 0, ring * 0.35, 0, 0, ring * 1.03);
    fill.addColorStop(0, 'rgba(' + rgb + ', .035)');
    fill.addColorStop(0.76, 'rgba(' + rgb + ', .05)');
    fill.addColorStop(0.91, 'rgba(' + rgb + ', .17)');
    fill.addColorStop(1, 'rgba(' + rgb + ', 0)');
    c.fillStyle = fill;
    c.beginPath();
    c.arc(0, 0, ring * 1.03, 0, Math.PI * 2);
    c.fill();

    // 粗描边范围框：静态深色底盘 + 缓慢旋转的高亮虚线
    c.strokeStyle = 'rgba(58, 33, 12, .42)';
    c.lineWidth = 3.4;
    c.beginPath();
    c.arc(0, 0, ring, 0, Math.PI * 2);
    c.stroke();

    c.save();
    c.rotate((now || 0) / 11000);
    c.setLineDash([Math.max(8, cell * 0.24), Math.max(6, cell * 0.15)]);
    c.lineDashOffset = 0;
    c.strokeStyle = 'rgba(255, 234, 196, .96)';
    c.lineWidth = 2.1;
    c.beginPath();
    c.arc(0, 0, ring, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // 环上的刻度，强化“范围刻度尺”的感觉
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const inner = i % 3 === 0 ? 0.88 : 0.935;
      const outer = 1.055;
      for (const pass of [0, 1]) {
        c.strokeStyle = pass === 0 ? 'rgba(58, 33, 12, .34)' : 'rgba(255, 239, 208, .82)';
        c.lineWidth = pass === 0 ? 3 : 1.2;
        c.beginPath();
        c.moveTo(Math.cos(a) * ring * inner, Math.sin(a) * ring * inner);
        c.lineTo(Math.cos(a) * ring * outer, Math.sin(a) * ring * outer);
        c.stroke();
      }
    }

    c.strokeStyle = 'rgba(' + rgb + ', .42)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.arc(0, 0, ring * 0.4, 0, Math.PI * 2);
    c.stroke();

    // 十字准星
    for (const pass of [0, 1]) {
      c.strokeStyle = pass === 0 ? 'rgba(61, 36, 13, .32)' : 'rgba(255, 235, 196, .94)';
      c.lineWidth = pass === 0 ? 2.6 : 1.1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        c.beginPath();
        c.moveTo(dx * ring * 0.6, dy * ring * 0.6);
        c.lineTo(dx * ring * 0.92, dy * ring * 0.92);
        c.stroke();
      }
    }
    c.fillStyle = 'rgba(' + rgb + ', .95)';
    c.beginPath();
    c.arc(0, 0, Math.max(2, cell * 0.065), 0, Math.PI * 2);
    c.fill();
    c.restore();

    const snap = E.snapToGrid(aim.x, aim.y);
    if (snap.valid) {
      const sx = pxOf(snap.x);
      const sy = pyOf(snap.y);
      const occupied = G.board[E.idx(snap.x, snap.y)] !== E.EMPTY;
      const col = occupied ? '220, 115, 88' : rgb;

      c.save();
      c.translate(sx, sy);
      const half = cell * 0.48;
      roundedPath(c, -half, -half, half * 2, half * 2, cell * 0.12);
      c.strokeStyle = 'rgba(' + col + ', ' + (occupied ? '.88' : '.25') + ')';
      c.lineWidth = occupied ? 1.8 : 1;
      c.setLineDash(occupied ? [4, 3] : []);
      c.stroke();
      c.setLineDash([]);

      if (!occupied) {
        drawStone(c, 0, 0, G.turn === 'human' ? G.humanColor : G.aiColor, {
          alpha: 0.09, ghost: true, flat: true,
        });
      } else {
        c.fillStyle = 'rgba(220, 115, 88, .95)';
        c.beginPath();
        c.arc(half * 0.78, -half * 0.78, Math.max(2, cell * 0.055), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // 提示文字：在上下左右四个候选位置里，挑一个最不挡棋子的
    const label = isAI
      ? 'AI 目标'
      : (atMin ? '最准窗口 · 松手!' : (danger ? '碰撞风险' : (nearEdge ? '近边 · 可能出界' : '范围 ' + displayRadius.toFixed(1) + ' 格')));
    const labelW = Math.max(52, label.length * 10.5 + 16);
    const labelH = 18;
    let best = { cx: x, cy: y - ring - 14, score: -1 };
    const cands = [
      { cx: x, cy: y - ring - 16 },
      { cx: x, cy: y + ring + 16 },
      { cx: x - ring - labelW / 2 - 12, cy: y },
      { cx: x + ring + labelW / 2 + 12, cy: y },
    ];
    for (const cand of cands) {
      const cx = clamp(cand.cx, labelW / 2 + 6, CW - labelW / 2 - 6);
      const cy = clamp(cand.cy, 12, CH - 12);
      let minD = Infinity;
      for (let sy = 0; sy < E.SIZE; sy++) {
        for (let sx = 0; sx < E.SIZE; sx++) {
          if (G.board[E.idx(sx, sy)] === E.EMPTY) continue;
          const dx = Math.max(0, Math.abs(pxOf(sx) - cx) - labelW / 2);
          const dy = Math.max(0, Math.abs(pyOf(sy) - cy) - labelH / 2);
          minD = Math.min(minD, Math.hypot(dx, dy));
        }
      }
      if (minD > best.score) best = { cx, cy, score: minD };
    }
    const ly = best.cy;
    c.save();
    c.font = '500 9px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    roundedPath(c, best.cx - labelW / 2, ly - 9, labelW, 18, 9);
    c.fillStyle = 'rgba(14, 17, 21, .78)';
    c.fill();
    c.strokeStyle = 'rgba(' + (danger ? '220, 115, 88' : rgb) + ', .28)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = danger
      ? 'rgba(255, 196, 177, .97)'
      : (atMin ? 'rgba(203, 255, 231, .98)' : 'rgba(255, 240, 214, .9)');
    c.fillText(label, best.cx, ly);
    c.restore();
  }

  function drawFlight(c, now) {
    const f = fx.flight;
    if (!f) return;
    const t = f.t;
    const e = t * t * (3 - 2 * t);
    const x = lerp(f.from.x, f.to.x, e);
    const baseY = lerp(f.from.y, f.to.y, e);
    const z = Math.sin(Math.PI * t) * cell * 3.2;
    const scale = 1 + z / (cell * 9);

    // 落点影子
    c.save();
    const sh = c.createRadialGradient(f.to.x, f.to.y, 1, f.to.x, f.to.y, cell * 0.72);
    sh.addColorStop(0, 'rgba(50, 30, 9, ' + (0.08 + t * 0.2) + ')');
    sh.addColorStop(1, 'rgba(50, 30, 9, 0)');
    c.fillStyle = sh;
    c.beginPath();
    c.ellipse(f.to.x, f.to.y + cell * 0.12, cell * 0.58 * (0.55 + t * 0.45), cell * 0.24 * (0.55 + t * 0.45), 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 拖影
    for (let i = 3; i >= 1; i--) {
      const tt = Math.max(0, t - i * 0.045);
      const ee = tt * tt * (3 - 2 * tt);
      const tx = lerp(f.from.x, f.to.x, ee);
      const ty = lerp(f.from.y, f.to.y, ee) - Math.sin(Math.PI * tt) * cell * 3.2;
      drawStone(c, tx, ty, f.color, { alpha: 0.07 * (4 - i), flat: true, scale: scale * (1 - i * 0.035) });
    }
    drawStone(c, x, baseY - z, f.color, { flat: true, scale, rot: Math.sin(t * 5) * 0.2, alpha: 0.98 });
  }

  function drawFall(c) {
    const f = fx.fall;
    if (!f) return;
    const t = f.t;
    c.save();
    c.globalAlpha = Math.max(0, 1 - t);
    drawStone(c, pxOf(f.x), pyOf(f.y) + t * cell * 1.5, f.color, {
      flat: true, scale: 1 - t * 0.45, rot: t * 0.9,
    });
    c.font = '700 ' + Math.round(cell * 0.5) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(170, 47, 31, ' + (0.85 * (1 - t)) + ')';
    c.fillText('出界', pxOf(f.x), pyOf(f.y) - cell * 0.82 - t * cell * 0.4);
    c.restore();
  }

  function drawThrown(c) {
    const p = fx.thrown;
    if (!p) return;
    drawStone(c, pxOf(p.x), pyOf(p.y), p.color, { flat: false, rot: p.rot || 0 });
  }

  function addRing(x, y, dur, r0, r1, color) {
    fx.rings.push({ x, y, start: performance.now(), dur, r0, r1, color });
  }

  function spawnDust(x, y, n, color, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (16 + Math.random() * 105) * (power || 1);
      fx.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 16,
        g: 160 + Math.random() * 90, size: 1.5 + Math.random() * 3.4,
        life: 0.6 + Math.random() * 0.65, max: 1.25,
        color: i % 4 === 0 ? 'rgba(102, 61, 23, .55)' : (color || 'rgba(230, 198, 146, .9)'),
      });
    }
  }

  function spawnSpark(x, y, color) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 160;
    fx.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      g: 80, size: 1 + Math.random() * 1.8,
      life: 0.5 + Math.random() * 0.7, max: 1.2,
      color: color || 'rgba(247, 209, 144, .95)',
    });
  }

  function shake(power, dur) {
    fx.shake = { power, start: performance.now(), dur };
  }

  function updateParticles(dt) {
    if (!fx.particles.length) return;
    for (const p of fx.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.g * dt;
      p.vx *= 0.985;
    }
    fx.particles = fx.particles.filter((p) => p.life > 0);
  }

  function drawParticles(c) {
    for (const p of fx.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawRings(c, now) {
    for (let i = fx.rings.length - 1; i >= 0; i--) {
      const r = fx.rings[i];
      const t = (now - r.start) / r.dur;
      if (t >= 1) { fx.rings.splice(i, 1); continue; }
      const e = easeOutCubic(t);
      c.globalAlpha = (1 - t) * 0.75;
      c.strokeStyle = r.color;
      c.lineWidth = Math.max(1, 3 * (1 - t));
      c.beginPath();
      c.arc(r.x, r.y, lerp(r.r0, r.r1, e), 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function drawWinLine(c, now) {
    const win = G.winInfo;
    if (!win) return;
    const a = win.cells[0];
    const b = win.cells[win.cells.length - 1];
    const x1 = pxOf(a[0]), y1 = pyOf(a[1]);
    const x2 = pxOf(b[0]), y2 = pyOf(b[1]);
    const pulse = 0.65 + Math.sin(now / 260) * 0.2;
    c.save();
    c.strokeStyle = 'rgba(255, 223, 164, ' + (0.32 * pulse) + ')';
    c.lineWidth = cell * 0.46;
    c.lineCap = 'round';
    c.shadowColor = 'rgba(255, 198, 108, .8)';
    c.shadowBlur = cell * 0.8;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.strokeStyle = 'rgba(255, 246, 221, ' + (0.7 * pulse) + ')';
    c.lineWidth = Math.max(1.5, cell * 0.075);
    c.shadowBlur = cell * 0.4;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.restore();
  }

  function drawWinThread(c, now) {
    const win = G.winInfo;
    if (!win) return;
    const a = win.cells[0];
    const b = win.cells[win.cells.length - 1];
    const pulse = 0.7 + Math.sin(now / 240) * 0.22;
    c.save();
    c.strokeStyle = 'rgba(255, 244, 216, ' + pulse + ')';
    c.lineWidth = Math.max(1.8, cell * 0.075);
    c.lineCap = 'round';
    c.shadowColor = 'rgba(255, 206, 120, .9)';
    c.shadowBlur = cell * 0.5;
    c.beginPath();
    c.moveTo(pxOf(a[0]), pyOf(a[1]));
    c.lineTo(pxOf(b[0]), pyOf(b[1]));
    c.stroke();
    c.restore();
  }

  function drawScene(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.save();

    if (fx.shake && now - fx.shake.start < fx.shake.dur) {
      const p = 1 - (now - fx.shake.start) / fx.shake.dur;
      const amp = fx.shake.power * p;
      ctx.translate(Math.sin(now * 0.11) * amp, Math.cos(now * 0.14) * amp);
    }

    ctx.drawImage(boardLayer, 0, 0, CW, CH);
    drawWinLine(ctx, now);

    const winSet = new Set();
    if (G.winInfo) G.winInfo.cells.forEach(([x, y]) => winSet.add(keyOf(x, y)));

    for (let y = 0; y < E.SIZE; y++) {
      for (let x = 0; x < E.SIZE; x++) {
        const color = G.board[E.idx(x, y)];
        if (color === E.EMPTY) continue;
        const k = keyOf(x, y);
        const off = fx.offsets.get(k);
        drawStone(
          ctx,
          pxOf(x) + (off ? off.dx * cell : 0),
          pyOf(y) + (off ? off.dy * cell : 0),
          color,
          {
            rot: off ? off.rot : 0,
            scale: off ? off.scale : 1,
            glow: winSet.has(k),
          }
        );
      }
    }

    drawWinThread(ctx, now);

    if (G.lastMove) {
      const k = keyOf(G.lastMove.x, G.lastMove.y);
      const off = fx.offsets.get(k);
      const lx = pxOf(G.lastMove.x) + (off ? off.dx * cell : 0);
      const ly = pyOf(G.lastMove.y) + (off ? off.dy * cell : 0);
      ctx.save();
      ctx.fillStyle = 'rgba(235, 156, 79, .95)';
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(2, cell * 0.08), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 235, 200, .55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    if (G.phase === 'aim' && G.turn === 'human' && view.aim) drawAim(ctx, view.aim, now);
    if (view.aiAim && (G.phase === 'ai-aim' || G.phase === 'thinking')) drawAim(ctx, view.aiAim, now);

    drawFlight(ctx, now);
    drawThrown(ctx);
    drawFall(ctx);
    drawParticles(ctx);
    drawRings(ctx, now);

    ctx.restore();
  }

  /* ---------------- UI ---------------- */
  let toastTimer = null;

  function showToast(text, type, dur) {
    if (toastTimer) clearTimeout(toastTimer);
    ui.toast.textContent = text;
    ui.toast.className = 'toast show' + (type ? ' ' + type : '');
    toastTimer = setTimeout(() => {
      ui.toast.className = 'toast' + (type ? ' ' + type : '');
    }, dur || 1700);
  }

  function saveSeries() {
    try {
      localStorage.setItem(STORAGE_SERIES, JSON.stringify({
        you: series.you, ai: series.ai, draws: series.draws, round: G.round,
        radiusSum: series.radiusSum, radiusCount: series.radiusCount,
      }));
    } catch (e) {}
  }

  function updateSoundButton() {
    ui.soundToggle.classList.toggle('muted', Sound.isMuted());
    ui.soundToggle.setAttribute('aria-label', Sound.isMuted() ? '开启音效' : '关闭音效');
  }

  function updateStatsUI() {
    ui.metaThrows.textContent = G.stats.throws;
    ui.metaCollisions.textContent = G.stats.collisions;
  }

  function currentSide() {
    if (G.phase === 'over') return null;
    return G.turn;
  }

  function updateHUD() {
    ui.scoreYou.textContent = series.you;
    ui.scoreAi.textContent = series.ai;
    ui.scoreDraws.textContent = '和 ' + series.draws;
    ui.seriesLine.textContent = '你 ' + series.you + ' 胜 · AI ' + series.ai + ' 胜 · 和棋 ' + series.draws +
      ' · 难度 ' + DIFFICULTIES[difficulty].label + ' · 平均半径 ' + playerAvgRadius().toFixed(2);
    ui.roundChip.textContent = '第 ' + G.round + ' 局';
    ui.compactRound.textContent = '第 ' + G.round + ' 局';

    ui.youColor.textContent = E.colorName(G.humanColor) + '棋';
    ui.aiColor.textContent = E.colorName(G.aiColor) + '棋';
    ui.youDisc.className = 'stone-disc ' + (G.humanColor === E.BLACK ? 'black' : 'white');
    ui.aiDisc.className = 'stone-disc ' + (G.aiColor === E.BLACK ? 'black' : 'white');
    ui.youFirst.textContent = G.humanColor === E.BLACK ? '先手' : '后手';
    ui.aiFirst.textContent = G.aiColor === E.BLACK ? '先手' : '后手';

    const side = currentSide();
    ui.youCard.classList.toggle('active', side === 'human');
    ui.aiCard.classList.toggle('active', side === 'ai');

    const turnColor = G.turn === 'human' ? G.humanColor : G.aiColor;
    ui.turnStone.className = 'mini-stone ' + (turnColor === E.BLACK ? 'black' : 'white');
    ui.turnPill.classList.toggle('ai', G.turn === 'ai');
    if (G.phase === 'over') ui.turnText.textContent = '本局结束';
    else if (G.turn === 'human') ui.turnText.textContent = '你执' + E.colorName(G.humanColor);
    else ui.turnText.textContent = 'AI 执' + E.colorName(G.aiColor);

    ui.liveDot.classList.toggle('busy', !G.paused && (G.phase === 'thinking' || G.phase === 'resolving' || G.phase === 'ai-aim'));
    ui.canvas.classList.toggle('ai-turn', G.turn === 'ai' && G.phase !== 'over' && !G.paused);
    ui.canvas.classList.toggle('resolving', G.phase === 'resolving' && !G.paused);
    ui.canvas.classList.toggle('paused', G.paused);
    for (const btn of [ui.pauseBtn, ui.pauseBtnSide]) {
      btn.classList.toggle('active', G.paused);
      btn.disabled = G.phase === 'over';
      btn.setAttribute('aria-label', G.paused ? '继续游戏' : '暂停');
      btn.setAttribute('title', (G.paused ? '继续游戏' : '暂停') + (isLandscape() ? '（P）' : ''));
    }
    for (const btn of [ui.restartBtn, ui.restartBtnSide]) {
      btn.disabled = G.phase === 'over';
      btn.setAttribute('title', '重开本局' + (isLandscape() ? '（R）' : ''));
    }

    let title = '';
    let sub = '';
    if (G.paused) {
      title = '已暂停';
      sub = G.cheatOpen ? '作弊面板打开中，关闭后继续。' : '棋局、投掷动画和 AI 都已冻结。';
    } else if (G.phase === 'over') {
      title = '本局结束';
      if (G.result) {
        if (G.result.kind === 'win') sub = '你执' + E.colorName(G.humanColor) + '，拿下这一局。';
        else if (G.result.kind === 'lose') sub = 'AI 执' + E.colorName(G.aiColor) + '，这一局它赢了。';
        else sub = '棋盘已满，平分秋色。';
      }
    } else if (G.phase === 'resolving') {
      title = G.turn === 'human' ? '投掷中…' : 'AI 投掷中…';
      sub = '落点正在计算，碰撞与吸附会自动完成。';
    } else if (G.phase === 'thinking') {
      title = 'AI 正在计算';
      sub = '难度「' + DIFFICULTIES[difficulty].label + '」：按标准五子棋攻防搜索最佳交叉点…';
    } else if (G.phase === 'ai-aim') {
      title = 'AI 锁定目标';
      sub = G.aiMove ? ('目标 ' + coordName(G.aiMove.x, G.aiMove.y) + '，但投掷仍会随机偏移。') : '准备投掷。';
    } else if (G.turn === 'human') {
      title = '轮到你投掷';
      sub = '你执' + E.colorName(G.humanColor) + '。按住并拖动蓄力，范围圈会伸缩；在最窄的窗口松手更准。';
    }

    ui.statusTitle.textContent = title;
    ui.statusSub.textContent = sub;

    const canThrow = !G.paused && G.phase === 'aim' && G.turn === 'human';
    ui.throwBtn.disabled = !canThrow;
    const label = canThrow ? '投掷' : (G.paused ? '已暂停' : (G.phase === 'over' ? '本局结束' : '等待中'));
    ui.throwBtn.querySelector('span').textContent = label;
    if (canThrow) {
      ui.throwHint.textContent = view.aim
        ? ('瞄准 ' + coordName(clamp(Math.round(view.aim.x), 0, 18), clamp(Math.round(view.aim.y), 0, 18)))
        : '未瞄准 · 将投向天元';
    } else if (G.paused) {
      ui.throwHint.textContent = '棋局已冻结';
    } else if (G.phase === 'resolving') {
      ui.throwHint.textContent = G.turn === 'human' ? '棋子飞行中' : 'AI 正在投掷';
    } else if (G.phase === 'thinking' || G.phase === 'ai-aim') {
      ui.throwHint.textContent = 'AI 回合';
    } else if (G.phase === 'over') {
      ui.throwHint.textContent = '等待下一局';
    }

    ui.canvasTip.classList.toggle('hide', !view.showTip || !canThrow);
    updateStatsUI();
    updateSoundButton();
  }

  function refreshThrowButton() {
    if (G.phase !== 'aim' || G.turn !== 'human') return;
    ui.throwBtn.disabled = false;
    ui.throwBtn.querySelector('span').textContent = '投掷';
    ui.throwHint.textContent = view.aim
      ? ('瞄准 ' + coordName(clamp(Math.round(view.aim.x), 0, 18), clamp(Math.round(view.aim.y), 0, 18)))
      : '未瞄准 · 将投向天元';
  }

  /* ---------------- round / turn flow ---------------- */
  function newRound() {
    G.session++;
    G.paused = false;
    G.pauseStarted = 0;
    G.cheatOpen = false;
    G.settingsOpen = false;
    G.settingsWasPaused = false;
    disarmReset();
    resetPauseOverlay();
    ui.pauseOverlay.hidden = true;
    ui.cheatOverlay.hidden = true;
    ui.settingsOverlay.hidden = true;
    G.board = E.createBoard();
    G.lastMove = null;
    G.winInfo = null;
    G.result = null;
    G.aiMove = null;
    G.stats = { throws: 0, collisions: 0, hits: 0 };
    G.humanColor = G.round % 2 === 1 ? E.BLACK : E.WHITE;
    G.aiColor = E.opposite(G.humanColor);
    G.turn = G.humanColor === E.BLACK ? 'human' : 'ai';
    G.phase = G.turn === 'human' ? 'aim' : 'thinking';

    fx.flight = null;
    fx.fall = null;
    fx.thrown = null;
    fx.offsets.clear();
    fx.particles = [];
    fx.rings = [];
    fx.shake = null;
    stopCharge();
    view.aim = null;
    view.aiAim = null;
    view.showTip = true;

    ui.overlay.hidden = true;
    ui.nextInline.hidden = true;
    ui.toast.className = 'toast';

    series.round = G.round;
    saveSeries();
    updateHUD();

    if (G.turn === 'ai') {
      const s = G.session;
      delay(600).then(() => {
        if (s === G.session && !G.paused) startAiTurn(s);
      });
    }
  }

  async function startAiTurn(session) {
    if (session !== G.session || G.phase === 'over') return;
    G.phase = 'thinking';
    view.aiAim = null;
    updateHUD();
    await delay(350 + Math.random() * 220);
    if (session !== G.session || G.phase === 'over') return;

    const move = difficulty === 'novice'
      ? E.chooseMove(G.board, G.aiColor)
      : E.chooseMoveAdvanced(G.board, G.aiColor, difficulty);
    if (!move) {
      finishDraw(session);
      return;
    }
    G.aiMove = move;
    const aiRadius = E.throwRangeAt(Math.random() * E.THROW_CYCLE_MS, aiBaseRadius());
    view.aiAim = { x: move.x, y: move.y, who: 'ai', radius: aiRadius };
    G.phase = 'ai-aim';
    updateHUD();

    await delay(520 + Math.random() * 160);
    if (session !== G.session || G.phase === 'over') return;
    await aiThrowAttempts(move, session);
  }

  async function aiThrowAttempts(move, session) {
    let attempt = 0;
    while (attempt < 9) {
      if (session !== G.session || G.phase === 'over') return;
      if (attempt > 0) {
        const retryRadius = E.throwRangeAt(Math.random() * E.THROW_CYCLE_MS, aiBaseRadius());
        view.aiAim = { x: move.x, y: move.y, who: 'ai', radius: retryRadius };
        G.phase = 'ai-aim';
        updateHUD();
        await delay(360);
        if (session !== G.session || G.phase === 'over') return;
      }
      const aiRadius = (view.aiAim && view.aiAim.radius)
        || E.throwRangeAt(Math.random() * E.THROW_CYCLE_MS, aiBaseRadius());
      view.aiAim = null;
      G.phase = 'resolving';
      updateHUD();

      const res = await performThrow({ x: move.x, y: move.y }, G.aiColor, 'ai', session, aiRadius);
      if (session !== G.session || !res || res.aborted) return;
      if (!res.out) {
        view.showTip = false;
        finishMove(res);
        return;
      }
      attempt++;
      showToast('AI 掷出了棋盘，重新投掷', 'warn', 1250);
      await delay(620);
    }

    // 极端情况下兜底：直接放到目标附近，仍保持“最近空点”原则
    const cell = E.nearestEmptyCell(G.board, move.x, move.y) || E.anyEmptyCell(G.board);
    if (cell && session === G.session) {
      G.board[E.idx(cell.x, cell.y)] = G.aiColor;
      addRing(pxOf(cell.x), pyOf(cell.y), 300, cell * 0.2, cell * 1.4, 'rgba(131,192,173,.55)');
      spawnDust(pxOf(cell.x), pyOf(cell.y), 10, 'rgba(220, 200, 160, .8)', 0.8);
      finishMove({ out: false, cell, collision: false, impact: { x: cell.x, y: cell.y }, aimedCell: { x: move.x, y: move.y } });
    }
  }

  function finishMove(res) {
    G.lastMove = { x: res.cell.x, y: res.cell.y };
    if (!res.collision && res.aimedCell && res.aimedCell.x === res.cell.x && res.aimedCell.y === res.cell.y) {
      G.stats.hits++;
    }
    updateStatsUI();

    const mover = G.turn === 'human' ? G.humanColor : G.aiColor;
    const win = E.checkWin(G.board, res.cell.x, res.cell.y, mover);
    if (win) {
      G.winInfo = win;
      G.phase = 'over';
      view.aim = null;
      view.aiAim = null;
      for (const [x, y] of win.cells) {
        for (let i = 0; i < 5; i++) spawnSpark(pxOf(x) + (Math.random() - 0.5) * cell, pyOf(y) + (Math.random() - 0.5) * cell);
      }
      const humanWon = mover === G.humanColor;
      G.result = { kind: humanWon ? 'win' : 'lose', cells: win.cells };
      if (humanWon) series.you++; else series.ai++;
      saveSeries();
      if (humanWon) Sound.win(); else Sound.lose();
      updateHUD();
      const s = G.session;
      delay(1000).then(() => { if (s === G.session) showResult(); });
      return;
    }

    if (E.isFull(G.board)) {
      finishDraw(G.session);
      return;
    }

    G.turn = G.turn === 'human' ? 'ai' : 'human';
    G.phase = G.turn === 'human' ? 'aim' : 'thinking';
    view.aiAim = null;
    view.aim = null;
    if (G.turn === 'human' && pointer.over) {
      view.aim = { x: pointer.last.x, y: pointer.last.y, who: 'human' };
    }
    updateHUD();
    if (G.turn === 'ai') {
      const s = G.session;
      delay(350).then(() => {
        if (s === G.session && !G.paused) startAiTurn(s);
      });
    }
  }

  function finishDraw(session) {
    if (session !== G.session || G.phase === 'over') return;
    G.phase = 'over';
    G.result = { kind: 'draw', cells: [] };
    G.winInfo = null;
    series.draws++;
    saveSeries();
    Sound.draw();
    updateHUD();
    delay(650).then(() => { if (session === G.session) showResult(); });
  }

  /* ---------------- throw resolution ---------------- */
  async function performThrow(aim, color, who, session, radius) {
    G.stats.throws++;
    updateStatsUI();
    view.showTip = false;
    ui.canvasTip.classList.add('hide');

    const r = Number.isFinite(radius) && radius > 0 ? radius : G.throwRadius;
    const scatter = E.scatter(aim.x, aim.y, Math.random, {
      sigma: r * (E.SCATTER_SIGMA / E.AIM_RING),
      limit: r,
    });
    const impact = { x: scatter.x, y: scatter.y };
    const start = who === 'human'
      ? { x: CW * 0.09, y: CH + cell * 1.1 }
      : { x: CW * 0.91, y: -cell * 1.1 };

    view.aim = null;
    view.aiAim = null;

    fx.flight = {
      from: start,
      to: { x: pxOf(impact.x), y: pyOf(impact.y) },
      color, t: 0, who,
    };
    Sound.whoosh();

    await tween(520, (t) => {
      if (fx.flight && session === G.session) fx.flight.t = t;
    });
    if (session !== G.session) return { aborted: true };
    fx.flight = null;

    const ipx = pxOf(impact.x);
    const ipy = pyOf(impact.y);
    addRing(ipx, ipy, 320, cell * 0.16, cell * 1.35, color === E.BLACK ? 'rgba(242, 220, 184, .55)' : 'rgba(255, 250, 238, .68)');
    spawnDust(ipx, ipy, 14, 'rgba(230, 200, 150, .9)', 1);
    shake(3.2, 180);
    Sound.thud(0.8);

    const snapped = E.snapToGrid(impact.x, impact.y);
    if (!snapped.valid) {
      Sound.miss();
      fx.fall = { x: impact.x, y: impact.y, color, t: 0 };
      await tween(430, (t) => { if (fx.fall) fx.fall.t = t; });
      if (session !== G.session) return { aborted: true };
      fx.fall = null;
      return { out: true, impact };
    }

    const hit = E.findCollision(G.board, impact.x, impact.y);
    if (hit) {
      const res = await collisionSequence(impact, color, session);
      return res || { aborted: session !== G.session };
    }

    // 干净落点：吸附到最近的交叉点
    const target = { x: snapped.x, y: snapped.y };
    if (G.board[E.idx(target.x, target.y)] !== E.EMPTY) {
      const res = await collisionSequence(impact, color, session);
      return res || { aborted: session !== G.session };
    }

    G.board[E.idx(target.x, target.y)] = color;
    const k = keyOf(target.x, target.y);
    fx.offsets.set(k, {
      dx: impact.x - target.x,
      dy: impact.y - target.y,
      rot: 0,
      scale: 1,
    });

    await tween(175, (t) => {
      if (session !== G.session) return;
      const off = fx.offsets.get(k);
      if (!off) return;
      const e = easeOutCubic(t);
      off.dx = (impact.x - target.x) * (1 - e);
      off.dy = (impact.y - target.y) * (1 - e);
      off.scale = 1 + Math.sin(Math.PI * t) * 0.1;
    });
    if (session !== G.session) return { aborted: true };
    fx.offsets.delete(k);
    Sound.clack(0.35);
    spawnDust(pxOf(target.x), pyOf(target.y), 6, 'rgba(240, 214, 170, .8)', 0.55);

    return {
      out: false,
      cell: target,
      collision: false,
      impact,
      aimedCell: E.snapToGrid(aim.x, aim.y),
    };
  }

  function buildCollisionPlan(impact) {
    const stones = [];
    for (let y = 0; y < E.SIZE; y++) {
      for (let x = 0; x < E.SIZE; x++) {
        if (G.board[E.idx(x, y)] === E.EMPTY) continue;
        const d = Math.hypot(x - impact.x, y - impact.y);
        if (d > 2.2) continue;
        let a = d < 0.06 ? Math.random() * Math.PI * 2 : Math.atan2(y - impact.y, x - impact.x);
        a += (Math.random() - 0.5) * 0.7;
        const force = 0.16 + (1 - d / 2.2) * 0.72 + Math.random() * 0.42;
        stones.push({
          x, y,
          dx: Math.cos(a) * force,
          dy: Math.sin(a) * force,
          rot: (Math.random() - 0.5) * 0.5,
        });
      }
    }

    const hit = E.findCollision(G.board, impact.x, impact.y);
    let base = hit ? Math.atan2(impact.y - hit.y, impact.x - hit.x) : Math.random() * Math.PI * 2;
    const angle = base + (Math.random() - 0.5) * 1.15;
    const mag = 0.5 + Math.random() * 0.8;
    return {
      stones,
      thrown: {
        dx: Math.cos(angle) * mag,
        dy: Math.sin(angle) * mag,
        rot: (Math.random() - 0.5) * 0.85,
      },
    };
  }

  async function collisionSequence(impact, color, session) {
    G.stats.collisions++;
    updateStatsUI();

    const plan = buildCollisionPlan(impact);
    const ipx = pxOf(impact.x);
    const ipy = pyOf(impact.y);
    Sound.crash();
    shake(5.5, 340);
    spawnDust(ipx, ipy, 26, 'rgba(235, 202, 148, .9)', 1.55);
    addRing(ipx, ipy, 420, cell * 0.18, cell * 2.5, 'rgba(245, 199, 134, .55)');
    addRing(ipx, ipy, 540, cell * 0.1, cell * 1.7, 'rgba(220, 115, 88, .32)');
    fx.thrown = { x: impact.x, y: impact.y, color, rot: 0 };

    await delay(65);
    if (session !== G.session) return { aborted: true };

    await tween(400, (t) => {
      if (session !== G.session) return;
      const e = easeOutCubic(t);
      for (const s of plan.stones) {
        fx.offsets.set(keyOf(s.x, s.y), {
          dx: s.dx * e,
          dy: s.dy * e,
          rot: s.rot * e,
          scale: 1 + Math.sin(Math.PI * e) * 0.06,
        });
      }
      fx.thrown = {
        x: impact.x + plan.thrown.dx * e,
        y: impact.y + plan.thrown.dy * e,
        color,
        rot: plan.thrown.rot * e,
      };
    });
    if (session !== G.session) return { aborted: true };

    Sound.clack(0.7);
    delay(75).then(() => { if (session === G.session) Sound.clack(0.4); });
    delay(150).then(() => { if (session === G.session) Sound.clack(0.28); });
    await delay(80);
    if (session !== G.session) return { aborted: true };

    // 其他棋子归位
    await tween(460, (t) => {
      if (session !== G.session) return;
      const e = easeInOutCubic(t);
      for (const s of plan.stones) {
        fx.offsets.set(keyOf(s.x, s.y), {
          dx: s.dx * (1 - e),
          dy: s.dy * (1 - e),
          rot: s.rot * (1 - e),
          scale: 1,
        });
      }
    });
    if (session !== G.session) return { aborted: true };

    for (const s of plan.stones) fx.offsets.delete(keyOf(s.x, s.y));

    const rest = {
      x: impact.x + plan.thrown.dx,
      y: impact.y + plan.thrown.dy,
    };
    spawnDust(pxOf(rest.x), pyOf(rest.y), 6, 'rgba(230, 200, 150, .7)', 0.6);
    const snapped = E.snapToGrid(rest.x, rest.y);

    if (!snapped.valid) {
      Sound.miss();
      fx.thrown = null;
      fx.fall = { x: rest.x, y: rest.y, color, t: 0 };
      await tween(430, (t) => { if (fx.fall) fx.fall.t = t; });
      if (session !== G.session) return { aborted: true };
      fx.fall = null;
      return { out: true, impact, collision: true };
    }

    const target = E.nearestEmptyCell(G.board, rest.x, rest.y);
    if (!target) {
      fx.thrown = null;
      return { out: true, impact, collision: true };
    }

    G.board[E.idx(target.x, target.y)] = color;
    fx.thrown = null;
    const k = keyOf(target.x, target.y);
    fx.offsets.set(k, {
      dx: rest.x - target.x,
      dy: rest.y - target.y,
      rot: 0,
      scale: 1,
    });
    addRing(pxOf(target.x), pyOf(target.y), 340, cell * 0.18, cell * 1.3, 'rgba(245, 199, 134, .5)');

    await tween(180, (t) => {
      if (session !== G.session) return;
      const off = fx.offsets.get(k);
      if (!off) return;
      const e = easeOutCubic(t);
      off.dx = (rest.x - target.x) * (1 - e);
      off.dy = (rest.y - target.y) * (1 - e);
      off.scale = 1 + Math.sin(Math.PI * t) * 0.12;
    });
    if (session !== G.session) return { aborted: true };
    fx.offsets.delete(k);
    Sound.clack(0.5);
    spawnDust(pxOf(target.x), pyOf(target.y), 8, 'rgba(240, 214, 170, .8)', 0.7);

    return {
      out: false,
      cell: target,
      collision: true,
      impact,
      rest,
    };
  }

  async function humanThrow(aim, radius) {
    if (G.paused || G.cheatOpen || G.phase !== 'aim' || G.turn !== 'human') return;
    if (!aim) aim = { x: 9, y: 9 };
    const throwRadius = Number.isFinite(radius) ? radius : G.throwRadius;
    recordHumanRadius(throwRadius);
    Sound.unlock();
    const session = G.session;
    G.phase = 'resolving';
    stopCharge();
    view.aim = null;
    view.aiAim = null;
    updateHUD();

    const res = await performThrow(aim, G.humanColor, 'human', session, throwRadius);
    if (session !== G.session || !res || res.aborted) return;
    if (res.out) {
      showToast('掷出棋盘，本回合重投', 'warn', 1750);
      G.phase = 'aim';
      if (pointer.over) view.aim = { x: aim.x, y: aim.y, who: 'human' };
      updateHUD();
      return;
    }
    finishMove(res);
  }

  /* ---------------- pause / restart / cheat ---------------- */
  let pauseConfirmMode = false;

  function resetPauseOverlay() {
    pauseConfirmMode = false;
    ui.pauseOverlay.hidden = true;
    ui.pauseMenu.hidden = false;
    ui.pauseConfirm.hidden = true;
    ui.pauseTitle.textContent = '游戏已暂停';
    ui.pauseDesc.textContent = '棋盘、投掷动画和 AI 都已冻结。';
    ui.pauseResumeHint.textContent = isLandscape() ? 'P / Esc' : '点击按钮继续';
  }

  function updatePauseUI(showConfirm) {
    pauseConfirmMode = !!showConfirm;
    ui.pauseMenu.hidden = pauseConfirmMode;
    ui.pauseConfirm.hidden = !pauseConfirmMode;
    ui.pauseTitle.textContent = pauseConfirmMode ? '重开本局？' : '游戏已暂停';
    ui.pauseDesc.textContent = pauseConfirmMode
      ? '清空当前棋盘，重新开始本局。'
      : '棋盘、投掷动画和 AI 都已冻结。';
    ui.pauseResumeHint.textContent = isLandscape() ? 'P / Esc' : '点击按钮继续';
    if (pauseConfirmMode) ui.pauseConfirmBtn.focus();
    else ui.pauseResumeBtn.focus();
  }

  function openPause(confirmRestart) {
    if (G.phase === 'over' || G.cheatOpen || G.settingsOpen) return;
    if (G.paused) {
      if (confirmRestart) updatePauseUI(true);
      return;
    }
    G.paused = true;
    G.pauseStarted = performance.now();
    stopCharge();
    view.aim = null;
    ui.pauseOverlay.hidden = false;
    updatePauseUI(!!confirmRestart);
    updateHUD();
  }

  function resumeGame() {
    if (G.cheatOpen || G.settingsOpen) return;
    if (!G.paused) return;
    ui.pauseOverlay.hidden = true;
    ui.pauseConfirm.hidden = true;
    G.paused = false;
    G.pauseStarted = 0;
    if (G.turn === 'human' && G.phase === 'aim' && pointer.over) {
      view.aim = { x: pointer.last.x, y: pointer.last.y, who: 'human' };
    }
    updateHUD();
  }

  function togglePause() {
    if (G.cheatOpen || G.settingsOpen) return;
    if (G.phase === 'over') return;
    if (G.paused) resumeGame();
    else openPause(false);
  }

  function restartCurrentGame() {
    if (G.phase === 'over') return;
    G.paused = false;
    G.pauseStarted = 0;
    G.cheatOpen = false;
    ui.pauseOverlay.hidden = true;
    ui.cheatOverlay.hidden = true;
    resetPauseOverlay();
    newRound();
    showToast('本局已重开 · 局数与比分保留', '', 1600);
  }

  function updateCheatRadiusLabel() {
    ui.cheatRadius.value = G.throwRadius.toFixed(1);
    ui.cheatRadiusValue.textContent = G.throwRadius.toFixed(1);
  }

  function setThrowRadius(value) {
    const n = clamp(Number(value), 0.5, 4);
    G.throwRadius = Math.round(n * 10) / 10;
    stopCharge();
    updateCheatRadiusLabel();
  }

  function openCheat() {
    if (!isLandscape() || G.cheatOpen || G.paused || G.settingsOpen || G.phase === 'over') return;
    G.cheatOpen = true;
    G.paused = true;
    G.pauseStarted = performance.now();
    stopCharge();
    view.aim = null;
    ui.pauseOverlay.hidden = true;
    ui.cheatOverlay.hidden = false;
    updateCheatRadiusLabel();
    updateHUD();
    setTimeout(() => ui.cheatResumeBtn.focus(), 40);
  }

  function closeCheat() {
    if (!G.cheatOpen) return;
    G.cheatOpen = false;
    ui.cheatOverlay.hidden = true;
    G.paused = false;
    G.pauseStarted = 0;
    if (G.turn === 'human' && G.phase === 'aim' && pointer.over) {
      view.aim = { x: pointer.last.x, y: pointer.last.y, who: 'human' };
    }
    updateHUD();
  }

  function updateSettingsUI() {
    const cfg = DIFFICULTIES[difficulty] || DIFFICULTIES.novice;
    ui.difficultyHint.textContent = cfg.hint;
    ui.difficultyBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.difficulty === difficulty);
    });
    const avg = playerAvgRadius();
    const aiBase = aiBaseRadius();
    ui.settingsAvgRadius.textContent = avg.toFixed(2);
    ui.settingsAiBase.textContent = aiBase.toFixed(2);
    ui.statsSample.textContent = series.radiusCount
      ? series.radiusCount + ' 次投掷 · 平均 ' + avg.toFixed(2) + ' 格'
      : '尚无样本 · 按默认 1.8 格';
  }

  function openSettings() {
    if (G.settingsOpen || G.cheatOpen) return;
    G.settingsOpen = true;
    G.settingsWasPaused = G.paused;
    if (!G.paused && G.phase !== 'over') {
      G.paused = true;
      G.pauseStarted = performance.now();
    }
    stopCharge();
    view.aim = null;
    updateSettingsUI();
    ui.settingsOverlay.hidden = false;
    updateHUD();
    setTimeout(() => { try { ui.settingsResumeBtn.focus(); } catch (e) {} }, 40);
  }

  function closeSettings() {
    if (!G.settingsOpen) return;
    G.settingsOpen = false;
    ui.settingsOverlay.hidden = true;
    disarmReset();
    const wasPaused = G.settingsWasPaused;
    G.settingsWasPaused = false;
    if (!wasPaused && G.phase !== 'over') {
      G.paused = false;
      G.pauseStarted = 0;
      if (G.turn === 'human' && G.phase === 'aim' && pointer.over) {
        view.aim = { x: pointer.last.x, y: pointer.last.y, who: 'human' };
      }
    }
    updateHUD();
  }

  function setDifficulty(level) {
    if (!DIFFICULTIES[level] || difficulty === level) return;
    difficulty = level;
    saveDifficulty();
    updateSettingsUI();
    updateHUD();
    showToast('AI 难度：' + DIFFICULTIES[level].label + ' · 下一手生效', '', 1600);
  }

  function handleOrientationChange() {
    if (!isLandscape() && G.cheatOpen) closeCheat();
    if (!ui.pauseOverlay.hidden) {
      ui.pauseResumeHint.textContent = isLandscape() ? 'P / Esc' : '点击按钮继续';
    }
    updateHUD();
  }

  /* ---------------- result overlay ---------------- */
  let resetArmed = false;
  let resetTimer = null;

  function disarmReset() {
    resetArmed = false;
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = null;
    ui.settingsClearStats.textContent = '清空比分';
    ui.settingsClearStats.classList.remove('confirm');
  }

  function showResult() {
    if (!G.result) return;
    const kind = G.result.kind;
    const medal = ui.resultMedal.querySelector('span');
    ui.resultKicker.textContent = '第 ' + G.round + ' 局 · 你执' + E.colorName(G.humanColor);
    if (kind === 'win') {
      medal.textContent = '胜';
      ui.resultMedal.className = 'result-medal';
      ui.resultTitle.textContent = '你赢了';
      ui.resultDesc.textContent = '五子连珠。投掷也站在你这边。';
    } else if (kind === 'lose') {
      medal.textContent = '负';
      ui.resultMedal.className = 'result-medal lose';
      ui.resultTitle.textContent = 'AI 赢了';
      ui.resultDesc.textContent = 'AI 完成了五连，下一局换你执' + E.colorName(G.round % 2 === 0 ? E.BLACK : E.WHITE) + '。';
    } else {
      medal.textContent = '和';
      ui.resultMedal.className = 'result-medal draw';
      ui.resultTitle.textContent = '和棋';
      ui.resultDesc.textContent = '棋盘已满，这一局平分秋色。';
    }
    ui.resultYou.textContent = series.you;
    ui.resultAi.textContent = series.ai;
    const nextColor = (G.round + 1) % 2 === 1 ? E.BLACK : E.WHITE;
    ui.nextRoundHint.textContent = '交换执色 · 你执' + E.colorName(nextColor);
    ui.overlay.hidden = false;
    ui.nextInline.hidden = true;
  }

  function advanceRound() {
    if (!G.result) return;
    ui.overlay.hidden = true;
    G.round++;
    series.round = G.round;
    saveSeries();
    newRound();
  }

  function resetSeries() {
    if (!resetArmed) {
      resetArmed = true;
      ui.settingsClearStats.textContent = '再点一次确认';
      ui.settingsClearStats.classList.add('confirm');
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(disarmReset, 3200);
      return;
    }
    disarmReset();
    closeSettings();
    series.you = 0;
    series.ai = 0;
    series.draws = 0;
    series.radiusSum = 0;
    series.radiusCount = 0;
    G.round = 1;
    series.round = 1;
    saveSeries();
    updateSettingsUI();
    newRound();
    showToast('比分和投掷统计已清空 · 新的一局', '');
  }

  /* ---------------- input ---------------- */
  function canHumanAim() {
    return !G.paused && !G.cheatOpen && !G.settingsOpen && G.phase === 'aim' && G.turn === 'human';
  }

  function boardPoint(e) {
    const rect = ui.canvas.getBoundingClientRect();
    const sx = CW / Math.max(1, rect.width);
    const sy = CH / Math.max(1, rect.height);
    const x = (e.clientX - rect.left) * sx;
    const y = (e.clientY - rect.top) * sy;
    return {
      x: clamp((x - pad) / cell, -1.4, 19.4),
      y: clamp((y - pad) / cell, -1.4, 19.4),
      inside: e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom,
    };
  }

  function setAim(p) {
    pointer.last = { x: p.x, y: p.y };
    if (!canHumanAim()) return;
    view.aim = { x: p.x, y: p.y, who: 'human' };
    refreshThrowButton();
  }

  function startCharge() {
    G.charging = true;
    G.chargeStart = performance.now();
    G.aimRadius = G.throwRadius;
  }

  function stopCharge() {
    G.charging = false;
    G.aimRadius = G.throwRadius;
  }

  function onPointerDown(e) {
    if (!canHumanAim()) return;
    if (e.button != null && e.button !== 0) return;
    Sound.unlock();
    const p = boardPoint(e);
    if (!p.inside) return;
    e.preventDefault();
    pointer.active = true;
    pointer.id = e.pointerId;
    pointer.over = true;
    view.showTip = false;
    ui.canvasTip.classList.add('hide');
    setAim(p);
    startCharge();
    try { ui.canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onPointerMove(e) {
    const p = boardPoint(e);
    pointer.over = p.inside;
    if (pointer.active || e.pointerType === 'mouse') {
      if (p.inside) setAim(p);
    }
  }

  function onPointerUp(e) {
    if (!pointer.active) return;
    const p = boardPoint(e);
    pointer.active = false;
    try { ui.canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    if (!p.inside || !canHumanAim()) {
      stopCharge();
      return;
    }
    const radius = G.charging
      ? E.throwRangeAt(performance.now() - G.chargeStart, G.throwRadius)
      : G.throwRadius;
    setAim(p);
    humanThrow({ x: p.x, y: p.y }, radius);
  }

  function onPointerCancel() {
    pointer.active = false;
    stopCharge();
  }

  let cheatBuffer = '';

  function onKeyDown(e) {
    const key = e.key || '';

    if (key === 'Escape') {
      if (G.settingsOpen) { e.preventDefault(); closeSettings(); return; }
      if (G.cheatOpen) { e.preventDefault(); closeCheat(); return; }
      if (!ui.pauseOverlay.hidden) {
        e.preventDefault();
        if (pauseConfirmMode) updatePauseUI(false);
        else resumeGame();
        return;
      }
      if (isLandscape() && G.phase !== 'over') {
        e.preventDefault();
        openPause(false);
      }
      return;
    }

    if (!isLandscape()) return;
    if (G.settingsOpen) return;
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;

    if (e.code === 'KeyP') {
      e.preventDefault();
      cheatBuffer = '';
      togglePause();
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      cheatBuffer = '';
      if (G.cheatOpen || G.phase === 'over') return;
      if (G.paused) updatePauseUI(true);
      else openPause(true);
      return;
    }
    if (e.code === 'Space') {
      cheatBuffer = '';
      if (!canHumanAim()) return;
      e.preventDefault();
      Sound.unlock();
      humanThrow(view.aim ? { x: view.aim.x, y: view.aim.y } : { x: 9, y: 9 });
      return;
    }

    // 横屏输入连续的 cheat 激活作弊面板
    if (key.length === 1) {
      if (/[a-z]/i.test(key)) {
        cheatBuffer = (cheatBuffer + key.toLowerCase()).slice(-16);
        if (cheatBuffer.endsWith('cheat')) {
          cheatBuffer = '';
          openCheat();
        }
      } else {
        cheatBuffer = '';
      }
    }
  }

  /* ---------------- init / loop ---------------- */
  let resizeQueued = false;
  function scheduleResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resizeCanvas();
      handleOrientationChange();
    });
  }

  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!G.paused) {
      updateParticles(dt);
      if (G.charging) {
        G.aimRadius = E.throwRangeAt(now - G.chargeStart, G.throwRadius);
      }
    }
    drawScene(G.paused ? G.pauseStarted : now);
    requestAnimationFrame(frame);
  }

  function bind() {
    ui.canvas.addEventListener('pointerdown', onPointerDown);
    ui.canvas.addEventListener('pointermove', onPointerMove);
    ui.canvas.addEventListener('pointerup', onPointerUp);
    ui.canvas.addEventListener('pointercancel', onPointerCancel);
    ui.canvas.addEventListener('pointerleave', () => { pointer.over = false; });
    ui.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    ui.throwBtn.addEventListener('click', () => {
      if (!canHumanAim()) return;
      Sound.unlock();
      humanThrow(view.aim ? { x: view.aim.x, y: view.aim.y } : { x: 9, y: 9 });
    });
    ui.soundToggle.addEventListener('click', () => {
      Sound.setMuted(!Sound.isMuted());
      updateSoundButton();
      if (!Sound.isMuted()) Sound.ui();
    });
    ui.nextRoundBtn.addEventListener('click', advanceRound);
    ui.nextInline.addEventListener('click', advanceRound);
    ui.inspectBtn.addEventListener('click', () => {
      ui.overlay.hidden = true;
      ui.nextInline.hidden = false;
    });
    ui.settingsBtn.addEventListener('click', () => { Sound.ui(); openSettings(); });
    ui.settingsBtnFoot.addEventListener('click', () => { Sound.ui(); openSettings(); });
    ui.settingsCloseBtn.addEventListener('click', closeSettings);
    ui.settingsResumeBtn.addEventListener('click', closeSettings);
    ui.settingsClearStats.addEventListener('click', resetSeries);
    ui.difficultyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.difficulty;
        Sound.ui();
        setDifficulty(level);
      });
    });
    ui.settingsOverlay.addEventListener('click', (e) => {
      if (e.target === ui.settingsOverlay) closeSettings();
    });

    for (const btn of [ui.pauseBtn, ui.pauseBtnSide]) {
      btn.addEventListener('click', () => { Sound.ui(); togglePause(); });
    }
    for (const btn of [ui.restartBtn, ui.restartBtnSide]) {
      btn.addEventListener('click', () => {
        if (G.phase === 'over') return;
        Sound.ui();
        if (G.paused) updatePauseUI(true);
        else openPause(true);
      });
    }
    ui.pauseResumeBtn.addEventListener('click', resumeGame);
    ui.pauseRestartBtn.addEventListener('click', () => updatePauseUI(true));
    ui.pauseConfirmBtn.addEventListener('click', restartCurrentGame);
    ui.pauseCancelBtn.addEventListener('click', () => updatePauseUI(false));
    ui.cheatCloseBtn.addEventListener('click', closeCheat);
    ui.cheatResumeBtn.addEventListener('click', closeCheat);
    ui.cheatRadius.addEventListener('input', (e) => setThrowRadius(e.target.value));

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', () => setTimeout(handleOrientationChange, 80));
    const landscapeMq = window.matchMedia('(orientation: landscape)');
    if (landscapeMq && landscapeMq.addEventListener) {
      landscapeMq.addEventListener('change', () => setTimeout(handleOrientationChange, 80));
    }
    if (window.ResizeObserver) {
      new ResizeObserver(scheduleResize).observe(ui.canvasShell);
    }
  }

  function init() {
    resizeCanvas();
    bind();
    updateSoundButton();
    G.round = series.round;
    G.humanColor = G.round % 2 === 1 ? E.BLACK : E.WHITE;
    G.aiColor = E.opposite(G.humanColor);
    setThrowRadius(G.throwRadius);
    ui.cheatDefaultLabel.textContent = '默认 ' + E.AIM_RING.toFixed(1);
    updateSettingsUI();
    newRound();
    requestAnimationFrame(frame);

    // 便于调试 / 自动化试玩
    window.__TG = {
      G, E, view, series,
      metrics: () => ({ CW, CH, DPR, pad, cell }),
      throwAt: (x, y) => humanThrow({ x, y }),
      finishMove,
      nextRound: advanceRound,
      reset: resetSeries,
      pause: () => openPause(false),
      resume: resumeGame,
      restart: restartCurrentGame,
      cheat: openCheat,
      settings: openSettings,
      closeSettings,
      difficulty: () => difficulty,
      setDifficulty,
      avgRadius: playerAvgRadius,
      aiBaseRadius,
    };
  }

  init();
})();




