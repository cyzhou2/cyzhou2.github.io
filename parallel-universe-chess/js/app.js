/* 平行宇宙棋 · 界面与交互 */
(function () {
  'use strict';

  const E = window.ParallelChess;
  const AI = window.ParallelAI;
  const $ = (id) => document.getElementById(id);

  if (!E || !AI) {
    document.body.innerHTML = '<div style="padding:40px;color:#fff;font-family:sans-serif">引擎加载失败：请确认 js/engine.js 与 js/ai.js 存在。</div>';
    return;
  }

  const GLYPH = { 0: '♟', 1: '♞', 2: '♝', 3: '♜', 4: '♛', 5: '♚' };
  const STORE_KEY = 'puc_settings_v1';
  const SEEN_RULES_KEY = 'puc_seen_rules_v1';
  const WOOD_DEFAULT_KEY = 'puc_default_wood_v1';

  const el = {
    board: $('board'),
    boardWrap: $('boardWrap'),
    pieceLayer: $('pieceLayer'),
    ghostLayer: $('ghostLayer'),
    ambientCanvas: $('ambientCanvas'),
    mobileTurn: $('mobileTurn'),
    mobileHintBar: $('mobileHintBar'),
    mobileToast: $('mobileToast'),
    mobileArrows: $('mobileArrows'),
    mobileViewLabel: $('mobileViewLabel'),
    viewLeft: $('viewLeft'),
    viewRight: $('viewRight'),
    mobileNew: $('mobileNew'),
    mobileUndo: $('mobileUndo'),
    mobileResign: $('mobileResign'),
    mobilePause: $('mobilePause'),
    mobilePauseVeil: $('mobilePauseVeil'),
    fxLayer: $('fxLayer'),
    settingsBtn: $('settingsBtn'),
    musicBtn: $('musicBtn'),
    settingsModal: $('settingsModal'),
    settingsMusic: $('settingsMusic'),
    settingsSound: $('settingsSound'),
    settingsVolume: $('settingsVolume'),
    settingsMode: $('settingsMode'),
    settingsColor: $('settingsColor'),
    settingsDiff: $('settingsDiff'),
    settingsAutoFlip: $('settingsAutoFlip'),
    settingsPve: $('settingsPve'),
    settingsPvp: $('settingsPvp'),
    settingsCancel: $('settingsCancel'),
    settingsConfirm: $('settingsConfirm'),
    rulesPages: $('rulesPages'),
    rulesPrev: $('rulesPrev'),
    rulesNext: $('rulesNext'),
    rulesDots: $('rulesDots'),
    linkLayer: $('linkLayer'),
    pathLayer: $('pathLayer'),
    dangerLayer: $('dangerLayer'),
    rankLabels: $('rankLabels'),
    fileLabels: $('fileLabels'),
    universeLabels: $('universeLabels'),
    turnBadge: $('turnBadge'),
    turnDot: $('turnDot'),
    turnText: $('turnText'),
    statusText: $('statusText'),
    turnOrb: $('turnOrb'),
    turnTitle: $('turnTitle'),
    turnSub: $('turnSub'),
    thinkingDots: $('thinkingDots'),
    twinBody: $('twinBody'),
    moveLog: $('moveLog'),
    moveCount: $('moveCount'),
    replayBar: $('replayBar'),
    replayInfo: $('replayInfo'),
    replayStart: $('replayStart'),
    replayPrev: $('replayPrev'),
    replayNext: $('replayNext'),
    replayEnd: $('replayEnd'),
    replayExit: $('replayExit'),
    hintBar: $('hintBar'),
    hintText: $('hintText'),
    promoModal: $('promoModal'),
    rulesModal: $('rulesModal'),
    gameOverModal: $('gameOverModal'),
    gameOverTitle: $('gameOverTitle'),
    gameOverText: $('gameOverText'),
    menuBtn: $('menuBtn'),
    pauseModal: $('pauseModal'),
    pauseSub: $('pauseSub'),
    resumeBtn: $('resumeBtn'),
    pauseRecordBtn: $('pauseRecordBtn'),
    pauseResignBtn: $('pauseResignBtn'),
    pauseNewBtn: $('pauseNewBtn'),
    recordModal: $('recordModal'),
    recordList: $('recordList'),
    closeRecordBtn: $('closeRecordBtn'),
    resignModal: $('resignModal'),
    resignText: $('resignText'),
    confirmResignBtn: $('confirmResignBtn'),
    cancelResignBtn: $('cancelResignBtn'),
    autoFlipToggle: $('autoFlipToggle'),
    pveSettings: $('pveSettings'),
    pvpSettings: $('pvpSettings'),
    soundBtn: $('soundBtn'),
  };

  const ui = {
    mode: 'pve',
    humanColor: E.WHITE,
    aiColor: E.BLACK,
    difficulty: 'normal',
    state: E.createInitialState(),
    history: [],
    status: null,
    allMoves: [],
    selectedId: null,
    legalForSelected: [],
    pseudoForSelected: [],
    blockerIds: [],
    hoverMove: null,
    lastMove: null,
    viewFlipped: false,
    mobilePortrait: false,
    mobileOffset: 0,
    savedTheme: null,
    savedFont: null,
    settingsDraft: null,
    rulesPage: 0,
    viewTurning: false,
    viewTurnTimer: 0,
    viewTurnResolve: null,
    drag: null,
    suppressClick: false,
    toastTimer: 0,
    autoFlip: true,
    sound: true,
    music: false,
    musicVolume: 0.35,
    boardTheme: 'wood',
    fontSize: 'm',
    replay: { active: false, states: [], index: 0 },
    liveState: null,
    liveHistory: null,
    liveGameOver: null,
    liveLastMove: null,
    busy: false,
    thinking: false,
    gameOver: null,
    paused: false,
    resigned: false,
    resignWinner: null,
    recordFromPause: false,
    pendingPromo: null,
    aiToken: 0,
    epoch: 0,
    started: false,
    hintDismissed: false,
    flipTimer: 0,
    flipAnimTimer: 0,
    cellEls: new Array(128).fill(null),
    pieceEls: new Map(),
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const isPve = () => ui.mode === 'pve';
  const isHumanTurn = () => !isPve() || ui.state.turn === ui.humanColor;
  const sideName = (c) => (c === E.WHITE ? '白方' : '黑方');
  const other = (c) => 1 - c;

  function loadSettings() {
    let loaded = false;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.mode === 'pvp' || s.mode === 'pve') ui.mode = s.mode;
        if (s.humanColor === 0 || s.humanColor === 1) ui.humanColor = s.humanColor;
        if (['easy', 'normal', 'hard'].includes(s.difficulty)) ui.difficulty = s.difficulty;
        if (typeof s.autoFlip === 'boolean') ui.autoFlip = s.autoFlip;
        if (typeof s.sound === 'boolean') ui.sound = s.sound;
        if (typeof s.music === 'boolean') ui.music = s.music;
        if (typeof s.musicVolume === 'number') ui.musicVolume = Math.max(0, Math.min(1, s.musicVolume));
        if (['nebula', 'wood', 'jade'].includes(s.boardTheme)) ui.boardTheme = s.boardTheme;
        if (['s', 'm', 'l', 'xl'].includes(s.fontSize)) ui.fontSize = s.fontSize;
        loaded = true;
      }
    } catch (err) { /* 忽略 */ }

    // v1.2 起默认暖木：老存档也迁移一次，之后仍尊重用户手动选择。
    try {
      if (!localStorage.getItem(WOOD_DEFAULT_KEY)) {
        ui.boardTheme = 'wood';
        localStorage.setItem(WOOD_DEFAULT_KEY, '1');
        if (loaded) saveSettings();
      }
    } catch (err) { /* 忽略 */ }

    ui.aiColor = other(ui.humanColor);
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        mode: ui.mode,
        humanColor: ui.humanColor,
        difficulty: ui.difficulty,
        autoFlip: ui.autoFlip,
        sound: ui.sound,
        music: ui.music,
        musicVolume: ui.musicVolume,
        boardTheme: ui.boardTheme,
        fontSize: ui.fontSize,
      }));
    } catch (err) { /* 忽略 */ }
  }

  /* — 音效 — */
  let audioCtx = null;

  function ensureAudio() {
    if (!ui.sound) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (err) {
      return null;
    }
  }

  function tone(freq, dur, type, volume, delay) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume || 0.035, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, volume) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    gain.gain.value = volume || 0.05;
    src.buffer = buffer;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }

  const sfx = {
    move() {
      tone(260, 0.08, 'sine', 0.03);
      tone(180, 0.1, 'sine', 0.022, 0.04);
    },
    capture() {
      tone(120, 0.16, 'triangle', 0.055);
      noiseBurst(0.14, 0.045);
    },
    portal() {
      tone(740, 0.18, 'sine', 0.025);
      tone(1180, 0.24, 'sine', 0.02, 0.08);
    },
    check() {
      tone(660, 0.12, 'square', 0.024);
      tone(880, 0.16, 'square', 0.02, 0.12);
    },
    select() {
      tone(520, 0.045, 'sine', 0.018);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'sine', 0.03, i * 0.12));
    },
    lose() {
      [392, 330, 262].forEach((f, i) => tone(f, 0.36, 'triangle', 0.025, i * 0.16));
    },
  };

  /* — 坐标映射 — */
  function dispX(x) { return ui.viewFlipped ? 15 - x : x; }
  function dispY(y) { return ui.viewFlipped ? y : 7 - y; }

  function logicalFromDisplay(dx, dy) {
    return ui.viewFlipped ? E.sq(15 - dx, dy) : E.sq(dx, 7 - dy);
  }

  const MOBILE_MQ = '(max-width: 720px) and (orientation: portrait)';

  function isPortraitMobile() {
    return !!(window.matchMedia && window.matchMedia(MOBILE_MQ).matches);
  }

  // 竖屏是 16 列的圆柱视图：只显示连续 8 列，左右箭头整体旋转一列。
  function mobileViewXForBase(base) {
    return (base - ui.mobileOffset + 16) % 16;
  }

  function viewXForSq(sq) {
    return mobileViewXForBase(dispX(E.xOf(sq)));
  }

  function isMobileVisible(sq) {
    return !ui.mobilePortrait || viewXForSq(sq) < 8;
  }

  function pctForSq(sq) {
    const x = E.xOf(sq);
    const y = E.yOf(sq);
    const cols = ui.mobilePortrait ? 8 : 16;
    const vx = ui.mobilePortrait ? viewXForSq(sq) : dispX(x);
    return {
      left: ((vx + 0.5) / cols) * 100,
      top: ((dispY(y) + 0.5) / 8) * 100,
    };
  }

  function pctForXy(x, y) {
    const cols = ui.mobilePortrait ? 8 : 16;
    const vx = ui.mobilePortrait ? mobileViewXForBase(dispX(x)) : dispX(x);
    return {
      left: ((vx + 0.5) / cols) * 100,
      top: ((dispY(y) + 0.5) / 8) * 100,
    };
  }

  function setVar(name, value) {
    document.documentElement.style.setProperty(name, value);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[ch]);
  }

  loadSettings();

  /* — 棋盘与棋子渲染 — */
  function buildBoard() {
    el.board.innerHTML = '';
    ui.cellEls = new Array(128).fill(null);
    const cols = ui.mobilePortrait ? 8 : 16;
    for (let row = 0; row < 8; row++) {
      for (let viewCol = 0; viewCol < cols; viewCol++) {
        const base = ui.mobilePortrait ? (ui.mobileOffset + viewCol) % 16 : viewCol;
        const sq = logicalFromDisplay(base, row);
        const x = E.xOf(sq);
        const y = E.yOf(sq);
        const cell = document.createElement('div');
        cell.className = 'cell ' + (((x + y) & 1) ? 'light' : 'dark');
        if (x === 7) cell.classList.add('seam-left');
        if (x === 8) cell.classList.add('seam-right');
        cell.dataset.sq = String(sq);
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', E.coordUni(sq));
        el.board.appendChild(cell);
        ui.cellEls[sq] = cell;
      }
    }
  }

  function buildLabels() {
    el.rankLabels.innerHTML = '';
    for (let row = 0; row < 8; row++) {
      const y = ui.viewFlipped ? row : 7 - row;
      const span = document.createElement('span');
      span.textContent = String(y + 1);
      el.rankLabels.appendChild(span);
    }

    el.fileLabels.innerHTML = '';
    const labelCols = ui.mobilePortrait ? 8 : 16;
    for (let viewCol = 0; viewCol < labelCols; viewCol++) {
      const base = ui.mobilePortrait ? (ui.mobileOffset + viewCol) % 16 : viewCol;
      const x = ui.viewFlipped ? 15 - base : base;
      const span = document.createElement('span');
      span.textContent = E.FILES[x & 7];
      if (!ui.mobilePortrait && viewCol === 7) span.classList.add('seam-file');
      el.fileLabels.appendChild(span);
    }

    const labels = el.universeLabels.querySelectorAll('.universe-label');
    const leftU = ui.viewFlipped ? 1 : 0;
    const rightU = 1 - leftU;
    const html = (u) => '<i></i>' + (u === 0 ? '左宇宙' : '右宇宙') +
      ' <b>' + (u === 0 ? 'α' : 'β') + '</b>';
    if (labels[0]) {
      labels[0].dataset.universe = String(leftU);
      labels[0].innerHTML = html(leftU);
    }
    if (labels[1]) {
      labels[1].dataset.universe = String(rightU);
      labels[1].innerHTML = html(rightU);
    }
  }

  function pieceGlyph(id) {
    return GLYPH[ui.state.type[id]] || '?';
  }

  function createPieceEl(id) {
    const node = document.createElement('div');
    node.className = 'piece ' + (ui.state.color[id] === E.WHITE ? 'w' : 'b');
    node.dataset.id = String(id);
    node.textContent = pieceGlyph(id);
    el.pieceLayer.appendChild(node);
    ui.pieceEls.set(id, node);
    return node;
  }

  function updatePieceSize() {
    const width = el.board.clientWidth;
    if (!width) return;
    const cell = width / (ui.mobilePortrait ? 8 : 16);
    const size = Math.max(13, Math.min(58, cell * 0.84));
    setVar('--piece-size', size.toFixed(2) + 'px');
  }

  function setPiecePosition(id, instant) {
    const node = ui.pieceEls.get(id);
    if (!node) return;
    const pos = pctForSq(ui.state.pos[id]);
    if (instant) node.style.transition = 'none';
    node.style.left = pos.left + '%';
    node.style.top = pos.top + '%';
    node.style.opacity = '1';
    if (instant) {
      void node.offsetWidth;
      node.style.transition = '';
    }
  }

  function updatePieceVisual(id, instant) {
    const node = ui.pieceEls.get(id);
    if (!node) return;
    node.textContent = pieceGlyph(id);
    node.classList.toggle('w', ui.state.color[id] === E.WHITE);
    node.classList.toggle('b', ui.state.color[id] === E.BLACK);
    node.classList.toggle('out-of-window', !isMobileVisible(ui.state.pos[id]));
    setPiecePosition(id, instant);
  }

  function syncPieces(instant) {
    const alive = new Set();
    for (let id = 0; id < 64; id++) {
      if (!ui.state.alive[id]) continue;
      alive.add(id);
      if (!ui.pieceEls.has(id)) createPieceEl(id);
      updatePieceVisual(id, instant);
    }
    for (const [id, node] of Array.from(ui.pieceEls.entries())) {
      if (!alive.has(id)) {
        node.remove();
        ui.pieceEls.delete(id);
      }
    }
    updatePieceSize();
  }

  function rebuildVisuals() {
    if (ui.viewTurning) finishViewTurn();
    buildBoard();
    buildLabels();
    el.pieceLayer.innerHTML = '';
    ui.pieceEls.clear();
    syncPieces(true);
    clearSelection();
    refreshStatusUI();
  }

  function clearBoardMarks() {
    for (let sq = 0; sq < 128; sq++) {
      const cell = ui.cellEls[sq];
      if (!cell) continue;
      cell.classList.remove('selected', 'move', 'capture', 'twin-move', 'twin-capture',
        'last-from', 'last-to', 'last-twin-from', 'last-twin-to', 'hover-cell', 'both');
    }
    for (const node of ui.pieceEls.values()) {
      node.classList.remove('selected-piece', 'twin-highlight', 'in-check');
    }
  }

  function addCellClass(sq, cls) {
    const cell = ui.cellEls[sq];
    if (cell) cell.classList.add(cls);
  }

  function highlightAll() {
    if (ui.mobilePortrait !== isPortraitMobile()) updateMobileView();
    clearBoardMarks();

    if (ui.lastMove) {
      addCellClass(ui.lastMove.from, 'last-from');
      addCellClass(ui.lastMove.to, 'last-to');
      addCellClass(ui.lastMove.tFrom, 'last-twin-from');
      addCellClass(ui.lastMove.tTo, 'last-twin-to');
    }

    if (ui.selectedId != null) {
      const p = ui.state;
      const id = ui.selectedId;
      if (p.alive[id]) {
        const pNode = ui.pieceEls.get(id);
        if (pNode) pNode.classList.add('selected-piece');
        addCellClass(p.pos[id], 'selected');
        const twinId = p.twin[id];
        if (twinId >= 0 && p.alive[twinId]) {
          const tNode = ui.pieceEls.get(twinId);
          if (tNode) tNode.classList.add('twin-highlight');
        }
      }

      const primary = new Set();
      const twin = new Set();
      for (const m of ui.legalForSelected) {
        primary.add(m.to);
        twin.add(m.tTo);
      }
      const epMove = ui.legalForSelected.find((m) => m.ep);
      for (const sq of primary) {
        const capture = ui.state.board[sq] !== E.EMPTY ||
          (epMove && (epMove.to === sq || epMove.tTo === sq));
        addCellClass(sq, capture ? 'capture' : 'move');
      }
      for (const sq of twin) {
        if (primary.has(sq)) {
          addCellClass(sq, 'both');
        } else {
          const capture = ui.state.board[sq] !== E.EMPTY ||
            (epMove && (epMove.to === sq || epMove.tTo === sq));
          addCellClass(sq, capture ? 'twin-capture' : 'twin-move');
        }
      }
    }

    for (const side of [E.WHITE, E.BLACK]) {
      for (const kingId of ui.state.kings[side]) {
        if (!ui.state.alive[kingId]) continue;
        const at = ui.state.pos[kingId];
        if (E.isSquareAttacked(ui.state, E.xOf(at), E.yOf(at), other(side))) {
          const node = ui.pieceEls.get(kingId);
          if (node) node.classList.add('in-check');
        }
      }
    }

    if (ui.hoverMove) {
      addCellClass(ui.hoverMove.to, 'hover-cell');
      addCellClass(ui.hoverMove.tTo, 'hover-cell');
    }

    if (ui.mobilePortrait) updateMobileChrome();
  }

  function updateMobileChrome() {
    if (!ui.mobilePortrait) return;
    document.documentElement.dataset.mobileOffset = String(ui.mobileOffset);
    const labels = [];
    for (let viewCol = 0; viewCol < 8; viewCol++) {
      const base = (ui.mobileOffset + viewCol) % 16;
      const x = ui.viewFlipped ? 15 - base : base;
      labels.push(E.FILES[x & 7]);
    }
    if (el.mobileViewLabel) el.mobileViewLabel.textContent = labels.join(' ');
    if (el.mobileTurn) {
      const status = ui.status;
      el.mobileTurn.textContent = status && status.check ? '将军 · ' + el.turnText.textContent : el.turnText.textContent;
      el.mobileTurn.classList.toggle('check', !!(status && status.check));
    }
    if (el.mobilePause) el.mobilePause.textContent = ui.paused ? '继续' : '暂停';
    if (el.musicBtn) {
      el.musicBtn.classList.toggle('music-on', ui.music);
      el.musicBtn.setAttribute('aria-pressed', ui.music ? 'true' : 'false');
    }
  }

  function showMobileToast(text) {
    if (!ui.mobilePortrait || !el.mobileHintBar) return;
    el.mobileHintBar.textContent = text;
    el.mobileHintBar.classList.remove('flash');
    void el.mobileHintBar.offsetWidth;
    el.mobileHintBar.classList.add('flash');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => el.mobileHintBar.classList.remove('flash'), 420);
  }

  function renderMobileView(hint) {
    buildBoard();
    buildLabels();
    syncPieces(true);
    clearBlockers();
    ui.hoverMove = null;
    highlightAll();
    renderTwinLink();
    renderGhosts();
    updateMobileChrome();
    if (hint) showMobileToast(hint);
  }

  function finishViewTurn() {
    clearTimeout(ui.viewTurnTimer);
    ui.viewTurnTimer = 0;
    el.boardWrap.querySelectorAll('.board-turn-ghost').forEach((node) => node.remove());
    const layers = [el.board, el.fxLayer, el.ghostLayer, el.pieceLayer];
    layers.forEach((layer) => {
      if (!layer) return;
      layer.style.transition = '';
      layer.style.transform = '';
    });
    el.boardWrap.classList.remove('view-turning');
    ui.viewTurning = false;
    const resolve = ui.viewTurnResolve;
    ui.viewTurnResolve = null;
    if (resolve) resolve();
    if (ui.mobilePortrait) updateMobileChrome();
  }

  function animateViewTo(targetOffset) {
    if (!ui.mobilePortrait) {
      ui.mobileOffset = targetOffset;
      renderMobileView();
      updatePieceSize();
      return Promise.resolve();
    }
    if (ui.viewTurning) return Promise.resolve();
    const current = ui.mobileOffset;
    const target = ((targetOffset % 16) + 16) % 16;
    if (target === current) return Promise.resolve();
    let diff = (target - current + 16) % 16;
    if (diff > 8) diff -= 16;
    const dir = diff >= 0 ? 1 : -1;

    const ghost = el.boardWrap.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('board-turn-ghost');
    ghost.style.position = 'absolute';
    ghost.style.inset = '0';
    ghost.style.width = '100%';
    ghost.style.height = '100%';
    ghost.style.margin = '0';
    ghost.style.zIndex = '20';
    ghost.style.pointerEvents = 'none';
    ghost.style.transition = 'none';
    ghost.style.transform = 'translateX(0)';
    el.boardWrap.appendChild(ghost);

    ui.viewTurning = true;
    el.boardWrap.classList.add('view-turning');
    ui.mobileOffset = target;
    document.documentElement.dataset.mobileOffset = String(target);
    renderMobileView();
    updatePieceSize();

    const layers = [el.board, el.fxLayer, el.ghostLayer, el.pieceLayer].filter(Boolean);
    layers.forEach((layer) => {
      layer.style.transition = 'none';
      layer.style.transform = 'translateX(' + (dir > 0 ? 100 : -100) + '%)';
    });
    void el.boardWrap.offsetWidth;

    return new Promise((resolve) => {
      ui.viewTurnResolve = resolve;
      const ease = 'cubic-bezier(.22,.8,.25,1)';
      ghost.style.transition = 'transform 380ms ' + ease;
      layers.forEach((layer) => { layer.style.transition = 'transform 380ms ' + ease; });
      ghost.style.transform = 'translateX(' + (dir > 0 ? -100 : 100) + '%)';
      layers.forEach((layer) => { layer.style.transform = 'translateX(0)'; });
      ui.viewTurnTimer = setTimeout(finishViewTurn, 410);
    });
  }

  function rotateMobileView(delta) {
    if (!ui.mobilePortrait || ui.viewTurning) return;
    if (ui.busy && !ui.thinking) return;
    animateViewTo((ui.mobileOffset + delta + 16) % 16);
  }

  function syncPortraitAppearance(next) {
    if (next) {
      if (ui.savedTheme == null) {
        ui.savedTheme = ui.boardTheme;
        ui.savedFont = ui.fontSize;
      }
      applyBoardTheme('wood', false);
      applyFontSize('m', false);
    } else if (ui.savedTheme != null) {
      applyBoardTheme(ui.savedTheme, false);
      applyFontSize(ui.savedFont || 'm', false);
      ui.savedTheme = null;
      ui.savedFont = null;
    }
  }

  function updateMobileView() {
    const next = isPortraitMobile();
    const changed = next !== ui.mobilePortrait;
    if (!changed) {
      updatePieceSize();
      updateMobileChrome();
      return;
    }
    ui.mobilePortrait = next;
    document.documentElement.dataset.mobileView = next ? 'half' : 'full';
    document.documentElement.dataset.mobileOffset = String(ui.mobileOffset);
    if (el.fxLayer) el.fxLayer.setAttribute('viewBox', next ? '0 0 8 8' : '0 0 16 8');
    syncPortraitAppearance(next);
    if (next) ui.mobileOffset = 0;
    if (el.board && el.board.childElementCount) rebuildVisuals();
    updatePieceSize();
    updateMobileChrome();
  }

  function svgPoint(sq) {
    const x = E.xOf(sq);
    const y = E.yOf(sq);
    const vx = ui.mobilePortrait ? viewXForSq(sq) : dispX(x);
    return { x: vx + 0.5, y: dispY(y) + 0.5 };
  }

  function pathBetween(a, b, bend) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const cx = (a.x + b.x) / 2 + nx * (bend == null ? 0.45 : bend);
    const cy = (a.y + b.y) / 2 + ny * (bend == null ? 0.45 : bend);
    return 'M ' + a.x.toFixed(3) + ' ' + a.y.toFixed(3) +
      ' Q ' + cx.toFixed(3) + ' ' + cy.toFixed(3) +
      ' ' + b.x.toFixed(3) + ' ' + b.y.toFixed(3);
  }

  // 跨半图时，平行自我不在棋盘内部横穿：
  // 先走到自己那侧的外沿，再从对侧同高度出现，最后连向目标格。
  function crossEdgeRoute(a, b) {
    const left = a.x < 8;
    const exitX = left ? 0 : 16;
    const enterX = left ? 16 : 0;
    const exit = { x: exitX, y: a.y };
    const entry = { x: enterX, y: a.y };
    const p1 = 'M ' + a.x.toFixed(3) + ' ' + a.y.toFixed(3) +
      ' L ' + exit.x.toFixed(3) + ' ' + exit.y.toFixed(3);
    const p2 = pathBetween(entry, b, 0.26);
    return { p1, p2, exit, entry, left };
  }

  function renderTwinLink() {
    el.linkLayer.innerHTML = '';
    if (ui.selectedId == null) return;
    const p = ui.state;
    const id = ui.selectedId;
    const twinId = p.twin[id];
    if (!p.alive[id] || twinId < 0 || !p.alive[twinId]) return;
    if (ui.mobilePortrait && (!isMobileVisible(p.pos[id]) || !isMobileVisible(p.pos[twinId]))) {
      el.linkLayer.innerHTML = '';
      el.pathLayer.innerHTML = '';
      return;
    }

    const a = svgPoint(p.pos[id]);
    const b = svgPoint(p.pos[twinId]);
    const crossLink = (a.x < 8) !== (b.x < 8);
    const crossHover = !!(ui.hoverMove && ui.hoverMove.cross);

    if (crossHover) {
      // 跨半图移动时只显示“出外沿→对侧外沿→目标”的箭头路径，隐藏会横穿棋盘的静态连线。
      el.linkLayer.innerHTML = '';
    } else if (crossLink) {
      const route = crossEdgeRoute(a, b);
      el.linkLayer.innerHTML =
        '<path class="link-path twin-edge" d="' + route.p1 + '"></path>' +
        '<path class="link-path twin-edge" d="' + route.p2 + '"></path>' +
        '<circle class="portal-edge" cx="' + route.exit.x + '" cy="' + route.exit.y + '" r="0.055"></circle>' +
        '<circle class="portal-edge" cx="' + route.entry.x + '" cy="' + route.entry.y + '" r="0.055"></circle>' +
        '<text x="8" y="' + (a.y - 0.16).toFixed(3) +
        '" fill="rgba(220,228,255,.55)" font-size="0.26" text-anchor="middle" font-family="sans-serif">∥</text>';
    } else {
      const bend = Math.max(0.3, Math.min(0.9, Math.abs(b.x - a.x) * 0.08 + 0.3));
      const path = pathBetween(a, b, bend);
      el.linkLayer.innerHTML =
        '<path class="link-path" d="' + path + '"></path>' +
        '<circle class="link-dot" cx="' + a.x + '" cy="' + a.y + '" r="0.055"></circle>' +
        '<circle class="link-dot twin" cx="' + b.x + '" cy="' + b.y + '" r="0.055"></circle>' +
        '<text x="' + ((a.x + b.x) / 2).toFixed(3) + '" y="' + ((a.y + b.y) / 2 - 0.12).toFixed(3) +
        '" fill="rgba(220,228,255,.6)" font-size="0.26" text-anchor="middle" font-family="sans-serif">∥</text>';
    }

    if (ui.hoverMove) {
      const q = svgPoint(ui.hoverMove.tFrom);
      const d = svgPoint(ui.hoverMove.tTo);
      if (ui.hoverMove.cross) {
        const route = crossEdgeRoute(q, d);
        el.pathLayer.innerHTML =
          '<path class="link-path twin-dest edge-path" d="' + route.p1 +
            '" marker-end="url(#twinArrow)"></path>' +
          '<path class="link-path twin-dest edge-path" d="' + route.p2 +
            '" marker-end="url(#twinArrow)"></path>' +
          '<circle class="portal-edge" cx="' + route.exit.x + '" cy="' + route.exit.y + '" r="0.075"></circle>' +
          '<circle class="portal-edge-ring" cx="' + route.exit.x + '" cy="' + route.exit.y + '" r="0.17"></circle>' +
          '<circle class="portal-edge" cx="' + route.entry.x + '" cy="' + route.entry.y + '" r="0.075"></circle>' +
          '<circle class="portal-edge-ring" cx="' + route.entry.x + '" cy="' + route.entry.y + '" r="0.17"></circle>';
      } else {
        const qPath = pathBetween(q, d, 0.4);
        el.pathLayer.innerHTML =
          '<path class="link-path twin-dest" d="' + qPath + '"></path>';
      }
    } else {
      el.pathLayer.innerHTML = '';
    }
  }

  function renderGhosts() {
    el.ghostLayer.innerHTML = '';
    if (!ui.hoverMove) return;
    const m = ui.hoverMove;
    const p = ui.state;
    const pGlyph = m.promotion && p.type[m.id] === E.PAWN ? GLYPH[E.QUEEN] : GLYPH[p.type[m.id]];
    const qGlyph = m.promotion && p.type[m.twinId] === E.PAWN ? GLYPH[E.QUEEN] : GLYPH[p.type[m.twinId]];

    const g1 = document.createElement('div');
    g1.className = 'ghost-piece ' + (p.color[m.id] === E.WHITE ? 'w' : 'b');
    g1.textContent = pGlyph;
    const pos1 = pctForSq(m.to);
    g1.style.left = pos1.left + '%';
    g1.style.top = pos1.top + '%';
    if (isMobileVisible(m.to)) el.ghostLayer.appendChild(g1);

    const g2 = document.createElement('div');
    g2.className = 'ghost-piece twin';
    g2.textContent = qGlyph;
    const pos2 = pctForSq(m.tTo);
    g2.style.left = pos2.left + '%';
    g2.style.top = pos2.top + '%';
    if (isMobileVisible(m.tTo)) el.ghostLayer.appendChild(g2);
  }

  function clearBlockers() {
    for (const id of ui.blockerIds) {
      const node = ui.pieceEls.get(id);
      if (node) node.classList.remove('blocker');
    }
    ui.blockerIds = [];
    if (el.dangerLayer) el.dangerLayer.innerHTML = '';
  }

  function showCheckBlockers(attempt, applied) {
    const side = ui.state.turn;
    const attackers = new Set();
    const kingSquares = [];
    for (const kingId of applied.kings[side]) {
      if (!applied.alive[kingId]) continue;
      const at = applied.pos[kingId];
      const list = E.attackersOfSquare(applied, E.xOf(at), E.yOf(at), 1 - side);
      if (list.length) {
        kingSquares.push(at);
        for (const id of list) attackers.add(id);
      }
    }
    if (!attackers.size) return false;

    clearBlockers();
    ui.blockerIds = Array.from(attackers);
    const labels = [];
    const paths = [];
    for (const id of attackers) {
      const node = ui.pieceEls.get(id);
      if (node) node.classList.add('blocker');
      const at = applied.pos[id];
      labels.push(E.uniName(E.xOf(at)) + E.TYPE_NAMES[applied.type[id]] + E.coord(at));
      const a = svgPoint(at);
      for (const kingSq of kingSquares) {
        const b = svgPoint(kingSq);
        paths.push('<path class="danger-path" d="' + pathBetween(a, b, 0.42) + '"></path>');
      }
    }
    if (el.dangerLayer) {
      el.dangerLayer.innerHTML =
        paths.join('') +
        kingSquares.map((s) => {
          const p = svgPoint(s);
          return '<circle class="danger-ring" cx="' + p.x + '" cy="' + p.y + '" r="0.34"></circle>';
        }).join('');
    }
    const kingLabels = kingSquares.map((s) => E.coordUni(s)).join('、');
    setHint('这步会让 ' + kingLabels + ' 被 ' + labels.join('、') +
      ' 攻击，所以不能这样走。先挡住/吃掉它，或换一步。');
    return true;
  }

  function clearSelection() {
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    clearBlockers();
    el.linkLayer.innerHTML = '';
    el.pathLayer.innerHTML = '';
    el.ghostLayer.innerHTML = '';
    highlightAll();
    updateTwinCard();
  }

  function selectPiece(id) {
    const p = ui.state;
    if (!p.alive[id] || p.color[id] !== p.turn) return;
    clearBlockers();
    ui.selectedId = id;
    ui.legalForSelected = ui.allMoves.filter((m) => m.id === id);
    ui.pseudoForSelected = E.generatePseudoMoves(p, p.turn).filter((m) => m.id === id);
    ui.hoverMove = null;
    highlightAll();
    renderTwinLink();
    renderGhosts();
    updateTwinCard();
    if (ui.legalForSelected.length === 0) {
      setHint('这个棋子暂时没有合法走法：它的平行自我可能被挡住，或落点会让王暴露。');
    } else {
      sfx.select();
      const offscreen = ui.mobilePortrait
        ? ui.legalForSelected.filter((m) => !isMobileVisible(m.to)).length
        : 0;
      setHint('已选中（' + ui.legalForSelected.length + ' 个合法落点）。点青色格子落子；紫色虚线格是“平行自我”的落点。' +
        (offscreen ? ' 另有 ' + offscreen + ' 个落点在当前视角外，用箭头转动棋盘。' : ''));
    }
  }

  function updateTwinCard() {
    if (ui.selectedId == null) {
      el.twinBody.innerHTML = '<div class="twin-empty">选中一个棋子，查看它的平行自我。</div>';
      return;
    }
    const p = ui.state;
    const id = ui.selectedId;
    if (!p.alive[id]) {
      el.twinBody.innerHTML = '<div class="twin-empty">选中棋子已不在棋盘上。</div>';
      return;
    }
    const twinId = p.twin[id];
    const pGlyph = GLYPH[p.type[id]];
    const qGlyph = GLYPH[p.type[twinId]];
    let html =
      '<div class="twin-info">' +
        '<div class="twin-line">' +
          '<span class="twin-chip"><span class="g">' + pGlyph + '</span>' + E.coordUni(p.pos[id]) + '</span>' +
          '<span class="twin-arrow">∥</span>' +
          '<span class="twin-chip twin"><span class="g">' + qGlyph + '</span>' + E.coordUni(p.pos[twinId]) + '</span>' +
        '</div>';
    if (ui.hoverMove) {
      const m = ui.hoverMove;
      if (m.castle) {
        html += '<div class="twin-note">王车易位：<b style="color:var(--cyan)">' +
          (m.castle === 'K' ? 'O-O' : 'O-O-O') + '</b> · 双王双车同步，路线不经过受攻击格。</div>';
      } else if (m.ep) {
        html += '<div class="twin-note">过路兵：<b style="color:var(--cyan)">' + E.coordUni(m.to) +
          '</b> · 平行：<b style="color:var(--violet)">' + E.coordUni(m.tTo) +
          '</b> · 吃掉刚双步的兵。</div>';
      } else {
        html += '<div class="twin-note">本次：<b style="color:var(--cyan)">' + E.coordUni(m.to) + '</b>' +
          (p.board[m.to] !== E.EMPTY ? ' 吃子' : '') +
          ' · 平行：<b style="color:var(--violet)">' + E.coordUni(m.tTo) + '</b>' +
          (p.board[m.tTo] !== E.EMPTY ? ' 吃子' : '') +
          (m.cross ? ' · 绕外侧' : '') + '</div>';
      }
    } else if (ui.legalForSelected.length === 0) {
      html += '<div class="twin-note">两边无法同步：平行自我被挡住，或这步会让王暴露。</div>';
    } else {
      html += '<div class="twin-note">悬停青色落点，会显示两个宇宙各自的落点。当前 ' +
        ui.legalForSelected.length + ' 个合法落点。</div>';
    }
    if (!ui.hoverMove && p.type[id] === E.KING &&
        E.localX(p.pos[id]) === 4 && E.yOf(p.pos[id]) === E.homeRank(p.color[id])) {
      const kOK = !!E.castleInfo(p, id, 'K');
      const qOK = !!E.castleInfo(p, id, 'Q');
      html += '<div class="twin-note">易位：' +
        (kOK ? '短易位可用' : '短易位不可用') + ' · ' +
        (qOK ? '长易位可用' : '长易位不可用') +
        '（路线被挡/受攻击，或王车已移动）</div>';
    }
    html += '</div>';
    el.twinBody.innerHTML = html;
  }

  function setHint(text, force) {
    if (el.hintText) el.hintText.textContent = text;
    if (ui.mobilePortrait) showMobileToast(text);
    if (ui.hintDismissed && !force) return;
    el.hintBar.classList.remove('hidden');
  }

  function turnHint() {
    if (ui.gameOver) return;
    if (isPve()) {
      if (ui.state.turn === ui.humanColor) {
        setHint(ui.mobilePortrait
          ? '轮到你了：点当前视角里的棋子；用 ← → 转动棋盘找子。'
          : '轮到你了：选择任意一半的棋子，它的平行自我会一起行动。');
      } else {
        setHint('AI 正在推演平行宇宙：它会同时考虑两个棋盘和跨线绕行。');
      }
    } else {
      setHint(ui.mobilePortrait
        ? '轮到' + sideName(ui.state.turn) + '：点当前视角里的棋子，用箭头转动棋盘。'
        : '轮到' + sideName(ui.state.turn) + '：点击任意一半的棋子。');
    }
  }

  let hoverRaf = 0;
  function setHoverMove(move) {
    if (ui.hoverMove === move) return;
    ui.hoverMove = move;
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      highlightAll();
      renderTwinLink();
      renderGhosts();
      updateTwinCard();
    });
  }

  function onBoardClick(event) {
    if (ui.suppressClick) {
      ui.suppressClick = false;
      return;
    }
    const cell = event.target.closest('.cell');
    if (!cell) return;
    const sq = Number(cell.dataset.sq);
    handleCellClick(sq);
  }

  function clearDragStyles() {
    const d = ui.drag;
    if (d) {
      if (d.ghost) d.ghost.remove();
      if (d.source) d.source.classList.remove('drag-source');
      if (d.over) d.over.classList.remove('drag-over');
    }
    ui.drag = null;
    document.body.classList.remove('dragging-piece');
  }

  function dragMoveAt(clientX, clientY) {
    const cell = document.elementFromPoint(clientX, clientY);
    return cell ? cell.closest('.cell') : null;
  }

  function updateDragOver(clientX, clientY) {
    const d = ui.drag;
    if (!d) return;
    if (d.over) d.over.classList.remove('drag-over');
    d.over = null;
    const cell = dragMoveAt(clientX, clientY);
    if (!cell) return;
    const sq = Number(cell.dataset.sq);
    const move = ui.legalForSelected.find((m) => m.to === sq || m.tTo === sq);
    if (move) {
      cell.classList.add('drag-over');
      d.over = cell;
    }
  }

  function onBoardPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (ui.replay.active || ui.paused || ui.busy || ui.thinking ||
        ui.pendingPromo || ui.gameOver || ui.viewTurning) return;
    const cell = event.target.closest('.cell');
    if (!cell) return;
    const sq = Number(cell.dataset.sq);
    const p = ui.state;
    const id = p.board[sq];
    if (id < 0 || p.color[id] !== p.turn || !isHumanTurn()) return;
    ui.drag = {
      id, sq, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, pointerId: event.pointerId,
      moved: false, ghost: null, source: null, over: null,
    };
  }

  function onBoardPointerMove(event) {
    const d = ui.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    d.x = event.clientX;
    d.y = event.clientY;
    if (!d.moved && Math.hypot(d.x - d.startX, d.y - d.startY) < 7) return;
    if (!d.moved) {
      d.moved = true;
      if (ui.selectedId !== d.id) selectPiece(d.id);
      d.source = ui.pieceEls.get(d.id);
      if (d.source) d.source.classList.add('drag-source');
      const src = ui.pieceEls.get(d.id);
      if (src) {
        const ghost = src.cloneNode(true);
        ghost.classList.remove('selected-piece', 'twin-highlight', 'in-check', 'blocker', 'dying', 'drag-source');
        ghost.classList.add('drag-piece');
        ghost.style.left = d.x + 'px';
        ghost.style.top = d.y + 'px';
        document.body.appendChild(ghost);
        d.ghost = ghost;
      }
      document.body.classList.add('dragging-piece');
    }
    event.preventDefault();
    if (d.ghost) {
      d.ghost.style.left = d.x + 'px';
      d.ghost.style.top = d.y + 'px';
    }
    updateDragOver(d.x, d.y);
  }

  function onBoardPointerUp(event) {
    const d = ui.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    d.x = event.clientX;
    d.y = event.clientY;
    const moved = d.moved;
    const dropCell = dragMoveAt(d.x, d.y);
    const dropSq = dropCell ? Number(dropCell.dataset.sq) : null;
    clearDragStyles();
    if (!moved) return;
    event.preventDefault();
    ui.suppressClick = true;
    setTimeout(() => { ui.suppressClick = false; }, 350);
    if (dropSq == null || dropSq === d.sq) return;
    const move = ui.legalForSelected.find((m) => m.to === dropSq || m.tTo === dropSq);
    if (move) {
      if (move.promotion) openPromotion(move);
      else performMove(move);
      return;
    }
    handleCellClick(dropSq);
  }

  function onBoardPointerCancel(event) {
    const d = ui.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    clearDragStyles();
  }

  function onBoardOver(event) {
    const cell = event.target.closest('.cell');
    if (!cell) return;
    if (cell.contains(event.relatedTarget)) return;
    if (ui.paused) return;
    const sq = Number(cell.dataset.sq);
    if (ui.selectedId == null) return;
    const move = ui.legalForSelected.find((m) => m.to === sq);
    if (move) setHoverMove(move);
    else setHoverMove(null);
  }

  function onBoardOut(event) {
    const cell = event.target.closest('.cell');
    if (!cell) return;
    if (cell.contains(event.relatedTarget)) return;
    setHoverMove(null);
  }

  /* — 走子 — */
  function handleCellClick(sq) {
    if (ui.replay.active) {
      setHint('复盘中：点击棋谱或箭头浏览，退出复盘后才能继续走棋。');
      return;
    }
    if (ui.paused) {
      setHint(ui.mobilePortrait ? '游戏已暂停：点“继续”恢复。' : '游戏已暂停：点“菜单”里的“继续对局”恢复。');
      return;
    }
    if (ui.viewTurning) return;
    if (ui.busy || ui.thinking || ui.pendingPromo || ui.gameOver) return;
    if (!isHumanTurn()) {
      setHint(isPve() ? '现在是对手的回合，稍等它推演完。' : '还没轮到这一方。');
      return;
    }
    const p = ui.state;
    const id = p.board[sq];

    if (ui.selectedId != null) {
      const move = ui.legalForSelected.find((m) => m.to === sq);
      if (move) {
        if (move.promotion) openPromotion(move);
        else performMove(move);
        return;
      }
      const twinMove = ui.legalForSelected.find((m) => m.tTo === sq);
      if (twinMove) {
        if (ui.mobilePortrait) {
          if (twinMove.promotion) openPromotion(twinMove);
          else performMove(twinMove);
        } else {
          clearBlockers();
          setHint('紫色虚线格是平行自我的落点；请点青色格子落子。');
        }
        return;
      }
      const attempt = ui.pseudoForSelected.find((m) => m.to === sq);
      if (attempt) {
        const applied = E.applyMove(p, attempt);
        if (applied && E.isInCheck(applied.state, p.turn)) {
          if (showCheckBlockers(attempt, applied.state)) return;
        }
      }
      clearBlockers();
    }

    if (id >= 0 && p.color[id] === p.turn) {
      if (ui.selectedId === id) clearSelection();
      else selectPiece(id);
    } else {
      if (ui.selectedId != null && id >= 0 && p.color[id] !== p.turn) {
        const selectedType = p.type[ui.selectedId];
        const name = E.TYPE_NAMES[selectedType] || '棋子';
        setHint(ui.mobilePortrait
          ? name + '不能走到这里；亮起的青色或紫色格才是合法落点。'
          : name + '不能走到这里。');
      }
      clearSelection();
    }
  }

  function openPromotion(move) {
    ui.pendingPromo = move;
    el.promoModal.classList.remove('hidden');
  }

  function closePromotion() {
    ui.pendingPromo = null;
    el.promoModal.classList.add('hidden');
  }

  function choosePromotion(type) {
    const move = ui.pendingPromo;
    if (!move) return;
    closePromotion();
    performMove(Object.assign({}, move, { promo: type }));
  }

  async function performMove(move, options) {
    const opts = options || {};
    clearTimeout(ui.flipTimer);
    clearBlockers();
    const epoch = ui.epoch;
    const before = ui.state;
    const applied = E.applyMove(before, move);
    if (!applied) {
      setHint('这步无法执行，请重新选择。');
      refreshStatusUI();
      return;
    }

    const text = E.moveText(before, move);
    ui.history.push({
      state: E.cloneState(before),
      move,
      text,
      side: before.turn,
      captured: applied.captured,
    });

    ui.busy = true;
    ui.thinking = false;
    ui.pendingPromo = null;
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    el.promoModal.classList.add('hidden');
    el.linkLayer.innerHTML = '';
    el.pathLayer.innerHTML = '';
    el.ghostLayer.innerHTML = '';
    highlightAll();
    updateTwinCard();

    ui.state = applied.state;
    ui.lastMove = move;
    try {
      await animateMove(move, applied, before);
    } catch (err) {
      console.error('move animation failed', err);
    }
    if (epoch !== ui.epoch) return;

    syncPieces(true);
    updatePieceSize();
    ui.busy = false;
    refreshStatusUI();

    const status = ui.status;
    if (status && (status.kind === 'checkmate' || status.kind === 'stalemate')) {
      ui.gameOver = status;
      showGameOver(status);
      return;
    }

    if (status && status.check) sfx.check();
    turnHint();

    if (isPve() && ui.state.turn === ui.aiColor) {
      triggerAI();
    } else if (!isPve() && ui.autoFlip && !opts.noFlip) {
      clearTimeout(ui.flipTimer);
      ui.busy = true;
      const flipEpoch = ui.epoch;
      ui.flipTimer = setTimeout(() => {
        if (flipEpoch !== ui.epoch) return;
        flipView(true, true);
        setTimeout(() => {
          if (flipEpoch === ui.epoch) ui.busy = false;
        }, 190);
      }, 240);
    }
  }

  function spawnBurst(leftPct, topPct) {
    const node = document.createElement('div');
    node.className = 'portal-flash';
    node.style.left = leftPct + '%';
    node.style.top = topPct + '%';
    el.pieceLayer.appendChild(node);
    setTimeout(() => node.remove(), 650);
  }

  function revealMotionNode(id, fromSq, toSq) {
    if (!ui.mobilePortrait) return null;
    const node = ui.pieceEls.get(id);
    if (!node) return null;
    if (!isMobileVisible(fromSq) && isMobileVisible(toSq)) {
      const base = dispX(E.xOf(fromSq));
      const edge = base < 8 ? -9 : 109;
      const pos = pctForSq(fromSq);
      node.classList.remove('out-of-window');
      node.style.transition = 'none';
      node.style.left = edge + '%';
      node.style.top = pos.top + '%';
      node.style.opacity = '1';
      void node.offsetWidth;
      node.style.transition = '';
    }
    return node;
  }

  function animatePortal(node, fromSq, toSq) {
    if (!node) return Promise.resolve();
    if (ui.mobilePortrait && !isMobileVisible(fromSq) && !isMobileVisible(toSq)) {
      const y = pctForSq(fromSq).top;
      spawnBurst(0, y);
      spawnBurst(100, y);
      sfx.portal();
      return sleep(380);
    }
    const from = pctForSq(fromSq);
    const to = pctForSq(toSq);
    const exitLeft = dispX(E.xOf(fromSq)) < 8;
    const exitX = exitLeft ? -9 : 109;
    const enterX = exitLeft ? 109 : -9;
    const startLeft = isMobileVisible(fromSq) ? Math.max(-9, Math.min(109, from.left)) : exitX;

    if (ui.mobilePortrait) node.classList.remove('out-of-window');
    node.style.zIndex = '12';
    node.style.transition = 'left .24s ease-in, top .24s ease-in, opacity .18s ease-in';
    node.style.left = startLeft + '%';
    node.style.top = from.top + '%';
    node.style.opacity = '0';
    spawnBurst(Math.max(0, Math.min(100, startLeft)), from.top);
    sfx.portal();

    return sleep(255).then(() => {
      node.style.transition = 'none';
      node.style.left = enterX + '%';
      node.style.top = from.top + '%';
      node.style.opacity = '0';
      void node.offsetWidth;
      spawnBurst(enterX > 50 ? 104 : -4, from.top);
      return sleep(45);
    }).then(() => {
      node.style.transition = 'left .34s cubic-bezier(.2,.8,.2,1), top .34s cubic-bezier(.2,.8,.2,1), opacity .16s ease-out';
      node.style.left = to.left + '%';
      node.style.top = to.top + '%';
      node.style.opacity = '1';
      return sleep(350);
    }).then(() => {
      node.style.zIndex = '';
      node.style.transition = '';
    });
  }

  async function animateMove(move, applied, before) {
    const pEl = ui.pieceEls.get(move.id);
    const qEl = ui.pieceEls.get(move.twinId);
    const hadCapture = applied.captured.length > 0;
    const movingIds = [move.id, move.twinId];
    if (move.castle) movingIds.push(move.rookId, move.tRookId);

    for (const victimId of applied.captured) {
      const victim = ui.pieceEls.get(victimId);
      if (!victim) continue;
      const at = before.pos[victimId];
      if (at >= 0) {
        const pos = pctForSq(at);
        spawnBurst(pos.left, pos.top);
      }
      victim.classList.add('dying');
      victim.style.pointerEvents = 'none';
      setTimeout(() => {
        victim.remove();
        ui.pieceEls.delete(victimId);
      }, 430);
    }

    for (const id of movingIds) {
      const node = ui.pieceEls.get(id);
      if (node) node.style.zIndex = id === move.twinId ? '11' : '10';
    }

    if (pEl && (isMobileVisible(move.from) || isMobileVisible(move.to))) {
      revealMotionNode(move.id, move.from, move.to);
      setPiecePosition(move.id, false);
    }
    if (qEl) {
      if (move.cross) await animatePortal(qEl, move.tFrom, move.tTo);
      else if (isMobileVisible(move.tFrom) || isMobileVisible(move.tTo)) {
        revealMotionNode(move.twinId, move.tFrom, move.tTo);
        setPiecePosition(move.twinId, false);
      }
    }
    if (move.castle) {
      setPiecePosition(move.rookId, false);
      setPiecePosition(move.tRookId, false);
    }

    if (hadCapture) sfx.capture();
    else sfx.move();

    await sleep(move.castle ? 430 : move.cross ? 380 : 360);

    for (const id of movingIds) {
      const node = ui.pieceEls.get(id);
      if (node) {
        node.style.zIndex = '';
        node.style.transition = '';
      }
    }
    for (const id of movingIds) updatePieceVisual(id, true);
  }

  function refreshStatusUI() {
    const status = E.getStatus(ui.state);
    ui.status = status;
    ui.allMoves = status.moves;

    if (ui.resigned && !ui.replay.active) {
      const winner = ui.resignWinner;
      const loser = winner == null ? 1 - ui.state.turn : 1 - winner;
      const resignStatus = { kind: 'resign', winner, loser, check: false, moves: status.moves };
      ui.status = resignStatus;
      ui.gameOver = resignStatus;
      const turn = ui.state.turn;
      const black = turn === E.BLACK;
      el.turnBadge.classList.toggle('black-turn', black);
      el.turnDot.style.background = black ? 'var(--pink)' : 'var(--cyan)';
      el.turnText.textContent = sideName(turn) + '走棋';
      el.turnOrb.textContent = black ? '♚' : '♔';
      el.turnOrb.classList.toggle('black', black);
      el.thinkingDots.classList.remove('on');
      el.turnTitle.textContent = winner == null ? '对局结束' : sideName(loser) + '认输';
      el.turnSub.textContent = winner == null ? '认输' : sideName(winner) + '获胜';
      el.statusText.textContent = winner == null ? '对局因认输结束。' :
        sideName(loser) + '认输，' + sideName(winner) + '获胜。';
      el.statusText.classList.add('check');
      ui.selectedId = null;
      ui.legalForSelected = [];
      highlightAll();
      renderTwinLink();
      renderGhosts();
      updateTwinCard();
      updateLogTags();
      return;
    }

    if (ui.replay.active) {
      ui.gameOver = null;
      const turn = ui.state.turn;
      const black = turn === E.BLACK;
      el.turnBadge.classList.toggle('black-turn', black);
      el.turnDot.style.background = black ? 'var(--pink)' : 'var(--cyan)';
      el.turnText.textContent = sideName(turn) + '走棋';
      el.turnOrb.textContent = black ? '♚' : '♔';
      el.turnOrb.classList.toggle('black', black);
      el.thinkingDots.classList.remove('on');
      el.turnTitle.textContent = '复盘 · 第 ' + ui.replay.index + ' / ' +
        (ui.replay.states.length - 1) + ' 步';
      el.turnSub.textContent = sideName(turn) + '走棋 · 历史局面';
      el.statusText.textContent = '复盘中：点击棋谱任意一步，或用箭头浏览。' +
        (status.check ? ' 该局面正在被将军。' : '');
      el.statusText.classList.toggle('check', status.check);
      ui.selectedId = null;
      ui.legalForSelected = [];
      highlightAll();
      renderTwinLink();
      renderGhosts();
      updateTwinCard();
      renderLog();
      updateReplayBar();
      return;
    }

    ui.gameOver = (status.kind === 'checkmate' || status.kind === 'stalemate') ? status : null;

    const turn = ui.state.turn;
    const black = turn === E.BLACK;
    el.turnBadge.classList.toggle('black-turn', black);
    el.turnDot.style.background = black ? 'var(--pink)' : 'var(--cyan)';
    el.turnText.textContent = sideName(turn) + '走棋';

    el.turnOrb.textContent = black ? '♚' : '♔';
    el.turnOrb.classList.toggle('black', black);
    el.thinkingDots.classList.toggle('on', ui.thinking);

    if (isPve()) {
      const human = turn === ui.humanColor;
      el.turnTitle.textContent = sideName(turn) + ' · ' + (human ? '你的回合' : 'AI 思考中');
      el.turnSub.textContent = human ? '左右两半都可以选子' : 'AI 正在推演平行宇宙';
    } else {
      el.turnTitle.textContent = sideName(turn) + ' · 玩家 ' + (turn === E.WHITE ? '1' : '2');
      el.turnSub.textContent = '左右两半都可以选子';
    }

    if (status.kind === 'checkmate') {
      const winner = status.winner;
      el.statusText.textContent = '将死！' + sideName(winner) + '获胜。';
      el.statusText.classList.add('check');
    } else if (status.kind === 'stalemate') {
      el.statusText.textContent = '和棋：无子可动，且没有王被将军。';
      el.statusText.classList.remove('check');
    } else if (status.check) {
      el.statusText.textContent = '将军！必须让两个王都脱离攻击。';
      el.statusText.classList.add('check');
    } else if (isPve() && turn === ui.aiColor) {
      el.statusText.textContent = 'AI 正在计算最佳走法…';
      el.statusText.classList.remove('check');
    } else {
      el.statusText.textContent = isPve()
        ? '选择任意一半的棋子；它的平行自我会一起行动。'
        : '热座对战：点击任意一半的棋子。';
      el.statusText.classList.remove('check');
    }

    if (ui.selectedId != null) {
      const id = ui.selectedId;
      ui.legalForSelected = ui.allMoves.filter((m) => m.id === id);
    } else {
      ui.legalForSelected = [];
    }
    highlightAll();
    renderTwinLink();
    renderGhosts();
    updateTwinCard();
    updateLogTags();
  }

  function updateLogTags() {
    if (ui.replay.active) return;
    if (!ui.history.length) return;
    const last = ui.history[ui.history.length - 1];
    if (!ui.status) return;
    last.check = ui.status.check;
    last.mate = ui.status.kind === 'checkmate';
    last.stalemate = ui.status.kind === 'stalemate';
    renderLog();
  }

  function showGameOver(status) {
    const winner = status.winner;
    let title = '对局结束';
    let text = '';
    if (status.kind === 'checkmate') {
      title = sideName(winner) + '胜利';
      text = (winner === E.WHITE ? '黑方' : '白方') + '的王被将死了。两个宇宙的平行王同时失去庇护。';
      if (isPve()) {
        if (winner === ui.humanColor) {
          title = '你赢了 · ' + sideName(winner) + '胜利';
          sfx.win();
        } else {
          title = 'AI 获胜 · ' + sideName(winner) + '胜利';
          sfx.lose();
        }
      } else {
        sfx.win();
      }
    } else if (status.kind === 'resign') {
      const loser = status.loser;
      title = sideName(loser) + '认输';
      text = sideName(loser) + '认输，' + sideName(winner) + '获胜。';
      if (isPve()) {
        if (loser === ui.humanColor) {
          title = '你认输了 · ' + sideName(loser) + '认输';
          sfx.lose();
        } else {
          title = 'AI 认输 · ' + sideName(winner) + '获胜';
          sfx.win();
        }
      } else {
        sfx.win();
      }
    } else {
      title = '和棋';
      text = '双方都无子可动，且没有王被将军。';
    }
    el.gameOverTitle.textContent = title;
    el.gameOverText.textContent = text;
    el.gameOverModal.classList.remove('hidden');
  }

  function triggerAI() {
    if (!isPve() || ui.gameOver || ui.replay.active || ui.paused) return;
    if (ui.state.turn !== ui.aiColor) return;
    if (ui.thinking) return;
    ui.busy = true;
    ui.thinking = true;
    ui.aiToken++;
    const token = ui.aiToken;
    refreshStatusUI();
    setHint('AI 正在推演平行宇宙：它会同时考虑两个棋盘和跨线绕行。');

    setTimeout(() => {
      if (token !== ui.aiToken || ui.gameOver || ui.paused) return;
      let move = null;
      try {
        move = AI.chooseMove(ui.state, {
          difficulty: ui.difficulty,
          color: ui.aiColor,
        });
      } catch (err) {
        console.error('AI search failed', err);
        ui.thinking = false;
        ui.busy = false;
        refreshStatusUI();
        setHint('AI 计算异常，已跳过这一步。');
        return;
      }
      if (token !== ui.aiToken || ui.gameOver || ui.paused) return;
      ui.thinking = false;
      if (!move) {
        ui.busy = false;
        refreshStatusUI();
        if (ui.status && (ui.status.kind === 'checkmate' || ui.status.kind === 'stalemate')) {
          ui.gameOver = ui.status;
          showGameOver(ui.status);
        }
        return;
      }
      performMove(move, { ai: true, noFlip: true });
    }, 80);
  }

  function renderLog() {
    if (!ui.history.length) {
      el.moveLog.innerHTML = '<div class="log-empty">走一步，记录会出现在这里。</div>';
      el.moveCount.textContent = '0 步';
      return;
    }
    const rows = [];
    const activeIndex = ui.replay.active ? ui.replay.index : -1;
    for (let i = 0; i < ui.history.length; i++) {
      const entry = ui.history[i];
      const side = entry.side === E.BLACK ? 'black' : 'white';
      const num = Math.floor(i / 2) + 1;
      const tag = entry.mate ? '<span class="log-tag mate">#</span>'
        : entry.check ? '<span class="log-tag">+</span>' : '';
      rows.push(
        '<div class="log-entry ' + side + (activeIndex === i + 1 ? ' active' : '') +
          '" data-index="' + i + '" role="button" tabindex="0" title="点击复盘到这一步">' +
          '<div class="log-num">' + num + '.</div>' +
          '<div>' +
            '<div class="log-move-main">' + escapeHtml(entry.text.main) + tag + '</div>' +
            '<div class="log-move-twin">' + escapeHtml(entry.text.twin) + '</div>' +
          '</div>' +
        '</div>'
      );
    }
    el.moveLog.innerHTML = rows.join('');
    el.moveCount.textContent = ui.history.length + ' 步';
    const activeRow = el.moveLog.querySelector('.log-entry.active');
    if (activeRow) activeRow.scrollIntoView({ block: 'nearest' });
    else el.moveLog.scrollTop = el.moveLog.scrollHeight;
  }

  function renderRecordList() {
    if (!el.recordList) return;
    if (!ui.history.length) {
      el.recordList.innerHTML = '<div class="record-empty">还没有走子。先回到棋盘走一步吧。</div>';
      return;
    }
    const rows = [];
    for (let i = 0; i < ui.history.length; i++) {
      const entry = ui.history[i];
      const side = entry.side === E.BLACK ? 'black' : 'white';
      const num = Math.floor(i / 2) + 1;
      const tag = entry.mate ? '<span class="r-tag">#</span>'
        : entry.check ? '<span class="r-tag">+</span>' : '';
      rows.push(
        '<div class="record-row ' + side + '" data-index="' + i +
          '" role="button" tabindex="0" title="点击进入这一步的复盘">' +
          '<span class="r-num">' + num + '.</span>' +
          '<span class="r-main">' + escapeHtml(entry.text.main) + tag + '</span>' +
          '<span class="r-twin">' + escapeHtml(entry.text.twin) + '</span>' +
        '</div>'
      );
    }
    el.recordList.innerHTML = rows.join('');
  }

  function openMenu() {
    if (ui.replay.active) {
      setHint('复盘中不能暂停；先退出复盘。');
      return;
    }
    if (ui.pendingPromo) {
      setHint('先完成升变选择，再打开菜单。');
      return;
    }
    if (ui.busy && !ui.thinking) {
      setHint('走子动画还在播放，稍等再暂停。');
      return;
    }
    if (ui.gameOver) {
      ui.recordFromPause = false;
      openRecord();
      return;
    }
    if (ui.paused) return;
    ui.paused = true;
    ui.aiToken++;
    ui.thinking = false;
    ui.busy = false;
    el.thinkingDots.classList.remove('on');
    clearSelection();
    el.pauseModal.classList.remove('hidden');
    el.recordModal.classList.add('hidden');
    el.resignModal.classList.add('hidden');
    if (!isPve()) {
      el.pauseSub.textContent = '当前对局已暂停。棋盘不会接受落子，直到点击“继续对局”。';
    } else if (ui.state.turn === ui.aiColor) {
      el.pauseSub.textContent = '已暂停。AI 的这一步被取消，恢复后它会重新思考。';
    } else {
      el.pauseSub.textContent = '当前对局已暂停。棋盘不会接受落子，AI 也不会继续思考。';
    }
    el.statusText.textContent = '游戏已暂停。';
    el.statusText.classList.remove('check');
    el.resumeBtn.focus();
  }

  function resumeGame() {
    if (!ui.paused) return;
    ui.paused = false;
    el.pauseModal.classList.add('hidden');
    el.recordModal.classList.add('hidden');
    el.resignModal.classList.add('hidden');
    el.mobilePauseVeil.classList.add('hidden');
    refreshStatusUI();
    setHint('继续对局。');
    if (isPve() && ui.state.turn === ui.aiColor && !ui.gameOver) triggerAI();
  }

  function toggleMobilePause() {
    if (!ui.mobilePortrait) return;
    if (ui.gameOver) return;
    if (ui.paused) {
      ui.paused = false;
      el.mobilePauseVeil.classList.add('hidden');
      refreshStatusUI();
      setHint('继续对局。');
      if (isPve() && ui.state.turn === ui.aiColor) triggerAI();
      return;
    }
    if (ui.busy && !ui.thinking) return;
    ui.paused = true;
    ui.aiToken++;
    ui.thinking = false;
    ui.busy = false;
    el.mobilePauseVeil.classList.remove('hidden');
    updateMobileChrome();
    setHint('已暂停。点“继续”恢复。');
  }

  function openRecord() {
    ui.recordFromPause = ui.paused;
    renderRecordList();
    el.pauseModal.classList.add('hidden');
    el.recordModal.classList.remove('hidden');
  }

  function closeRecord() {
    el.recordModal.classList.add('hidden');
    if (ui.recordFromPause && ui.paused) el.pauseModal.classList.remove('hidden');
  }

  function openResignConfirm() {
    const loser = isPve() ? ui.humanColor : ui.state.turn;
    const winner = other(loser);
    el.resignText.textContent = sideName(loser) + '认输后，' + sideName(winner) + '获胜。';
    el.pauseModal.classList.add('hidden');
    el.resignModal.classList.remove('hidden');
  }

  function cancelResign() {
    el.resignModal.classList.add('hidden');
    if (ui.paused) {
      if (ui.mobilePortrait) el.mobilePauseVeil.classList.remove('hidden');
      else el.pauseModal.classList.remove('hidden');
    }
  }

  function confirmResign() {
    const loser = isPve() ? ui.humanColor : ui.state.turn;
    const winner = other(loser);
    ui.paused = false;
    ui.resigned = true;
    ui.resignWinner = winner;
    ui.aiToken++;
    ui.thinking = false;
    ui.busy = false;
    ui.pendingPromo = null;
    el.promoModal.classList.add('hidden');
    el.pauseModal.classList.add('hidden');
    el.recordModal.classList.add('hidden');
    el.resignModal.classList.add('hidden');
    el.mobilePauseVeil.classList.add('hidden');
    clearSelection();
    refreshStatusUI();
    showGameOver(ui.status);
  }

  function buildReplayStates() {
    if (!ui.history.length) return [E.cloneState(ui.state)];
    const states = [E.cloneState(ui.history[0].state)];
    for (const entry of ui.history) {
      const res = E.applyMove(states[states.length - 1], entry.move);
      if (!res) break;
      states.push(res.state);
    }
    return states;
  }

  function updateReplayBar() {
    if (!el.replayBar) return;
    const active = ui.replay.active;
    el.replayBar.classList.toggle('hidden', !active);
    if (!active) return;
    const max = ui.replay.states.length - 1;
    el.replayInfo.textContent = '第 ' + ui.replay.index + ' / ' + max + ' 步';
    el.replayStart.disabled = ui.replay.index <= 0;
    el.replayPrev.disabled = ui.replay.index <= 0;
    el.replayNext.disabled = ui.replay.index >= max;
    el.replayEnd.disabled = ui.replay.index >= max;
  }

  function setReplayIndex(index) {
    if (!ui.replay.active) return;
    const max = ui.replay.states.length - 1;
    const next = Math.max(0, Math.min(max, index));
    if (next === ui.replay.index) return;
    ui.replay.index = next;
    ui.state = E.cloneState(ui.replay.states[next]);
    ui.lastMove = next > 0 ? ui.liveHistory[next - 1].move : null;
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    clearBlockers();
    rebuildVisuals();
    renderLog();
    updateReplayBar();
  }

  function enterReplay(index) {
    if (ui.busy || ui.thinking || ui.pendingPromo) {
      setHint('正在走子或 AI 思考中，稍等再复盘。');
      return;
    }
    if (ui.replay.active) {
      setReplayIndex(index);
      return;
    }
    const states = buildReplayStates();
    if (states.length < 2) {
      setHint('还没有棋谱可复盘：先走一步。');
      return;
    }
    ui.liveState = ui.state;
    ui.liveHistory = ui.history;
    ui.liveGameOver = ui.gameOver;
    ui.liveLastMove = ui.lastMove;
    ui.replay = {
      active: true,
      states,
      index: Math.max(0, Math.min(states.length - 1, index)),
    };
    ui.state = E.cloneState(states[ui.replay.index]);
    ui.lastMove = ui.replay.index > 0 ? ui.liveHistory[ui.replay.index - 1].move : null;
    ui.gameOver = null;
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    clearBlockers();
    el.gameOverModal.classList.add('hidden');
    el.replayBar.classList.remove('hidden');
    setHint('已进入复盘：点击棋谱任意一步，或用箭头浏览；退出复盘返回当前对局。', true);
    rebuildVisuals();
    renderLog();
    updateReplayBar();
  }

  function exitReplay() {
    if (!ui.replay.active) return;
    ui.state = ui.liveState;
    ui.history = ui.liveHistory;
    ui.gameOver = ui.liveGameOver;
    ui.lastMove = ui.liveLastMove;
    ui.replay = { active: false, states: [], index: 0 };
    ui.liveState = null;
    ui.liveHistory = null;
    ui.liveGameOver = null;
    ui.liveLastMove = null;
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    clearBlockers();
    el.replayBar.classList.add('hidden');
    rebuildVisuals();
    renderLog();
    setHint('已退出复盘，回到当前对局。', true);
    if (isPve() && ui.state.turn === ui.aiColor && !ui.gameOver && !ui.paused) {
      setTimeout(triggerAI, 120);
    }
  }

  function undo() {
    if (ui.replay.active) exitReplay();
    if (ui.busy || ui.thinking) {
      setHint('正在走子或 AI 思考中，稍等再悔棋。');
      return;
    }
    if (!ui.history.length) return;
    clearTimeout(ui.flipTimer);
    clearTimeout(ui.flipAnimTimer);
    ui.flipTimer = 0;
    ui.flipAnimTimer = 0;
    el.boardWrap.classList.remove('flip-dip');

    let entry = null;
    while (ui.history.length) {
      entry = ui.history.pop();
      if (!isPve() || entry.state.turn === ui.humanColor) break;
    }
    if (!entry) return;

    ui.aiToken++;
    ui.epoch++;
    ui.pendingPromo = null;
    ui.paused = false;
    ui.resigned = false;
    ui.resignWinner = null;
    ui.recordFromPause = false;
    el.promoModal.classList.add('hidden');
    el.gameOverModal.classList.add('hidden');
    el.pauseModal.classList.add('hidden');
    el.recordModal.classList.add('hidden');
    el.resignModal.classList.add('hidden');
    el.mobilePauseVeil.classList.add('hidden');
    ui.gameOver = null;
    ui.state = E.cloneState(entry.state);
    if (!isPve() && ui.autoFlip) ui.viewFlipped = ui.state.turn === E.BLACK;
    ui.lastMove = ui.history.length ? ui.history[ui.history.length - 1].move : null;
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.hoverMove = null;
    ui.busy = false;
    ui.thinking = false;
    rebuildVisuals();
    renderLog();
    setHint('已悔棋。');

    if (isPve() && ui.state.turn === ui.aiColor) {
      setTimeout(triggerAI, 320);
    }
  }

  function flipView(animated, force) {
    if (!force && (ui.busy || ui.thinking)) return;
    if (ui.flipAnimTimer) return;
    clearTimeout(ui.flipTimer);
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.hoverMove = null;
    if (animated) {
      el.boardWrap.classList.add('flip-dip');
      ui.flipAnimTimer = setTimeout(() => {
        ui.viewFlipped = !ui.viewFlipped;
        rebuildVisuals();
        el.boardWrap.classList.remove('flip-dip');
        ui.flipAnimTimer = 0;
      }, 130);
    } else {
      ui.viewFlipped = !ui.viewFlipped;
      rebuildVisuals();
    }
  }

  function closeAllModals() {
    el.promoModal.classList.add('hidden');
    el.gameOverModal.classList.add('hidden');
    el.rulesModal.classList.add('hidden');
    el.pauseModal.classList.add('hidden');
    el.recordModal.classList.add('hidden');
    el.resignModal.classList.add('hidden');
    el.settingsModal.classList.add('hidden');
    ui.pendingPromo = null;
  }

  function loadScenario(name) {
    const kind = ['capture', 'promo', 'castle', 'castleblock', 'ep', 'check', 'path'].includes(name) ? name : 'cross';
    const s = E.createEmptyState();
    E.addPiece(s, 0, E.WHITE, E.KING, 4, 0);
    E.addPiece(s, 1, E.WHITE, E.KING, 12, 0);
    E.linkTwins(s, 0, 1);

    if (kind === 'promo') {
      E.addPiece(s, 10, E.BLACK, E.KING, 0, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 8, 7);
      E.addPiece(s, 4, E.WHITE, E.PAWN, 4, 6);
      E.addPiece(s, 5, E.WHITE, E.PAWN, 12, 6);
      E.linkTwins(s, 4, 5);
      E.linkTwins(s, 10, 11);
    } else if (kind === 'castle' || kind === 'castleblock') {
      E.addPiece(s, 2, E.WHITE, E.ROOK, 7, 0);
      E.addPiece(s, 3, E.WHITE, E.ROOK, 15, 0);
      E.addPiece(s, 10, E.BLACK, E.KING, 1, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 9, 7);
      E.linkTwins(s, 2, 3);
      E.linkTwins(s, 10, 11);
      if (kind === 'castleblock') {
        E.addPiece(s, 20, E.BLACK, E.ROOK, 14, 7);
        E.addPiece(s, 21, E.BLACK, E.ROOK, 7, 7);
        E.linkTwins(s, 20, 21);
      }
    } else if (kind === 'ep') {
      E.addPiece(s, 4, E.WHITE, E.PAWN, 4, 1);
      E.addPiece(s, 5, E.WHITE, E.PAWN, 12, 1);
      E.addPiece(s, 6, E.BLACK, E.PAWN, 3, 3);
      E.addPiece(s, 7, E.BLACK, E.PAWN, 11, 3);
      E.addPiece(s, 10, E.BLACK, E.KING, 1, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 9, 7);
      E.linkTwins(s, 4, 5);
      E.linkTwins(s, 6, 7);
      E.linkTwins(s, 10, 11);
    } else if (kind === 'check') {
      E.addPiece(s, 2, E.WHITE, E.ROOK, 0, 0);
      E.addPiece(s, 3, E.WHITE, E.ROOK, 8, 0);
      E.addPiece(s, 10, E.BLACK, E.KING, 1, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 9, 7);
      E.addPiece(s, 20, E.BLACK, E.ROOK, 4, 7);
      E.addPiece(s, 21, E.BLACK, E.ROOK, 15, 7);
      E.linkTwins(s, 2, 3);
      E.linkTwins(s, 10, 11);
      E.linkTwins(s, 20, 21);
    } else if (kind === 'path') {
      E.addPiece(s, 2, E.WHITE, E.QUEEN, 3, 0);
      E.addPiece(s, 3, E.WHITE, E.QUEEN, 11, 0);
      E.addPiece(s, 10, E.BLACK, E.KING, 1, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 9, 7);
      E.linkTwins(s, 2, 3);
      E.linkTwins(s, 10, 11);
    } else {
      E.addPiece(s, 2, E.WHITE, E.ROOK, 0, 0);
      E.addPiece(s, 3, E.WHITE, E.ROOK, 8, 0);
      E.addPiece(s, 10, E.BLACK, E.KING, 4, 7);
      E.addPiece(s, 11, E.BLACK, E.KING, 12, 7);
      E.linkTwins(s, 2, 3);
      E.linkTwins(s, 10, 11);
      if (kind === 'capture') {
        E.addPiece(s, 12, E.BLACK, E.PAWN, 7, 0);
        E.addPiece(s, 13, E.BLACK, E.PAWN, 15, 0);
        E.linkTwins(s, 12, 13);
      }
    }
    s.turn = E.WHITE;

    ui.aiToken++;
    ui.epoch++;
    clearTimeout(ui.flipTimer);
    clearTimeout(ui.flipAnimTimer);
    ui.flipTimer = 0;
    ui.flipAnimTimer = 0;
    el.boardWrap.classList.remove('flip-dip');
    closeAllModals();
    ui.mode = 'pvp';
    ui.autoFlip = false;
    ui.replay = { active: false, states: [], index: 0 };
    ui.liveState = null;
    ui.liveHistory = null;
    ui.liveGameOver = null;
    ui.liveLastMove = null;
    el.replayBar.classList.add('hidden');
    ui.state = s;
    ui.history = [];
    ui.status = null;
    ui.allMoves = [];
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    ui.lastMove = null;
    ui.gameOver = null;
    ui.paused = false;
    ui.resigned = false;
    ui.resignWinner = null;
    ui.recordFromPause = false;
    ui.pendingPromo = null;
    ui.busy = false;
    ui.thinking = false;
    ui.viewFlipped = false;
    if (ui.mobilePortrait) {
      ui.mobileOffset = 0;
      document.documentElement.dataset.mobileOffset = '0';
      el.mobilePauseVeil.classList.add('hidden');
    }

    updateModeUI();
    rebuildVisuals();
    renderLog();
    selectPiece(kind === 'promo' || kind === 'ep' ? 4 :
      (kind === 'castle' || kind === 'castleblock') ? 0 :
      kind === 'check' || kind === 'path' ? 2 : 3);
    if (kind === 'cross' || kind === 'capture') {
      const demoHover = ui.legalForSelected.find((m) => m.to === E.sq(7, 0));
      if (demoHover) setHoverMove(demoHover);
    } else if (kind === 'path') {
      const demoHover = ui.legalForSelected.find((m) => m.to === E.sq(8, 5));
      if (demoHover) setHoverMove(demoHover);
    }
    if (kind === 'capture') {
      setHint('示例：右a1车吃左h1兵；左a1车会绕外侧吃掉右h1兵，两个兵是双生，一起吃。', true);
    } else if (kind === 'promo') {
      setHint('示例：白兵 e7 → e8 升变；平行兵会一起升变，选择后/车/象/马。', true);
    } else if (kind === 'castle') {
      setHint('示例：已选中白王。点 g1 短易位；双王双车会同步。', true);
    } else if (kind === 'castleblock') {
      setHint('示例：右g8黑车攻击右g1，短易位被另一侧火力截断，所以白王没有 g1 落点；长易位也因无 a1 车不可用。', true);
    } else if (kind === 'ep') {
      setHint('示例：先走 e2 → e4，再点黑 d4 兵走 e3 过路吃；两个白兵会被一起吃掉。', true);
    } else if (kind === 'check') {
      setHint('示例：左王正被左e8黑车将军。点 a1 车再点 b1：这步不解决将军，会淡淡标出碍事的黑车。', true);
    } else if (kind === 'path') {
      setHint('示例：左后 d1 → 右a6。看它的平行自我如何从右侧外沿离场、在左侧同高度出现，再走到左a6；中间不横穿棋盘。', true);
    } else {
      setHint('示例：点亮的青色格包含左h1。走右a1车 → 左h1，看左a1车如何绕外侧进入右h1。', true);
    }
  }

  function newGame(options) {
    const opts = options || {};
    ui.aiToken++;
    ui.epoch++;
    clearTimeout(ui.flipTimer);
    clearTimeout(ui.flipAnimTimer);
    ui.flipTimer = 0;
    ui.flipAnimTimer = 0;
    el.boardWrap.classList.remove('flip-dip');
    closeAllModals();
    ui.replay = { active: false, states: [], index: 0 };
    ui.liveState = null;
    ui.liveHistory = null;
    ui.liveGameOver = null;
    ui.liveLastMove = null;
    el.replayBar.classList.add('hidden');
    ui.state = E.createInitialState();
    ui.history = [];
    ui.status = null;
    ui.allMoves = [];
    ui.selectedId = null;
    ui.legalForSelected = [];
    ui.pseudoForSelected = [];
    ui.hoverMove = null;
    ui.lastMove = null;
    ui.gameOver = null;
    ui.paused = false;
    ui.resigned = false;
    ui.resignWinner = null;
    ui.recordFromPause = false;
    ui.pendingPromo = null;
    ui.busy = false;
    ui.thinking = false;
    ui.aiColor = other(ui.humanColor);

    if (isPve()) ui.viewFlipped = ui.humanColor === E.BLACK;
    else ui.viewFlipped = false;
    if (ui.mobilePortrait) {
      ui.mobileOffset = 0;
      document.documentElement.dataset.mobileOffset = '0';
      el.mobilePauseVeil.classList.add('hidden');
    }

    updateModeUI();
    rebuildVisuals();
    renderLog();
    setHint(opts.silent ? '新对局开始。' : '新对局开始：先选一个棋子，看看它的平行自我在哪里。');

    if (isPve() && ui.state.turn === ui.aiColor) {
      setTimeout(triggerAI, 480);
    }
  }

  /* — 竖屏设置 / 音乐 — */
  let musicCtx = null;
  let musicGain = null;
  let musicTimer = 0;
  let musicStep = 0;
  const MUSIC_CHORDS = [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 392.0],
  ];

  function applyMusicVolume() {
    if (!musicGain || !musicCtx) return;
    const value = Math.max(0.0001, ui.musicVolume * 0.07);
    musicGain.gain.setTargetAtTime(value, musicCtx.currentTime, 0.2);
  }

  function playMusicChord() {
    if (!ui.music || !musicCtx || !musicGain) {
      musicTimer = 0;
      return;
    }
    const chord = MUSIC_CHORDS[musicStep % MUSIC_CHORDS.length];
    musicStep++;
    const now = musicCtx.currentTime;
    for (const freq of chord) {
      const osc = musicCtx.createOscillator();
      const env = musicCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.24, now + 0.9);
      env.gain.setValueAtTime(0.24, now + 3.3);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 5.2);
      osc.connect(env);
      env.connect(musicGain);
      osc.start(now);
      osc.stop(now + 5.3);
    }
    musicTimer = setTimeout(playMusicChord, 5200);
  }

  function startMusic() {
    if (!ui.music) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!musicCtx) {
        musicCtx = new Ctx();
        musicGain = musicCtx.createGain();
        musicGain.connect(musicCtx.destination);
      }
      if (musicCtx.state === 'suspended') musicCtx.resume();
      applyMusicVolume();
      if (!musicTimer) playMusicChord();
    } catch (err) { /* 音频不可用时静默 */ }
  }

  function stopMusic() {
    ui.music = false;
    clearTimeout(musicTimer);
    musicTimer = 0;
    if (musicGain && musicCtx) {
      try {
        musicGain.gain.cancelScheduledValues(musicCtx.currentTime);
        musicGain.gain.setTargetAtTime(0.0001, musicCtx.currentTime, 0.18);
      } catch (err) { /* 忽略 */ }
    }
  }

  function renderMusicState() {
    if (el.musicBtn) {
      el.musicBtn.classList.toggle('music-on', ui.music);
      el.musicBtn.setAttribute('aria-pressed', ui.music ? 'true' : 'false');
    }
    if (el.settingsMusic) {
      el.settingsMusic.textContent = ui.music ? '开' : '关';
      el.settingsMusic.setAttribute('aria-pressed', ui.music ? 'true' : 'false');
      el.settingsMusic.classList.toggle('on', ui.music);
    }
    if (el.settingsSound) {
      el.settingsSound.textContent = ui.sound ? '开' : '关';
      el.settingsSound.setAttribute('aria-pressed', ui.sound ? 'true' : 'false');
      el.settingsSound.classList.toggle('on', ui.sound);
    }
    if (el.settingsVolume) el.settingsVolume.value = String(Math.round(ui.musicVolume * 100));
    if (el.soundBtn) {
      el.soundBtn.classList.toggle('sound-on', ui.sound);
      el.soundBtn.textContent = ui.sound ? '♪' : '—';
    }
  }

  function setMusic(on, persist) {
    ui.music = !!on;
    if (ui.music) startMusic();
    else stopMusic();
    renderMusicState();
    if (persist !== false) saveSettings();
  }

  function setSound(on, persist) {
    ui.sound = !!on;
    renderMusicState();
    if (persist !== false) saveSettings();
    if (ui.sound) sfx.select();
  }

  function openSettings() {
    ui.settingsDraft = {
      mode: ui.mode,
      humanColor: ui.humanColor,
      difficulty: ui.difficulty,
      autoFlip: ui.autoFlip,
    };
    renderSettingsDraft();
    el.settingsModal.classList.remove('hidden');
  }

  function renderSettingsDraft() {
    const d = ui.settingsDraft;
    if (!d) return;
    if (el.settingsMode) {
      el.settingsMode.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === d.mode);
      });
    }
    if (el.settingsColor) {
      el.settingsColor.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.color) === d.humanColor);
      });
    }
    if (el.settingsDiff) {
      el.settingsDiff.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.diff === d.difficulty);
      });
    }
    if (el.settingsAutoFlip) el.settingsAutoFlip.checked = !!d.autoFlip;
    if (el.settingsPve) el.settingsPve.classList.toggle('hidden', d.mode !== 'pve');
    if (el.settingsPvp) el.settingsPvp.classList.toggle('hidden', d.mode !== 'pvp');
    renderMusicState();
  }

  function closeSettings() {
    ui.settingsDraft = null;
    el.settingsModal.classList.add('hidden');
  }

  function confirmSettings() {
    const d = ui.settingsDraft;
    if (!d) return;
    ui.mode = d.mode;
    ui.humanColor = d.humanColor;
    ui.aiColor = other(ui.humanColor);
    ui.difficulty = d.difficulty;
    ui.autoFlip = d.autoFlip;
    ui.settingsDraft = null;
    el.settingsModal.classList.add('hidden');
    saveSettings();
    newGame();
  }

  function setDifficulty(key) {
    if (!AI.DIFFICULTIES[key]) return;
    ui.difficulty = key;
    saveSettings();
    updateModeUI();
    setHint('AI 难度：' + AI.DIFFICULTIES[key].label + '。');
  }

  function setHumanColor(color) {
    if (color !== E.WHITE && color !== E.BLACK) return;
    ui.humanColor = color;
    ui.aiColor = other(color);
    saveSettings();
    newGame({ silent: true });
    setHint(color === E.WHITE ? '你执白先行。' : '你执黑，AI 执白先行；棋盘已经翻转到黑方视角。');
  }

  function setMode(mode) {
    if (mode !== 'pve' && mode !== 'pvp') return;
    if (ui.mode === mode) return;
    ui.mode = mode;
    saveSettings();
    newGame({ silent: true });
    setHint(mode === 'pve' ? '人机模式：选择你的颜色和 AI 难度。' : '双人热座：可以开启自动翻转，让每位玩家看到自己的底线。');
  }

  function applyBoardTheme(name, persist) {
    ui.boardTheme = ['nebula', 'wood', 'jade'].includes(name) ? name : 'wood';
    document.documentElement.dataset.boardTheme = ui.boardTheme;
    document.querySelectorAll('#themePicker [data-board-theme]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.boardTheme === ui.boardTheme);
    });
    setAmbientTheme(ui.boardTheme);
    if (persist !== false) saveSettings();
  }

  function applyFontSize(name, persist) {
    ui.fontSize = ['s', 'm', 'l', 'xl'].includes(name) ? name : 'm';
    document.documentElement.dataset.size = ui.fontSize;
    document.querySelectorAll('#fontPicker [data-size]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.size === ui.fontSize);
    });
    if (persist !== false) saveSettings();
  }

  // 环境粒子：暖木是缓慢上升的木屑/余烬，青瓷是青绿色微光，星海是冷色星尘。
  const ambient = {
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    parts: [],
    raf: 0,
    last: 0,
    theme: 'wood',
    reduced: false,
  };

  const AMBIENT_COLORS = {
    wood: [[255, 208, 148], [255, 166, 100], [230, 180, 110]],
    jade: [[120, 240, 208], [146, 208, 255], [200, 255, 232]],
    nebula: [[150, 220, 255], [190, 170, 255], [255, 190, 220]],
  };

  function setAmbientTheme(name) {
    ambient.theme = AMBIENT_COLORS[name] ? name : 'wood';
    const colors = AMBIENT_COLORS[ambient.theme];
    for (const p of ambient.parts) p.color = colors[p.ci % colors.length];
  }

  function resizeAmbient() {
    if (!el.ambientCanvas) return;
    ambient.dpr = Math.min(window.devicePixelRatio || 1, 2);
    ambient.w = window.innerWidth;
    ambient.h = window.innerHeight;
    el.ambientCanvas.width = Math.round(ambient.w * ambient.dpr);
    el.ambientCanvas.height = Math.round(ambient.h * ambient.dpr);
    ambient.ctx = el.ambientCanvas.getContext('2d');
    if (ambient.ctx) ambient.ctx.setTransform(ambient.dpr, 0, 0, ambient.dpr, 0, 0);
  }

  function spawnAmbient(count) {
    const colors = AMBIENT_COLORS[ambient.theme];
    for (let i = 0; i < count; i++) {
      ambient.parts.push({
        x: Math.random() * ambient.w,
        y: Math.random() * ambient.h,
        r: 0.7 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 0.035,
        vy: -(0.012 + Math.random() * 0.055),
        phase: Math.random() * Math.PI * 2,
        wave: 0.06 + Math.random() * 0.16,
        alpha: 0.12 + Math.random() * 0.3,
        twinkle: 0.5 + Math.random() * 1.6,
        ci: i + Math.floor(Math.random() * colors.length),
        color: colors[i % colors.length],
      });
    }
  }

  function ambientTick(now) {
    if (!ambient.ctx) return;
    const dt = Math.min(50, now - (ambient.last || now)) / 1000;
    ambient.last = now;
    const c = ambient.ctx;
    c.clearRect(0, 0, ambient.w, ambient.h);
    c.globalCompositeOperation = 'lighter';
    for (const p of ambient.parts) {
      p.x += p.vx * dt + Math.sin(now / 2600 + p.phase) * p.wave * dt;
      p.y += p.vy * dt;
      if (p.y < -8) { p.y = ambient.h + 8; p.x = Math.random() * ambient.w; }
      if (p.x < -8) p.x = ambient.w + 8;
      if (p.x > ambient.w + 8) p.x = -8;
      const tw = 0.72 + Math.sin(now / 1100 * p.twinkle + p.phase) * 0.28;
      const a = p.alpha * tw;
      c.fillStyle = 'rgba(' + p.color[0] + ',' + p.color[1] + ',' + p.color[2] + ',' + a.toFixed(3) + ')';
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    ambient.raf = requestAnimationFrame(ambientTick);
  }

  function initAmbient() {
    if (!el.ambientCanvas) return;
    ambient.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    resizeAmbient();
    setAmbientTheme(ui.boardTheme);
    if (ambient.reduced) return;
    spawnAmbient(46);
    window.addEventListener('resize', resizeAmbient);
    ambient.last = 0;
    ambient.raf = requestAnimationFrame(ambientTick);
  }

  function updateModeUI() {
    document.querySelectorAll('#modeTabs .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === ui.mode);
    });
    document.querySelectorAll('#colorChoice .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.color) === ui.humanColor);
    });
    document.querySelectorAll('#difficultyChoice .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === ui.difficulty);
    });
    el.pveSettings.classList.toggle('hidden', !isPve());
    el.pvpSettings.classList.toggle('hidden', isPve());
    el.autoFlipToggle.checked = ui.autoFlip;
    el.soundBtn.classList.toggle('sound-on', ui.sound);
    el.soundBtn.textContent = ui.sound ? '♪' : '—';
  }

  /* — 事件绑定 — */
  function bindEvents() {
    el.board.addEventListener('click', onBoardClick);
    el.board.addEventListener('pointerdown', onBoardPointerDown);
    window.addEventListener('pointermove', onBoardPointerMove, { passive: false });
    window.addEventListener('pointerup', onBoardPointerUp);
    window.addEventListener('pointercancel', onBoardPointerCancel);
    el.board.addEventListener('mouseover', onBoardOver);
    el.board.addEventListener('mouseout', onBoardOut);

    document.querySelectorAll('#modeTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });
    document.querySelectorAll('#colorChoice .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setHumanColor(Number(btn.dataset.color)));
    });
    document.querySelectorAll('#difficultyChoice .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
    });

    el.autoFlipToggle.addEventListener('change', () => {
      ui.autoFlip = el.autoFlipToggle.checked;
      saveSettings();
      setHint(ui.autoFlip ? '自动翻转已开启：每步后旋转 180°。' : '自动翻转已关闭：可以手动翻转。');
    });

    document.querySelectorAll('#themePicker .theme-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyBoardTheme(btn.dataset.boardTheme));
    });
    document.querySelectorAll('#fontPicker .font-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyFontSize(btn.dataset.size));
    });

    el.moveLog.addEventListener('click', (event) => {
      const row = event.target.closest('.log-entry');
      if (!row) return;
      enterReplay(Number(row.dataset.index) + 1);
    });
    el.moveLog.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('.log-entry');
      if (!row) return;
      event.preventDefault();
      enterReplay(Number(row.dataset.index) + 1);
    });
    el.replayStart.addEventListener('click', () => setReplayIndex(0));
    el.replayPrev.addEventListener('click', () => setReplayIndex(ui.replay.index - 1));
    el.replayNext.addEventListener('click', () => setReplayIndex(ui.replay.index + 1));
    el.replayEnd.addEventListener('click', () => setReplayIndex(ui.replay.states.length - 1));
    el.replayExit.addEventListener('click', exitReplay);

    el.menuBtn.addEventListener('click', openMenu);
    el.resumeBtn.addEventListener('click', resumeGame);
    el.pauseRecordBtn.addEventListener('click', openRecord);
    el.pauseResignBtn.addEventListener('click', openResignConfirm);
    el.pauseNewBtn.addEventListener('click', () => {
      ui.paused = false;
      el.pauseModal.classList.add('hidden');
      newGame();
    });
    el.closeRecordBtn.addEventListener('click', closeRecord);
    el.recordList.addEventListener('click', (event) => {
      const row = event.target.closest('.record-row');
      if (!row) return;
      el.recordModal.classList.add('hidden');
      if (ui.paused) {
        ui.paused = false;
        el.pauseModal.classList.add('hidden');
      }
      enterReplay(Number(row.dataset.index) + 1);
    });
    el.recordList.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('.record-row');
      if (!row) return;
      event.preventDefault();
      el.recordModal.classList.add('hidden');
      if (ui.paused) {
        ui.paused = false;
        el.pauseModal.classList.add('hidden');
      }
      enterReplay(Number(row.dataset.index) + 1);
    });
    el.confirmResignBtn.addEventListener('click', confirmResign);
    el.cancelResignBtn.addEventListener('click', cancelResign);

    if (el.viewLeft) el.viewLeft.addEventListener('click', () => rotateMobileView(1));
    if (el.viewRight) el.viewRight.addEventListener('click', () => rotateMobileView(-1));
    if (el.mobileNew) el.mobileNew.addEventListener('click', () => newGame());
    if (el.mobileUndo) el.mobileUndo.addEventListener('click', () => undo());
    if (el.mobileResign) el.mobileResign.addEventListener('click', () => openResignConfirm());
    if (el.mobilePause) el.mobilePause.addEventListener('click', () => toggleMobilePause());
    if (el.settingsBtn) el.settingsBtn.addEventListener('click', openSettings);
    if (el.musicBtn) el.musicBtn.addEventListener('click', () => setMusic(!ui.music, true));
    if (el.settingsMusic) el.settingsMusic.addEventListener('click', () => setMusic(!ui.music, true));
    if (el.settingsSound) el.settingsSound.addEventListener('click', () => setSound(!ui.sound, true));
    if (el.settingsVolume) el.settingsVolume.addEventListener('input', () => {
      ui.musicVolume = Math.max(0, Math.min(1, Number(el.settingsVolume.value) / 100));
      applyMusicVolume();
      saveSettings();
    });
    if (el.settingsMode) {
      el.settingsMode.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!ui.settingsDraft) return;
          ui.settingsDraft.mode = btn.dataset.mode === 'pvp' ? 'pvp' : 'pve';
          renderSettingsDraft();
        });
      });
    }
    if (el.settingsColor) {
      el.settingsColor.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!ui.settingsDraft) return;
          ui.settingsDraft.humanColor = Number(btn.dataset.color) === 1 ? E.BLACK : E.WHITE;
          renderSettingsDraft();
        });
      });
    }
    if (el.settingsDiff) {
      el.settingsDiff.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!ui.settingsDraft) return;
          ui.settingsDraft.difficulty = btn.dataset.diff;
          renderSettingsDraft();
        });
      });
    }
    if (el.settingsAutoFlip) {
      el.settingsAutoFlip.addEventListener('change', () => {
        if (ui.settingsDraft) ui.settingsDraft.autoFlip = el.settingsAutoFlip.checked;
      });
    }
    if (el.settingsCancel) el.settingsCancel.addEventListener('click', closeSettings);
    if (el.settingsConfirm) el.settingsConfirm.addEventListener('click', confirmSettings);

    el.soundBtn.addEventListener('click', () => setSound(!ui.sound, true));

    $('rulesBtn').addEventListener('click', openRules);
    $('rulesBtn2').addEventListener('click', openRules);
    $('rulesClose').addEventListener('click', closeRules);
    $('rulesConfirm').addEventListener('click', closeRules);
    if (el.rulesPrev) el.rulesPrev.addEventListener('click', () => setRulesPage(ui.rulesPage - 1));
    if (el.rulesNext) el.rulesNext.addEventListener('click', () => setRulesPage(ui.rulesPage + 1));
    if (el.rulesDots) {
      el.rulesDots.querySelectorAll('button').forEach((dot) => {
        dot.addEventListener('click', () => setRulesPage(Number(dot.dataset.page)));
      });
    }

    $('newBtn').addEventListener('click', () => newGame());
    $('undoBtn').addEventListener('click', undo);
    $('undoBtn2').addEventListener('click', undo);
    $('flipBtn').addEventListener('click', () => flipView(true));
    $('flipBtn2').addEventListener('click', () => flipView(true));
    $('demoBtn').addEventListener('click', () => loadScenario('cross'));

    $('promoCancel').addEventListener('click', closePromotion);
    document.querySelectorAll('#promoGrid button').forEach((btn) => {
      btn.addEventListener('click', () => choosePromotion(Number(btn.dataset.promo)));
    });

    $('rematchBtn').addEventListener('click', () => newGame());
    $('closeOverBtn').addEventListener('click', () => el.gameOverModal.classList.add('hidden'));

    $('dismissHint').addEventListener('click', () => {
      ui.hintDismissed = true;
      el.hintBar.classList.add('hidden');
      try { localStorage.setItem('puc_hint_dismissed_v1', '1'); } catch (err) { /* 忽略 */ }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!el.settingsModal.classList.contains('hidden')) { closeSettings(); return; }
        if (!el.resignModal.classList.contains('hidden')) { cancelResign(); return; }
        if (!el.recordModal.classList.contains('hidden')) { closeRecord(); return; }
        if (!el.pauseModal.classList.contains('hidden')) { resumeGame(); return; }
        closePromotion();
        closeRules();
        el.gameOverModal.classList.add('hidden');
        return;
      }
      if (!el.rulesModal.classList.contains('hidden')) {
        if (event.key === 'ArrowLeft') { setRulesPage(ui.rulesPage - 1); event.preventDefault(); }
        else if (event.key === 'ArrowRight') { setRulesPage(ui.rulesPage + 1); event.preventDefault(); }
        return;
      }
      if (ui.paused) return;
      if (event.target && /input|textarea|select/i.test(event.target.tagName)) return;
      if (ui.mobilePortrait && event.key === 'ArrowLeft') { rotateMobileView(1); event.preventDefault(); return; }
      if (ui.mobilePortrait && event.key === 'ArrowRight') { rotateMobileView(-1); event.preventDefault(); return; }
      const k = event.key.toLowerCase();
      if (k === 'f') flipView(true);
      else if (k === 'u') undo();
      else if (k === 'n') newGame();
      else if (k === 'r') openRules();
    });

    const onViewportResize = () => {
      updatePieceSize();
      updateMobileView();
      if (ui.mobilePortrait) updateMobileChrome();
    };
    window.addEventListener('resize', onViewportResize);
    window.addEventListener('orientationchange', () => {
      setTimeout(updateMobileView, 140);
    });
    if (window.matchMedia) {
      const mq = window.matchMedia(MOBILE_MQ);
      if (mq.addEventListener) mq.addEventListener('change', updateMobileView);
      else if (mq.addListener) mq.addListener(updateMobileView);
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        updatePieceSize();
        if (ui.mobilePortrait) updateMobileChrome();
      });
      ro.observe(el.board);
    }
  }

  function setRulesPage(index) {
    if (!el.rulesPages) return;
    const pages = Array.from(el.rulesPages.querySelectorAll('.rule-page'));
    if (!pages.length) return;
    const next = Math.max(0, Math.min(pages.length - 1, index));
    ui.rulesPage = next;
    pages.forEach((page, i) => {
      const active = i === next;
      page.hidden = !active;
      page.classList.toggle('active', active);
    });
    if (el.rulesDots) {
      el.rulesDots.querySelectorAll('button').forEach((dot, i) => {
        dot.classList.toggle('active', i === next);
        dot.setAttribute('aria-current', i === next ? 'page' : 'false');
      });
    }
    if (el.rulesPrev) el.rulesPrev.disabled = next === 0;
    if (el.rulesNext) el.rulesNext.disabled = next === pages.length - 1;
  }

  function openRules() {
    setRulesPage(0);
    el.rulesModal.classList.remove('hidden');
  }

  function closeRules() {
    el.rulesModal.classList.add('hidden');
    try { localStorage.setItem(SEEN_RULES_KEY, '1'); } catch (err) { /* 忽略 */ }
  }

  /* — 启动 — */
  function init() {
    ui.aiColor = other(ui.humanColor);
    if (isPve() && ui.humanColor === E.BLACK) ui.viewFlipped = true;
    updateModeUI();
    applyBoardTheme(ui.boardTheme, false);
    applyFontSize(ui.fontSize, false);
    initAmbient();
    updateMobileView();
    buildBoard();
    buildLabels();
    syncPieces(true);
    updatePieceSize();
    refreshStatusUI();
    renderLog();
    bindEvents();
    renderMusicState();
    if (ui.music) {
      const startOnce = () => {
        document.removeEventListener('pointerdown', startOnce);
        if (ui.music) startMusic();
      };
      document.addEventListener('pointerdown', startOnce);
    }

    let scenario = null;
    try { scenario = new URLSearchParams(location.search).get('scenario'); } catch (err) { /* 忽略 */ }
    if (scenario) {
      loadScenario(scenario);
      return;
    }

    let hintDismissed = false;
    try { hintDismissed = localStorage.getItem('puc_hint_dismissed_v1') === '1'; } catch (err) { /* 忽略 */ }
    ui.hintDismissed = hintDismissed;
    if (hintDismissed) {
      el.hintBar.classList.add('hidden');
    }

    let seen = false;
    try { seen = localStorage.getItem(SEEN_RULES_KEY) === '1'; } catch (err) { /* 忽略 */ }
    if (!seen) {
      setTimeout(() => {
        if (!ui.history.length) el.rulesModal.classList.remove('hidden');
      }, 650);
    }

    if (isPve() && ui.state.turn === ui.aiColor) {
      setTimeout(triggerAI, 900);
    }

    setHint(ui.mobilePortrait
      ? '用左右箭头每次转动一列；设置、规则、音乐在右上角。'
      : '先点一个棋子。亮起的格子是合法落点；紫色虚线格是它“平行自我”的落点。');
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.PUC = { ui, E, AI, newGame, flipView, undo, loadScenario };
})();

