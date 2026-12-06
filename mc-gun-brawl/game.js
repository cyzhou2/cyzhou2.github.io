/* MC钢枪大乱斗 — pure front-end canvas side-scrolling shooter.
 * All art, sound, levels and physics are generated locally. No assets, no network.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const VIEW_W = 960;
  const VIEW_H = 540;
  const GROUND_Y = 400;
  const GRAVITY = 2050;
  const MAX_FALL = 1250;
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (v, target, amount) => {
    if (v < target) return Math.min(v + amount, target);
    if (v > target) return Math.max(v - amount, target);
    return v;
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
  const pointInRect = (px, py, r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  const rectsOverlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const fmtTime = (s) => {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const hash = (n) => {
    n = (n << 13) ^ n;
    return ((n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff) / 0x7fffffff;
  };
  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function showFatal(message) {
    const el = document.getElementById('fatal');
    if (!el) return;
    el.style.display = 'block';
    el.textContent += (el.textContent ? '\n' : '') + message;
  }
  window.addEventListener('error', (e) => showFatal('运行错误：' + (e.message || e)));
  window.addEventListener('unhandledrejection', (e) => showFatal('运行错误：' + (e.reason && e.reason.message ? e.reason.message : e.reason)));

  // ---------------------------------------------------------------- save
  const SAVE_KEY = 'mc_steel_gun_brawl_v2';
  function readSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { best: [0, 0, 0], bestTime: [null, null, null], wins: 0, muted: false };
      const parsed = JSON.parse(raw);
      return {
        best: Array.isArray(parsed.best) && parsed.best.length === 3 ? parsed.best : [0, 0, 0],
        bestTime: Array.isArray(parsed.bestTime) && parsed.bestTime.length === 3 ? parsed.bestTime : [null, null, null],
        wins: Number(parsed.wins) || 0,
        muted: !!parsed.muted
      };
    } catch (e) {
      return { best: [0, 0, 0], bestTime: [null, null, null], wins: 0, muted: false };
    }
  }
  function writeSave(save) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
  }
  const save = readSave();

  // ---------------------------------------------------------------- audio
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = save.muted;
      this.musicTimer = null;
      this.musicStep = 0;
      this.musicRoot = 0;
      this.noiseBuffer = null;
    }
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.33;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    setMuted(value) {
      this.muted = !!value;
      save.muted = this.muted;
      writeSave(save);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.33, this.ctx.currentTime, 0.03);
      }
      const label = document.getElementById('btnSound');
      if (label) label.textContent = this.muted ? '♪ 声音关' : '♪ 声音开';
      document.querySelectorAll('[data-mute]').forEach((b) => {
        b.textContent = this.muted ? '声音：关' : '声音：开';
      });
      document.querySelectorAll('[data-mute-icon]').forEach((b) => {
        b.textContent = this.muted ? '×' : '♪';
        b.setAttribute('aria-label', this.muted ? '取消静音' : '静音');
      });
    }
    toggle() { this.ensure(); this.setMuted(!this.muted); }
    tone(freq, dur, type, vol, slideTo, when) {
      if (!this.ensure() || this.muted) return;
      const t = (when || this.ctx.currentTime);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(Math.max(20, freq), t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
    noise(dur, vol, cutoff, when) {
      if (!this.ensure() || this.muted) return;
      const t = when || this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff || 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.02);
    }
    shoot(kind) {
      if (kind === 'shotgun') {
        this.noise(0.16, 0.26, 900);
        this.tone(120, 0.16, 'sawtooth', 0.18, 52);
      } else if (kind === 'rifle') {
        this.noise(0.06, 0.12, 2400);
        this.tone(540, 0.06, 'square', 0.10, 180);
      } else {
        this.noise(0.055, 0.10, 2000);
        this.tone(760, 0.07, 'square', 0.10, 240);
      }
    }
    empty() { this.tone(190, 0.04, 'square', 0.05, 130); }
    reload() { this.tone(300, 0.05, 'square', 0.06, 420); setTimeout(() => this.tone(460, 0.06, 'square', 0.05, 330), 100); }
    jump() { this.tone(260, 0.08, 'square', 0.055, 520); }
    hurt() { this.tone(150, 0.2, 'sawtooth', 0.16, 60); this.noise(0.12, 0.12, 900); }
    hit() { this.tone(320, 0.045, 'square', 0.05, 180); }
    crit() { this.tone(880, 0.06, 'square', 0.08, 380); }
    kill() { this.tone(440, 0.06, 'square', 0.08, 660); setTimeout(() => this.tone(660, 0.09, 'square', 0.07, 880), 55); }
    pickup() { this.tone(620, 0.06, 'triangle', 0.11, 920); setTimeout(() => this.tone(920, 0.09, 'triangle', 0.09, 1240), 55); }
    explosion() {
      this.noise(0.55, 0.42, 520);
      this.tone(72, 0.55, 'sawtooth', 0.28, 34);
      this.noise(0.25, 0.2, 2400);
    }
    fuse() { this.tone(1200, 0.05, 'square', 0.035, 1600); }
    portal() {
      [330, 440, 554, 660].forEach((f, i) => setTimeout(() => this.tone(f, 0.5, 'sine', 0.07, f * 1.5), i * 100));
    }
    clear() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'square', 0.08, f), i * 90));
    }
    lose() {
      [330, 294, 247, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 'triangle', 0.09, f * 0.9), i * 130));
    }
    click() { this.tone(520, 0.035, 'square', 0.045, 700); }
    startMusic(root) {
      this.ensure();
      this.musicRoot = root || 0;
      if (this.musicTimer) return;
      this.musicStep = 0;
      this.musicTimer = setInterval(() => this.musicTick(), 240);
    }
    stopMusic() {
      if (this.musicTimer) clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    musicTick() {
      if (!this.ctx || this.muted) return;
      const roots = [110, 98, 82.41];
      const patterns = [
        [0, 3, 7, 10, 12, 10, 7, 3],
        [0, 5, 7, 12, 7, 5, 3, 0],
        [0, 1, 5, 8, 12, 8, 5, 1]
      ];
      const root = roots[this.musicRoot % roots.length];
      const pat = patterns[this.musicRoot % patterns.length];
      const step = this.musicStep++;
      const semis = pat[step % 8];
      const freq = root * Math.pow(2, semis / 12);
      if (step % 2 === 0) {
        this.tone(root * 0.5, 0.34, 'triangle', 0.022, root * 0.5);
        this.tone(freq * 2, 0.18, 'square', 0.012, freq * 2);
      }
      if (step % 4 === 2) this.tone(freq * 4, 0.08, 'triangle', 0.009, freq * 4);
    }
  }
  const audio = new AudioEngine();

  // ---------------------------------------------------------------- input
  let game = null;
  const keys = Object.create(null);
  const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, pressed: false, worldX: 0, worldY: 0 };
  const touch = { fire: false, axisX: 0, axisY: 0, joystickJumpLatch: false };
  let jumpQueued = false;
  let jumpHoldAssist = 0;

  const joystickEl = document.getElementById('joystick');
  const joystickZone = document.getElementById('joystickZone');
  const joystickKnob = joystickEl ? joystickEl.querySelector('.joystick-knob') : null;
  let joystickPointer = null;
  let joystickOrigin = { x: 0, y: 0 };
  let joystickRadius = 46;
  let joystickActive = false;

  function resetJoystick() {
    joystickPointer = null;
    joystickActive = false;
    touch.axisX = 0;
    touch.axisY = 0;
    touch.joystickJumpLatch = false;
    if (joystickEl) joystickEl.classList.remove('active');
    if (joystickKnob) joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  function updateJoystick(e) {
    if (!joystickActive || e.pointerId !== joystickPointer) return;
    const shell = document.getElementById('gameShell').getBoundingClientRect();
    let dx = e.clientX - shell.left - joystickOrigin.x;
    let dy = e.clientY - shell.top - joystickOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > joystickRadius) {
      dx = (dx / dist) * joystickRadius;
      dy = (dy / dist) * joystickRadius;
    }
    touch.axisX = clamp(dx / joystickRadius, -1, 1);
    touch.axisY = clamp(dy / joystickRadius, -1, 1);
    if (Math.abs(touch.axisX) < 0.13) touch.axisX = 0;
    if (joystickKnob) joystickKnob.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
    if (touch.axisY < -0.58 && !touch.joystickJumpLatch) {
      jumpQueued = true;
      jumpHoldAssist = 0.4;
      touch.joystickJumpLatch = true;
    }
    if (touch.axisY > -0.24) touch.joystickJumpLatch = false;
  }

  function beginJoystick(e) {
    if (!game || game.mode !== 'playing' || !game.touchMode) return;
    if (joystickActive) return;
    e.preventDefault();
    audio.ensure();
    joystickActive = true;
    joystickPointer = e.pointerId;
    const shell = document.getElementById('gameShell').getBoundingClientRect();
    joystickOrigin = {
      x: e.clientX - shell.left,
      y: e.clientY - shell.top
    };
    const size = joystickEl ? (joystickEl.offsetWidth || 100) : 100;
    joystickRadius = Math.max(34, Math.min(52, size * 0.44));
    if (joystickEl) {
      joystickEl.style.left = joystickOrigin.x + 'px';
      joystickEl.style.top = joystickOrigin.y + 'px';
      joystickEl.classList.add('active');
    }
    updateJoystick(e);
    if (joystickZone && joystickZone.setPointerCapture) {
      try { joystickZone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  }

  function endJoystick(e) {
    if (e && e.pointerId !== undefined && e.pointerId !== joystickPointer) return;
    if (!joystickActive && !joystickPointer) return;
    if (e) e.preventDefault();
    resetJoystick();
  }

  if (joystickZone) {
    joystickZone.addEventListener('pointerdown', beginJoystick);
    joystickZone.addEventListener('pointermove', updateJoystick);
    joystickZone.addEventListener('pointerup', endJoystick);
    joystickZone.addEventListener('pointercancel', endJoystick);
    joystickZone.addEventListener('pointerleave', (e) => {
      if (!joystickActive) return;
      if (joystickZone.hasPointerCapture && joystickZone.hasPointerCapture(e.pointerId)) return;
      endJoystick(e);
    });
  }
  window.addEventListener('pointerup', (e) => {
    if (joystickActive) endJoystick(e);
  });
  window.addEventListener('pointercancel', (e) => {
    if (joystickActive) endJoystick(e);
  });

  function refreshMouseFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEW_W / Math.max(1, rect.width);
    const scaleY = VIEW_H / Math.max(1, rect.height);
    mouse.x = clamp((e.clientX - rect.left) * scaleX, 0, VIEW_W);
    mouse.y = clamp((e.clientY - rect.top) * scaleY, 0, VIEW_H);
  }

  canvas.addEventListener('pointermove', (e) => refreshMouseFromEvent(e));
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    refreshMouseFromEvent(e);
    audio.ensure();
    mouse.down = true;
    mouse.pressed = true;
    if (game && game.mode === 'playing') e.preventDefault();
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('pointerleave', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('touchstart', (e) => { if (game && game.mode === 'playing') e.preventDefault(); }, { passive: false });

  const GAME_KEYS = new Set([
    'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'Space', 'KeyR', 'KeyJ', 'KeyK', 'Escape', 'KeyP', 'KeyM'
  ]);
  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code)) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) {
      keys[e.code] = true;
      return;
    }
    keys[e.code] = true;
    audio.ensure();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (game) game.togglePause();
    } else if (e.code === 'KeyM') {
      audio.toggle();
    } else if (game && game.mode === 'playing') {
      if (e.code === 'KeyR') game.playerStartReload();
      else if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') jumpQueued = true;
      else if (e.code === 'KeyJ' || e.code === 'KeyK') { mouse.down = true; mouse.pressed = true; }
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyJ' || e.code === 'KeyK') mouse.down = false;
  });
  window.addEventListener('blur', () => {
    mouse.down = false;
    touch.fire = false;
    resetJoystick();
    for (const k in keys) keys[k] = false;
  });

  document.querySelectorAll('.touch-btn').forEach((btn) => {
    const act = btn.dataset.act;
    const down = (e) => {
      e.preventDefault();
      audio.ensure();
      if (act === 'fire') { touch.fire = true; mouse.pressed = true; }
      else if (act === 'reload') game && game.playerStartReload();
      btn.classList.add('held');
      if (btn.setPointerCapture) { try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
    };
    const up = (e) => {
      if (e) e.preventDefault();
      if (act === 'fire') touch.fire = false;
      btn.classList.remove('held');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', (e) => {
      if (act !== 'reload') up(e);
    });
  });

  document.querySelectorAll('.touch-tool').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      audio.ensure();
      const act = btn.dataset.act;
      if (act === 'pause' && game) game.togglePause();
      else if (act === 'mute') audio.toggle();
    });
  });
  function updateTouchIcons() {
    document.querySelectorAll('[data-mute-icon]').forEach((b) => {
      b.textContent = audio.muted ? '×' : '♪';
      b.setAttribute('aria-label', audio.muted ? '取消静音' : '静音');
    });
  }
  updateTouchIcons();

  // ---------------------------------------------------------------- data
  const LEVELS = [
    {
      id: 0, name: '暮色大道', subtitle: '勇者的夜巡', difficulty: '★☆☆',
      seed: 0x51a7c3, width: 3500,
      segMin: 300, segMax: 520, gapChance: 0.26, gapMin: 58, gapMax: 92,
      enemyCount: 7, mix: { zombie: 0.66, skeleton: 0.34 },
      spawnerCount: 3, spawnerMobs: ['zombie', 'skeleton'],
      bossKind: 'creeperKing', bossHp: 90, bossName: '苦力怕王', bossXp: 320,
      night: true, skeletonHelmet: false,
      skyTop: '#080e1d', skyBottom: '#263b5b',
      far: '#1b2d3e', mid: '#122230', near: '#0b1620',
      grass: '#4b8b53', grassDark: '#2e5f3a', grassLight: '#67ad69',
      dirt: '#564435', dirtDark: '#3c2f25', dirtLight: '#6d5742',
      stone: '#5d6670', stoneDark: '#3c444c', stoneLight: '#7e8992',
      wood: '#765334', woodDark: '#4c3522', woodLight: '#9b7046',
      accent: '#a8d7ff', ambient: 'firefly', decor: 'tree', music: 0
    },
    {
      id: 1, name: '黄沙荒原', subtitle: '金盔与瞬影', difficulty: '★★☆',
      seed: 0x7c2e91, width: 4050,
      segMin: 300, segMax: 530, gapChance: 0.35, gapMin: 62, gapMax: 102,
      enemyCount: 9, mix: { husk: 0.62, skeleton: 0.38 },
      spawnerCount: 3, spawnerMobs: ['husk', 'skeleton'],
      bossKind: 'enderman', bossHp: 150, bossName: '末影人', bossXp: 480,
      night: false, skeletonHelmet: true,
      skyTop: '#e99a4e', skyBottom: '#ffe0a1',
      far: '#c7884b', mid: '#a16639', near: '#6f4228',
      grass: '#d8b46a', grassDark: '#a8894e', grassLight: '#f0d394',
      dirt: '#b98952', dirtDark: '#8f6538', dirtLight: '#d0a36b',
      stone: '#9a815f', stoneDark: '#6d5a42', stoneLight: '#c2a97d',
      wood: '#8c6037', woodDark: '#5c3e25', woodLight: '#b2834d',
      accent: '#ffd06a', ambient: 'sand', decor: 'cactus', music: 1
    },
    {
      id: 2, name: '下界炼狱', subtitle: '凋零王座', difficulty: '★★★',
      seed: 0x2f8d44, width: 4550,
      segMin: 300, segMax: 520, gapChance: 0.31, gapMin: 68, gapMax: 112,
      enemyCount: 11, mix: { piglin: 0.42, blaze: 0.33, ghast: 0.25 },
      spawnerCount: 3, spawnerMobs: ['piglin', 'blaze', 'ghast'],
      bossKind: 'wither', bossHp: 230, bossName: '凋零', bossXp: 760,
      night: false, skeletonHelmet: false,
      skyTop: '#2b0909', skyBottom: '#7c1b14',
      far: '#4b1512', mid: '#2f0d0b', near: '#1a0605',
      grass: '#b43b2a', grassDark: '#71241b', grassLight: '#d45a3d',
      dirt: '#5b211b', dirtDark: '#3d1612', dirtLight: '#7a2d23',
      stone: '#5d2a24', stoneDark: '#381614', stoneLight: '#844036',
      wood: '#4e2420', woodDark: '#2d1210', woodLight: '#733b32',
      accent: '#ff7a3d', ambient: 'ember', decor: 'nether', music: 2
    }
  ];

  const WEAPONS = [
    {
      id: 'rifle', name: '钻石步枪', short: '步枪', mag: 30, reserve: 240,
      reload: 1.18, rate: 0.088, dmg: 2.35, speed: 1700, spread: 0.03, pellets: 1,
      auto: true, recoil: 1.35, sound: 'rifle', tracer: '#7fe7ff', barrel: '#55c7c9',
      gravity: 520, falloffStart: 120, falloffEnd: 1250, minFalloff: 0.5
    }
  ];

  const ENEMY_DEFS = {
    zombie: { hp: 6, w: 26, h: 46, speed: 58, score: 100, xp: 12, head: 15 },
    husk: { hp: 7, w: 26, h: 46, speed: 51, score: 110, xp: 14, head: 15 },
    piglin: { hp: 8, w: 28, h: 48, speed: 64, score: 140, xp: 18, head: 16 },
    skeleton: { hp: 5, w: 24, h: 44, speed: 42, score: 130, xp: 15, head: 15 },
    blaze: { hp: 7, w: 26, h: 46, speed: 38, score: 180, xp: 20, head: 14, fly: true },
    ghast: { hp: 11, w: 42, h: 42, speed: 25, score: 230, xp: 24, head: 18, fly: true },
    boss: { hp: 120, w: 64, h: 96, speed: 42, score: 3000, xp: 300, head: 30 }
  };

  // ---------------------------------------------------------------- world creation
  function createTexturePattern(base, dark, light, seed, size) {
    size = size || 32;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    const rng = mulberry32(seed);
    for (let i = 0; i < 38; i++) {
      const x = (rng() * size) | 0;
      const y = (rng() * size) | 0;
      const s = 2 + ((rng() * 3) | 0) * 2;
      g.fillStyle = rng() < 0.55 ? dark : light;
      g.globalAlpha = 0.35 + rng() * 0.3;
      g.fillRect(x, y, s, s);
    }
    g.globalAlpha = 1;
    return ctx.createPattern(c, 'repeat');
  }

  function createEnemy(type, x, y) {
    const d = ENEMY_DEFS[type];
    return {
      type, x, y, w: d.w, h: d.h,
      vx: 0, vy: 0, dir: -1, onGround: false, blocked: false,
      hp: d.hp, maxHp: d.hp, score: d.score, xp: d.xp || 10, headH: d.head, speed: d.speed,
      active: false, dead: false, deathTimer: 0, hitFlash: 0,
      anim: Math.random() * 10, attackCd: 0,
      shootCd: 0.8 + Math.random() * 1.4, aimTimer: 0, aimAngle: 0,
      fuse: -1, jumpCd: 0, throwCd: 1.1 + Math.random() * 1.6, enraged: false,
      fly: !!d.fly, baseY: y, floatPhase: Math.random() * TAU,
      dodgeCd: 0, invuln: 0, bossKind: null, helmet: false, edgeJumpTimer: 0
    };
  }

  function makePickup(type, x, y) {
    return {
      type, x, y, w: 22, h: 22, vx: 0, vy: 0,
      bob: Math.random() * TAU, collected: false, onGround: false, life: 0
    };
  }

  function makeXpOrb(value, x, y) {
    return {
      type: 'xp', value: value || 10,
      x: x - 8, y: y - 8, w: 16, h: 16,
      vx: rand(-45, 45), vy: rand(-100, -55),
      bob: Math.random() * TAU, collected: false,
      life: 0, float: true, onGround: false, magnet: false
    };
  }

  function makeSpawner(x, y, mobType, onUpper) {
    return {
      x, y, w: 30, h: 38,
      hp: 12, maxHp: 12,
      dead: false, hitFlash: 0, active: false,
      spawnTimer: 0.9, spawned: 0, maxSpawn: 999,
      mobType, score: 220, xp: 42, onUpper: !!onUpper,
      bob: Math.random() * TAU
    };
  }

  function makeLevel(index) {
    const def = LEVELS[index];
    const rng = mulberry32(def.seed);
    const width = def.width;
    const solids = [];
    const segments = [];
    const decor = [];
    const clouds = [];
    const enemies = [];
    const pickups = [];
    const platforms = [];
    const uppers = [];
    const spawners = [];

    let x = 0;
    let first = true;
    const arenaX = width - 700;
    while (x < arenaX - 100) {
      if (!first && rng() < def.gapChance) {
        x += def.gapMin + rng() * (def.gapMax - def.gapMin);
      }
      let len = def.segMin + rng() * (def.segMax - def.segMin);
      if (first) len = Math.max(len, 720);
      if (x + len > arenaX) len = arenaX - x;
      if (len < 120) break;
      segments.push({ x, w: len });
      solids.push({ x, y: GROUND_Y, w: len, h: 330, type: 'ground' });
      x += len;
      first = false;
    }

    segments.push({ x: arenaX, w: width - arenaX });
    solids.push({ x: arenaX, y: GROUND_Y, w: width - arenaX, h: 330, type: 'ground' });

    // Two-tier route: a lower dirt road and a chain of raised wooden ledges.
    const upperY = GROUND_Y - 104;
    function addUpper(ux, uw) {
      if (uw < 80) return null;
      for (const u of uppers) {
        if (ux < u.x + u.w + 44 && ux + uw > u.x - 44) return null;
      }
      const ledge = { x: ux, y: upperY, w: uw, h: 20 };
      solids.push({ x: ux, y: upperY, w: uw, h: 20, type: 'upper' });
      uppers.push(ledge);
      return ledge;
    }
    // An early overhanging walkway so the two-tier layout is visible at spawn.
    addUpper(420, 180);
    for (let i = 1; i < segments.length - 1; i++) {
      const seg = segments[i];
      if (seg.w > 300 && rng() < 0.86) {
        const uw = 140 + rng() * 130;
        const ux = seg.x + 28 + rng() * Math.max(1, seg.w - uw - 56);
        if (ux + uw < arenaX - 50) addUpper(ux, uw);
      }
    }
    // Arena ledges give both bosses and the player a high/low fight.
    addUpper(arenaX + 46, 190);
    addUpper(arenaX + 330, 128);

    for (let i = 1; i < segments.length - 1; i++) {
      const seg = segments[i];
      const count = 1 + (rng() < 0.5 ? 1 : 0);
      for (let j = 0; j < count; j++) {
        decor.push({
          type: def.decor,
          x: seg.x + 25 + rng() * Math.max(20, seg.w - 50),
          y: GROUND_Y,
          size: 0.8 + rng() * 0.55,
          variant: (rng() * 4) | 0
        });
      }
    }
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const n = 2 + ((rng() * 3) | 0);
      for (let j = 0; j < n; j++) {
        decor.push({
          type: 'rock',
          x: seg.x + rng() * seg.w,
          y: GROUND_Y,
          size: 0.5 + rng() * 0.8,
          variant: (rng() * 3) | 0
        });
      }
    }

    const lowerCandidates = segments.slice(1, Math.max(2, segments.length - 1));
    const upperCandidates = uppers.filter((u) => u.x > 700 && u.x + u.w < width - 780);
    const used = [610];

    // A visible welcoming committee on the first safe stretch.
    const firstType = index === 1 ? 'husk' : index === 2 ? 'piglin' : 'zombie';
    const firstDef = ENEMY_DEFS[firstType];
    enemies.push(createEnemy(firstType, 610, GROUND_Y - firstDef.h));
    if (firstType === 'husk') enemies[0].helmet = false;

    let mixKeys = Object.keys(def.mix);
    let mixTotal = 0;
    mixKeys.forEach((k) => { mixTotal += def.mix[k]; });

    for (let i = 0; i < Math.max(0, def.enemyCount - 1); i++) {
      let roll = rng() * mixTotal;
      let type = mixKeys[0];
      for (const k of mixKeys) {
        roll -= def.mix[k];
        if (roll <= 0) { type = k; break; }
      }
      const d = ENEMY_DEFS[type];
      const isRanged = type === 'skeleton' || type === 'blaze' || type === 'ghast';
      const useUpper = isRanged && upperCandidates.length > 0 && rng() < 0.5;
      let chosenX = 0;
      let chosenY = 0;
      for (let tries = 0; tries < 100; tries++) {
        if (useUpper) {
          const ledge = pick(upperCandidates);
          const tx = ledge.x + 30 + rng() * Math.max(16, ledge.w - 60);
          if (tx < 420 || tx > width - 800) continue;
          if (used.some((u) => Math.abs(u - tx) < 96)) continue;
          chosenX = tx;
          if (type === 'ghast') chosenY = ledge.y - 132 - rng() * 30;
          else if (type === 'blaze') chosenY = ledge.y - 66 - rng() * 18;
          else chosenY = ledge.y - d.h;
          break;
        }
        const seg = lowerCandidates.length ? pick(lowerCandidates) : pick(segments);
        const tx = seg.x + 38 + rng() * Math.max(20, seg.w - 76);
        if (tx < 420 || tx > width - 800) continue;
        if (used.some((u) => Math.abs(u - tx) < 100)) continue;
        chosenX = tx;
        if (type === 'ghast') chosenY = GROUND_Y - 170 - rng() * 55;
        else if (type === 'blaze') chosenY = GROUND_Y - 110 - rng() * 35;
        else chosenY = GROUND_Y - d.h;
        break;
      }
      if (!chosenX) {
        chosenX = 440 + (i / Math.max(1, def.enemyCount - 1)) * Math.max(200, width - 1250);
        chosenY = type === 'ghast' ? GROUND_Y - 180 : type === 'blaze' ? GROUND_Y - 120 : GROUND_Y - d.h;
      }
      used.push(chosenX);
      const enemy = createEnemy(type, chosenX, chosenY);
      if (type === 'skeleton' && def.skeletonHelmet) enemy.helmet = true;
      if (enemy.fly) enemy.baseY = chosenY;
      enemies.push(enemy);
    }

    // Spawner cages: one perched on an upper ledge, two on the low road.
    const spawnerCount = def.spawnerCount || 3;
    for (let i = 0; i < spawnerCount; i++) {
      const mobType = def.spawnerMobs[i % def.spawnerMobs.length];
      let sx = 0;
      let sy = 0;
      let onUpper = false;
      if (i === 0 && upperCandidates.length) {
        const ledge = upperCandidates[Math.min(upperCandidates.length - 1, (upperCandidates.length * 0.55) | 0)];
        sx = ledge.x + ledge.w / 2 - 15;
        sy = ledge.y - 38;
        onUpper = true;
      } else {
        const frac = i === 0 ? 0.3 : i === 1 ? 0.54 : 0.75;
        const target = width * frac;
        let seg = segments[0];
        for (const s of segments) {
          if (target >= s.x && target <= s.x + s.w) { seg = s; break; }
        }
        sx = clamp(target, seg.x + 45, seg.x + seg.w - 45) - 15;
        sy = GROUND_Y - 38;
      }
      if (sx < 500 || sx > width - 760) {
        sx = width * (0.34 + i * 0.16);
      }
      spawners.push(makeSpawner(sx, sy, mobType, onUpper));
    }

    let boss = null;
    const kind = def.bossKind;
    if (kind) {
      boss = createEnemy('boss', width - 470, GROUND_Y - ENEMY_DEFS.boss.h);
      boss.bossKind = kind;
      boss.name = def.bossName;
      boss.maxHp = def.bossHp || 120;
      boss.hp = boss.maxHp;
      boss.xp = def.bossXp || 300;
      boss.score = boss.xp * 10;
      boss.active = false;
      if (kind === 'creeperKing') {
        boss.w = 64; boss.h = 96; boss.y = GROUND_Y - boss.h;
      } else if (kind === 'enderman') {
        boss.w = 40; boss.h = 82; boss.y = GROUND_Y - boss.h; boss.x = width - 450;
      } else if (kind === 'wither') {
        boss.w = 92; boss.h = 76; boss.x = width - 490; boss.y = GROUND_Y - 262;
        boss.fly = true; boss.baseY = boss.y;
      }
      enemies.push(boss);
    }

    const supplySpots = [700, Math.floor(width * 0.46), Math.floor(width * 0.72)];
    supplySpots.forEach((sx, i) => {
      let gx = sx;
      if (!segments.some((s) => gx >= s.x && gx <= s.x + s.w)) {
        const seg = segments[Math.min(segments.length - 2, 1 + i)];
        gx = seg.x + seg.w * 0.5;
      }
      pickups.push(makePickup(i === 1 ? 'health' : 'ammo', gx, GROUND_Y - 34));
    });
    pickups.push(makePickup('ammo', width - 790, GROUND_Y - 34));
    if (upperCandidates.length) {
      const ledge = upperCandidates[0];
      pickups.push(makePickup('ammo', ledge.x + ledge.w / 2, ledge.y - 26));
    }

    const cloudCount = index === 2 ? 11 : index === 0 ? 10 : 17;
    for (let i = 0; i < cloudCount; i++) {
      clouds.push({
        x: rng() * (width + 500),
        y: 36 + rng() * 180,
        w: 44 + rng() * 100,
        h: 12 + rng() * 18,
        speed: 2 + rng() * 7,
        alpha: 0.18 + rng() * 0.35,
        layer: rng()
      });
    }

    return {
      index, def, width, solids, segments, platforms, uppers, spawners, decor, clouds, enemies, pickups, boss,
      portal: { x: width - 196, y: GROUND_Y - 108, w: 68, h: 108, active: false, pulse: 0 },
      spawnX: 110,
      dirtPattern: createTexturePattern(def.dirt, def.dirtDark, def.dirtLight, def.seed + 17),
      stonePattern: createTexturePattern(def.stone, def.stoneDark, def.stoneLight, def.seed + 91),
      woodPattern: createTexturePattern(def.wood, def.woodDark, def.woodLight, def.seed + 137)
    };
  }

  // ---------------------------------------------------------------- game class
  class Game {
    constructor() {
      this.mode = 'menu';
      this.levelIndex = 0;
      this.selectedLevel = 0;
      this.level = null;
      this.player = null;
      this.enemies = [];
      this.bullets = [];
      this.arrows = [];
      this.tnts = [];
      this.particles = [];
      this.texts = [];
      this.pickups = [];
      this.spawners = [];
      this.ambient = [];
      this.camera = { x: 0, shakeX: 0, shakeY: 0, shake: 0 };
      this.time = 0;
      this.menuTime = 0;
      this.levelTime = 0;
      this.run = { score: 0, xp: 0, kills: 0, shots: 0, hits: 0, time: 0 };
      this.levelBase = { score: 0, xp: 0, kills: 0, shots: 0, hits: 0, time: 0 };
      this.levelKills = 0;
      this.levelShots = 0;
      this.levelHits = 0;
      this.levelXp = 0;
      this.portalActive = false;
      this.portalTimer = 0;
      this.portalHintCd = 0;
      this.introTimer = 0;
      this.hintTimer = 0;
      this.toast = null;
      this.damageFlash = 0;
      this.pausedFrom = 'playing';
      this.autotest = new URLSearchParams(location.search).has('autotest');
      this.touchMode = new URLSearchParams(location.search).has('touch') || ('ontouchstart' in window);
      this.autoOrientationPause = false;
      this.botInput = { left: false, right: true, jump: false, fire: false, aim: 0 };
      this.lastTime = performance.now();
      this.boundLoop = (t) => this.loop(t);
      this.bindUI();
      this.setupMenu();
      if (this.touchMode) {
        document.body.classList.add('touch');
        const orientationHandler = () => this.checkOrientation();
        window.addEventListener('resize', orientationHandler);
        window.addEventListener('orientationchange', orientationHandler);
        this.checkOrientation();
      }
      requestAnimationFrame(this.boundLoop);
    }

    checkOrientation() {
      if (!this.touchMode) return;
      const portrait = window.matchMedia('(orientation: portrait)').matches || window.innerHeight > window.innerWidth;
      document.body.classList.toggle('portrait-lock', portrait);
      if (portrait) {
        resetJoystick();
        touch.fire = false;
        if (this.mode === 'playing') {
          this.autoOrientationPause = true;
          this.togglePause();
        }
      } else if (this.autoOrientationPause) {
        this.autoOrientationPause = false;
        if (this.mode === 'paused') this.resume();
      }
    }

    setupMenu() {
      this.mode = 'menu';
      this.selectedLevel = this.selectedLevel || 0;
      this.level = makeLevel(this.selectedLevel);
      this.player = this.makePlayer(this.level.spawnX);
      this.enemies = this.level.enemies;
      this.pickups = this.level.pickups;
      this.spawners = this.level.spawners;
      this.bullets = [];
      this.arrows = [];
      this.tnts = [];
      this.particles = [];
      this.texts = [];
      this.camera.x = 0;
      this.camera.shake = 0;
      this.portalActive = false;
      this.introTimer = 0;
      this.hintTimer = 0;
      this.toast = null;
      this.damageFlash = 0;
      this.makeAmbient();
      this.updateMenuUI();
      this.showScreen('screen-start');
      document.body.classList.remove('in-game');
      canvas.classList.remove('playing');
    }

    makePlayer(x) {
      return {
        x, y: GROUND_Y - 46, w: 26, h: 46, vx: 0, vy: 0,
        onGround: false, blocked: false, coyote: 0, jumpBuffer: 0,
        health: 100, maxHealth: 100, invuln: 0,
        facing: 1, aim: 0, walk: 0,
        weapon: 0,
        weapons: WEAPONS.map((w) => ({ mag: w.mag, reserve: w.reserve })),
        reloading: -1, reloadTimer: 0, fireCd: 0, muzzle: 0, recoil: 0,
        shotsFired: 0, shotsHit: 0,
        lastSafe: { x, y: GROUND_Y - 46 }, safeTimer: 0, dead: false
      };
    }

    makeAmbient() {
      this.ambient = [];
      const type = this.level ? this.level.def.ambient : 'leaf';
      const count = type === 'ember' ? 42 : type === 'firefly' ? 48 : 34;
      for (let i = 0; i < count; i++) {
        this.ambient.push({
          x: Math.random() * VIEW_W,
          y: Math.random() * VIEW_H,
          vx: type === 'firefly' ? -6 - Math.random() * 12 : -8 - Math.random() * 24,
          vy: type === 'ember' ? -8 - Math.random() * 22 : type === 'firefly' ? -3 - Math.random() * 9 : 8 + Math.random() * 20,
          size: type === 'firefly' ? 2 + Math.random() * 2 : 2 + Math.random() * 3,
          phase: Math.random() * TAU,
          alpha: 0.2 + Math.random() * 0.5
        });
      }
    }

    bindUI() {
      const on = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', (e) => {
          e.preventDefault();
          audio.ensure();
          audio.click();
          fn(e);
        });
      };
      on('btnStart', () => this.startLevel(this.selectedLevel, true));
      on('btnResume', () => this.resume());
      on('btnRestartPause', () => this.retryLevel());
      on('btnMenuPause', () => this.toMenu());
      on('btnNext', () => {
        if (this.levelIndex < LEVELS.length - 1) this.startLevel(this.levelIndex + 1, false);
        else this.toMenu();
      });
      on('btnReplay', () => this.retryLevel());
      on('btnMenuComplete', () => this.toMenu());
      on('btnRetry', () => this.retryLevel());
      on('btnMenuGameover', () => this.toMenu());
      on('btnPlayAgain', () => this.startLevel(0, true));
      on('btnMenuVictory', () => this.toMenu());
      const sound = document.getElementById('btnSound');
      if (sound) sound.addEventListener('click', (e) => { e.preventDefault(); audio.toggle(); });
      document.querySelectorAll('[data-mute]').forEach((b) => b.addEventListener('click', () => audio.toggle()));
      document.querySelectorAll('.level-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          audio.ensure();
          audio.click();
          this.selectedLevel = Number(chip.dataset.level) || 0;
          document.querySelectorAll('.level-chip').forEach((c) => c.classList.toggle('selected', c === chip));
          this.updateMenuUI();
          this.level = makeLevel(this.selectedLevel);
          this.player = this.makePlayer(this.level.spawnX);
          this.enemies = this.level.enemies;
          this.pickups = this.level.pickups;
          this.spawners = this.level.spawners;
          this.bullets = [];
          this.arrows = [];
          this.tnts = [];
          this.particles = [];
          this.texts = [];
          this.camera.x = 0;
          this.makeAmbient();
        });
      });
      if (sound) sound.textContent = audio.muted ? '♪ 声音关' : '♪ 声音开';
    }

    updateMenuUI() {
      const def = LEVELS[this.selectedLevel];
      const label = document.getElementById('startLabel');
      const sub = document.getElementById('startSub');
      if (label) label.textContent = '开始第 ' + (this.selectedLevel + 1) + ' 关';
      if (sub) sub.textContent = def.name + ' · ' + def.subtitle;
      const bestLine = document.getElementById('bestLine');
      if (bestLine) {
        const best = save.best || [0, 0, 0];
        const top = Math.max(best[0] || 0, best[1] || 0, best[2] || 0);
        bestLine.textContent = top > 0 ? '本机最高分：' + top : '本机最高分：--';
      }
    }

    showScreen(id) {
      document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('visible', s.id === id));
      if (id === 'screen-start') this.updateMenuUI();
    }

    setGameUI(active) {
      document.body.classList.toggle('in-game', !!active);
      canvas.classList.toggle('playing', !!active);
    }

    startLevel(index, freshRun) {
      if (freshRun) this.run = { score: 0, xp: 0, kills: 0, shots: 0, hits: 0, time: 0 };
      this.levelBase = { ...this.run };
      this.levelIndex = index;
      this.level = makeLevel(index);
      this.player = this.makePlayer(this.level.spawnX);
      this.enemies = this.level.enemies;
      this.pickups = this.level.pickups;
      this.spawners = this.level.spawners;
      this.bullets = [];
      this.arrows = [];
      this.tnts = [];
      this.particles = [];
      this.texts = [];
      this.camera.x = 0;
      this.camera.shake = 0;
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
      this.portalActive = false;
      this.portalHintCd = 0;
      this.introTimer = 2.7;
      this.hintTimer = index === 0 ? 8 : 0;
      this.levelKills = 0;
      this.levelShots = 0;
      this.levelHits = 0;
      this.levelXp = 0;
      this.levelTime = 0;
      this.damageFlash = 0;
      this.toast = null;
      this.mode = 'playing';
      this.makeAmbient();
      this.setGameUI(true);
      this.showScreen(null);
      audio.startMusic(this.level.def.music);

    }

    retryLevel() {
      const base = { ...this.levelBase };
      this.startLevel(this.levelIndex, false);
      this.run = { ...base };
      this.levelBase = { ...base };
    }

    toMenu() {
      audio.stopMusic();
      this.setGameUI(false);
      this.selectedLevel = this.levelIndex || 0;
      document.querySelectorAll('.level-chip').forEach((c) => c.classList.toggle('selected', Number(c.dataset.level) === this.selectedLevel));
      this.setupMenu();
    }

    togglePause() {
      if (this.mode === 'playing') {
        resetJoystick();
        touch.fire = false;
        this.mode = 'paused';
        this.pausedFrom = 'playing';
        this.setGameUI(false);
        this.showScreen('screen-pause');
      } else if (this.mode === 'paused') {
        this.resume();
      }
    }

    resume() {
      if (this.mode !== 'paused') return;
      this.mode = 'playing';
      this.setGameUI(true);
      this.showScreen(null);
      audio.ensure();
    }

    die() {
      if (this.mode !== 'playing') return;
      this.player.dead = true;
      this.player.health = 0;
      this.mode = 'gameover';
      audio.stopMusic();
      audio.lose();
      this.setGameUI(false);
      const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
      set('goKills', this.levelKills);
      set('goTime', fmtTime(this.levelTime));
      set('goScore', this.run.score);
      set('goLeft', this.remainingEnemies() + this.remainingSpawners());
      const sub = document.getElementById('gameoverSub');
      const left = this.remainingEnemies() + this.remainingSpawners();
      if (sub) sub.textContent = left > 0 ? '还有 ' + left + ' 个威胁没清掉。调整弹道，再来一次。' : '就差一步。再来一次，把传送门打穿。';
      this.showScreen('screen-gameover');
    }

    timeFactor() {
      return clamp(120 / Math.max(30, this.levelTime), 0.4, 4);
    }

    currentScore() {
      return this.run.score + Math.round(this.levelXp * this.timeFactor());
    }

    completeLevel() {
      if (this.mode !== 'playing') return;
      this.mode = 'complete';
      audio.stopMusic();
      audio.clear();
      const factor = this.timeFactor();
      const levelEarned = Math.round(this.levelXp * factor);
      this.run.score += levelEarned;
      const best = save.best[this.levelIndex] || 0;
      if (levelEarned > best) save.best[this.levelIndex] = levelEarned;
      const bestTime = save.bestTime[this.levelIndex];
      if (!bestTime || this.levelTime < bestTime) save.bestTime[this.levelIndex] = this.levelTime;
      writeSave(save);
      this.setGameUI(false);

      if (this.levelIndex >= LEVELS.length - 1) {
        this.showVictory();
        return;
      }

      const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
      const title = document.getElementById('completeTitle');
      if (title) title.textContent = LEVELS[this.levelIndex].name + ' · 清剿完成';
      const sub = document.getElementById('completeSub');
      if (sub) sub.textContent = '传送门已通过。' + (this.levelIndex === 0 ? '下一站：黄沙荒原 · 末影人。' : '下一站：下界炼狱 · 凋零。');
      set('statKills', this.levelKills);
      set('statTime', fmtTime(this.levelTime));
      set('statXp', this.levelXp);
      set('statScore', levelEarned);
      set('statTotal', this.run.score);
      const stars = document.getElementById('completeStars');
      if (stars) {
        let n = 1;
        if (this.levelXp >= 120 && this.levelTime < 190) n = 2;
        if (this.levelXp >= 220 && this.levelTime < 135) n = 3;
        stars.textContent = '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
      }
      this.showScreen('screen-complete');
    }

    showVictory() {
      this.mode = 'victory';
      audio.stopMusic();
      save.wins = (save.wins || 0) + 1;
      writeSave(save);
      const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
      set('vicKills', this.run.kills);
      set('vicTime', fmtTime(this.run.time));
      set('vicScore', this.run.score);
      set('vicXp', this.run.xp);
      this.setGameUI(false);
      this.showScreen('screen-victory');
    }

    remainingEnemies() {
      let n = 0;
      for (let i = 0; i < this.enemies.length; i++) if (!this.enemies[i].dead) n++;
      return n;
    }

    remainingSpawners() {
      let n = 0;
      for (let i = 0; i < this.spawners.length; i++) if (!this.spawners[i].dead) n++;
      return n;
    }

    playerStartReload() {
      const p = this.player;
      if (!p || this.mode !== 'playing' || p.reloading >= 0) return;
      const w = WEAPONS[p.weapon];
      const state = p.weapons[p.weapon];
      if (state.mag >= w.mag || state.reserve <= 0) return;
      p.reloading = p.weapon;
      p.reloadTimer = w.reload;
      audio.reload();
    }

  }

  // ---------------------------------------------------------------- simulation
  Game.prototype.loop = function (now) {
    const dt = Math.min(0.045, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.time += dt;
    if (this.mode === 'menu') {
      this.menuTime += dt;
      this.updateAmbient(dt);
      if (this.player) {
        this.player.aim = -0.55 + Math.sin(this.menuTime * 0.55) * 0.12;
        this.player.walk += dt * 1.2;
      }
      this.camera.shake = Math.max(0, this.camera.shake - 20 * dt);
      this.camera.x = lerp(this.camera.x, 70 + Math.sin(this.menuTime * 0.12) * 20, 0.025);
    } else if (this.mode === 'playing') {
      this.update(dt);
    } else {
      this.updateAmbient(dt);
      this.updateParticles(dt);
      this.updateTexts(dt);
      this.camera.shake = Math.max(0, this.camera.shake - 20 * dt);
    }
    this.render();
    requestAnimationFrame(this.boundLoop);
  };

  Game.prototype.update = function (dt) {
    if (!this.player) return;
    this.levelTime += dt;
    this.run.time += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.7);
    this.introTimer = Math.max(0, this.introTimer - dt);
    this.hintTimer = Math.max(0, this.hintTimer - dt);
    if (this.toast) {
      this.toast.timer -= dt;
      if (this.toast.timer <= 0) this.toast = null;
    }
    this.camera.shake = Math.max(0, this.camera.shake - 40 * dt);
    this.spawnerTooFarCd = Math.max(0, (this.spawnerTooFarCd || 0) - dt);
    mouse.worldX = mouse.x + this.camera.x;
    mouse.worldY = mouse.y;

    if (this.autotest) this.updateBot(dt);

    this.updatePlayer(dt);
    this.updateSpawners(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateArrows(dt);
    this.updateTnts(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updatePortal(dt);
    this.updateAmbient(dt);

    const target = clamp(this.player.x + this.player.w / 2 - VIEW_W * 0.4, 0, Math.max(0, this.level.width - VIEW_W));
    this.camera.x = lerp(this.camera.x, target, 1 - Math.pow(0.001, dt));
    this.camera.shakeX = (Math.random() * 2 - 1) * this.camera.shake;
    this.camera.shakeY = (Math.random() * 2 - 1) * this.camera.shake * 0.72;

    const remaining = this.remainingEnemies() + this.remainingSpawners();
    if (remaining === 0 && !this.portalActive) this.activatePortal();
    if (this.player.dead && this.mode === 'playing') this.die();
  };

  Game.prototype.updateBot = function (dt) {
    const p = this.player;
    const b = this.botInput;
    b.left = false; b.right = false; b.jump = false; b.fire = false;
    const alive = this.enemies.filter((e) => !e.dead);
    const cages = this.spawners.filter((s) => !s.dead);
    let target = null;
    let targetIsCage = false;
    let best = 1e9;
    for (const e of alive) {
      const d = Math.abs(e.x - p.x);
      if (d < best) { best = d; target = e; targetIsCage = false; }
    }
    for (const c of cages) {
      const d = Math.abs(c.x + c.w / 2 - (p.x + p.w / 2));
      if (d < best + 90) { best = d; target = c; targetIsCage = true; }
    }
    if (target) {
      const th = targetIsCage ? target.h : target.h * 0.42;
      const ty = targetIsCage ? target.y + 18 : target.y + th;
      b.aim = Math.atan2(ty - (p.y + 22), target.x + target.w / 2 - (p.x + p.w / 2));
      const stopDist = targetIsCage ? 105 : 34;
      if (target.x > p.x + stopDist) b.right = true;
      else if (target.x < p.x - stopDist) b.left = true;
      b.fire = best < (targetIsCage ? 136 : 760);
      if (targetIsCage && target.y < p.y - 24 && p.onGround) {
        p.jumpBuffer = 0.14;
        b.jump = true;
      }
    } else {
      b.right = true;
      b.aim = 0;
    }

    const dir = b.right ? 1 : b.left ? -1 : p.facing;
    if (p.onGround) {
      const footY = p.y + p.h + 8;
      const aheadX = p.x + (dir > 0 ? p.w + 18 : -18);
      const gapAhead = !this.solidAt(aheadX, footY) && !this.solidAt(aheadX + dir * 36, footY);
      const wallAhead = this.solidAt(p.x + (dir > 0 ? p.w + 6 : -6), p.y + p.h - 12) ||
        this.solidAt(p.x + (dir > 0 ? p.w + 6 : -6), p.y + p.h - 30);
      if (gapAhead || wallAhead) {
        p.jumpBuffer = 0.14;
        b.jump = true;
      }
    }

    const st = p.weapons[0];
    if (st.mag <= 0 && p.reloading < 0) this.playerStartReload();
    if (st.mag === 0 && st.reserve === 0) {
      this.autoReloadEmpty = true;
    }
  };

  Game.prototype.solidAt = function (x, y) {
    const s = this.level.solids;
    for (let i = 0; i < s.length; i++) {
      const r = s[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null;
  };

  Game.prototype.updatePlayer = function (dt) {
    const p = this.player;
    if (!p || p.dead) return;
    p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.muzzle = Math.max(0, p.muzzle - dt);
    p.recoil = Math.max(0, p.recoil - dt * 30);
    p.safeTimer += dt;

    if (p.reloading >= 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        const idx = p.reloading;
        const w = WEAPONS[idx];
        const state = p.weapons[idx];
        const need = w.mag - state.mag;
        if (state.reserve === Infinity) {
          state.mag = w.mag;
        } else {
          const take = Math.min(need, state.reserve);
          state.mag += take;
          state.reserve -= take;
        }
        p.reloading = -1;
        p.reloadTimer = 0;
        audio.tone(520, 0.04, 'square', 0.04, 700);
      }
    }

    if (jumpQueued) {
      p.jumpBuffer = 0.13;
      jumpQueued = false;
    }
    if (p.jumpBuffer > 0) p.jumpBuffer -= dt;
    if (p.onGround) p.coyote = 0.11;
    else p.coyote = Math.max(0, p.coyote - dt);

    const bot = this.autotest ? this.botInput : null;
    let move = 0;
    if (keys.KeyA || keys.ArrowLeft || (bot && bot.left)) move -= 1;
    if (keys.KeyD || keys.ArrowRight || (bot && bot.right)) move += 1;
    move = clamp(move + touch.axisX, -1, 1);
    if (Math.abs(move) > 0.02) {
      p.facing = move > 0 ? 1 : -1;
      p.vx = approach(p.vx, move * 290, (p.onGround ? 2600 : 1700) * dt);
    } else {
      p.vx = approach(p.vx, 0, (p.onGround ? 3000 : 850) * dt);
    }
    p.walk += Math.abs(p.vx) * dt * 0.05;

    const jumping = keys.Space || keys.KeyW || keys.ArrowUp || touch.axisY < -0.3 || jumpHoldAssist > 0 || (bot && bot.jump);
    if (jumpHoldAssist > 0) jumpHoldAssist = Math.max(0, jumpHoldAssist - dt);
    if (p.jumpBuffer > 0 && p.coyote > 0) {
      p.vy = -760;
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      audio.jump();
      this.addParticles(p.x + p.w / 2, p.y + p.h, 5, {
        colors: ['#c9b18b', '#8d7356', '#e3d4b6'],
        speed: 90, life: 0.3, size: 3, gravity: 700
      });
    }
    if (!jumping && p.vy < -250) p.vy += GRAVITY * 1.3 * dt;

    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
    const wasGround = p.onGround;
    this.moveEntity(p, dt, this.level.solids);
    if (p.onGround && !wasGround && p.vy === 0) {
      this.addParticles(p.x + p.w / 2, p.y + p.h, 3, {
        colors: ['#b7a482', '#8c7a5e'], speed: 55, life: 0.24, size: 2, gravity: 500
      });
    }

    if (p.onGround && p.safeTimer > 0.35) {
      p.safeTimer = 0;
      p.lastSafe = { x: p.x, y: p.y };
    }

    const sx = p.x + p.w / 2;
    const sy = p.y + 21;
    let aim = p.aim;
    if (this.autotest) {
      aim = this.botInput.aim;
    } else if (this.touchMode) {
      const auto = this.getAutoAim();
      aim = auto !== null ? auto : (p.facing > 0 ? 0 : Math.PI);
    } else {
      aim = Math.atan2(mouse.worldY - sy, mouse.worldX - sx);
    }
    p.aim = aim;
    if (Math.cos(aim) > 0.05) p.facing = 1;
    else if (Math.cos(aim) < -0.05) p.facing = -1;

    const w = WEAPONS[p.weapon];
    const firing = mouse.down || touch.fire || keys.KeyJ || keys.KeyK || (bot && bot.fire);
    let edge = mouse.pressed;
    mouse.pressed = false;
    if (firing && p.reloading < 0 && p.fireCd <= 0) {
      if (p.weapons[p.weapon].mag > 0) {
        if (w.auto || edge || (bot && bot.fire)) this.shoot();
      } else {
        this.playerStartReload();
        audio.empty();
        p.fireCd = 0.3;
      }
    }

    if (p.y > 660) {
      this.damagePlayer(18, p.x, true);
      p.x = p.lastSafe.x;
      p.y = p.lastSafe.y;
      p.vx = 0;
      p.vy = 0;
      p.invuln = 1.1;
      p.jumpBuffer = 0;
      p.onGround = false;
      if (this.mode === 'playing') {
        this.setToast('掉进虚空！', '损失 18 点生命，已回到安全地面', '#ff9a70', 1.7);
        this.addParticles(p.x + p.w / 2, p.y + p.h, 14, {
          colors: ['#5b3a6e', '#88549f', '#2b1735'], speed: 150, life: 0.7, size: 4, gravity: 300
        });
      }
    }

    if (p.health <= 0 && !p.dead) {
      p.health = 0;
      p.dead = true;
    }
  };

  Game.prototype.getAutoAim = function () {
    const p = this.player;
    if (!p) return null;
    const px = p.x + p.w / 2;
    const py = p.y + 22;
    let enemyTarget = null;
    let enemyDist = 1e9;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x + e.w / 2 - px;
      const dy = e.y + e.h * 0.45 - py;
      const d = dx * dx + dy * dy;
      if (d < enemyDist) { enemyDist = d; enemyTarget = e; }
    }
    let cageTarget = null;
    let cageDist = 1e9;
    for (const c of this.spawners) {
      if (c.dead) continue;
      const dx = c.x + c.w / 2 - px;
      const dy = c.y + c.h / 2 - py;
      const d = dx * dx + dy * dy;
      if (d < cageDist) { cageDist = d; cageTarget = c; }
    }
    // A cage the player is almost touching must win over a distant upper-floor mob.
    let target = null;
    let tx = 0;
    let ty = 0;
    if (cageTarget && cageDist <= 165 * 165) {
      target = cageTarget;
      tx = cageTarget.x + cageTarget.w / 2;
      ty = cageTarget.y + cageTarget.h / 2;
    } else if (enemyTarget && enemyDist <= cageDist) {
      target = enemyTarget;
      tx = enemyTarget.x + enemyTarget.w / 2;
      ty = enemyTarget.y + enemyTarget.h * 0.45;
    } else if (cageTarget) {
      target = cageTarget;
      tx = cageTarget.x + cageTarget.w / 2;
      ty = cageTarget.y + cageTarget.h / 2;
    } else if (enemyTarget) {
      target = enemyTarget;
      tx = enemyTarget.x + enemyTarget.w / 2;
      ty = enemyTarget.y + enemyTarget.h * 0.45;
    }
    if (!target) return null;
    const dx = tx - px;
    const dy = ty - py;
    const travel = Math.hypot(dx, dy) / 1700;
    const drop = 0.5 * 520 * travel * travel;
    return Math.atan2(dy - drop, dx);
  };

  Game.prototype.moveEntity = function (e, dt, solids) {
    e.blocked = false;
    e.x += e.vx * dt;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (!rectsOverlap(e, s)) continue;
      if (e.vx > 0) e.x = s.x - e.w;
      else if (e.vx < 0) e.x = s.x + s.w;
      e.vx = 0;
      e.blocked = true;
    }
    e.y += e.vy * dt;
    e.onGround = false;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (!rectsOverlap(e, s)) continue;
      if (e.vy > 0) {
        e.y = s.y - e.h;
        e.vy = 0;
        e.onGround = true;
      } else if (e.vy < 0) {
        e.y = s.y + s.h;
        e.vy = 0;
      }
    }
  };

  Game.prototype.shoot = function () {
    const p = this.player;
    const w = WEAPONS[p.weapon];
    const state = p.weapons[p.weapon];
    if (state.mag <= 0) {
      this.playerStartReload();
      audio.empty();
      return;
    }
    const sx = p.x + p.w / 2 + Math.cos(p.aim) * 20;
    const sy = p.y + 21 + Math.sin(p.aim) * 20;
    for (let i = 0; i < w.pellets; i++) {
      const angle = p.aim + (Math.random() * 2 - 1) * w.spread;
      const speed = w.speed * (0.94 + Math.random() * 0.12);
      this.bullets.push({
        x: sx, y: sy, px: sx, py: sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        baseDmg: w.dmg, dmg: w.dmg,
        gravity: w.gravity, traveled: 0,
        life: 1.25,
        color: w.tracer, radius: 2.5, dead: false
      });
      this.run.shots++;
      this.levelShots++;
      p.shotsFired++;
    }
    state.mag--;
    p.fireCd = w.rate;
    p.muzzle = 0.055;
    p.recoil = w.recoil;
    p.vx -= Math.cos(p.aim) * w.recoil * 8;
    p.vy -= Math.sin(p.aim) * w.recoil * 1.5;
    this.camera.shake = Math.max(this.camera.shake, w.recoil * 0.9);
    audio.shoot(w.sound);
    this.addParticles(sx, sy, w.pellets > 1 ? 8 : 4, {
      colors: [w.tracer, '#fff3b0', '#ffb84d'], speed: 130, life: 0.18,
      size: 2.5, gravity: 0, angle: p.aim, spread: 0.6
    });
    this.addParticles(p.x + p.w / 2, p.y + 23, 1, {
      colors: ['#f7c85c', '#b98a2c'], speed: 70, life: 0.5,
      size: 2, gravity: 700, angle: p.aim + Math.PI * 0.55, spread: 0.35
    });
    if (state.mag <= 0 && state.reserve > 0) this.playerStartReload();
  };

  Game.prototype.damagePlayer = function (amount, sourceX, ignoreInvuln) {
    const p = this.player;
    if (!p || p.dead || this.mode !== 'playing') return;
    if (!ignoreInvuln && p.invuln > 0) return;
    if (ignoreInvuln) p.invuln = Math.max(p.invuln, 0.75);
    p.health -= amount;
    this.damageFlash = 1;
    this.camera.shake = Math.max(this.camera.shake, 7);
    audio.hurt();
    this.addText(p.x + p.w / 2, p.y - 4, '-' + Math.round(amount), '#ff6f61', 0.8, 17);
    this.addParticles(p.x + p.w / 2, p.y + 22, 9, {
      colors: ['#ff5a4e', '#d9362e', '#ffc0a6'], speed: 140, life: 0.45, size: 3, gravity: 500
    });
    if (typeof sourceX === 'number' && sourceX !== p.x) {
      p.vx += (p.x > sourceX ? 1 : -1) * 100;
      p.vy = Math.min(p.vy, -140);
    }
    if (p.health <= 0) {
      p.health = 0;
      p.dead = true;
    }
  };

  Game.prototype.addText = function (x, y, text, color, life, size) {
    this.texts.push({
      x, y, text, color: color || '#fff',
      life: life || 0.7, max: life || 0.7,
      size: size || 12, vy: -46, vx: (Math.random() * 2 - 1) * 12
    });
  };

  Game.prototype.addParticles = function (x, y, count, opts) {
    const o = opts || {};
    const colors = o.colors || ['#fff'];
    for (let i = 0; i < count; i++) {
      const angle = o.angle !== undefined
        ? o.angle + (Math.random() * 2 - 1) * (o.spread || Math.PI)
        : Math.random() * TAU;
      const speed = (o.speed || 100) * (0.25 + Math.random() * 0.9);
      this.particles.push({
        x: x + rand(-2, 2), y: y + rand(-2, 2),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (o.up || 0),
        life: (o.life || 0.5) * (0.65 + Math.random() * 0.5),
        max: o.life || 0.5,
        size: (o.size || 3) * (0.6 + Math.random() * 0.8),
        color: pick(colors),
        gravity: o.gravity !== undefined ? o.gravity : 400,
        glow: !!o.glow
      });
    }
    if (this.particles.length > 460) this.particles.splice(0, this.particles.length - 460);
  };

  Game.prototype.updateParticles = function (dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.3, dt);
    }
  };

  Game.prototype.updateTexts = function (dt) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      t.y += t.vy * dt;
      t.vy += 50 * dt;
      t.x += t.vx * dt;
    }
  };

  Game.prototype.updateAmbient = function (dt) {
    const a = this.level ? this.level.def.ambient : 'leaf';
    for (const p of this.ambient) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (a === 'ember' || a === 'firefly') {
        if (p.y < -10) { p.y = VIEW_H + 8; p.x = Math.random() * VIEW_W; }
        if (p.x < -10) p.x = VIEW_W + 8;
      } else {
        if (p.x < -10) p.x = VIEW_W + 8;
        if (p.y > VIEW_H + 10) { p.y = -8; p.x = Math.random() * VIEW_W; }
        if (p.y < -10) p.y = VIEW_H + 8;
      }
    }
  };

  // ---------------------------------------------------------------- enemies & combat
  Game.prototype.updateEnemies = function (dt) {
    const player = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        e.deathTimer -= dt;
        if (e.deathTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackCd = Math.max(0, e.attackCd - dt);
      e.jumpCd = Math.max(0, e.jumpCd - dt);
      e.edgeJumpTimer = Math.max(0, (e.edgeJumpTimer || 0) - dt);
      e.anim += dt;
      const dx = player.x + player.w / 2 - (e.x + e.w / 2);
      const dist = Math.abs(dx);
      if (!e.active) {
        if (e.type === 'boss' && player.x > this.level.width - 1100) {
          e.active = true;
          if (e.bossKind === 'enderman') this.setToast('末影人盯上你了', '它会瞬移到你身后，注意枪线', '#c9a5ff', 3);
          else if (e.bossKind === 'wither') this.setToast('凋零降临', '躲开爆炸弹幕，在缝隙间求生', '#ff9b7a', 3.4);
          else this.setToast('苦力怕王苏醒', '小心它扔出的 TNT', '#ffcf6a', 3);
          this.camera.shake = 10;
        } else if (dist < 620) {
          e.active = true;
        } else {
          continue;
        }
      }

      e.invuln = Math.max(0, e.invuln - dt);
      e.dodgeCd = Math.max(0, e.dodgeCd - dt);

      if (e.fly) {
        e.vy = 0;
        e.floatPhase += dt;
        e.y = e.baseY + Math.sin(e.floatPhase * 1.7) * 6;
      } else {
        e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      }

      if (e.type === 'zombie' || e.type === 'husk' || e.type === 'piglin') {
        e.dir = sign(dx) || 1;
        if (e.edgeJumpTimer > 0) {
          e.vx = approach(e.vx, e.dir * 235, 240 * dt);
        } else if (dist > 30) {
          e.vx = approach(e.vx, e.dir * e.speed, 1000 * dt);
        } else {
          e.vx = approach(e.vx, 0, 1400 * dt);
        }
        if (e.onGround) {
          const aheadX = e.x + (e.dir > 0 ? e.w + 10 : -10);
          const footY = e.y + e.h + 8;
          if (!this.solidAt(aheadX, footY)) {
            // Look across the gap. If there is a landing and the player is on
            // the far side, take the jump; otherwise stop at the edge.
            let landing = false;
            for (let d = 16; d <= 180; d += 8) {
              const probeX = e.x + e.dir * (e.w + d);
              if (this.solidAt(probeX, footY)) {
                landing = true;
                break;
              }
            }
            const playerOnFarSide = (player.x + player.w / 2 - (e.x + e.w / 2)) * e.dir > 18;
            if (landing && playerOnFarSide && e.jumpCd <= 0) {
              e.vx = e.dir * 235;
              e.vy = -700;
              e.jumpCd = 1.2;
              e.edgeJumpTimer = 0.9;
            } else {
              e.vx = 0;
            }
          }
          const playerAbove = player.y + player.h < e.y + e.h - 26;
          if (playerAbove && dist < 150 && e.jumpCd <= 0) {
            e.vy = -700;
            e.jumpCd = 1.4;
          }
        }
        this.moveEntity(e, dt, this.level.solids);
        if (e.onGround && e.blocked && e.jumpCd <= 0) {
          e.vy = -640;
          e.jumpCd = 1.2;
        }
        if (rectsOverlap(e, player) && e.attackCd <= 0) {
          this.damagePlayer(e.type === 'piglin' ? 11 : e.type === 'husk' ? 9 : 9, e.x);
          e.attackCd = e.type === 'piglin' ? 1.25 : 1.15;
          e.vx = e.dir * 100;
        }
      } else if (e.type === 'blaze') {
        let moveDir = 0;
        if (dist < 185) moveDir = -sign(dx);
        else if (dist > 370) moveDir = sign(dx);
        e.dir = sign(dx) || 1;
        if (e.aimTimer > 0) {
          e.aimTimer -= dt;
          e.vx = approach(e.vx, 0, 1200 * dt);
          if (e.aimTimer <= 0) {
            this.fireBlaze(e);
            e.shootCd = 1.7 + Math.random() * 0.9;
          }
        } else {
          e.vx = approach(e.vx, moveDir * e.speed, 500 * dt);
          e.x += e.vx * dt;
          e.shootCd -= dt;
          if (e.shootCd <= 0 && dist < 620 && dist > 30) {
            e.aimTimer = 0.62;
            audio.tone(540, 0.08, 'sawtooth', 0.035, 1040);
          }
        }
        e.x = clamp(e.x, 20, this.level.width - 60);
        if (rectsOverlap(e, player) && e.attackCd <= 0) {
          this.damagePlayer(7, e.x);
          e.attackCd = 1.25;
        }
      } else if (e.type === 'ghast') {
        e.dir = sign(dx) || 1;
        const want = dist < 280 ? -1 : dist > 520 ? 1 : 0;
        e.vx = approach(e.vx, want * e.speed, 260 * dt);
        e.x += e.vx * dt;
        e.x = clamp(e.x, 20, this.level.width - 80);
        e.shootCd -= dt;
        if (e.aimTimer > 0) {
          e.aimTimer -= dt;
          if (e.aimTimer <= 0) {
            this.fireGhast(e);
            e.shootCd = 2.6 + Math.random() * 1.2;
          }
        } else if (e.shootCd <= 0 && dist < 760) {
          e.aimTimer = 0.7;
          audio.tone(230, 0.25, 'sine', 0.04, 140);
        }
        if (rectsOverlap(e, player) && e.attackCd <= 0) {
          this.damagePlayer(6, e.x);
          e.attackCd = 1.5;
        }
      } else if (e.type === 'skeleton') {
        let moveDir = 0;
        if (dist < 165) moveDir = -sign(dx);
        else if (dist > 340) moveDir = sign(dx);
        e.dir = sign(dx) || 1;
        if (e.aimTimer > 0) {
          e.aimTimer -= dt;
          e.vx = approach(e.vx, 0, 1500 * dt);
          if (e.aimTimer <= 0) {
            this.fireArrow(e);
            e.shootCd = 1.55 + Math.random() * 0.85;
          }
        } else {
          e.vx = approach(e.vx, moveDir * e.speed, 900 * dt);
          e.shootCd -= dt;
          if (e.shootCd <= 0 && dist < 620 && dist > 30) {
            e.aimTimer = 0.43;
            e.aimAngle = Math.atan2((player.y + 22) - (e.y + 22), (player.x + player.w / 2) - (e.x + e.w / 2));
            audio.tone(760, 0.04, 'triangle', 0.025, 980);
          }
        }
        this.moveEntity(e, dt, this.level.solids);
        if (e.onGround && e.blocked && e.jumpCd <= 0) {
          e.vy = -610;
          e.jumpCd = 1.4;
        }
        if (rectsOverlap(e, player) && e.attackCd <= 0) {
          this.damagePlayer(5, e.x);
          e.attackCd = 1.4;
        }
      } else if (e.type === 'creeper') {
        e.dir = sign(dx) || 1;
        if (e.fuse >= 0) {
          e.vx = approach(e.vx, 0, 1800 * dt);
          e.fuse -= dt;
          e.anim += dt * 4;
          if (e.fuse <= 0) {
            this.creeperExplode(e);
            continue;
          }
        } else {
          if (dist < 58) {
            e.fuse = 0.95;
            e.vx = 0;
            audio.fuse();
            this.addText(e.x + e.w / 2, e.y - 8, '嘶——', '#ffe08a', 0.8, 13);
          } else {
            e.vx = approach(e.vx, e.dir * e.speed, 1100 * dt);
            if (e.onGround && e.blocked && e.jumpCd <= 0) {
              e.vy = -600;
              e.jumpCd = 1.25;
            }
          }
        }
        this.moveEntity(e, dt, this.level.solids);
        if (rectsOverlap(e, player) && e.attackCd <= 0 && e.fuse < 0) {
          this.damagePlayer(6, e.x);
          e.attackCd = 1.25;
        }
      } else if (e.type === 'boss') {
        this.updateBoss(e, dt, player, dist, dx);
      }

      if (e.y > 680) this.killEnemy(e, false);
    }
  };

  Game.prototype.updateBoss = function (e, dt, player, dist, dx) {
    e.dir = sign(dx) || 1;
    if (e.bossKind === 'creeperKing') {
      const enraged = e.hp < e.maxHp * 0.5;
      e.enraged = enraged;
      const speed = enraged ? 66 : e.speed;
      if (dist > 96) e.vx = approach(e.vx, e.dir * speed, 700 * dt);
      else e.vx = approach(e.vx, 0, 900 * dt);
      e.throwCd -= dt;
      if (e.throwCd <= 0 && dist < 720) {
        this.throwTnt(e, enraged);
        e.throwCd = enraged ? 1.55 : 2.35;
      }
      this.moveEntity(e, dt, this.level.solids);
      if (e.onGround && e.blocked && e.jumpCd <= 0) {
        e.vy = -650;
        e.jumpCd = 1.8;
      }
      if (rectsOverlap(e, player) && e.attackCd <= 0) {
        this.damagePlayer(13, e.x);
        e.attackCd = 1.2;
      }
    } else if (e.bossKind === 'enderman') {
      e.throwCd -= dt;
      if (dist > 74) e.vx = approach(e.vx, e.dir * (e.enraged ? 92 : 68), 900 * dt);
      else e.vx = approach(e.vx, 0, 1200 * dt);
      this.moveEntity(e, dt, this.level.solids);
      if (e.onGround && e.blocked && e.jumpCd <= 0) {
        e.vy = -660;
        e.jumpCd = 1.2;
      }
      if (e.dodgeCd <= 0 && e.throwCd <= 0) {
        this.endermanDodge(e);
        e.throwCd = 4.2;
      }
      e.enraged = e.hp < e.maxHp * 0.45;
      if (rectsOverlap(e, player) && e.attackCd <= 0) {
        this.damagePlayer(e.enraged ? 19 : 15, e.x);
        e.attackCd = 1.1;
      }
    } else if (e.bossKind === 'wither') {
      const arenaLeft = this.level.width - 690;
      const arenaRight = this.level.width - 230;
      const targetX = clamp(player.x + (dist > 220 ? e.dir * 130 : 0), arenaLeft, arenaRight - e.w);
      e.x += (targetX - e.x) * Math.min(1, dt * (e.enraged ? 1.5 : 0.9));
      e.y = e.baseY + Math.sin(e.anim * 1.3) * 13;
      e.throwCd -= dt;
      e.enraged = e.hp < e.maxHp * 0.55;
      if (e.throwCd <= 0) {
        this.witherBarrage(e);
        e.throwCd = e.enraged ? 1.75 : 2.5;
      }
    }
  };

  Game.prototype.fireBlaze = function (e) {
    const p = this.player;
    const sx = e.x + e.w / 2;
    const sy = e.y + 20;
    const angle = Math.atan2((p.y + 23) - sy, (p.x + p.w / 2) - sx) + (Math.random() * 2 - 1) * 0.02;
    this.arrows.push({
      kind: 'fire',
      x: sx + Math.cos(angle) * 16,
      y: sy + Math.sin(angle) * 16,
      px: sx, py: sy,
      vx: Math.cos(angle) * 470,
      vy: Math.sin(angle) * 470,
      angle, life: 2.6, damage: 11, dead: false
    });
    this.addParticles(sx, sy, 9, {
      colors: ['#ffd166', '#ff7a2f', '#fff1b0'], speed: 110, life: 0.3, size: 3, gravity: 0
    });
    audio.tone(330, 0.1, 'sawtooth', 0.05, 170);
  };

  Game.prototype.fireGhast = function (e) {
    const p = this.player;
    const sx = e.x + e.w / 2;
    const sy = e.y + e.h / 2;
    const targetX = p.x + p.w / 2;
    const targetY = GROUND_Y - 8;
    const t = 1.35;
    const g = 240;
    this.tnts.push({
      kind: 'ghastBomb', x: sx - 8, y: sy - 8, w: 16, h: 16,
      vx: clamp((targetX - sx) / t, -320, 320),
      vy: (targetY - sy - 0.5 * g * t * t) / t,
      gravity: g, fuse: 3, blink: 0, dead: false,
      radius: 58, damage: 16
    });
    this.addParticles(sx, sy + 12, 12, {
      colors: ['#e8e8e8', '#ff9d55', '#7a3d8e'], speed: 90, life: 0.45, size: 3, gravity: -30
    });
    audio.tone(180, 0.22, 'sine', 0.04, 90);
  };

  Game.prototype.witherBarrage = function (e) {
    const p = this.player;
    const baseX = p.x + p.w / 2;
    const waves = [
      { offsets: [-300, -150, 0, 150, 300], delay: 1.15, radius: 30, damage: 15 },
      { offsets: [-225, -75, 75, 225], delay: 1.55, radius: 26, damage: 14 }
    ];
    for (const wave of waves) {
      for (let k = 0; k < wave.offsets.length; k++) {
        const targetX = clamp(baseX + wave.offsets[k] + rand(-6, 6), 80, this.level.width - 120);
        const sx = e.x + e.w / 2;
        const sy = e.y + 30;
        const targetY = GROUND_Y - 10;
        const t = wave.delay + k * 0.04;
        const g = 260;
        this.tnts.push({
          kind: 'witherSkull', x: sx - 9, y: sy - 9, w: 18, h: 18,
          vx: (targetX - sx) / t,
          vy: (targetY - sy - 0.5 * g * t * t) / t,
          gravity: g, fuse: 3.4, blink: 0, dead: false,
          radius: wave.radius, damage: wave.damage, targetX
        });
        this.addParticles(targetX, GROUND_Y - 8, 3, {
          colors: ['#9d6bff', '#e5c8ff', '#3b174d'], speed: 35, life: 0.55, size: 3, gravity: -20
        });
      }
    }
    e.throwCd = e.enraged ? 1.65 : 2.35;
    audio.tone(120, 0.35, 'sawtooth', 0.08, 60);
    this.camera.shake = Math.max(this.camera.shake, 6);
  };

  Game.prototype.endermanDodge = function (e) {
    if (!e || e.dodgeCd > 0 || !this.player) return;
    const p = this.player;
    // Front is where the player is aiming. Behind is the opposite half.
    const aimX = Math.cos(p.aim);
    const frontDir = Math.abs(aimX) > 0.12 ? (aimX > 0 ? 1 : -1) : (p.facing || 1);
    const playerCenter = p.x + p.w / 2;
    const behindCenter = playerCenter - frontDir * 54;
    const behindX = behindCenter - e.w / 2;
    const otherX = playerCenter + frontDir * 90 - e.w / 2;
    const arenaLeft = this.level.width - 1000;
    const arenaRight = this.level.width - 90;
    let tx = null;
    for (const cx of [behindX, otherX]) {
      const clamped = clamp(cx, arenaLeft, arenaRight - e.w);
      if (this.solidAt(clamped + e.w / 2, GROUND_Y + 10)) { tx = clamped; break; }
    }
    if (tx === null) tx = clamp(behindX, arenaLeft, arenaRight - e.w);
    const oldX = e.x;
    e.x = tx;
    e.y = GROUND_Y - e.h;
    e.vx = 0;
    e.vy = 0;
    e.dir = frontDir;
    e.dodgeCd = 3.4;
    e.invuln = 0.34;
    e.attackCd = 1.15;
    e.throwCd = Math.max(e.throwCd, 0.8);
    if (!e.dodgeToastShown) {
      e.dodgeToastShown = true;
      this.setToast('末影人瞬移了！', '它闪到你瞄准方向的后方，顺手给了一刀', '#c9a5ff', 2.2);
    }
    this.addParticles(oldX + e.w / 2, GROUND_Y - e.h / 2, 22, {
      colors: ['#a970ff', '#e1c4ff', '#35174d', '#0b0610'],
      speed: 190, life: 0.65, size: 4, gravity: 120, glow: true
    });
    this.addParticles(e.x + e.w / 2, GROUND_Y - e.h / 2, 22, {
      colors: ['#a970ff', '#e1c4ff', '#35174d', '#0b0610'],
      speed: 160, life: 0.7, size: 4, gravity: 80, glow: true
    });
    // The ambush itself is a guaranteed slash, not just a body-block.
    const dx = Math.abs((e.x + e.w / 2) - playerCenter);
    const dy = Math.abs((e.y + e.h / 2) - (p.y + p.h / 2));
    if (dx < 96 && dy < 112) {
      this.damagePlayer(12, e.x, true);
      this.addText(p.x + p.w / 2, p.y - 12, '背刺!', '#ff9b7a', 0.9, 15);
      this.addParticles(p.x + p.w / 2, p.y + 20, 14, {
        colors: ['#ff6f61', '#c9a5ff', '#2b1835'], speed: 180, life: 0.5, size: 3, gravity: 200
      });
    }
    audio.tone(880, 0.12, 'square', 0.07, 1320);
    this.addText(e.x + e.w / 2, e.y - 8, '瞬移！', '#d6b3ff', 0.8, 14);
    this.camera.shake = Math.max(this.camera.shake, 5);
  };

  Game.prototype.updateSpawners = function (dt) {
    const p = this.player;
    if (!p) return;
    for (const cage of this.spawners) {
      if (cage.dead) continue;
      cage.hitFlash = Math.max(0, cage.hitFlash - dt);
      const dx = p.x + p.w / 2 - (cage.x + cage.w / 2);
      const dy = p.y + p.h / 2 - (cage.y + cage.h / 2);
      const dist = Math.hypot(dx, dy);
      if (!cage.active && dist < 560) cage.active = true;
      if (!cage.active) continue;
      cage.spawnTimer -= dt;
      if (cage.spawnTimer <= 0) {
        let nearby = 0;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.abs(e.x + e.w / 2 - (cage.x + cage.w / 2)) < 520) nearby++;
        }
        if (nearby < 3) {
          this.spawnFromCage(cage);
          cage.spawned++;
          cage.spawnTimer = 2.8 + Math.random() * 1.2;
        } else {
          cage.spawnTimer = 0.7;
        }
      }
      if (dist < 150 && Math.random() < dt * 8) {
        this.addParticles(cage.x + cage.w / 2, cage.y + cage.h / 2, 1, {
          colors: [this.level.def.accent, '#ffe9b0'], speed: 25, life: 0.7, size: 2, gravity: -20
        });
      }
    }
  };

  Game.prototype.spawnFromCage = function (cage) {
    const type = cage.mobType;
    const d = ENEMY_DEFS[type];
    const groundY = cage.onUpper ? cage.y + cage.h : GROUND_Y;
    let y = cage.onUpper ? cage.y + cage.h - d.h : GROUND_Y - d.h;
    if (d.fly) y = groundY - (type === 'ghast' ? 145 : 92);
    const e = createEnemy(type, cage.x + cage.w / 2 - d.w / 2 + rand(-10, 10), y);
    e.active = true;
    if (type === 'skeleton' && this.level.def.skeletonHelmet) e.helmet = true;
    if (e.fly) e.baseY = y;
    this.enemies.push(e);
    this.addParticles(cage.x + cage.w / 2, cage.y + cage.h / 2, 16, {
      colors: [this.level.def.accent, '#ffffff', '#3d3d3d'],
      speed: 130, life: 0.5, size: 3, gravity: 350
    });
    audio.tone(180, 0.08, 'sawtooth', 0.05, 90);
  };

  Game.prototype.damageSpawner = function (cage, dmg, sourceX) {
    if (!cage || cage.dead) return;
    cage.hp -= dmg;
    cage.hitFlash = 0.12;
    this.addParticles(cage.x + cage.w / 2, cage.y + cage.h * 0.4, 6, {
      colors: ['#8d98a3', '#d9e0e7', '#ffd166'],
      speed: 120, life: 0.35, size: 3, gravity: 600
    });
    audio.hit();
    if (cage.hp <= 0) this.breakSpawner(cage);
  };

  Game.prototype.breakSpawner = function (cage) {
    if (cage.dead) return;
    cage.dead = true;
    const orb1 = makeXpOrb(24, cage.x + cage.w / 2 - 10, cage.y + 8);
    const orb2 = makeXpOrb(24, cage.x + cage.w / 2 + 10, cage.y + 8);
    this.pickups.push(orb1, orb2);
    this.addText(cage.x + cage.w / 2, cage.y - 10, '+48 经验', '#b7f08a', 1.1, 13);
    audio.explosion();
    this.camera.shake = Math.max(this.camera.shake, 6);
    this.addParticles(cage.x + cage.w / 2, cage.y + cage.h / 2, 28, {
      colors: ['#3c4652', '#77818b', '#ffcf6a', '#ffffff'],
      speed: 200, life: 0.7, size: 4, gravity: 650
    });
    if (this.remainingSpawners() === 0) {
      this.setToast('刷怪笼已清空', '继续清剿残余怪物，传送门即将解封', '#9cf278', 2.6);
      audio.portal();
    }
    const roll = Math.random();
    if (roll < 0.6) this.dropPickup('ammo', cage.x + cage.w / 2, cage.y);
    if (roll > 0.87) this.dropPickup('health', cage.x + cage.w / 2, cage.y);
  };

  Game.prototype.fireArrow = function (e) {
    const p = this.player;
    const sx = e.x + e.w / 2;
    const sy = e.y + 20;
    const angle = Math.atan2((p.y + 23) - sy, (p.x + p.w / 2) - sx) + (Math.random() * 2 - 1) * 0.035;
    const speed = 560;
    this.arrows.push({
      x: sx + Math.cos(angle) * 14, y: sy + Math.sin(angle) * 14,
      px: sx, py: sy,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      angle, life: 2.2, dead: false
    });
    audio.tone(340, 0.09, 'sawtooth', 0.045, 160);
  };

  Game.prototype.throwTnt = function (boss, enraged) {
    const p = this.player;
    const dx = p.x + p.w / 2 - (boss.x + boss.w / 2);
    const vx = clamp(dx / 1.25, -400, 400);
    this.tnts.push({
      x: boss.x + boss.w / 2 - 8, y: boss.y + 6, w: 16, h: 16,
      vx, vy: -560, fuse: 1.45, maxFuse: 1.45, dead: false, blink: 0
    });
    audio.fuse();
    this.addText(boss.x + boss.w / 2, boss.y - 10, 'TNT!', '#ff8c57', 0.8, 14);
  };

  Game.prototype.creeperExplode = function (e) {
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;
    this.explodeAt(cx, cy, 104, 26, 8, '#7be05a');
    this.killEnemy(e, false);
  };

  Game.prototype.explodeAt = function (x, y, radius, playerDamage, enemyDamage, color) {
    const p = this.player;
    this.camera.shake = Math.max(this.camera.shake, 13);
    audio.explosion();
    this.addParticles(x, y, 34, {
      colors: [color || '#ff9d55', '#ffd166', '#ff6a3d', '#4a4a4a', '#f4e6c4'],
      speed: 260, life: 0.75, size: 5, gravity: 340, glow: true
    });
    this.addParticles(x, y, 12, {
      colors: ['#4b4b4b', '#2f2f2f', '#6e6e6e'], speed: 130, life: 1.2, size: 7, gravity: -30
    });
    if (p && !p.dead) {
      const dx = p.x + p.w / 2 - x;
      const dy = p.y + p.h / 2 - y;
      if (Math.sqrt(dx * dx + dy * dy) < radius + 18) this.damagePlayer(playerDamage, x);
    }
    if (enemyDamage > 0) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.x + e.w / 2 - x;
        const dy = e.y + e.h / 2 - y;
        if (Math.sqrt(dx * dx + dy * dy) < radius + 10) this.damageEnemy(e, enemyDamage, false, x);
      }
    }
    this.addText(x, y - 16, 'BOOM', '#ffd166', 0.8, 20);
  };

  Game.prototype.killEnemy = function (e, credited) {
    if (!e || e.dead) return;
    e.dead = true;
    e.deathTimer = 0.8;
    e.fuse = -1;
    e.hp = 0;
    this.levelKills++;
    this.run.kills++;
    if (credited) {
      audio.kill();
      const orbCount = e.type === 'boss' ? 3 : 1;
      for (let i = 0; i < orbCount; i++) {
        const orb = makeXpOrb(e.type === 'boss' ? Math.round(e.xp / orbCount) : e.xp,
          e.x + e.w / 2 + rand(-8, 8), e.y + e.h / 2 + rand(-8, 8));
        this.pickups.push(orb);
      }
      this.addText(e.x + e.w / 2, e.y - 8, '+' + e.xp + ' 经验', '#b7f08a', 0.9, 12);
    }
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;
    if (e.type === 'boss') {
      const bossColors = e.bossKind === 'enderman'
        ? ['#b58cff', '#e1c4ff', '#2b1835', '#6d3ca8']
        : e.bossKind === 'wither'
          ? ['#d49bff', '#e6e1da', '#3a203f', '#ff7a3d']
          : ['#7be05a', '#ffd166', '#ff6a3d', '#3b3b3b'];
      this.addParticles(cx, cy, 55, {
        colors: bossColors, speed: 320, life: 1.1, size: 6, gravity: 300, glow: true
      });
      this.camera.shake = 22;
      audio.explosion();
      this.setToast((e.name || '关底首领') + '倒下了', '怨念散尽，传送门正在苏醒', '#8ff078', 3.2);
      this.pickups.push(makePickup('health', cx - 26, cy));
      this.pickups.push(makePickup('ammo', cx + 8, cy));
      this.pickups.push(makePickup('ammo', cx + 38, cy));
    } else {
      const palette = {
        skeleton: ['#e8e8dd', '#bfc4b8', '#8f958a'],
        husk: ['#c9a878', '#a47f52', '#e2c795'],
        piglin: ['#d9878d', '#a6535c', '#ffc1a1'],
        blaze: ['#ffd166', '#ff8c35', '#ffe9a8'],
        ghast: ['#e9e9e9', '#bfb5c9', '#ff9d55']
      };
      const colors = palette[e.type] || ['#72b46c', '#3d6e3b', '#a4d78d'];
      this.addParticles(cx, cy, 16, { colors, speed: 160, life: 0.55, size: 4, gravity: 600 });
      const roll = Math.random();
      if (roll < 0.07) this.dropPickup('health', cx, cy);
      else if (roll < 0.47) this.dropPickup('ammo', cx, cy);
    }
  };

  Game.prototype.dropPickup = function (type, x, y) {
    const pk = makePickup(type, x - 11, y - 12);
    pk.vx = rand(-90, 90);
    pk.vy = rand(-230, -140);
    this.pickups.push(pk);
  };

  Game.prototype.damageEnemy = function (e, dmg, crit, sourceX) {
    if (!e || e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 0.12;
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h * 0.35;
    if (typeof sourceX === 'number') e.vx += (e.x + e.w / 2 > sourceX ? 1 : -1) * 30;
    const hitPalette = {
      skeleton: ['#f1f1e8', '#c9cec0', '#ffd166'],
      husk: ['#d8b17a', '#a47c4e', '#f3ddb3'],
      piglin: ['#e19aa0', '#9f4f59', '#ffd0b6'],
      blaze: ['#ffe08a', '#ff8c35', '#fff4c4'],
      ghast: ['#f4f4f4', '#c7bdd2', '#ffb06a']
    };
    this.addParticles(cx, cy, crit ? 9 : 5, {
      colors: hitPalette[e.type] || ['#7ee062', '#4d9c3b', '#d8f5a0'],
      speed: crit ? 180 : 110, life: 0.4, size: crit ? 4 : 3, gravity: 500
    });
    this.addText(cx + rand(-5, 5), e.y - 5, String(Math.round(dmg)), crit ? '#ffd166' : '#f1f8df', 0.6, crit ? 16 : 12);
    if (crit) audio.crit(); else audio.hit();
    if (e.hp <= 0) this.killEnemy(e, true);
  };

  Game.prototype.updateBullets = function (dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (b.dead) { this.bullets.splice(i, 1); continue; }
      b.life -= dt;
      if (b.life <= 0) { this.bullets.splice(i, 1); continue; }
      b.vy += (b.gravity || 0) * dt;
      b.px = b.x;
      b.py = b.y;
      const dist = Math.hypot(b.vx, b.vy) * dt;
      b.traveled += dist;
      const falloff = clamp(1 - (b.traveled - 120) / (1250 - 120) * 0.5, 0.5, 1);
      b.dmg = b.baseDmg * falloff;
      const steps = Math.max(1, Math.ceil(dist / 7));
      let hit = false;
      for (let s = 0; s < steps; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;
        if (this.solidAt(b.x, b.y)) {
          this.addParticles(b.x, b.y, 4, {
            colors: ['#ffd166', '#fff3c4', '#9b8a63'], speed: 100, life: 0.25,
            size: 2, gravity: 600, angle: Math.atan2(-b.vy, -b.vx), spread: 0.8
          });
          hit = true;
          break;
        }
        for (let c = 0; c < this.spawners.length; c++) {
          const cage = this.spawners[c];
          if (cage.dead) continue;
          if (b.x > cage.x && b.x < cage.x + cage.w && b.y > cage.y && b.y < cage.y + cage.h) {
            const pdx = (this.player.x + this.player.w / 2) - (cage.x + cage.w / 2);
            const pdy = (this.player.y + this.player.h / 2) - (cage.y + cage.h / 2);
            if (Math.hypot(pdx, pdy) <= 138) {
              this.damageSpawner(cage, b.dmg, b.x);
            } else {
              this.spawnerTooFarCd = Math.max(0, this.spawnerTooFarCd || 0);
              if (this.spawnerTooFarCd <= 0) {
                this.spawnerTooFarCd = 1.2;
                this.addText(cage.x + cage.w / 2, cage.y - 10, '再靠近一点', '#ffcf8a', 0.9, 12);
              }
              this.addParticles(b.x, b.y, 3, {
                colors: ['#ffd166', '#9b8a63'], speed: 80, life: 0.2, size: 2, gravity: 500
              });
            }
            hit = true;
            break;
          }
        }
        if (hit) break;
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j];
          if (e.dead) continue;
          if (e.bossKind === 'enderman' && !e.active) continue;
          if (e.bossKind === 'enderman' && e.dodgeCd <= 0 && e.invuln <= 0) {
            const ex = e.x + e.w / 2;
            const ey = e.y + e.h * 0.45;
            const ddx = ex - b.x;
            const ddy = ey - b.y;
            if (ddx * ddx + ddy * ddy < 380 * 380 && b.vx * ddx + b.vy * ddy > 0) {
              this.endermanDodge(e);
              continue;
            }
          }
          if (e.invuln > 0) continue;
          if (b.x > e.x - 2 && b.x < e.x + e.w + 2 && b.y > e.y - 2 && b.y < e.y + e.h + 2) {
            const crit = b.y < e.y + e.headH;
            this.run.hits++;
            this.levelHits++;
            this.player.shotsHit++;
            this.damageEnemy(e, b.dmg * (crit ? 1.8 : 1), crit, b.x);
            if (crit) this.addText(e.x + e.w / 2, e.y - 12, '爆头!', '#ffd166', 0.8, 12);
            hit = true;
            break;
          }
        }
        if (hit) break;
        if (b.x < -50 || b.x > this.level.width + 50 || b.y < -50 || b.y > VIEW_H + 60) {
          hit = true;
          break;
        }
      }
      if (hit) {
        b.dead = true;
        this.bullets.splice(i, 1);
      }
    }
  };

  Game.prototype.updateArrows = function (dt) {
    const p = this.player;
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      if (a.dead) { this.arrows.splice(i, 1); continue; }
      a.life -= dt;
      a.px = a.x;
      a.py = a.y;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      if (a.life <= 0 || a.x < -20 || a.x > this.level.width + 20) { this.arrows.splice(i, 1); continue; }
      if (this.solidAt(a.x, a.y)) {
        this.addParticles(a.x, a.y, a.kind === 'fire' ? 9 : 4, {
          colors: a.kind === 'fire' ? ['#ffd166', '#ff7a2f', '#7a2c12'] : ['#d8c49d', '#8f7a55'],
          speed: a.kind === 'fire' ? 130 : 80, life: 0.35, size: a.kind === 'fire' ? 3 : 2, gravity: 400
        });
        this.arrows.splice(i, 1);
        continue;
      }
      if (p && !p.dead && a.x > p.x && a.x < p.x + p.w && a.y > p.y && a.y < p.y + p.h) {
        this.damagePlayer(a.damage || 8, a.x);
        this.arrows.splice(i, 1);
      }
    }
  };

  Game.prototype.updateTnts = function (dt) {
    for (let i = this.tnts.length - 1; i >= 0; i--) {
      const t = this.tnts[i];
      t.fuse -= dt;
      t.blink += dt * 12;
      if (t.kind === 'witherSkull' || t.kind === 'ghastBomb') {
        t.vy += (t.gravity || 240) * dt;
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        const hitSolid = this.solidAt(t.x + t.w / 2, t.y + t.h / 2);
        if (hitSolid || t.fuse <= 0 || t.y > 720) {
          const color = t.kind === 'witherSkull' ? '#a468ff' : '#ff9a55';
          this.explodeAt(t.x + t.w / 2, t.y + t.h / 2, t.radius || 60, t.damage || 16, 3, color);
          this.tnts.splice(i, 1);
        }
        continue;
      }
      t.vy = Math.min(1000, t.vy + GRAVITY * 0.8 * dt);
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      const hitSolid = this.solidAt(t.x + t.w / 2, t.y + t.h - 2);
      if (hitSolid) {
        t.y = hitSolid.y - t.h;
        if (Math.abs(t.vy) > 260) {
          t.vy *= -0.35;
          t.vx *= 0.55;
        } else {
          t.vy = 0;
          t.vx = approach(t.vx, 0, 240 * dt);
        }
      }
      if (t.fuse <= 0) {
        this.explodeAt(t.x + t.w / 2, t.y + t.h / 2, 92, 20, 7, '#ff8c4a');
        this.tnts.splice(i, 1);
      } else if (t.y > 700) {
        this.tnts.splice(i, 1);
      }
    }
  };

  Game.prototype.updatePickups = function (dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (pk.collected) { this.pickups.splice(i, 1); continue; }
      pk.life += dt;
      pk.bob += dt * 3.2;
      if (pk.type === 'xp') {
        pk.x += pk.vx * dt;
        pk.y += pk.vy * dt;
        pk.vx *= Math.pow(0.08, dt);
        pk.vy = approach(pk.vy, 0, 70 * dt);
        if (p && !p.dead) {
          const dx = p.x + p.w / 2 - (pk.x + pk.w / 2);
          const dy = p.y + p.h * 0.45 - (pk.y + pk.h / 2);
          const dist = Math.hypot(dx, dy);
          if (dist < 210) {
            const pull = 300 + (210 - dist) * 2.6;
            pk.x += (dx / Math.max(1, dist)) * pull * dt;
            pk.y += (dy / Math.max(1, dist)) * pull * dt;
          }
          if (rectsOverlap(pk, p)) this.collectPickup(pk);
        }
        continue;
      }
      if (!pk.onGround) {
        pk.vy = Math.min(700, pk.vy + GRAVITY * 0.55 * dt);
        this.moveEntity(pk, dt, this.level.solids);
        if (pk.onGround) { pk.vx = 0; pk.vy = 0; }
      }
      if (p && !p.dead && rectsOverlap(pk, p)) this.collectPickup(pk);
    }
  };

  Game.prototype.collectPickup = function (pk) {
    const p = this.player;
    if (!p || pk.collected) return;
    pk.collected = true;
    audio.pickup();
    const cx = pk.x + pk.w / 2;
    const cy = pk.y + pk.h / 2;
    if (pk.type === 'xp') {
      this.run.xp += pk.value;
      this.levelXp += pk.value;
      this.addText(cx, cy - 10, '+' + pk.value + ' XP', '#b7f08a', 0.8, 12);
      this.addParticles(cx, cy, 7, {
        colors: ['#c8f58f', '#8ff078', '#fff3b0'], speed: 90, life: 0.4, size: 2.5, gravity: 0, glow: true
      });
      audio.tone(760, 0.04, 'triangle', 0.035, 1080);
    } else if (pk.type === 'health') {
      const before = p.health;
      p.health = Math.min(p.maxHealth, p.health + 26);
      this.addText(cx, cy - 10, '+' + Math.round(p.health - before) + ' HP', '#8ff078', 0.9, 13);
      this.addParticles(cx, cy, 12, { colors: ['#ff6f61', '#ffd166', '#b7f08a'], speed: 110, life: 0.5, size: 3, gravity: 300 });
    } else {
      p.weapons[0].reserve += 45;
      this.addText(cx, cy - 10, '+弹药', '#ffd166', 0.9, 13);
      this.addParticles(cx, cy, 10, { colors: ['#ffd166', '#f4a62a', '#fff3c4'], speed: 110, life: 0.5, size: 3, gravity: 300 });
    }
  };

  Game.prototype.activatePortal = function () {
    this.portalActive = true;
    this.level.portal.active = true;
    this.setToast('传送门已激活！', '怪物与刷怪笼全部清空，冲向终点', '#8ff078', 3.2);
    audio.portal();
    this.camera.shake = 6;
    const portal = this.level.portal;
    this.addParticles(portal.x + portal.w / 2, portal.y + portal.h / 2, 30, {
      colors: ['#c777ff', '#8b4bd8', '#f2d6ff', '#7be05a'], speed: 130, life: 1.1, size: 3, gravity: -40, glow: true
    });
  };

  Game.prototype.updatePortal = function (dt) {
    const portal = this.level.portal;
    portal.pulse += dt;
    if (!this.portalActive) {
      this.portalHintCd = Math.max(0, this.portalHintCd - dt);
      if (this.player && this.portalHintCd <= 0) {
        const dx = Math.abs(this.player.x - portal.x);
        if (dx < 150) {
          this.portalHintCd = 3.5;
          this.setToast('传送门被封印', '剩 ' + this.remainingEnemies() + ' 只怪物 / ' + this.remainingSpawners() + ' 个刷怪笼', '#ff9b7a', 2.2);
        }
      }
      return;
    }
    if (Math.random() < dt * 14) {
      this.addParticles(portal.x + 18 + Math.random() * 32, portal.y + 70 + Math.random() * 30, 1, {
        colors: ['#c777ff', '#8b4bd8', '#f2d6ff'], speed: 35, life: 0.9, size: 2, gravity: -60, glow: true
      });
    }
    if (this.player && !this.player.dead) {
      const inner = { x: portal.x + 13, y: portal.y + 13, w: portal.w - 26, h: portal.h - 22 };
      if (rectsOverlap(this.player, inner)) this.completeLevel();
    }
  };

  Game.prototype.setToast = function (text, sub, color, duration) {
    this.toast = {
      text, sub: sub || '', color: color || '#dff3cc',
      timer: duration || 2.4, max: duration || 2.4
    };
  };

  // ---------------------------------------------------------------- rendering
  Game.prototype.render = function () {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    this.drawBackground();
    const menu = this.mode === 'menu';
    const shakeX = menu ? 0 : this.camera.shakeX;
    const shakeY = menu ? 0 : this.camera.shakeY;
    ctx.save();
    ctx.translate(-Math.round(this.camera.x + shakeX), Math.round(shakeY));
    this.drawWorld();
    if (!menu) {
      this.drawSpawners();
      this.drawPickups();
      this.drawPortal();
      this.drawEnemies();
      this.drawPlayer();
      this.drawBullets();
      this.drawArrows();
      this.drawTnts();
    } else {
      this.drawSpawners();
      this.drawPickups();
      this.drawPortal();
      this.drawEnemies();
      this.drawPlayer();
    }
    this.drawParticles();
    this.drawTexts();
    ctx.restore();

    this.drawAmbient();
    if (!menu) {
      this.drawVignette();
      this.drawHUD();
      this.drawCrosshair();
      if (this.introTimer > 0) this.drawIntro();
      if (this.hintTimer > 0) this.drawHint();
      if (this.toast) this.drawToast();
      this.drawDamageFlash();
    } else {
      this.drawMenuVignette();
    }
  };

  Game.prototype.drawBackground = function () {
    const def = this.level.def;
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, def.skyTop);
    sky.addColorStop(1, def.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (this.levelIndex === 2) {
      const glow = ctx.createRadialGradient(770, 205, 10, 770, 205, 260);
      glow.addColorStop(0, 'rgba(255, 104, 48, .38)');
      glow.addColorStop(0.5, 'rgba(124, 27, 20, .15)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(480, 0, 480, 460);
      ctx.fillStyle = '#ff7a35';
      ctx.fillRect(748, 172, 48, 48);
      ctx.fillStyle = '#ffb15c';
      ctx.fillRect(760, 184, 24, 24);
      ctx.fillStyle = 'rgba(40, 8, 6, .55)';
      for (let i = 0; i < 7; i++) {
        const x = 520 + i * 58;
        const y = 50 + hash(i + 7) * 110;
        ctx.fillRect(x, y, 34 + hash(i + 2) * 40, 8);
      }
    } else if (this.levelIndex === 0) {
      // Promenade-at-night: a blocky moon and a field of twinkling stars.
      for (let i = 0; i < 56; i++) {
        const sx = (hash(i * 7 + 3) * VIEW_W) | 0;
        const sy = (hash(i * 13 + 9) * 270) | 0;
        const tw = 0.35 + Math.sin(this.time * 1.5 + i) * 0.22;
        ctx.fillStyle = 'rgba(200, 225, 255, ' + tw + ')';
        const size = i % 9 === 0 ? 2 : 1;
        ctx.fillRect(sx, sy, size, size);
      }
      const moonX = 782;
      const moonY = 74;
      const moonGlow = ctx.createRadialGradient(moonX + 28, moonY + 28, 6, moonX + 28, moonY + 28, 150);
      moonGlow.addColorStop(0, 'rgba(190, 220, 255, .32)');
      moonGlow.addColorStop(1, 'rgba(190, 220, 255, 0)');
      ctx.fillStyle = moonGlow;
      ctx.fillRect(moonX - 120, moonY - 120, 300, 300);
      ctx.fillStyle = 'rgba(230, 241, 255, .94)';
      ctx.fillRect(moonX, moonY, 58, 58);
      ctx.fillStyle = 'rgba(188, 207, 228, .75)';
      ctx.fillRect(moonX + 12, moonY + 10, 12, 10);
      ctx.fillRect(moonX + 34, moonY + 28, 9, 9);
      ctx.fillRect(moonX + 8, moonY + 38, 7, 6);
      ctx.fillStyle = 'rgba(10, 18, 32, .28)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    } else {
      const sunX = 790;
      const sunY = 96;
      const glow = ctx.createRadialGradient(sunX + 27, sunY + 27, 8, sunX + 27, sunY + 27, 150);
      glow.addColorStop(0, 'rgba(255, 249, 180, .38)');
      glow.addColorStop(1, 'rgba(255, 249, 180, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - 120, sunY - 120, 300, 300);
      ctx.fillStyle = 'rgba(255, 248, 185, .9)';
      ctx.fillRect(sunX, sunY, 54, 54);
      ctx.fillStyle = 'rgba(255, 255, 228, .65)';
      ctx.fillRect(sunX + 10, sunY + 10, 18, 18);
    }

    const cloudColor = this.levelIndex === 2 ? '62, 30, 25' : this.levelIndex === 0 ? '72, 95, 128' : '255, 255, 250';
    for (const cl of this.level.clouds) {
      let x = cl.x - this.camera.x * (0.08 + cl.layer * 0.1);
      const span = VIEW_W + 360;
      x = ((x % span) + span) % span - 180;
      const y = cl.y;
      ctx.fillStyle = 'rgba(' + cloudColor + ',' + cl.alpha + ')';
      ctx.fillRect(x, y, cl.w, cl.h);
      ctx.fillRect(x + cl.w * 0.18, y - cl.h * 0.62, cl.w * 0.56, cl.h * 0.7);
      ctx.fillRect(x + cl.w * 0.7, y + cl.h * 0.16, cl.w * 0.36, cl.h * 0.8);
    }

    const layers = [
      { p: 0.2, color: def.far, base: GROUND_Y - 24, h: 128, step: 190 },
      { p: 0.36, color: def.mid, base: GROUND_Y - 2, h: 102, step: 142 }
    ];
    for (let li = 0; li < layers.length; li++) {
      const L = layers[li];
      ctx.fillStyle = L.color;
      for (let i = -3; i < 13; i++) {
        const sx = i * L.step - ((this.camera.x * L.p) % L.step);
        const hh = L.h * (0.55 + hash(i + li * 77) * 0.65);
        ctx.fillRect(sx, L.base - hh, L.step + 2, hh + 70);
        ctx.fillRect(sx + L.step * 0.18, L.base - hh - 22, L.step * 0.42, 24);
        ctx.fillRect(sx + L.step * 0.28, L.base - hh - 40, L.step * 0.22, 20);
      }
    }

    if (this.levelIndex === 2) {
      ctx.fillStyle = 'rgba(35, 7, 6, .78)';
      for (let i = 0; i < 10; i++) {
        const x = i * 120 - ((this.camera.x * 0.45) % 120);
        const h = 90 + hash(i + 10) * 170;
        ctx.fillRect(x, GROUND_Y - h, 34 + hash(i) * 36, h);
        ctx.fillRect(x + 4, GROUND_Y - h - 24, 14, 26);
      }
      ctx.fillStyle = 'rgba(255, 88, 36, .16)';
      ctx.fillRect(0, GROUND_Y - 28, VIEW_W, 28);
    } else if (this.levelIndex === 0) {
      ctx.fillStyle = 'rgba(90, 130, 180, .08)';
      ctx.fillRect(0, GROUND_Y - 90, VIEW_W, 90);
      ctx.fillStyle = 'rgba(10, 18, 30, .28)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, .12)';
      ctx.fillRect(0, GROUND_Y - 64, VIEW_W, 64);
    }
  };

  Game.prototype.drawWorld = function () {
    const cam = this.camera.x;
    const left = cam - 80;
    const right = cam + VIEW_W + 80;
    const solids = this.level.solids;

    for (const d of this.level.decor) {
      if (d.x < left || d.x > right) continue;
      if (d.type === 'tree') this.drawTree(d);
      else if (d.type === 'cactus') this.drawCactus(d);
      else if (d.type === 'nether') this.drawNetherGrowth(d);
      else this.drawRock(d);
    }

    for (const s of solids) {
      if (s.x + s.w < left || s.x > right) continue;
      if (s.type === 'ground') this.drawGroundBlock(s);
      else if (s.type === 'upper') this.drawUpperBlock(s);
      else this.drawPlatformBlock(s);
    }

    if (this.levelIndex === 2) {
      for (let i = 0; i < this.level.segments.length - 1; i++) {
        const a = this.level.segments[i];
        const b = this.level.segments[i + 1];
        const gx = a.x + a.w;
        const gw = b.x - gx;
        if (gw > 10) {
          ctx.fillStyle = 'rgba(255, 92, 35, .20)';
          ctx.fillRect(gx, GROUND_Y + 42, gw, 34);
          ctx.fillStyle = 'rgba(255, 170, 60, .20)';
          ctx.fillRect(gx + 4, GROUND_Y + 52, Math.max(2, gw - 8), 5);
        }
      }
    }
  };

  Game.prototype.drawGroundBlock = function (s) {
    const def = this.level.def;
    const bottom = Math.min(VIEW_H + 10, s.y + s.h);
    ctx.fillStyle = this.level.dirtPattern;
    ctx.fillRect(s.x, s.y + 9, s.w, bottom - s.y - 9);
    ctx.fillStyle = def.grass;
    ctx.fillRect(s.x, s.y, s.w, 10);
    ctx.fillStyle = def.grassDark;
    ctx.fillRect(s.x, s.y + 10, s.w, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, .12)';
    ctx.fillRect(s.x, s.y, s.w, 2);
    ctx.fillStyle = def.grass;
    const step = 15;
    const start = Math.floor(s.x / step) * step;
    for (let x = start; x < s.x + s.w; x += step) {
      if (hash(x + 11) > 0.55) {
        const bh = 2 + ((hash(x + 3) * 3) | 0);
        ctx.fillRect(x + 3, s.y - bh, 2, bh);
      }
    }
  };

  Game.prototype.drawPlatformBlock = function (s) {
    const def = this.level.def;
    ctx.fillStyle = this.level.stonePattern;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = def.stoneLight;
    ctx.fillRect(s.x, s.y, s.w, 3);
    ctx.fillStyle = def.stoneDark;
    ctx.fillRect(s.x, s.y + s.h - 4, s.w, 4);
    ctx.fillStyle = 'rgba(0, 0, 0, .22)';
    for (let x = s.x + 16; x < s.x + s.w; x += 32) ctx.fillRect(x, s.y + 7, 2, s.h - 11);
    ctx.fillStyle = 'rgba(255, 255, 255, .09)';
    ctx.fillRect(s.x + 2, s.y + 4, s.w - 4, 2);
  };

  Game.prototype.drawUpperBlock = function (s) {
    const def = this.level.def;
    // Supports and braces make the high route read like a built walkway.
    ctx.fillStyle = def.woodDark;
    for (const px of [s.x + 12, s.x + s.w - 18]) {
      ctx.fillRect(px, s.y + 18, 6, Math.max(20, GROUND_Y - s.y - 18));
      ctx.fillStyle = 'rgba(255, 255, 255, .06)';
      ctx.fillRect(px + 1, s.y + 20, 2, Math.max(16, GROUND_Y - s.y - 22));
      ctx.fillStyle = def.woodDark;
    }
    ctx.strokeStyle = def.woodDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s.x + 18, s.y + 22);
    ctx.lineTo(s.x + 48, GROUND_Y - 6);
    ctx.moveTo(s.x + s.w - 24, s.y + 22);
    ctx.lineTo(s.x + s.w - 54, GROUND_Y - 6);
    ctx.stroke();
    ctx.fillStyle = this.level.woodPattern;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = def.woodLight;
    ctx.fillRect(s.x, s.y, s.w, 3);
    ctx.fillStyle = def.woodDark;
    ctx.fillRect(s.x, s.y + s.h - 4, s.w, 4);
    ctx.fillStyle = 'rgba(0, 0, 0, .2)';
    for (let x = s.x + 24; x < s.x + s.w; x += 32) ctx.fillRect(x, s.y + 5, 2, s.h - 8);
    ctx.fillStyle = 'rgba(255, 240, 200, .15)';
    ctx.fillRect(s.x + 2, s.y + 2, s.w - 4, 1);
    // Hanging lanterns / chains.
    for (const lx of [s.x + 16, s.x + s.w - 16]) {
      ctx.fillStyle = '#2c2117';
      ctx.fillRect(lx - 1, s.y - 14, 2, 14);
      const glow = ctx.createRadialGradient(lx, s.y - 12, 2, lx, s.y - 12, 30);
      glow.addColorStop(0, 'rgba(255, 210, 110, .42)');
      glow.addColorStop(1, 'rgba(255, 210, 110, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 30, s.y - 42, 60, 60);
      ctx.fillStyle = '#5b442a';
      ctx.fillRect(lx - 4, s.y - 16, 8, 9);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(lx - 2, s.y - 14, 4, 5);
      ctx.fillStyle = 'rgba(255, 245, 180, .9)';
      ctx.fillRect(lx - 1, s.y - 13, 2, 2);
    }
  };

  Game.prototype.drawTree = function (d) {
    const def = this.level.def;
    const sc = d.size;
    const x = d.x;
    const y = d.y;
    ctx.fillStyle = 'rgba(0, 0, 0, .18)';
    ctx.fillRect(x - 20 * sc, y - 4, 46 * sc, 7);
    ctx.fillStyle = '#6b4728';
    ctx.fillRect(x - 5 * sc, y - 66 * sc, 10 * sc, 66 * sc);
    ctx.fillStyle = '#845c34';
    ctx.fillRect(x - 2 * sc, y - 64 * sc, 4 * sc, 62 * sc);
    const leafBase = y - 64 * sc;
    ctx.fillStyle = def.near;
    ctx.fillRect(x - 26 * sc, leafBase - 8 * sc, 52 * sc, 30 * sc);
    ctx.fillRect(x - 18 * sc, leafBase - 22 * sc, 38 * sc, 26 * sc);
    ctx.fillStyle = def.far;
    ctx.fillRect(x - 23 * sc, leafBase - 14 * sc, 22 * sc, 18 * sc);
    ctx.fillRect(x + 4 * sc, leafBase - 24 * sc, 16 * sc, 20 * sc);
    ctx.fillStyle = def.mid;
    ctx.fillRect(x - 10 * sc, leafBase - 30 * sc, 22 * sc, 14 * sc);
    ctx.fillStyle = 'rgba(255, 255, 255, .10)';
    ctx.fillRect(x - 20 * sc, leafBase - 12 * sc, 9 * sc, 6 * sc);
  };

  Game.prototype.drawCactus = function (d) {
    const sc = d.size;
    const x = d.x;
    const y = d.y;
    ctx.fillStyle = 'rgba(0, 0, 0, .18)';
    ctx.fillRect(x - 18 * sc, y - 3, 38 * sc, 6);
    ctx.fillStyle = '#3f7d3a';
    ctx.fillRect(x - 8 * sc, y - 72 * sc, 16 * sc, 72 * sc);
    ctx.fillRect(x - 24 * sc, y - 54 * sc, 14 * sc, 9 * sc);
    ctx.fillRect(x - 24 * sc, y - 54 * sc, 9 * sc, 28 * sc);
    ctx.fillRect(x + 10 * sc, y - 42 * sc, 14 * sc, 9 * sc);
    ctx.fillRect(x + 15 * sc, y - 42 * sc, 9 * sc, 20 * sc);
    ctx.fillStyle = '#6eae55';
    ctx.fillRect(x - 5 * sc, y - 70 * sc, 4 * sc, 64 * sc);
    ctx.fillRect(x - 21 * sc, y - 52 * sc, 4 * sc, 8 * sc);
    ctx.fillRect(x + 13 * sc, y - 40 * sc, 4 * sc, 7 * sc);
    ctx.fillStyle = '#b9d98a';
    for (let i = 0; i < 7; i++) {
      ctx.fillRect(x - 6 * sc + hash(i + 4) * 10 * sc, y - 62 * sc + i * 8 * sc, 2, 3);
    }
  };

  Game.prototype.drawNetherGrowth = function (d) {
    const sc = d.size;
    const x = d.x;
    const y = d.y;
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(x - 22 * sc, y - 3, 44 * sc, 7);
    ctx.fillStyle = '#2b0e0b';
    ctx.fillRect(x - 6 * sc, y - 82 * sc, 12 * sc, 82 * sc);
    ctx.fillRect(x - 26 * sc, y - 66 * sc, 20 * sc, 7 * sc);
    ctx.fillRect(x + 6 * sc, y - 54 * sc, 24 * sc, 7 * sc);
    ctx.fillStyle = '#4b1a13';
    ctx.fillRect(x - 3 * sc, y - 79 * sc, 4 * sc, 76 * sc);
    ctx.fillStyle = '#ff6f35';
    ctx.fillRect(x - 2 * sc, y - 72 * sc, 2, 9);
    ctx.fillRect(x + 13 * sc, y - 51 * sc, 7, 2);
    ctx.fillStyle = 'rgba(255, 104, 48, .2)';
    ctx.fillRect(x - 30 * sc, y - 90 * sc, 60 * sc, 60 * sc);
  };

  Game.prototype.drawRock = function (d) {
    const sc = d.size;
    const def = this.level.def;
    const x = d.x;
    const y = d.y;
    ctx.fillStyle = 'rgba(0, 0, 0, .16)';
    ctx.fillRect(x - 13 * sc, y - 2, 26 * sc, 4);
    ctx.fillStyle = def.stoneDark;
    ctx.fillRect(x - 9 * sc, y - 7 * sc, 18 * sc, 7 * sc);
    ctx.fillStyle = def.stone;
    ctx.fillRect(x - 6 * sc, y - 11 * sc, 12 * sc, 5 * sc);
    ctx.fillStyle = def.stoneLight;
    ctx.fillRect(x - 4 * sc, y - 10 * sc, 4 * sc, 2);
  };

  Game.prototype.drawPlayer = function () {
    const p = this.player;
    if (!p) return;
    if (p.x + p.w < this.camera.x - 60 || p.x > this.camera.x + VIEW_W + 60) return;
    if (p.invuln > 0 && Math.floor(this.time * 26) % 2 === 0) ctx.globalAlpha = 0.42;
    this.drawPlayerAt(p.x, p.y, p);
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawPlayerAt = function (x, y, p) {
    const facing = p.facing || 1;
    const swing = Math.sin(p.walk * 2.2) * 3.4 * (Math.abs(p.vx) > 12 ? 1 : 0.22);
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(x - 5, y + 43, 36, 5);

    ctx.fillStyle = '#27345b';
    ctx.fillRect(x + 5 + swing, y + 31, 7, 14);
    ctx.fillStyle = '#1a233c';
    ctx.fillRect(x + 5 + swing, y + 42, 8, 4);
    ctx.fillStyle = '#2f3f6d';
    ctx.fillRect(x + 15 - swing, y + 31, 7, 14);
    ctx.fillStyle = '#202a47';
    ctx.fillRect(x + 15 - swing, y + 42, 8, 4);

    ctx.fillStyle = '#2e8b86';
    ctx.fillRect(x + 4, y + 17, 18, 17);
    ctx.fillStyle = '#39a49c';
    ctx.fillRect(x + 5, y + 18, 8, 13);
    ctx.fillStyle = '#1e5f60';
    ctx.fillRect(x + 4, y + 31, 18, 3);
    ctx.fillStyle = '#714f2d';
    ctx.fillRect(x + 4, y + 34, 18, 2);

    ctx.fillStyle = '#d09b67';
    ctx.fillRect(x + 9, y + 14, 8, 5);
    ctx.fillStyle = '#dba66f';
    ctx.fillRect(x + 5, y + 2, 16, 14);
    ctx.fillStyle = '#e8b77e';
    ctx.fillRect(x + 6, y + 3, 6, 7);
    ctx.fillStyle = '#5a3a1f';
    ctx.fillRect(x + 5, y + 1, 16, 5);
    ctx.fillRect(x + (facing > 0 ? 17 : 4), y + 5, 3, 6);
    ctx.fillStyle = '#243d67';
    ctx.fillRect(x + (facing > 0 ? 15 : 7), y + 7, 3, 3);
    ctx.fillRect(x + (facing > 0 ? 9 : 13), y + 7, 2, 2);
    ctx.fillStyle = '#bd8151';
    ctx.fillRect(x + (facing > 0 ? 15 : 6), y + 12, 4, 2);

    ctx.fillStyle = '#2a7b77';
    ctx.fillRect(x + (facing > 0 ? 2 : 21), y + 18, 4, 11);
    ctx.fillStyle = '#d09b67';
    ctx.fillRect(x + (facing > 0 ? 2 : 21), y + 27, 4, 4);

    const sx = x + 13;
    const sy = y + 22;
    const w = WEAPONS[p.weapon];
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(p.aim);
    ctx.fillStyle = '#d09b67';
    ctx.fillRect(-1, -3, 9, 6);
    ctx.fillStyle = '#b98052';
    ctx.fillRect(-1, 1, 9, 2);
    ctx.fillStyle = '#2d3436';
    ctx.fillRect(4, -4, 27, 7);
    ctx.fillStyle = w.barrel;
    ctx.fillRect(13, -3, 20, 3);
    ctx.fillStyle = '#3b8f91';
    ctx.fillRect(7, -2, 7, 5);
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(3, 2, 8, 5);
    ctx.fillStyle = '#b7eef0';
    ctx.fillRect(17, -4, 4, 1);
    ctx.fillStyle = '#20272a';
    ctx.fillRect(9, 2, 5, 6);
    ctx.fillStyle = '#8adfe0';
    ctx.fillRect(19, -6, 6, 2);
    if (p.muzzle > 0) {
      const m = 0.6 + Math.random() * 0.7;
      ctx.fillStyle = 'rgba(255, 240, 160, .95)';
      ctx.fillRect(30, -4 * m, 14 * m, 8 * m);
      ctx.fillStyle = 'rgba(255, 156, 64, .9)';
      ctx.fillRect(33, -7 * m, 8 * m, 3 * m);
      ctx.fillRect(33, 4 * m, 8 * m, 3 * m);
      ctx.fillStyle = '#fff8d0';
      ctx.fillRect(39, -2, 5, 4);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawEnemies = function () {
    const left = this.camera.x - 80;
    const right = this.camera.x + VIEW_W + 80;
    for (const e of this.enemies) {
      if (e.x + e.w < left || e.x > right) continue;
      const alpha = e.dead ? clamp(e.deathTimer / 0.8, 0, 1) : 1;
      ctx.globalAlpha = alpha;
      if (e.type === 'zombie' || e.type === 'husk') this.drawZombie(e);
      else if (e.type === 'piglin') this.drawPiglin(e);
      else if (e.type === 'skeleton') this.drawSkeleton(e);
      else if (e.type === 'blaze') this.drawBlaze(e);
      else if (e.type === 'ghast') this.drawGhast(e);
      else if (e.type === 'boss') this.drawBoss(e);
      if (!e.dead && e.hp < e.maxHp && e.type !== 'boss') {
        const bw = Math.max(26, e.w + 6);
        const bx = e.x + e.w / 2 - bw / 2;
        const by = e.y - 9;
        ctx.fillStyle = 'rgba(5, 9, 5, .8)';
        ctx.fillRect(bx, by, bw, 5);
        ctx.fillStyle = '#ff5a4e';
        ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
      if (e.hitFlash > 0 && !e.dead) {
        ctx.globalAlpha = alpha * clamp(e.hitFlash / 0.12, 0, 1) * 0.45;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(e.x + 2, e.y + 2, e.w - 4, e.h - 4);
      }
      ctx.globalAlpha = 1;
    }
  };

  Game.prototype.drawZombie = function (e) {
    const x = e.x;
    const y = e.y;
    const dir = e.dir || 1;
    const walk = Math.sin(e.anim * 5) * 2.6;
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(x - 4, y + 43, 34, 5);
    const husk = e.type === 'husk';
    ctx.save();
    ctx.translate(x + e.w / 2, y);
    ctx.scale(dir, 1);
    ctx.fillStyle = husk ? '#7c684c' : '#2f4d39';
    ctx.fillRect(-9, 31, 7, 13);
    ctx.fillRect(2, 31, 7, 13);
    ctx.fillStyle = husk ? '#554733' : '#1b2a21';
    ctx.fillRect(-9, 42, 8, 4);
    ctx.fillRect(2, 42, 8, 4);
    ctx.fillStyle = husk ? '#9d8158' : '#345a3e';
    ctx.fillRect(-10, 17, 20, 17);
    ctx.fillStyle = husk ? '#b3996c' : '#3f704b';
    ctx.fillRect(-9, 18, 12, 12);
    ctx.fillStyle = husk ? '#6f5a3f' : '#223c2b';
    ctx.fillRect(-10, 29, 20, 3);
    ctx.fillStyle = husk ? '#c6aa79' : '#4e8e52';
    ctx.fillRect(-9, 3, 18, 16);
    ctx.fillStyle = husk ? '#d8c092' : '#5da75f';
    ctx.fillRect(-8, 4, 8, 9);
    ctx.fillStyle = husk ? '#7a6347' : '#20361f';
    ctx.fillRect(-8, 2, 16, 4);
    ctx.fillRect(-9, 6, 3, 9);
    ctx.fillStyle = husk ? '#e7d6b2' : '#172414';
    ctx.fillRect(-6, 8, 4, 3);
    ctx.fillRect(3, 8, 4, 3);
    if (husk) {
      ctx.fillRect(-9, 12, 18, 3);
      ctx.fillRect(-8, 17, 3, 8);
      ctx.fillRect(5, 20, 2, 5);
    }
    ctx.fillStyle = husk ? '#5c4c36' : '#172414';
    ctx.fillRect(-3, 13, 7, 2);
    ctx.fillStyle = husk ? '#806a4b' : '#2d5a31';
    ctx.fillRect(1, 14, 5, 2);
    ctx.fillStyle = husk ? '#b59a6e' : '#4a7d4b';
    ctx.fillRect(-8 + walk, 19, 16, 5);
    ctx.fillRect(7, 19, 16, 5);
    ctx.fillStyle = husk ? '#d0b486' : '#60976a';
    ctx.fillRect(-9, 18, 5, 3);
    ctx.restore();
  };

  Game.prototype.drawPiglin = function (e) {
    const x = e.x;
    const y = e.y;
    const dir = e.dir || 1;
    const walk = Math.sin(e.anim * 5) * 2.4;
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(x - 4, y + 45, 36, 5);
    ctx.save();
    ctx.translate(x + e.w / 2, y);
    ctx.scale(dir, 1);
    ctx.fillStyle = '#5a3b2e';
    ctx.fillRect(-9, 33, 7, 13);
    ctx.fillRect(2, 33, 7, 13);
    ctx.fillStyle = '#3a2821';
    ctx.fillRect(-9, 44, 8, 4);
    ctx.fillRect(2, 44, 8, 4);
    ctx.fillStyle = '#8a3f45';
    ctx.fillRect(-10, 18, 20, 16);
    ctx.fillStyle = '#b65e61';
    ctx.fillRect(-9, 19, 11, 11);
    ctx.fillStyle = '#c9a23f';
    ctx.fillRect(-10, 32, 20, 3);
    ctx.fillStyle = '#cf8180';
    ctx.fillRect(-9, 3, 18, 16);
    ctx.fillStyle = '#e39a95';
    ctx.fillRect(-8, 4, 8, 8);
    ctx.fillStyle = '#5a2f32';
    ctx.fillRect(-9, 2, 18, 4);
    ctx.fillRect(-9, 8, 3, 8);
    ctx.fillRect(6, 8, 3, 8);
    ctx.fillStyle = '#251517';
    ctx.fillRect(-6, 8, 4, 3);
    ctx.fillRect(3, 8, 4, 3);
    ctx.fillStyle = '#8f4b4f';
    ctx.fillRect(-4, 12, 8, 4);
    ctx.fillStyle = '#f1c3b8';
    ctx.fillRect(-2, 13, 2, 2);
    ctx.fillRect(2, 13, 2, 2);
    ctx.fillStyle = '#c9a23f';
    ctx.fillRect(-8, 16, 3, 3);
    ctx.fillRect(6, 16, 3, 3);
    ctx.fillStyle = '#d6b65b';
    ctx.fillRect(-12, 20, 3, 3);
    // Gold sword.
    ctx.fillStyle = '#e0b94a';
    ctx.fillRect(10, 23, 18, 4);
    ctx.fillRect(26, 21, 4, 8);
    ctx.fillStyle = '#fff0a0';
    ctx.fillRect(12, 23, 10, 1);
    ctx.fillStyle = '#6b4b2a';
    ctx.fillRect(8, 21, 4, 8);
    ctx.restore();
  };

  Game.prototype.drawBlaze = function (e) {
    const x = e.x;
    const y = e.y;
    const bob = Math.sin(e.anim * 4) * 3;
    ctx.fillStyle = 'rgba(255, 126, 48, .12)';
    ctx.fillRect(x - 12, y - 8 + bob, e.w + 24, e.h + 20);
    ctx.save();
    ctx.translate(x + e.w / 2, y + bob);
    const glow = e.aimTimer > 0;
    for (let i = 0; i < 8; i++) {
      const ang = e.anim * 1.8 + i * TAU / 8;
      const rx = Math.cos(ang) * (15 + (i % 3) * 3);
      const ry = Math.sin(ang) * (17 + (i % 2) * 4);
      ctx.fillStyle = i % 2 ? '#ff9a2f' : '#ffd34e';
      ctx.fillRect(rx - 2, ry - 5, 4, 10);
    }
    ctx.fillStyle = glow ? '#fff0a0' : '#d8b24a';
    ctx.fillRect(-9, 8, 18, 18);
    ctx.fillStyle = glow ? '#fff9d0' : '#f0ce62';
    ctx.fillRect(-7, 10, 9, 10);
    ctx.fillStyle = '#f7e7b0';
    ctx.fillRect(-8, 4, 16, 7);
    ctx.fillStyle = '#1b1710';
    ctx.fillRect(-6, 6, 4, 3);
    ctx.fillRect(2, 6, 4, 3);
    ctx.fillStyle = glow ? '#fff8c0' : '#ffce4e';
    ctx.fillRect(-5, 12, 10, 8);
    ctx.fillStyle = '#8a4a18';
    ctx.fillRect(-3, 15, 6, 3);
    ctx.fillStyle = '#4a3216';
    ctx.fillRect(-7, 26, 5, 14);
    ctx.fillRect(2, 26, 5, 14);
    if (glow) {
      ctx.fillStyle = 'rgba(255, 220, 100, .7)';
      ctx.fillRect(-11, 4, 22, 26);
    }
    ctx.restore();
  };

  Game.prototype.drawGhast = function (e) {
    const x = e.x;
    const y = e.y;
    const bob = Math.sin(e.anim * 2.4) * 5;
    const charge = e.aimTimer > 0;
    ctx.fillStyle = 'rgba(210, 190, 230, .1)';
    ctx.fillRect(x - 12, y - 10 + bob, e.w + 24, e.h + 30);
    ctx.save();
    ctx.translate(x + e.w / 2, y + bob);
    ctx.fillStyle = charge ? '#fff4e0' : '#e5e2df';
    ctx.fillRect(-19, 2, 38, 30);
    ctx.fillRect(-14, -4, 28, 10);
    ctx.fillStyle = charge ? '#ffcf8a' : '#f4f1ec';
    ctx.fillRect(-16, 4, 16, 16);
    ctx.fillStyle = '#6e5c78';
    ctx.fillRect(-20, 26, 7, 12);
    ctx.fillRect(-7, 28, 7, 15);
    ctx.fillRect(6, 28, 7, 15);
    ctx.fillRect(14, 24, 6, 13);
    ctx.fillStyle = '#2b2434';
    ctx.fillRect(-11, 8, 6, 7);
    ctx.fillRect(5, 8, 6, 7);
    ctx.fillRect(-6, 20, 12, 4);
    ctx.fillStyle = charge ? '#ff8c4a' : '#8d7a9d';
    ctx.fillRect(-10, 10, 3, 3);
    ctx.fillRect(7, 10, 3, 3);
    if (charge) {
      ctx.fillStyle = 'rgba(255, 160, 80, .85)';
      ctx.fillRect(-2, 48, 4, 8);
      ctx.fillRect(-6, 44, 12, 3);
    }
    ctx.restore();
  };

  Game.prototype.drawSkeleton = function (e) {
    const x = e.x;
    const y = e.y;
    const dir = e.dir || 1;
    const walk = Math.sin(e.anim * 5) * 2;
    ctx.fillStyle = 'rgba(0, 0, 0, .24)';
    ctx.fillRect(x - 4, y + 41, 32, 5);
    ctx.save();
    ctx.translate(x + e.w / 2, y);
    ctx.scale(dir, 1);
    ctx.strokeStyle = '#d9ddd2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, 27); ctx.lineTo(-6 + walk, 42);
    ctx.moveTo(4, 27); ctx.lineTo(6 - walk, 42);
    ctx.stroke();
    ctx.fillStyle = '#c9cec2';
    ctx.fillRect(-7, 17, 14, 13);
    ctx.fillStyle = '#e6e8df';
    ctx.fillRect(-6, 18, 4, 11);
    ctx.fillRect(2, 18, 4, 11);
    ctx.fillStyle = '#b7bcb0';
    ctx.fillRect(-7, 22, 14, 2);
    ctx.fillRect(-7, 26, 14, 2);
    ctx.fillStyle = '#b9beb2';
    ctx.fillRect(-6, 4, 12, 12);
    ctx.fillStyle = '#e3e5db';
    ctx.fillRect(-5, 5, 10, 10);
    ctx.fillStyle = '#252b2a';
    ctx.fillRect(-4, 8, 3, 3);
    ctx.fillRect(2, 8, 3, 3);
    ctx.fillRect(-2, 12, 4, 2);
    ctx.fillStyle = '#9ea499';
    ctx.fillRect(-1, 15, 3, 4);
    if (e.helmet || this.levelIndex === 1) {
      // Gold helmet: purely cosmetic, so the desert skeleton does not "burn".
      ctx.fillStyle = '#e1b53e';
      ctx.fillRect(-8, 1, 16, 5);
      ctx.fillRect(-8, 1, 3, 8);
      ctx.fillRect(5, 1, 3, 8);
      ctx.fillStyle = '#ffe68a';
      ctx.fillRect(-5, 1, 8, 2);
      ctx.fillStyle = '#b78725';
      ctx.fillRect(-9, 5, 18, 2);
    }
    if (e.aimTimer > 0) {
      const draw = 1 - e.aimTimer / 0.43;
      ctx.strokeStyle = '#7b512d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(12, 21, 11, -1.2, 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(12, 32); ctx.lineTo(12, 10);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240, 240, 230, .45)';
      ctx.beginPath();
      ctx.moveTo(12, 10); ctx.lineTo(12 - draw * 4, 10);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#b7bcb0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, 20); ctx.lineTo(14, 25);
      ctx.stroke();
    }
    ctx.restore();
  };

  Game.prototype.drawCreeper = function (e) {
    const x = e.x;
    const y = e.y;
    const fuse = e.fuse >= 0;
    const pulse = fuse ? 1 + Math.sin(e.anim * 18) * 0.06 : 1;
    const flash = fuse && Math.floor(e.anim * 14) % 2 === 0;
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(x - 4, y + 39, 34, 5);
    ctx.save();
    ctx.translate(x + e.w / 2, y + e.h);
    ctx.scale(pulse, pulse);
    ctx.translate(0, -e.h);
    const body = flash ? '#d9f5c7' : '#58bd45';
    const light = flash ? '#efffe4' : '#74d45b';
    const dark = flash ? '#b5d9a7' : '#3e9633';
    ctx.fillStyle = dark;
    ctx.fillRect(-12, 28, 8, 12);
    ctx.fillRect(4, 28, 8, 12);
    ctx.fillStyle = '#2f7727';
    ctx.fillRect(-12, 37, 8, 3);
    ctx.fillRect(4, 37, 8, 3);
    ctx.fillStyle = body;
    ctx.fillRect(-10, 14, 20, 16);
    ctx.fillStyle = light;
    ctx.fillRect(-9, 15, 8, 9);
    ctx.fillStyle = body;
    ctx.fillRect(-8, 2, 16, 13);
    ctx.fillStyle = light;
    ctx.fillRect(-7, 3, 7, 7);
    ctx.fillStyle = '#26361d';
    ctx.fillRect(-6, 5, 4, 4);
    ctx.fillRect(2, 5, 4, 4);
    ctx.fillStyle = '#17230f';
    ctx.fillRect(-3, 9, 6, 4);
    ctx.fillRect(-4, 11, 2, 4);
    ctx.fillRect(2, 11, 2, 4);
    ctx.fillStyle = '#3a8a30';
    ctx.fillRect(-8, 18, 4, 3);
    ctx.fillRect(4, 22, 4, 2);
    ctx.fillRect(-9, 26, 3, 2);
    ctx.restore();
    if (fuse) {
      ctx.fillStyle = 'rgba(255, 240, 160, .85)';
      ctx.fillRect(x + e.w - 2, y - 4, 3, 3);
    }
  };

  Game.prototype.drawBoss = function (e) {
    if (e.bossKind === 'enderman') return this.drawEndermanBoss(e);
    if (e.bossKind === 'wither') return this.drawWitherBoss(e);
    this.drawCreeperKing(e);
  };

  Game.prototype.drawCreeperKing = function (e) {
    const x = e.x;
    const y = e.y;
    const flash = e.hitFlash > 0;
    ctx.fillStyle = 'rgba(0, 0, 0, .32)';
    ctx.fillRect(x - 8, y + e.h - 4, e.w + 16, 8);
    ctx.save();
    ctx.translate(x + e.w / 2, y);
    ctx.fillStyle = flash ? '#e7f9d8' : '#3b8d31';
    ctx.fillRect(-26, 64, 18, 28);
    ctx.fillRect(8, 64, 18, 28);
    ctx.fillStyle = '#24691f';
    ctx.fillRect(-26, 88, 18, 5);
    ctx.fillRect(8, 88, 18, 5);
    ctx.fillStyle = flash ? '#f0ffe6' : '#4fba42';
    ctx.fillRect(-22, 34, 44, 34);
    ctx.fillStyle = flash ? '#f7ffef' : '#65d253';
    ctx.fillRect(-19, 36, 20, 22);
    ctx.fillStyle = '#2f7f28';
    ctx.fillRect(-22, 56, 44, 5);
    ctx.fillStyle = flash ? '#f0ffe6' : '#54c447';
    ctx.fillRect(-18, 4, 36, 32);
    ctx.fillStyle = flash ? '#f7ffef' : '#6dd75b';
    ctx.fillRect(-14, 7, 15, 17);
    ctx.fillStyle = e.enraged ? '#ff4b3e' : '#1b2a12';
    ctx.fillRect(-13, 12, 9, 8);
    ctx.fillRect(5, 12, 9, 8);
    ctx.fillStyle = e.enraged ? '#ffd166' : '#0e170b';
    ctx.fillRect(-11, 14, 4, 4);
    ctx.fillRect(7, 14, 4, 4);
    ctx.fillStyle = '#17230f';
    ctx.fillRect(-7, 24, 14, 7);
    ctx.fillRect(-9, 27, 4, 8);
    ctx.fillRect(5, 27, 4, 8);
    ctx.fillStyle = 'rgba(16, 30, 12, .7)';
    ctx.fillRect(-18, 41, 3, 8);
    ctx.fillRect(12, 45, 3, 10);
    ctx.fillRect(-2, 52, 3, 7);
    ctx.fillStyle = '#f7c94b';
    ctx.fillRect(-13, 0, 26, 4);
    for (let i = 0; i < 3; i++) ctx.fillRect(-14 + i * 10, -6, 5, 7);
    ctx.restore();
  };

  Game.prototype.drawEndermanBoss = function (e) {
    const x = e.x;
    const y = e.y;
    const flash = e.hitFlash > 0;
    ctx.fillStyle = 'rgba(0, 0, 0, .3)';
    ctx.fillRect(x - 5, y + e.h - 4, e.w + 10, 6);
    ctx.save();
    ctx.translate(x + e.w / 2, y);
    const sway = Math.sin(e.anim * 2.2) * 3;
    ctx.fillStyle = flash ? '#f0e6ff' : '#17101f';
    ctx.fillRect(-13, 18, 26, 38);
    ctx.fillRect(-11, 8, 22, 14);
    ctx.fillStyle = flash ? '#ffffff' : '#241b2f';
    ctx.fillRect(-10, 10, 8, 10);
    ctx.fillStyle = '#c38cff';
    ctx.fillRect(-8, 12, 5, 3);
    ctx.fillRect(3, 12, 5, 3);
    ctx.fillStyle = flash ? '#f2e7ff' : '#120c17';
    ctx.fillRect(-16, 22 + sway, 5, 42);
    ctx.fillRect(11, 22 - sway, 5, 42);
    ctx.fillRect(-10, 55, 6, 25);
    ctx.fillRect(4, 55, 6, 25);
    ctx.fillStyle = '#2f2340';
    ctx.fillRect(-13, 52, 10, 4);
    ctx.fillRect(3, 52, 10, 4);
    // Purple ender particles.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(191, 137, 255, ' + (0.25 + (i % 3) * 0.12) + ')';
      const px = Math.sin(e.anim * 2 + i * 2.1) * 20;
      const py = 8 + ((e.anim * 18 + i * 13) % 64);
      ctx.fillRect(px, py, 2, 2);
    }
    if (e.dodgeCd > 0) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#b98cff';
      ctx.fillRect(-2, -12, 4, 6);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  };

  Game.prototype.drawWitherBoss = function (e) {
    const x = e.x;
    const y = e.y;
    const flash = e.hitFlash > 0;
    const bob = Math.sin(e.anim * 1.3) * 13;
    const bone = flash ? '#f5efff' : '#a9a2ad';
    const boneLight = flash ? '#ffffff' : '#d2ccd3';
    const dark = '#2b2332';
    const glow = e.enraged ? '#ff7a3d' : '#b26cff';
    ctx.save();
    ctx.translate(x + e.w / 2, y + e.h / 2 + bob);

    // Wither aura.
    const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 80);
    aura.addColorStop(0, 'rgba(117, 46, 164, .28)');
    aura.addColorStop(1, 'rgba(45, 10, 62, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(-90, -90, 180, 180);

    // Tattered cloak.
    ctx.fillStyle = 'rgba(20, 14, 24, .9)';
    ctx.beginPath();
    ctx.moveTo(-36, -8);
    ctx.lineTo(36, -8);
    ctx.lineTo(26, 34);
    ctx.lineTo(14, 25);
    ctx.lineTo(5, 38);
    ctx.lineTo(-7, 27);
    ctx.lineTo(-18, 36);
    ctx.lineTo(-30, 22);
    ctx.closePath();
    ctx.fill();

    // Spine, ribs, pelvis.
    ctx.fillStyle = dark;
    ctx.fillRect(-7, -20, 14, 48);
    ctx.fillStyle = bone;
    for (let i = 0; i < 5; i++) {
      const ry = -16 + i * 8;
      ctx.fillRect(-22 + i, ry, 20 - i, 3);
      ctx.fillRect(2, ry, 20 - i, 3);
    }
    ctx.fillRect(-15, 20, 30, 8);
    ctx.fillStyle = boneLight;
    ctx.fillRect(-13, 21, 8, 3);
    ctx.fillRect(5, 21, 8, 3);

    // Long skeletal arms.
    ctx.fillStyle = bone;
    ctx.fillRect(-41, -4, 6, 31);
    ctx.fillRect(-41, 24, 11, 5);
    ctx.fillRect(35, -4, 6, 31);
    ctx.fillRect(30, 24, 11, 5);
    ctx.fillStyle = dark;
    ctx.fillRect(-38, 5, 2, 17);
    ctx.fillRect(36, 5, 2, 17);

    // Three heads with horns and red eyes.
    const heads = [
      { x: 0, y: -35, s: 1.28 },
      { x: -27, y: -25, s: 0.92 },
      { x: 27, y: -25, s: 0.92 }
    ];
    for (const h of heads) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.scale(h.s, h.s);
      ctx.fillStyle = bone;
      ctx.fillRect(-10, -10, 20, 19);
      ctx.fillStyle = boneLight;
      ctx.fillRect(-8, -9, 8, 9);
      ctx.fillStyle = dark;
      ctx.fillRect(-8, -5, 6, 5);
      ctx.fillRect(2, -5, 6, 5);
      ctx.fillRect(-5, 4, 10, 4);
      ctx.fillStyle = glow;
      ctx.fillRect(-6, -3, 2, 2);
      ctx.fillRect(4, -3, 2, 2);
      // Horns.
      ctx.fillStyle = bone;
      ctx.fillRect(-13, -14, 4, 7);
      ctx.fillRect(9, -14, 4, 7);
      ctx.fillRect(-16, -18, 4, 5);
      ctx.fillRect(12, -18, 4, 5);
      ctx.restore();
    }
    // Necks.
    ctx.fillStyle = bone;
    ctx.fillRect(-28, -15, 5, 8);
    ctx.fillRect(23, -15, 5, 8);
    ctx.fillStyle = dark;
    ctx.fillRect(-1, -15, 3, 7);

    // Wither tail and embers.
    ctx.fillStyle = dark;
    ctx.fillRect(-3, 27, 6, 12);
    ctx.fillRect(-9, 37, 4, 7);
    ctx.fillRect(5, 37, 4, 7);
    for (let i = 0; i < 12; i++) {
      ctx.globalAlpha = 0.2 + (i % 4) * 0.09;
      ctx.fillStyle = i % 2 ? glow : '#ffd166';
      const px = Math.sin(e.anim * 1.8 + i) * 52;
      const py = 10 + ((e.anim * 20 + i * 9) % 44);
      ctx.fillRect(px, py, 2, 3);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  Game.prototype.drawBullets = function () {
    for (const b of this.bullets) {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.radius;
      ctx.beginPath();
      ctx.moveTo(b.px, b.py);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = '#fffbe1';
      ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
    }
  };

  Game.prototype.drawArrows = function () {
    for (const a of this.arrows) {
      if (a.kind === 'fire') {
        const g = ctx.createRadialGradient(a.x, a.y, 1, a.x, a.y, 14);
        g.addColorStop(0, 'rgba(255, 248, 190, .95)');
        g.addColorStop(0.45, 'rgba(255, 147, 45, .65)');
        g.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(a.x - 16, a.y - 16, 32, 32);
        ctx.fillStyle = '#fff4c0';
        ctx.fillRect(a.x - 4, a.y - 4, 8, 8);
        ctx.fillStyle = '#ff8c35';
        ctx.fillRect(a.px - 2, a.py - 2, 4, 4);
        continue;
      }
      const len = 15;
      const nx = a.x - Math.cos(a.angle) * len;
      const ny = a.y - Math.sin(a.angle) * len;
      ctx.strokeStyle = '#d8c49d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = '#f1f0e4';
      ctx.fillRect(a.x - 2, a.y - 2, 4, 4);
      ctx.strokeStyle = 'rgba(255, 255, 255, .22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(a.px, a.py);
      ctx.stroke();
    }
  };

  Game.prototype.drawTnts = function () {
    for (const t of this.tnts) {
      if (t.kind === 'witherSkull') {
        const g = ctx.createRadialGradient(t.x + 9, t.y + 9, 2, t.x + 9, t.y + 9, 22);
        g.addColorStop(0, 'rgba(206, 169, 255, .55)');
        g.addColorStop(1, 'rgba(120, 58, 180, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(t.x - 14, t.y - 14, 46, 46);
        ctx.fillStyle = '#d8d1cf';
        ctx.fillRect(t.x + 2, t.y + 3, 14, 12);
        ctx.fillStyle = '#2a1b36';
        ctx.fillRect(t.x + 4, t.y + 6, 4, 4);
        ctx.fillRect(t.x + 10, t.y + 6, 4, 4);
        ctx.fillStyle = '#a468ff';
        ctx.fillRect(t.x + 1, t.y + 1, 16, 3);
        ctx.fillStyle = '#ff9d55';
        ctx.fillRect(t.x + 14, t.y - 2, 2, 2);
        continue;
      }
      if (t.kind === 'ghastBomb') {
        ctx.fillStyle = '#2b1835';
        ctx.fillRect(t.x, t.y, t.w, t.h);
        ctx.fillStyle = '#e6dfe8';
        ctx.fillRect(t.x + 2, t.y + 2, t.w - 4, t.h - 4);
        ctx.fillStyle = '#ff8c35';
        ctx.fillRect(t.x + 5, t.y + 5, 6, 6);
        ctx.fillStyle = '#fff0b0';
        ctx.fillRect(t.x + 7, t.y + 7, 2, 2);
        ctx.fillStyle = '#ffb15c';
        ctx.fillRect(t.x + t.w - 2, t.y - 3, 2, 3);
        continue;
      }
      const blink = Math.floor(t.blink) % 2 === 0;
      ctx.fillStyle = blink ? '#f3f1e7' : '#c93d2c';
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.fillStyle = '#1b1b18';
      ctx.fillRect(t.x + 1, t.y + 4, t.w - 2, 3);
      ctx.fillStyle = blink ? '#c93d2c' : '#f3f1e7';
      ctx.font = '700 6px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TNT', t.x + t.w / 2, t.y + 10);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(t.x + t.w - 3, t.y - 4, 2, 3);
      ctx.textAlign = 'left';
    }
  };

  Game.prototype.drawParticles = function () {
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = alpha;
      if (p.glow) {
        ctx.shadowBlur = 7;
        ctx.shadowColor = p.color;
      }
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawTexts = function () {
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const alpha = clamp(t.life / t.max, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = '900 ' + t.size + 'px "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(7, 12, 6, .9)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  };

  Game.prototype.drawAmbient = function () {
    const type = this.level ? this.level.def.ambient : 'leaf';
    for (const p of this.ambient) {
      const alpha = p.alpha * (0.6 + Math.sin(this.time * 2 + p.phase) * 0.25);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = type === 'ember' ? '#ff8a45' : type === 'firefly' ? '#ffe38a' : type === 'sand' ? '#f5d796' : '#a8d96e';
      if (type === 'ember' || type === 'firefly') {
        ctx.shadowBlur = type === 'firefly' ? 8 : 6;
        ctx.shadowColor = type === 'firefly' ? '#ffd166' : '#ff6b35';
      }
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawSpawners = function () {
    const left = this.camera.x - 60;
    const right = this.camera.x + VIEW_W + 60;
    const p = this.player;
    for (const cage of this.spawners) {
      if (cage.dead || cage.x + cage.w < left || cage.x > right) continue;
      const pulse = 0.55 + Math.sin(this.time * 4 + cage.bob) * 0.18;
      const cx = cage.x + cage.w / 2;
      const by = cage.y + cage.h;
      ctx.fillStyle = 'rgba(0, 0, 0, .3)';
      ctx.fillRect(cage.x - 4, by - 3, cage.w + 8, 6);
      const glow = ctx.createRadialGradient(cx, cage.y + 18, 3, cx, cage.y + 18, 50);
      glow.addColorStop(0, 'rgba(255, 116, 58, ' + (pulse * 0.45) + ')');
      glow.addColorStop(1, 'rgba(255, 116, 58, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cage.x - 34, cage.y - 24, cage.w + 68, cage.h + 54);
      // Cage frame and bars.
      ctx.fillStyle = '#252b30';
      ctx.fillRect(cage.x, cage.y, cage.w, cage.h);
      ctx.fillStyle = '#515a62';
      ctx.fillRect(cage.x + 2, cage.y + 2, cage.w - 4, 4);
      ctx.fillRect(cage.x + 2, cage.y + cage.h - 6, cage.w - 4, 3);
      ctx.fillRect(cage.x + 2, cage.y + 5, 3, cage.h - 10);
      ctx.fillRect(cage.x + cage.w - 5, cage.y + 5, 3, cage.h - 10);
      for (let bx = cage.x + 8; bx < cage.x + cage.w - 4; bx += 7) {
        ctx.fillStyle = (bx / 7 | 0) % 2 ? '#79838c' : '#5b656e';
        ctx.fillRect(bx, cage.y + 5, 2, cage.h - 11);
      }
      ctx.fillStyle = 'rgba(255, 134, 70, ' + (0.7 + Math.sin(this.time * 6) * 0.2) + ')';
      ctx.fillRect(cx - 3, cage.y + 15, 6, 8);
      ctx.fillStyle = '#ffd6a0';
      ctx.fillRect(cx - 1, cage.y + 17, 2, 3);
      // Spawn-mob type tag.
      const colors = {
        zombie: '#74b46c', husk: '#c6aa79', piglin: '#d9878d',
        skeleton: '#d9ddd2', blaze: '#ffb347', ghast: '#e5e2df'
      };
      ctx.fillStyle = colors[cage.mobType] || '#d9ddd2';
      ctx.fillRect(cage.x + 4, cage.y - 4, 6, 3);
      if (cage.hp < cage.maxHp) {
        ctx.fillStyle = 'rgba(5, 9, 5, .85)';
        ctx.fillRect(cage.x - 2, cage.y - 10, cage.w + 4, 5);
        ctx.fillStyle = '#ffcf6a';
        ctx.fillRect(cage.x - 1, cage.y - 9, (cage.w + 2) * clamp(cage.hp / cage.maxHp, 0, 1), 3);
      }
      if (cage.hitFlash > 0) {
        ctx.globalAlpha = cage.hitFlash / 0.12 * 0.5;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cage.x, cage.y, cage.w, cage.h);
        ctx.globalAlpha = 1;
      }
      if (p && Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - (cage.y + cage.h / 2)) < 165) {
        ctx.fillStyle = '#ffcf8a';
        ctx.font = '700 9px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('贴近射击打碎', cx, cage.y - 16);
        ctx.textAlign = 'left';
      }
    }
  };

  Game.prototype.drawPickups = function () {
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      if (pk.x + pk.w < this.camera.x - 40 || pk.x > this.camera.x + VIEW_W + 40) continue;
      if (pk.type === 'xp') {
        const bob = Math.sin(pk.bob) * 3;
        const x = pk.x;
        const y = pk.y + bob;
        const pulse = 0.7 + Math.sin(this.time * 7 + pk.bob) * 0.2;
        const glow = ctx.createRadialGradient(x + 8, y + 8, 1, x + 8, y + 8, 20);
        glow.addColorStop(0, 'rgba(180, 255, 120, ' + (0.5 * pulse) + ')');
        glow.addColorStop(1, 'rgba(120, 240, 90, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 14, y - 14, 44, 44);
        ctx.fillStyle = '#7bd24f';
        ctx.fillRect(x + 3, y + 3, 10, 10);
        ctx.fillStyle = '#d6ffad';
        ctx.fillRect(x + 5, y + 5, 4, 4);
        ctx.fillStyle = '#fffbd0';
        ctx.fillRect(x + 11, y + 1, 2, 2);
        ctx.fillRect(x + 1, y + 11, 2, 2);
        continue;
      }
      const bob = Math.sin(pk.bob) * 3;
      const x = pk.x;
      const y = pk.y + bob;
      ctx.fillStyle = 'rgba(0, 0, 0, .22)';
      ctx.fillRect(x - 2, pk.y + pk.h + 2, pk.w + 4, 4);
      if (pk.type === 'health') {
        ctx.fillStyle = 'rgba(255, 90, 78, .18)';
        ctx.fillRect(x - 5, y - 5, pk.w + 10, pk.h + 10);
        ctx.fillStyle = '#f1eee3';
        ctx.fillRect(x, y, pk.w, pk.h);
        ctx.fillStyle = '#be3f36';
        ctx.fillRect(x + 2, y + 2, pk.w - 4, pk.h - 4);
        ctx.fillStyle = '#fff4e8';
        ctx.fillRect(x + 9, y + 5, 4, 12);
        ctx.fillRect(x + 5, y + 9, 12, 4);
        ctx.fillStyle = 'rgba(255, 255, 255, .4)';
        ctx.fillRect(x + 3, y + 3, 5, 2);
      } else {
        ctx.fillStyle = 'rgba(255, 209, 102, .16)';
        ctx.fillRect(x - 5, y - 5, pk.w + 10, pk.h + 10);
        ctx.fillStyle = '#6f5426';
        ctx.fillRect(x, y, pk.w, pk.h);
        ctx.fillStyle = '#d9a83b';
        ctx.fillRect(x + 2, y + 2, pk.w - 4, pk.h - 4);
        ctx.fillStyle = '#f6d77e';
        ctx.fillRect(x + 3, y + 3, pk.w - 6, 3);
        ctx.fillStyle = '#5b451e';
        ctx.fillRect(x + 5, y + 9, 12, 7);
        ctx.fillStyle = '#f8e4a5';
        ctx.fillRect(x + 7, y + 11, 3, 3);
        ctx.fillRect(x + 12, y + 11, 3, 3);
        ctx.fillStyle = 'rgba(255, 255, 255, .45)';
        ctx.fillRect(x + 3, y + 3, 4, 2);
      }
      if (Math.sin(pk.life * 3) > 0.7) {
        ctx.fillStyle = 'rgba(255, 245, 190, .7)';
        ctx.fillRect(x + pk.w - 3, y - 4, 2, 2);
      }
    }
  };

  Game.prototype.drawPortal = function () {
    const p = this.level.portal;
    if (p.x + p.w < this.camera.x - 80 || p.x > this.camera.x + VIEW_W + 80) return;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    const active = this.portalActive;
    if (active) {
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 95);
      glow.addColorStop(0, 'rgba(181, 98, 255, .48)');
      glow.addColorStop(0.55, 'rgba(128, 58, 210, .18)');
      glow.addColorStop(1, 'rgba(128, 58, 210, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 110, cy - 110, 220, 220);
    }

    // Obsidian frame, four blocks thick.
    const block = 10;
    const frame = '#1b1124';
    const frameHi = '#332044';
    ctx.fillStyle = frame;
    ctx.fillRect(p.x, p.y, p.w, block);
    ctx.fillRect(p.x, p.y + p.h - block, p.w, block);
    ctx.fillRect(p.x, p.y, block, p.h);
    ctx.fillRect(p.x + p.w - block, p.y, block, p.h);
    ctx.fillStyle = frameHi;
    for (let x = p.x; x < p.x + p.w; x += block) {
      ctx.fillRect(x + 2, p.y + 2, 3, 2);
      ctx.fillRect(x + 2, p.y + p.h - 5, 3, 2);
    }
    for (let y = p.y; y < p.y + p.h; y += block) {
      ctx.fillRect(p.x + 2, y + 2, 2, 3);
      ctx.fillRect(p.x + p.w - 5, y + 2, 2, 3);
    }

    const ix = p.x + block + 2;
    const iy = p.y + block + 2;
    const iw = p.w - block * 2 - 4;
    const ih = p.h - block * 2 - 4;
    if (active) {
      ctx.fillStyle = '#160b22';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ix, iy, iw, ih);
      ctx.clip();
      const phase = this.time * 1.8;
      for (let i = 0; i < 6; i++) {
        const yy = iy + ((phase * 18 + i * 16) % ih);
        ctx.fillStyle = i === 1 ? 'rgba(231, 177, 255, .7)' : 'rgba(165, 89, 235, .5)';
        ctx.fillRect(ix + 3 + Math.sin(phase + i) * 5, yy, iw - 6, 4);
      }
      ctx.translate(cx, cy);
      ctx.rotate(this.time * 0.7);
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = 'rgba(214, 151, 255, ' + (0.25 + i * 0.07) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10 + i * 5, 26 + i * 5, i * 0.45, 0, Math.PI * 1.55);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(244, 216, 255, .85)';
      for (let i = 0; i < 5; i++) {
        const px = ix + 4 + ((Math.sin(this.time * 1.3 + i * 2.1) + 1) / 2) * (iw - 8);
        const py = iy + ((this.time * 28 + i * 19) % ih);
        ctx.fillRect(px, py, 2, 2);
      }
    } else {
      ctx.fillStyle = '#100c16';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = 'rgba(132, 81, 163, .18)';
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(ix + 5, iy + 8 + i * 14, iw - 10, 2);
      }
      ctx.fillStyle = '#6e9c58';
      ctx.fillRect(cx - 2, cy - 14, 4, 16);
      ctx.fillRect(cx - 6, cy + 2, 12, 4);
      ctx.fillStyle = 'rgba(111, 194, 78, .55)';
      ctx.fillRect(cx - 1, cy - 18, 2, 2);
    }

    if (active) {
      ctx.fillStyle = '#d9b6ff';
      ctx.font = '900 9px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('传送门', cx, p.y - 12);
      ctx.textAlign = 'left';
    }
  };

  // ---------------------------------------------------------------- HUD
  Game.prototype.drawPanel = function (x, y, w, h, accent) {
    ctx.fillStyle = 'rgba(6, 12, 7, .82)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, .035)';
    ctx.fillRect(x + 2, y + 2, w - 4, 2);
    ctx.strokeStyle = accent || '#31472a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = 'rgba(0, 0, 0, .35)';
    ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
    ctx.fillStyle = accent || '#4c6b3c';
    ctx.fillRect(x + 4, y + 4, 4, 2);
    ctx.fillRect(x + w - 8, y + 4, 4, 2);
  };

  const HEART_MAP = [
    [0, 1, 1, 0, 1, 1, 0],
    [1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1],
    [0, 1, 1, 1, 1, 1, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 0, 1, 0, 0, 0]
  ];
  Game.prototype.drawHeart = function (x, y, scale, mode) {
    ctx.fillStyle = '#160e0c';
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 7; col++) {
        if (!HEART_MAP[row][col]) continue;
        ctx.fillRect(x + col * scale - 1, y + row * scale - 1, scale + 2, scale + 2);
      }
    }
    const empty = '#3b2624';
    if (mode === 'empty') {
      ctx.fillStyle = empty;
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 7; col++) {
          if (HEART_MAP[row][col]) ctx.fillRect(x + col * scale, y + row * scale, scale, scale);
        }
      }
      return;
    }
    ctx.fillStyle = '#ff5b55';
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 7; col++) {
        if (!HEART_MAP[row][col]) continue;
        if (mode === 'half' && col > 3) continue;
        ctx.fillRect(x + col * scale, y + row * scale, scale, scale);
      }
    }
    ctx.fillStyle = '#ff9b8d';
    ctx.fillRect(x + 2 * scale, y + scale, scale, scale);
    ctx.fillRect(x + 5 * scale, y + scale, scale, scale);
  };

  Game.prototype.drawHeartHUD = function (x, y) {
    const health = this.player.health;
    for (let i = 0; i < 10; i++) {
      const hp = health - i * 10;
      const mode = hp >= 10 ? 'full' : hp >= 5 ? 'half' : 'empty';
      this.drawHeart(x + i * 16, y, 2, mode);
    }
  };

  Game.prototype.drawSkull = function (x, y, scale, color) {
    const map = [
      [0, 1, 1, 1, 1, 0],
      [1, 1, 1, 1, 1, 1],
      [1, 0, 1, 1, 0, 1],
      [1, 1, 1, 1, 1, 1],
      [0, 1, 0, 1, 0, 0],
      [1, 1, 1, 1, 1, 1]
    ];
    ctx.fillStyle = color || '#d9e7ca';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (map[r][c]) ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
      }
    }
    ctx.fillStyle = 'rgba(10, 16, 8, .92)';
    ctx.fillRect(x + scale, y + 2 * scale, scale, scale);
    ctx.fillRect(x + 4 * scale, y + 2 * scale, scale, scale);
    ctx.fillRect(x + 2 * scale, y + 5 * scale, scale, scale);
    ctx.fillRect(x + 3 * scale, y + 5 * scale, scale, scale);
  };

  Game.prototype.drawHUD = function () {
    const p = this.player;
    const level = this.level;
    if (!p || !level) return;

    // Health.
    this.drawPanel(18, 16, 252, 66);
    this.drawHeartHUD(29, 27);
    ctx.fillStyle = '#f5face';
    ctx.font = '900 22px "Cascadia Mono", "Consolas", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.ceil(p.health)), 252, 44);
    ctx.fillStyle = '#8da580';
    ctx.font = '700 9px "Microsoft YaHei", sans-serif';
    ctx.fillText('生命值 / 100', 252, 61);
    ctx.textAlign = 'left';
    if (p.health <= 30) {
      ctx.strokeStyle = 'rgba(255, 90, 78, ' + (0.4 + Math.sin(this.time * 7) * 0.25) + ')';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 18, 248, 62);
    }

    // Objective.
    this.drawPanel(330, 16, 300, 66, this.portalActive ? '#4d7b35' : '#3b4f2d');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eaf5db';
    ctx.font = '800 13px "Microsoft YaHei", sans-serif';
    ctx.fillText('第 ' + (this.levelIndex + 1) + ' 关 · ' + level.def.name, 480, 36);
    const rem = this.remainingEnemies();
    const cages = this.remainingSpawners();
    if (this.portalActive) {
      ctx.fillStyle = '#9cf278';
      ctx.font = '800 12px "Microsoft YaHei", sans-serif';
      ctx.fillText('传送门已激活 · 冲向终点', 480, 57);
    } else {
      ctx.fillStyle = '#ffb38f';
      ctx.font = '700 11px "Microsoft YaHei", sans-serif';
      ctx.fillText('清剿 · 怪物 ' + rem + ' / 刷怪笼 ' + cages, 480, 57);
    }
    ctx.textAlign = 'left';

    // Score and timer.
    this.drawPanel(722, 16, 220, 66);
    ctx.fillStyle = '#8da580';
    ctx.font = '700 9px "Microsoft YaHei", sans-serif';
    ctx.fillText('得分', 736, 35);
    ctx.fillText('用时', 854, 35);
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 19px "Cascadia Mono", "Consolas", monospace';
    ctx.fillText(String(this.currentScore()), 736, 57);
    ctx.fillStyle = '#8fdf75';
    ctx.font = '700 8px "Cascadia Mono", monospace';
    ctx.fillText('XP ' + this.levelXp, 736, 73);
    ctx.fillStyle = '#eaf5db';
    ctx.font = '800 17px "Cascadia Mono", "Consolas", monospace';
    ctx.fillText(fmtTime(this.levelTime), 854, 57);

    // Touch screens get compact HUD so the virtual buttons do not cover it.
    if (this.touchMode) {
      this.drawTouchWeaponHUD(p);
      this.drawBossBar(level, p);
      return;
    }

    // Bottom-left HUD: rifle icon + ammo only.
    this.drawPanel(18, 446, 250, 78);
    this.drawRifleIcon(34, 466, 1.15);
    const state = p.weapons[p.weapon];
    const ammo = state.mag + ' / ' + state.reserve;
    ctx.fillStyle = state.mag > 0 ? '#f3f9e7' : '#ff6f61';
    ctx.font = '900 24px "Cascadia Mono", "Consolas", monospace';
    ctx.fillText(ammo, 106, 491);
    if (p.reloading >= 0) {
      const ww = WEAPONS[p.reloading];
      const t = 1 - p.reloadTimer / ww.reload;
      ctx.fillStyle = '#1c271d';
      ctx.fillRect(106, 501, 138, 5);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(106, 501, 138 * clamp(t, 0, 1), 5);
    }

    // Progress / remaining panel.
    this.drawPanel(600, 470, 342, 54);
    const prog = clamp((p.x - level.spawnX) / Math.max(1, level.portal.x - level.spawnX), 0, 1);
    ctx.fillStyle = '#8da580';
    ctx.font = '700 9px "Microsoft YaHei", sans-serif';
    ctx.fillText('区域推进', 614, 488);
    this.drawSkull(862, 480, 1.5, this.portalActive ? '#9cf278' : '#d9e7ca');
    ctx.fillStyle = this.portalActive ? '#9cf278' : '#ffb38f';
    ctx.font = '800 10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(this.portalActive ? '传送门已开' : '怪 ' + rem + ' · 笼 ' + cages, 936, 490);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1a261a';
    ctx.fillRect(614, 496, 314, 10);
    ctx.fillStyle = '#4a7a36';
    ctx.fillRect(614, 496, Math.max(4, 314 * prog), 10);
    ctx.fillStyle = '#9be06f';
    ctx.fillRect(614, 496, Math.max(4, 314 * prog), 3);
    const markerX = 614 + 314 * prog;
    ctx.fillStyle = '#f3f9e7';
    ctx.fillRect(markerX - 2, 492, 4, 18);
    ctx.fillStyle = '#d9b6ff';
    ctx.fillRect(926, 494, 3, 14);
    ctx.fillStyle = '#536b45';
    ctx.font = '700 8px "Cascadia Mono", monospace';
    ctx.fillText(Math.round(prog * 100) + '%', 614, 519);

    this.drawBossBar(level, p);
  };

  Game.prototype.drawBossBar = function (level, p) {
    if (!level.boss || level.boss.dead || !level.boss.active || p.x <= level.width - 1350) return;
    const b = level.boss;
    const accent = b.bossKind === 'enderman' ? '#b58cff' : b.bossKind === 'wither' ? '#d49bff' : '#ffb38f';
    ctx.fillStyle = 'rgba(6, 10, 5, .86)';
    ctx.fillRect(330, 92, 300, 24);
    ctx.strokeStyle = b.bossKind === 'enderman' ? '#4d3560' : b.bossKind === 'wither' ? '#51345f' : '#5b3026';
    ctx.lineWidth = 2;
    ctx.strokeRect(331, 93, 298, 22);
    ctx.fillStyle = accent;
    ctx.font = '800 10px "Microsoft YaHei", sans-serif';
    ctx.fillText(b.name || '关底首领', 340, 107);
    const hpw = 188;
    ctx.fillStyle = '#2b1410';
    ctx.fillRect(414, 99, hpw, 9);
    ctx.fillStyle = b.enraged ? '#ffd166' : b.bossKind === 'enderman' ? '#b58cff' : b.bossKind === 'wither' ? '#c07aff' : '#ff5a4e';
    ctx.fillRect(414, 99, hpw * clamp(b.hp / b.maxHp, 0, 1), 9);
    ctx.fillStyle = '#f3f9e7';
    ctx.font = '700 8px "Cascadia Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(Math.max(0, Math.ceil(b.hp)) + ' / ' + b.maxHp, 630, 108);
    ctx.textAlign = 'left';
  };

  Game.prototype.drawRifleIcon = function (x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#20272a';
    ctx.fillRect(0, 4, 46, 8);
    ctx.fillStyle = '#55c7c9';
    ctx.fillRect(12, 5, 38, 3);
    ctx.fillStyle = '#2d3436';
    ctx.fillRect(4, 2, 30, 4);
    ctx.fillStyle = '#3b8f91';
    ctx.fillRect(16, 1, 11, 3);
    ctx.fillStyle = '#b7eef0';
    ctx.fillRect(20, 1, 5, 1);
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(-4, 3, 10, 9);
    ctx.fillStyle = '#6a4a2c';
    ctx.fillRect(-2, 11, 8, 4);
    ctx.fillStyle = '#151b1d';
    ctx.fillRect(8, 12, 7, 7);
    ctx.fillStyle = '#8adfe0';
    ctx.fillRect(47, 4, 5, 2);
    ctx.fillStyle = '#20272a';
    ctx.fillRect(0, 14, 10, 2);
    ctx.restore();
  };

  Game.prototype.drawTouchWeaponHUD = function (p) {
    const state = p.weapons[p.weapon];
    this.drawPanel(18, 88, 224, 52);
    this.drawRifleIcon(28, 99, 0.82);
    const ammo = state.mag + ' / ' + state.reserve;
    ctx.fillStyle = state.mag > 0 ? '#f3f9e7' : '#ff6f61';
    ctx.font = '900 18px "Cascadia Mono", "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(ammo, 96, 121);
    if (p.reloading >= 0) {
      const ww = WEAPONS[p.reloading];
      const t = 1 - p.reloadTimer / ww.reload;
      ctx.fillStyle = '#1c271d';
      ctx.fillRect(96, 127, 130, 5);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(96, 127, 130 * clamp(t, 0, 1), 5);
    }
  };

  Game.prototype.drawCrosshair = function () {
    if (this.mode !== 'playing' || this.touchMode) return;
    const x = mouse.x;
    const y = mouse.y;
    const p = this.player;
    let color = '#f7ffe8';
    if (p) {
      if (p.reloading >= 0) color = '#ffd166';
      else if (p.weapons[p.weapon].mag === 0) color = '#ff6f61';
    }
    ctx.strokeStyle = 'rgba(5, 10, 6, .85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 16, y); ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y); ctx.lineTo(x + 16, y);
    ctx.moveTo(x, y - 16); ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 16);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 16, y); ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y); ctx.lineTo(x + 16, y);
    ctx.moveTo(x, y - 16); ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 16);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(x - 1, y - 1, 2, 2);
  };

  Game.prototype.drawIntro = function () {
    const a = clamp(this.introTimer / 0.5, 0, 1) * clamp((2.7 - this.introTimer) / 0.25, 0, 1);
    ctx.globalAlpha = a;
    const w = 460;
    const x = 480 - w / 2;
    const y = 132;
    ctx.fillStyle = 'rgba(5, 11, 6, .82)';
    ctx.fillRect(x, y, w, 92);
    ctx.fillStyle = '#7bd24f';
    ctx.fillRect(x, y, 5, 92);
    ctx.strokeStyle = '#39552e';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, 90);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9be06f';
    ctx.font = '800 10px "Cascadia Mono", monospace';
    ctx.fillText('LEVEL ' + String(this.levelIndex + 1).padStart(2, '0'), 480, y + 23);
    ctx.fillStyle = '#f3f9e7';
    ctx.font = '900 29px "Microsoft YaHei", sans-serif';
    ctx.fillText(this.level.def.name, 480, y + 54);
    ctx.fillStyle = '#a7bb95';
    ctx.font = '700 11px "Microsoft YaHei", sans-serif';
    ctx.fillText('清剿沿途怪物 · 激活传送门', 480, y + 76);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawHint = function () {
    const a = clamp(this.hintTimer / 0.7, 0, 1);
    ctx.globalAlpha = a;
    const text = this.touchMode
      ? '左侧轮盘移动 / 上推跳跃 · 右侧射击 · 贴近打碎笼子'
      : '鼠标瞄准 · 左键连射 · R 换弹 · 贴近打碎刷怪笼';
    const w = this.touchMode ? 430 : 500;
    const x = 480 - w / 2;
    const y = this.touchMode ? 286 : 248;
    ctx.fillStyle = 'rgba(4, 10, 5, .78)';
    ctx.fillRect(x, y, w, 34);
    ctx.fillStyle = 'rgba(122, 210, 79, .75)';
    ctx.fillRect(x, y, 3, 34);
    ctx.strokeStyle = 'rgba(62, 91, 49, .6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, w - 2, 32);
    ctx.fillStyle = '#cfe4bd';
    ctx.font = '700 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 480, y + 22);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawToast = function () {
    const t = this.toast;
    if (!t) return;
    const a = clamp(t.timer / 0.35, 0, 1) * clamp((t.max - t.timer) / 0.18, 0, 1);
    ctx.globalAlpha = a;
    const w = 440;
    const x = 480 - w / 2;
    const y = 208;
    ctx.fillStyle = 'rgba(5, 11, 6, .86)';
    ctx.fillRect(x, y, w, t.sub ? 64 : 44);
    ctx.fillStyle = t.color;
    ctx.fillRect(x, y, 4, t.sub ? 64 : 44);
    ctx.strokeStyle = 'rgba(112, 151, 91, .45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, w - 2, (t.sub ? 64 : 44) - 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = t.color;
    ctx.font = '900 17px "Microsoft YaHei", sans-serif';
    ctx.fillText(t.text, 480, y + 26);
    if (t.sub) {
      ctx.fillStyle = '#c7d8b8';
      ctx.font = '700 10px "Microsoft YaHei", sans-serif';
      ctx.fillText(t.sub, 480, y + 47);
    }
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawVignette = function () {
    const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.72);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(1, 'rgba(2, 5, 3, .42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (this.player && this.player.health <= 30 && this.player.health > 0) {
      const pulse = 0.16 + Math.sin(this.time * 6) * 0.06;
      ctx.fillStyle = 'rgba(170, 20, 18, ' + pulse + ')';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  };

  Game.prototype.drawMenuVignette = function () {
    const g = ctx.createLinearGradient(0, 0, VIEW_W, 0);
    g.addColorStop(0, 'rgba(3, 8, 4, .58)');
    g.addColorStop(0.55, 'rgba(3, 8, 4, .08)');
    g.addColorStop(1, 'rgba(3, 8, 4, .34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const b = ctx.createLinearGradient(0, VIEW_H * 0.6, 0, VIEW_H);
    b.addColorStop(0, 'rgba(3, 7, 4, 0)');
    b.addColorStop(1, 'rgba(3, 7, 4, .7)');
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  };

  Game.prototype.drawDamageFlash = function () {
    if (this.damageFlash <= 0) return;
    const a = clamp(this.damageFlash, 0, 1);
    const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.18, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.7);
    g.addColorStop(0, 'rgba(255, 22, 18, 0)');
    g.addColorStop(0.65, 'rgba(210, 18, 14, ' + (a * 0.12) + ')');
    g.addColorStop(1, 'rgba(190, 12, 10, ' + (a * 0.48) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  };

  // ---------------------------------------------------------------- boot
  game = new Game();
  window.game = game;
})();
