(() => {
  'use strict';

  /* ============================================================
     云梯之上 · Cloud Ladder
     纯前端 Canvas 无尽攀爬小游戏
     ============================================================ */

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });

  const $ = (id) => document.getElementById(id);
  const els = {
    scoreValue: $('scoreValue'),
    scoreSub: $('scoreSub'),
    startBest: $('startBest'),
    finalScore: $('finalScore'),
    finalAlt: $('finalAlt'),
    finalStars: $('finalStars'),
    finalStarRate: $('finalStarRate'),
    finalTime: $('finalTime'),
    overBest: $('overBest'),
    recordTag: $('recordTag'),
    startScreen: $('startScreen'),
    gameoverScreen: $('gameoverScreen'),
    pauseScreen: $('pauseScreen'),
    dangerWash: $('dangerWash'),
    railFill: $('railFill'),
    railDot: $('railDot'),
    hud: $('hud'),
    toast: $('toast'),
    muteBtn: $('muteBtn'),
    pauseBtn: $('pauseBtn'),
    powerMagnet: $('powerMagnet'),
    powerFeather: $('powerFeather'),
    magnetTime: $('magnetTime'),
    featherTime: $('featherTime'),
    magnetBar: $('magnetBar'),
    featherBar: $('featherBar'),
    joystick: $('joystick'),
    joystickKnob: $('joystickKnob'),
    touch: $('touch'),
    guideChip: $('guideChip'),
    storageWarn: $('storageWarn'),
    storageWarnOver: $('storageWarnOver'),
  };

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mod = (n, m) => ((n % m) + m) % m;
  const moveToward = (v, target, delta) => {
    if (v < target) return Math.min(v + delta, target);
    if (v > target) return Math.max(v - delta, target);
    return target;
  };
  const formatScore = (n) => Math.round(n).toLocaleString('en-US');

  /* ------------------------------------------------------------
     local storage
     Records live in this browser only. Everything goes through this
     wrapper so a blocked / missing localStorage never throws, and so
     the UI can tell the player when scores cannot be kept.
     ------------------------------------------------------------ */
  const store = (() => {
    const probeKey = 'cloudladder.probe.v1';
    let available = false;
    let reason = 'blocked';
    try {
      localStorage.setItem(probeKey, '1');
      const back = localStorage.getItem(probeKey);
      localStorage.removeItem(probeKey);
      if (back !== '1') throw new Error('readback');
      available = true;
      reason = 'ok';
    } catch (e) {
      available = false;
      reason = (e && e.name) || 'blocked';
    }

    // Ask the browser not to evict this origin's data on its own.
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }
    } catch (e) {
      /* ignore */
    }

    return {
      get available() { return available; },
      get reason() { return reason; },
      get(key, fallback) {
        if (!available) return fallback;
        try {
          const v = localStorage.getItem(key);
          return v == null ? fallback : v;
        } catch (e) {
          return fallback;
        }
      },
      set(key, value) {
        if (!available) return false;
        try {
          localStorage.setItem(key, String(value));
          return true;
        } catch (e) {
          return false;
        }
      },
      remove(key) {
        if (!available) return;
        try {
          localStorage.removeItem(key);
        } catch (e) {
          /* ignore */
        }
      },
    };
  })();

  let W = 0;
  let H = 0;
  let DPR = 1;

  /* ------------------------------------------------------------
     constants
     ------------------------------------------------------------ */
  const PHYS = {
    gravity: 1720,
    moveSpeed: 220,
    groundAccel: 1900,
    airAccel: 1260,
    groundFriction: 2250,
    airFriction: 420,
    jumpVelocity: -462,
    climbSpeed: 136,
    maxFall: 930,
    coyote: 0.105,
    jumpBuffer: 0.13,
    playerW: 24,
    playerH: 42,
  };

  const ITEM = {
    magnetDuration: 10,
    featherDuration: 8,
    magnetRange: 270,
    magnetPull: 620,
    pickupRadius: 36,
  };

  const world = {
    clouds: [],
    ladders: [],
    stars: [],
    items: [],
    particles: [],
    motes: [],
  };

  const game = {
    mode: 'start', // start | playing | paused | over
    time: 0,
    cameraY: 0,
    score: 0,
    meters: 0,
    maxAltitude: 0,
    starsCollected: 0,
    itemsCollected: 0,
    elapsed: 0,
    best: 0,
    bestAltitude: 0,
    skyBestAltitude: 0,
    shake: 0,
    flash: 0,
    nearLadder: null,
    climbTick: 0,
    lastScore: -1,
    lastMeters: -1,
    lastStars: -1,
    bridgeHintShown: false,
    hintFaded: false,
    magnetTime: 0,
    featherTime: 0,
    starTotal: 0,
    starLedger: [],
  };

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    ground: null,
    climbing: false,
    ladder: null,
    coyote: 0,
    jumpBuffer: 0,
    jumpCut: false,
    ladderLock: 0,
    walkPhase: 0,
    climbPhase: 0,
    squash: 0,
    stretch: 0,
    idle: Math.random() * TAU,
    scarf: [],
  };

  const input = {
    left: false,
    right: false,
    up: false,
    down: false,
    jumpHeld: false,
    jumpPressed: false,
    joyX: 0,
    joyY: 0,
  };

  const gen = {
    rowY: 0,
    rows: 0,
    lastAnchor: null,
    lastRowClouds: [],
    itemsSpawned: 0,
    seed: Math.random() * 1e9,
  };

  const joystick = {
    active: false,
    pointerId: null,
    wasJump: false,
    centerX: 0,
    centerY: 0,
    radius: 1,
  };

  // Hidden landscape-only help mode. A translucent ghost runs the intended
  // route a little ahead of the player. Runs finished in this mode never
  // touch the saved records.
  const guide = {
    on: false,
    x: 0,
    y: 0,
    facing: 1,
    state: 'idle', // idle | walk | climb | jump | wait
    cloud: null,
    ladder: null,
    path: [],
    step: 0,
    jump: null,
    trail: [],
    phase: 0,
    bob: 0,
    waitFor: 0,
    lostFor: 0,
  };

  const skyStars = [];

  /* ------------------------------------------------------------
     resize
     ------------------------------------------------------------ */
  function resize() {
    const oldW = W;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(320, window.innerWidth);
    H = Math.max(420, window.innerHeight);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    if (oldW > 0 && Math.abs(oldW - W) > 1 && world.clouds.length) {
      const fx = W / oldW;
      for (const c of world.clouds) {
        c.x *= fx;
        c.w *= fx;
      }
      for (const l of world.ladders) l.x *= fx;
      for (const s of world.stars) s.x *= fx;
      for (const p of world.particles) p.x *= fx;
      player.x *= fx;
      if (gen.lastAnchor) {
        gen.lastAnchor.cx *= fx;
        gen.lastAnchor.left *= fx;
        gen.lastAnchor.right *= fx;
        gen.lastAnchor.w *= fx;
      }
    }

    buildSkyStars();
    buildMotes();

    if (game.mode === 'start') {
      game.cameraY = -H * 0.64;
      if (gen.lastAnchor) player.x = gen.lastAnchor.cx;
    }

    // Rotating into landscape revives a persisted help mode.
    if (!guide.on && guidePersisted() && isLandscape()) {
      guide.on = true;
      if (els.guideChip) els.guideChip.classList.remove('hidden');
      if (game.mode === 'playing') guideResetToPlayer();
    }
  }

  function buildSkyStars() {
    skyStars.length = 0;
    const count = Math.round(clamp((W * H) / 12000, 70, 150));
    let seed = 91357;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      skyStars.push({
        x: rnd(),
        y: rnd(),
        size: rand(0.45, 1.9),
        phase: rnd() * TAU,
        speed: rand(0.35, 1.2),
        depth: rand(0.03, 0.15),
        warm: rnd() < 0.18,
      });
    }
  }

  function buildMotes() {
    world.motes.length = 0;
    const count = Math.round(clamp((W * H) / 52000, 14, 40));
    for (let i = 0; i < count; i++) {
      world.motes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: rand(-4, 4),
        vy: rand(5, 18),
        size: rand(0.7, 2.2),
        alpha: rand(0.06, 0.24),
        phase: Math.random() * TAU,
      });
    }
  }

  /* ------------------------------------------------------------
     audio
     ------------------------------------------------------------ */
  const audio = (() => {
    let ac = null;
    let master = null;
    let muted = false;

    function ensure() {
      if (muted) return null;
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = 0.55;
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }

    function tone(freq, freqEnd, dur, type, vol, delay) {
      const a = ensure();
      if (!a) return;
      const t0 = a.currentTime + (delay || 0);
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (freqEnd && freqEnd !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }

    return {
      ensure,
      get muted() { return muted; },
      setMuted(v) {
        muted = v;
        if (master) master.gain.value = v ? 0 : 0.55;
      },
      jump() { tone(300, 560, 0.16, 'triangle', 0.045, 0); },
      land() { tone(165, 95, 0.13, 'sine', 0.05, 0); },
      step() { tone(520, 460, 0.045, 'triangle', 0.014, 0); },
      star() {
        tone(880, 880, 0.16, 'sine', 0.045, 0);
        tone(1320, 1320, 0.24, 'sine', 0.035, 0.055);
      },
      grab() { tone(420, 500, 0.08, 'triangle', 0.022, 0); },
      magnet() {
        tone(620, 880, 0.2, 'triangle', 0.04, 0);
        tone(880, 1180, 0.22, 'sine', 0.03, 0.08);
      },
      feather() {
        tone(760, 1080, 0.32, 'sine', 0.035, 0);
        tone(1040, 1350, 0.35, 'sine', 0.025, 0.09);
      },
      over() {
        tone(330, 250, 0.28, 'triangle', 0.05, 0);
        tone(250, 130, 0.55, 'sine', 0.055, 0.18);
        tone(130, 60, 0.75, 'sine', 0.04, 0.42);
      },
      start() {
        tone(392, 523, 0.18, 'sine', 0.035, 0);
        tone(523, 784, 0.3, 'sine', 0.03, 0.12);
      },
    };
  })();

  /* ------------------------------------------------------------
     input
     ------------------------------------------------------------ */
  const jumpKeys = new Set();

  function refreshJumpHeld() {
    input.jumpHeld = jumpKeys.size > 0;
  }

  function pressJumpKey(key) {
    jumpKeys.add(key);
    refreshJumpHeld();
  }

  function releaseJumpKey(key) {
    jumpKeys.delete(key);
    refreshJumpHeld();
  }

  function clearInput() {
    input.left = false;
    input.right = false;
    input.up = false;
    input.down = false;
    input.jumpPressed = false;
    jumpKeys.clear();
    refreshJumpHeld();
    joystick.active = false;
    joystick.pointerId = null;
    resetJoystickVisual();
  }

  const cheatBuffer = [];

  function keyDown(e) {
    const code = e.code;
    const blocked = [
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
      'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyP', 'KeyR', 'Escape', 'Enter',
    ];
    if (blocked.includes(code)) e.preventDefault();
    if (e.repeat) return;

    // Hidden landscape cheat code. It is intentionally never shown in the UI.
    // The keystroke that completes the phrase is swallowed so the trailing "p"
    // never opens the pause menu; a later P press pauses as usual.
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key && e.key.length === 1) {
      cheatBuffer.push(e.key.toLowerCase());
      while (cheatBuffer.length > 4) cheatBuffer.shift();
      if (cheatBuffer.join('') === 'help') {
        cheatBuffer.length = 0;
        activateGuide();
        return;
      }
    }

    audio.ensure();

    if (game.mode === 'start') {
      // Any key starts the run, so landscape play never needs the mouse.
      if (code === 'Tab' || code === 'F5' || code === 'F12') return;
      startGame();
      return;
    }
    if (game.mode === 'over') {
      if (code === 'Space' || code === 'KeyR' || code === 'Enter') startGame();
      return;
    }
    if (game.mode === 'paused') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Space') resumeGame();
      return;
    }
    if (game.mode !== 'playing') return;

    if (code === 'KeyP' || code === 'Escape') {
      pauseGame();
      return;
    }

    if (code === 'ArrowLeft' || code === 'KeyA') input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = true;
    if (code === 'ArrowDown' || code === 'KeyS') input.down = true;
    if (code === 'ArrowUp' || code === 'KeyW') {
      input.up = true;
      if (!player.climbing) input.jumpPressed = true;
      pressJumpKey(code);
    }
    if (code === 'Space') {
      input.jumpPressed = true;
      pressJumpKey(code);
    }
  }

  function keyUp(e) {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = false;
    if (code === 'ArrowDown' || code === 'KeyS') input.down = false;
    if (code === 'ArrowUp' || code === 'KeyW') {
      input.up = false;
      releaseJumpKey(code);
    }
    if (code === 'Space') releaseJumpKey(code);
  }

  function resetJoystickVisual() {
    input.joyX = 0;
    input.joyY = 0;
    joystick.wasJump = false;
    joystick.active = false;
    joystick.pointerId = null;
    if (els.touch) els.touch.classList.remove('active');
    if (els.joystick) {
      els.joystick.classList.remove('active');
      els.joystick.style.left = '';
      els.joystick.style.top = '';
    }
    if (els.joystickKnob) {
      els.joystickKnob.style.transform = 'translate(-50%, -50%)';
    }
  }

  function bindTouchControls() {
    bindJoystick();
  }

  function updateJoystick(clientX, clientY) {
    const dx0 = clientX - joystick.centerX;
    const dy0 = clientY - joystick.centerY;
    const len = Math.hypot(dx0, dy0);
    const max = joystick.radius;
    let nx = 0;
    let ny = 0;
    if (len > 0.001) {
      const capped = Math.min(len, max);
      nx = (dx0 / len) * (capped / max);
      ny = (dy0 / len) * (capped / max);
    }
    const dx = nx * max;
    const dy = ny * max;

    if (els.joystickKnob) {
      els.joystickKnob.style.transform =
        'translate(-50%, -50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    }

    input.joyX = clamp(nx, -1, 1);
    input.joyY = clamp(ny, -1, 1);

    const dead = 0.22;
    input.left = input.joyX < -dead;
    input.right = input.joyX > dead;
    input.up = input.joyY < -0.28;
    input.down = input.joyY > 0.32;

    const absX = Math.abs(input.joyX);
    const absY = Math.abs(input.joyY);

    // On a ladder, a mostly vertical push keeps the player centered. Only a
    // clearly sideways drag (more than roughly 32 degrees off vertical) moves
    // off the rope.
    if (player.climbing && (input.up || input.down) && absX < absY * 0.62) {
      input.left = false;
      input.right = false;
    }

    // While walking, a shallow upward diagonal must not fire a jump.
    // Touch screens have no space bar, so there the wedge is wider: dragging
    // sideways and then pulling up (from about 30 degrees) also jumps, which
    // keeps gap hops possible while still moving.
    const touchUi = isTouchUi();
    const wedge = touchUi ? 0.55 : 0.92;
    const jumpIntent = input.joyY < -0.4 && absY > absX * wedge;
    if (game.mode === 'playing' && jumpIntent && !joystick.wasJump && !player.climbing) {
      input.jumpPressed = true;
    }
    joystick.wasJump = jumpIntent;
  }

  function bindJoystick() {
    if (!els.touch || !els.joystick) return;

    const down = (e) => {
      e.preventDefault();
      if (game.mode !== 'playing' || joystick.active) return;
      audio.ensure();
      joystick.active = true;
      joystick.pointerId = e.pointerId;
      joystick.centerX = e.clientX;
      joystick.centerY = e.clientY;
      joystick.radius = (els.joystick.offsetWidth || 104) * 0.28;
      els.joystick.style.left = e.clientX + 'px';
      els.joystick.style.top = e.clientY + 'px';
      els.joystick.classList.add('active');
      els.touch.classList.add('active');
      try {
        els.touch.setPointerCapture(e.pointerId);
      } catch (err) {
        /* pointer capture is best effort */
      }
      updateJoystick(e.clientX, e.clientY);
    };

    const move = (e) => {
      if (!joystick.active || e.pointerId !== joystick.pointerId) return;
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
    };

    const up = (e) => {
      if (!joystick.active || (e && e.pointerId !== joystick.pointerId)) return;
      if (e) e.preventDefault();
      input.left = false;
      input.right = false;
      input.up = false;
      input.down = false;
      resetJoystickVisual();
      try {
        els.touch.releasePointerCapture(e.pointerId);
      } catch (err) {
        /* pointer capture is best effort */
      }
    };

    els.touch.addEventListener('pointerdown', down);
    els.touch.addEventListener('pointermove', move);
    els.touch.addEventListener('pointerup', up);
    els.touch.addEventListener('pointercancel', up);
    els.touch.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /* ------------------------------------------------------------
     world generation
     ------------------------------------------------------------ */
  function resetWorld() {
    world.clouds.length = 0;
    world.ladders.length = 0;
    world.stars.length = 0;
    world.items.length = 0;
    world.particles.length = 0;

    player.x = W / 2;
    player.y = 0;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.grounded = true;
    player.ground = null;
    player.climbing = false;
    player.ladder = null;
    player.coyote = PHYS.coyote;
    player.jumpBuffer = 0;
    player.jumpCut = false;
    player.ladderLock = 0;
    player.walkPhase = 0;
    player.climbPhase = 0;
    player.squash = 0;
    player.stretch = 0;
    player.scarf.length = 0;
    player.stepTimer = 0;
    for (let i = 0; i < 13; i++) {
      player.scarf.push({ x: player.x, y: player.y - 30, sway: 0 });
    }

    game.cameraY = -H * 0.64;
    game.score = 0;
    game.meters = 0;
    game.maxAltitude = 0;
    game.starsCollected = 0;
    game.itemsCollected = 0;
    game.elapsed = 0;
    game.shake = 0;
    game.flash = 0;
    game.nearLadder = null;
    game.climbTick = 0;
    game.lastScore = -1;
    game.lastMeters = -1;
    game.lastStars = -1;
    game.bridgeHintShown = false;
    game.hintFaded = false;
    game.magnetTime = 0;
    game.featherTime = 0;
    game.starTotal = 0;
    game.starLedger.length = 0;

    gen.seed = Math.random() * 1e9;
    gen.rows = 0;
    gen.rowY = 0;
    gen.itemsSpawned = 0;
    gen.lastRowClouds = [];
    game.skyBestAltitude = game.bestAltitude;

    const baseW = clamp(W * 0.46, 230, 440);
    const base = {
      x: W / 2 - baseW / 2,
      y: 0,
      w: baseW,
      h: 52,
      seed: Math.random() * 1000,
      base: true,
      tint: 0.5,
      anchor: true,
    };
    world.clouds.push(base);
    gen.lastRowClouds = [base];
    gen.lastAnchor = {
      cx: base.x + base.w / 2,
      left: base.x,
      right: base.x + base.w,
      w: base.w,
      y: 0,
    };
    player.x = base.x + base.w / 2;
    player.y = 0;
    player.ground = base;

    ensureWorld();
    updateHud(true);
    updatePowerupHud();
  }

  function cloudAnchor(c) {
    return {
      cx: c.x + c.w / 2,
      left: c.x,
      right: c.x + c.w,
      w: c.w,
      y: c.y,
    };
  }

  function addLadderBetween(prev, cloud, avoidDistance) {
    const ladL = Math.max(prev.left, cloud.x) + 16;
    const ladR = Math.min(prev.right, cloud.x + cloud.w) - 16;
    let ladderX;
    if (ladR > ladL) ladderX = rand(ladL, ladR);
    else ladderX = clamp((cloud.x + cloud.w / 2 + prev.cx) / 2, cloud.x + 14, cloud.x + cloud.w - 14);

    const bottomY = prev.y != null ? prev.y : gen.rowY;
    if (avoidDistance) {
      for (const old of world.ladders) {
        if (Math.abs(old.top - cloud.y) < 2.5 &&
            Math.abs(old.bottom - bottomY) < 2.5 &&
            Math.abs(old.x - ladderX) < avoidDistance) {
          return null;
        }
      }
    }

    world.ladders.push({
      x: ladderX,
      top: cloud.y,
      bottom: bottomY,
      w: 30,
      seed: Math.random() * 1000,
    });
    return ladderX;
  }

  function addBranchLadders(prevClouds, newClouds, mainCloud) {
    if (!prevClouds || prevClouds.length < 1) return;
    let added = 0;
    const maxAdd = W >= 1100 ? 2 : 1;

    for (const cloud of newClouds) {
      if (added >= maxAdd) break;
      if (cloud === mainCloud) continue;

      let best = null;
      let bestOverlap = 0;
      for (const prevCloud of prevClouds) {
        const overlap = Math.min(prevCloud.x + prevCloud.w, cloud.x + cloud.w) -
          Math.max(prevCloud.x, cloud.x);
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          best = prevCloud;
        }
      }
      if (!best || bestOverlap < 58) continue;
      if (Math.random() > 0.62) continue;

      const prevAnchor = cloudAnchor(best);
      if (addLadderBetween(prevAnchor, cloud, 42)) added += 1;
    }
  }

  function addCompanionClouds(rowY, mainCloud, scale) {
    let target = 0;
    if (W >= 1900) target = 4;
    else if (W >= 1400) target = 3;
    else if (W >= 1000) target = 2;
    else if (W >= 760) target = 2;
    else if (W >= 540) target = 1;
    if (W < 760 && Math.random() < 0.38) target = 0;
    if (target === 0) return [];

    const extras = [];
    let leftEdge = mainCloud.x;
    let rightEdge = mainCloud.x + mainCloud.w;
    let side = Math.random() < 0.5 ? -1 : 1;

    for (let n = 0; n < target; n++) {
      let placed = false;
      for (let attempt = 0; attempt < 2 && !placed; attempt++) {
        let cw = clamp(rand(90, 132) * scale, 66, W * 0.24);
        const gap = rand(48, 82);
        let x;

        if (side === 1) {
          x = rightEdge + gap;
          if (x + cw > W - 16) {
            side = -1;
            continue;
          }
          rightEdge = x + cw;
        } else {
          x = leftEdge - gap - cw;
          if (x < 16) {
            side = 1;
            continue;
          }
          leftEdge = x;
        }

        extras.push({
          x,
          y: rowY + rand(-5, 5),
          w: cw,
          h: rand(34, 44),
          seed: Math.random() * 1000,
          tint: Math.random(),
          base: false,
          anchor: false,
          companion: true,
        });
        placed = true;
        side = -side;
      }
      if (!placed) break;
    }

    return extras;
  }

  function makeItem(type, x, y) {
    return {
      type,
      x,
      y,
      phase: Math.random() * TAU,
      spin: rand(-0.7, 0.7),
      r: 15,
      taken: false,
    };
  }

  function maybeSpawnItem(mainCloud, extras) {
    let type = null;
    let host = mainCloud;
    if (gen.itemsSpawned === 0) {
      if (gen.rows >= 4) type = 'magnet';
    } else if (gen.itemsSpawned === 1) {
      if (gen.rows >= 8) type = 'feather';
    } else if (Math.random() < 0.17) {
      type = Math.random() < 0.55 ? 'magnet' : 'feather';
      if (extras.length && Math.random() < 0.45) {
        host = extras[randInt(0, extras.length - 1)];
      }
    }
    if (!type) return;

    world.items.push(makeItem(
      type,
      host.x + host.w * rand(0.34, 0.66),
      host.y - rand(26, 36),
    ));
    gen.itemsSpawned += 1;
  }

  // A bridge row puts two clouds at almost the same height with a gap between
  // them. The rope arrives on one cloud, the next rope leaves from the other,
  // so the only way forward is a small horizontal jump.
  function tryBridgeRow(rowY, prev, scale) {
    if (gen.rows < 3 || W < 360) return false;

    let bW = clamp(rand(132, 190) * scale, 84, W * 0.44);
    let cW = clamp(rand(92, 134) * scale, 64, W * 0.36);
    let jumpGap = rand(62, 74);
    let pairW = bW + cW + jumpGap;

    if (pairW > W - 52) {
      const shrink = (W - 52) / pairW;
      bW = Math.max(84, bW * shrink);
      cW = Math.max(64, cW * shrink);
      jumpGap = Math.max(38, jumpGap * shrink);
      pairW = bW + cW + jumpGap;
    }
    if (pairW > W - 52) return false;

    const need = Math.min(64 * scale, bW * 0.62, prev.w * 0.64);
    const options = [];

    for (const side of [-1, 1]) {
      const offsetB = side === 1 ? 0 : cW + jumpGap;
      const offsetC = side === 1 ? bW + jumpGap : 0;
      const low = Math.max(16, prev.left + need - bW - offsetB);
      const high = Math.min(W - 16 - pairW, prev.right - need - offsetB);
      if (low <= high) options.push({ side, offsetB, offsetC, low, high });
    }

    if (!options.length) return false;

    const swayTarget = W / 2 + Math.sin(gen.rows * 0.57 + gen.seed * 0.013) * W * 0.24;
    let best = options[0];
    let bestDist = Infinity;
    for (const o of options) {
      const desired = clamp(swayTarget - pairW / 2, o.low, o.high);
      const dist = Math.abs(desired - (swayTarget - pairW / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = o;
      }
    }

    const desiredLeft = swayTarget - pairW / 2;
    const pairLeft = clamp(desiredLeft + rand(-12, 12), best.low, best.high);
    const bx = pairLeft + best.offsetB;
    const cx = pairLeft + best.offsetC;
    const cy = rowY + rand(-4, 9);

    const bridgeCloud = {
      x: bx,
      y: rowY,
      w: bW,
      h: rand(32, 40),
      seed: Math.random() * 1000,
      tint: Math.random(),
      base: false,
      anchor: false,
      bridge: true,
    };
    const landingCloud = {
      x: cx,
      y: cy,
      w: cW,
      h: rand(30, 38),
      seed: Math.random() * 1000,
      tint: Math.random(),
      base: false,
      anchor: true,
      bridge: true,
    };

    world.clouds.push(bridgeCloud, landingCloud);
    addLadderBetween(prev, bridgeCloud);

    const gapX = best.side === 1
      ? (bridgeCloud.x + bridgeCloud.w + landingCloud.x) / 2
      : (landingCloud.x + landingCloud.w + bridgeCloud.x) / 2;
    world.stars.push(makeStar(gapX, rowY - rand(23, 35), rowY));
    maybeSpawnItem(landingCloud, []);

    gen.lastRowClouds = [bridgeCloud, landingCloud];
    gen.lastAnchor = {
      cx: landingCloud.x + landingCloud.w / 2,
      left: landingCloud.x,
      right: landingCloud.x + landingCloud.w,
      w: landingCloud.w,
      y: landingCloud.y,
    };
    gen.rowY = landingCloud.y;
    return true;
  }

  function generateRow() {
    const diff = clamp(gen.rows / 58, 0, 1);
    const scale = clamp(W / 900, 0.62, 1.5);
    const prev = gen.lastAnchor;
    const gap = rand(88, 112) + diff * 14;
    const rowY = gen.rowY - gap;

    if (gen.rows >= 3 && Math.random() < 0.34) {
      if (tryBridgeRow(rowY, prev, scale)) {
        gen.rows += 1;
        return;
      }
    }

    let w = rand(132, 190) * scale;
    w = Math.min(w, W * 0.46);
    w = Math.max(w, 92);

    const need = Math.min(78 * scale, prev.w * 0.68, w * 0.68);
    const low = Math.max(prev.left + need - w / 2, 16 + w / 2);
    const high = Math.min(prev.right - need + w / 2, W - 16 - w / 2);

    // A gentle, deterministic sway keeps the route crossing the whole sky
    // instead of random-walking into a corner.
    const sway = Math.sin(gen.rows * 0.5 + gen.seed * 0.013) * W * 0.25;
    const targetCx = lerp(prev.cx + rand(-78, 78), W / 2 + sway, 0.34);

    let cx;
    if (low <= high) {
      cx = clamp(targetCx + rand(-16, 16), low, high);
    } else {
      cx = clamp(targetCx, 16 + w / 2, W - 16 - w / 2);
    }

    let left = clamp(cx - w / 2, 16, W - w - 16);
    let overlapL = Math.max(left, prev.left);
    let overlapR = Math.min(left + w, prev.right);

    // On very narrow screens keep the guaranteed route overlapping.
    if (overlapR - overlapL < 34) {
      const targetCx = clamp(prev.cx, 16 + w / 2, W - 16 - w / 2);
      left = targetCx - w / 2;
      overlapL = Math.max(left, prev.left);
      overlapR = Math.min(left + w, prev.right);
    }

    const cloud = {
      x: left,
      y: rowY,
      w,
      h: rand(41, 51),
      seed: Math.random() * 1000,
      tint: Math.random(),
      base: false,
      anchor: true,
    };
    world.clouds.push(cloud);
    addLadderBetween(prev, cloud);

    // A floating star above the main cloud, just out of easy reach.
    if (Math.random() < 0.62) {
      world.stars.push(makeStar(
        cloud.x + w * rand(0.28, 0.72),
        rowY - rand(28, 42),
        rowY,
      ));
    }

    // Landscape rows get extra clouds at the same elevation, which creates
    // several optional routes instead of one narrow column.
    const extras = addCompanionClouds(rowY, cloud, scale);
    for (const extra of extras) {
      world.clouds.push(extra);
      if (Math.random() < 0.55) {
        world.stars.push(makeStar(
          extra.x + extra.w * rand(0.32, 0.68),
          extra.y - rand(26, 38),
          extra.y,
        ));
      }
    }

    // Besides the guaranteed main rope, connect a couple of the side clouds
    // to the row below. At least the anchor rope always remains climbable.
    addBranchLadders(gen.lastRowClouds, [cloud, ...extras], cloud);
    maybeSpawnItem(cloud, extras);

    gen.lastRowClouds = [cloud, ...extras];
    gen.lastAnchor = {
      cx: cloud.x + cloud.w / 2,
      left: cloud.x,
      right: cloud.x + cloud.w,
      w: cloud.w,
      y: cloud.y,
    };
    gen.rowY = rowY;
    gen.rows += 1;
  }

  /* ------------------------------------------------------------
     star ledger (per-run collection rate)
     ------------------------------------------------------------ */
  // A star belongs to the row it floats over. The denominator of the run's
  // collection rate is every star whose row is at or below the highest row the
  // player reached; stars above that never count.
  function noteStarSpawn(levelY) {
    if (-levelY <= game.maxAltitude + 1) {
      game.starTotal += 1;
    } else {
      game.starLedger.push(levelY);
    }
  }

  function updateStarLedger() {
    if (!game.starLedger.length) return;
    const limit = game.maxAltitude + 1;
    for (let i = game.starLedger.length - 1; i >= 0; i--) {
      if (-game.starLedger[i] <= limit) {
        game.starTotal += 1;
        game.starLedger.splice(i, 1);
      }
    }
  }

  function starRateText() {
    if (game.starTotal <= 0) return '/';
    const pct = clamp((game.starsCollected / game.starTotal) * 100, 0, 100);
    return Math.round(pct) + '%';
  }

  function makeStar(x, y, levelY) {
    noteStarSpawn(levelY == null ? y : levelY);
    return {
      x,
      y,
      phase: Math.random() * TAU,
      spin: rand(-0.7, 0.7),
      r: rand(10.5, 13),
      taken: false,
    };
  }

  function ensureWorld() {
    if (!gen.lastAnchor) return;
    // The ghost can travel well above the player, so generate a deeper buffer
    // while help mode is on to keep its route from running into thin air.
    const lead = guide.on ? 1200 : 350;
    const guardMax = guide.on ? 420 : 200;
    let guard = 0;
    while (gen.rowY > game.cameraY - lead && guard < guardMax) {
      generateRow();
      guard += 1;
    }
    pruneWorld();
  }

  function pruneWorld() {
    world.clouds = world.clouds.filter((c) => c.y - game.cameraY < H + 280);
    world.ladders = world.ladders.filter((l) => l.bottom - game.cameraY < H + 360);
    world.stars = world.stars.filter((s) => !s.taken && s.y - game.cameraY < H + 240);
    world.items = world.items.filter((i) => !i.taken && i.y - game.cameraY < H + 240);
    if (player.ground && !world.clouds.includes(player.ground)) {
      player.ground = null;
    }
  }

  /* ------------------------------------------------------------
     particles
     ------------------------------------------------------------ */
  function spawnParticle(p) {
    if (world.particles.length > 280) world.particles.shift();
    world.particles.push({
      x: p.x,
      y: p.y,
      vx: p.vx || 0,
      vy: p.vy || 0,
      gravity: p.gravity || 0,
      drag: p.drag == null ? 1 : p.drag,
      life: p.life || 0.6,
      maxLife: p.life || 0.6,
      size: p.size || 2,
      color: p.color || '#ffffff',
      kind: p.kind || 'dot',
      rot: p.rot || 0,
      vr: p.vr || 0,
      text: p.text || '',
    });
  }

  function dust(x, y, count, power, color) {
    for (let i = 0; i < count; i++) {
      const a = rand(Math.PI * 1.05, Math.PI * 1.95);
      const s = rand(20, power);
      spawnParticle({
        x: x + rand(-8, 8),
        y: y + rand(-3, 2),
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.55,
        gravity: -30,
        drag: 0.9,
        life: rand(0.35, 0.75),
        size: rand(1.5, 4.2),
        color: color || 'rgba(255,255,255,0.75)',
        kind: 'dot',
      });
    }
  }

  function sparkle(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const s = rand(30, 150);
      spawnParticle({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        gravity: 45,
        drag: 0.92,
        life: rand(0.35, 0.9),
        size: rand(1.2, 3.2),
        color: color || '#ffd98a',
        kind: 'spark',
        rot: Math.random() * TAU,
        vr: rand(-5, 5),
      });
    }
  }

  function ring(x, y, color) {
    spawnParticle({
      x,
      y,
      life: 0.42,
      maxLife: 0.42,
      size: 7,
      color: color || 'rgba(255,255,255,0.8)',
      kind: 'ring',
    });
  }

  /* ------------------------------------------------------------
     game flow
     ------------------------------------------------------------ */
  function loadBest() {
    const v = parseInt(store.get('cloudladder.best.v3', '0'), 10);
    return Number.isFinite(v) ? v : 0;
  }

  function saveBest(v) {
    store.set('cloudladder.best.v3', v);
  }

  function loadBestAltitude() {
    const v = parseFloat(store.get('cloudladder.bestAltitude.v3', '0'));
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }

  function saveBestAltitude(v) {
    store.set('cloudladder.bestAltitude.v3', Math.round(v));
  }

  // Bumping the storage version clears every older record on every device, as
  // requested. The v3 keys start empty.
  function clearLegacyRecords() {
    store.remove('cloudladder.best.v1');
    store.remove('cloudladder.bestAltitude.v1');
    store.remove('cloudladder.best.v2');
    store.remove('cloudladder.bestAltitude.v2');
  }

  clearLegacyRecords();
  game.best = loadBest();
  game.bestAltitude = loadBestAltitude();
  game.skyBestAltitude = game.bestAltitude;

  function refreshBestLabels() {
    els.startBest.textContent = formatScore(game.best);
    els.overBest.textContent = formatScore(game.best);
  }

  function applyStorageState() {
    if (store.available) return;
    if (els.storageWarn) els.storageWarn.classList.remove('hidden');
    if (els.storageWarnOver) els.storageWarnOver.classList.remove('hidden');
  }

  function showHud(show) {
    els.hud.style.opacity = show ? '1' : '0';
    document.getElementById('altitudeRail').style.opacity = show ? '0.8' : '0';
    document.getElementById('hint').style.opacity = show ? '1' : '0';
  }

  function syncBodyMode() {
    document.body.classList.toggle('is-playing', game.mode === 'playing');
  }

  function setupAttract() {
    game.mode = 'start';
    clearInput();
    resetWorld();
    game.cameraY = -H * 0.64;
    player.grounded = false;
    player.x = gen.lastAnchor ? gen.lastAnchor.cx : W / 2;
    showHud(false);
    syncBodyMode();
    els.startScreen.classList.remove('hidden');
    els.gameoverScreen.classList.add('hidden');
    els.pauseScreen.classList.add('hidden');
    refreshBestLabels();
  }

  function startGame() {
    audio.ensure();
    audio.start();
    clearInput();
    resetWorld();
    game.mode = 'playing';
    showHud(true);
    syncBodyMode();
    document.getElementById('hint').style.opacity = '1';
    game.hintFaded = false;
    els.startScreen.classList.add('hidden');
    els.gameoverScreen.classList.add('hidden');
    els.pauseScreen.classList.add('hidden');
    showToast('云海正在下沉 · 向上', 1700);
    resetGuideForRun();
  }

  function pauseGame() {
    if (game.mode !== 'playing') return;
    game.mode = 'paused';
    clearInput();
    syncBodyMode();
    els.pauseScreen.classList.remove('hidden');
  }

  function resumeGame() {
    if (game.mode !== 'paused') return;
    game.mode = 'playing';
    clearInput();
    syncBodyMode();
    els.pauseScreen.classList.add('hidden');
  }

  function gameOver() {
    if (game.mode !== 'playing') return;
    game.mode = 'over';
    clearInput();
    syncBodyMode();
    audio.over();
    game.shake = Math.max(game.shake, 13);
    game.flash = 0.5;

    if (guide.on) {
      // Cheat runs never touch the records and never claim a new best.
      els.recordTag.classList.add('hidden');
    } else if (game.score > game.best) {
      game.best = game.score;
      saveBest(game.best);
      els.recordTag.classList.remove('hidden');
    } else {
      els.recordTag.classList.add('hidden');
    }

    if (!guide.on && game.maxAltitude > game.bestAltitude) {
      game.bestAltitude = game.maxAltitude;
      saveBestAltitude(game.bestAltitude);
    }

    els.finalScore.textContent = formatScore(game.score);
    els.finalAlt.textContent = formatScore(Math.floor(game.maxAltitude / 8)) + ' m';
    els.finalStars.textContent = String(game.starsCollected);
    els.finalStarRate.textContent = starRateText();
    els.finalStarRate.title = game.starTotal > 0
      ? '采到 ' + game.starsCollected + ' / 本局到达高度内共 ' + game.starTotal + ' 颗'
      : '本局到达的高度内没有星星';
    els.finalTime.textContent = game.elapsed.toFixed(1) + 's';
    refreshBestLabels();

    window.setTimeout(() => {
      if (game.mode === 'over') els.gameoverScreen.classList.remove('hidden');
    }, 380);
  }

  let toastTimer = 0;
  function showToast(text, ms) {
    els.toast.textContent = text;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('show');
    }, ms || 1400);
  }

  function updateHud(force) {
    if (game.lastScore !== game.score || force) {
      els.scoreValue.textContent = formatScore(game.score);
      game.lastScore = game.score;
    }
    if (game.lastMeters !== game.meters || game.lastStars !== game.starsCollected || force) {
      els.scoreSub.textContent =
        '海拔 ' + formatScore(game.meters) + ' m　·　★ ' + game.starsCollected;
      game.lastMeters = game.meters;
      game.lastStars = game.starsCollected;
    }
  }

  function updateScore() {
    if (player.y < 0) {
      game.maxAltitude = Math.max(game.maxAltitude, -player.y);
    }
    updateStarLedger();
    game.meters = Math.floor(game.maxAltitude / 8);
    game.score = game.meters + game.starsCollected * 20;
    updateHud(false);
  }

  function maybeShowBridgeHint() {
    if (game.bridgeHintShown) return;
    const ground = player.ground;
    if (player.grounded && ground && ground.bridge && !ground.anchor) {
      game.bridgeHintShown = true;
      showToast(
        isTouchUi()
          ? '前方断口 · 拖住方向再往上拖跳过'
          : '前方断口 · 按住方向 + 空格跳过去',
        2200,
      );
    }
  }

  /* ------------------------------------------------------------
     player
     ------------------------------------------------------------ */
  function findLadder(canUp, canDown) {
    if (player.ladderLock > 0) return null;
    let best = null;
    let bestD = Infinity;
    for (const l of world.ladders) {
      if (Math.abs(player.x - l.x) > 29) continue;
      if (player.y < l.top - 26 || player.y > l.bottom + 18) continue;
      if (canUp && player.y > l.top + 3) {
        const d = Math.abs(player.x - l.x) + Math.abs(player.y - l.top);
        if (d < bestD) {
          bestD = d;
          best = l;
        }
      }
      if (canDown && player.y < l.bottom - 3) {
        const d = Math.abs(player.x - l.x) + Math.abs(player.y - l.bottom);
        if (d < bestD) {
          bestD = d;
          best = l;
        }
      }
    }
    return best;
  }

  function startClimb(ladder) {
    player.climbing = true;
    player.ladder = ladder;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.ground = null;
    player.jumpBuffer = 0;
    player.jumpCut = false;
    player.ladderLock = 0;
    player.x = ladder.x;
    player.y = clamp(player.y, ladder.top, ladder.bottom);
    player.climbPhase = 0;
    game.climbTick = 0;
    audio.grab();
    ring(ladder.x, player.y - 20, 'rgba(255,224,170,0.75)');
  }

  function finishClimb(y) {
    player.y = y;
    player.climbing = false;
    player.ladder = null;
    player.vx = 0;
    player.vy = 0;
    player.grounded = true;
    player.coyote = PHYS.coyote;
    player.ladderLock = 0.24;
    player.squash = 0.12;
    dust(player.x, player.y, 4, 46, 'rgba(255,255,255,0.6)');
  }

  function dropFromLadder(side) {
    player.climbing = false;
    player.ladder = null;
    player.vx = side * 138;
    player.vy = 0;
    player.grounded = false;
    player.ground = null;
    player.ladderLock = 0.34;
    player.jumpCut = true;
    player.stretch = 0.08;
    dust(player.x, player.y, 3, 36, 'rgba(255,255,255,0.55)');
    ring(player.x, player.y - 18, 'rgba(255,255,255,0.34)');
  }

  function jumpOffLadder() {
    const side = input.left ? -1 : input.right ? 1 : player.facing;
    player.climbing = false;
    player.ladder = null;
    player.vy = -306;
    player.vx = side * 152;
    player.facing = side;
    player.y -= 2;
    player.grounded = false;
    player.jumpCut = false;
    player.ladderLock = 0.34;
    player.stretch = 0.22;
    audio.jump();
    ring(player.x, player.y - 18, 'rgba(255,255,255,0.55)');
  }

  function doJump() {
    player.vy = PHYS.jumpVelocity;
    player.grounded = false;
    player.ground = null;
    player.coyote = 0;
    player.jumpBuffer = 0;
    player.jumpCut = false;
    player.stretch = 0.24;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      player.facing = dir;
      if (Math.abs(player.vx) < 175) player.vx = dir * 175;
    }
    audio.jump();
    dust(player.x, player.y, 5, 70, 'rgba(255,255,255,0.75)');
    ring(player.x, player.y, 'rgba(255,240,210,0.45)');
  }

  function updatePlayer(dt) {
    player.coyote = Math.max(0, player.coyote - dt);
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
    player.ladderLock = Math.max(0, player.ladderLock - dt);
    player.squash = moveToward(player.squash, 0, dt * 2.8);
    player.stretch = moveToward(player.stretch, 0, dt * 2.8);

    if (input.jumpPressed) {
      player.jumpBuffer = PHYS.jumpBuffer;
    }

    if (player.climbing) {
      if (input.jumpPressed) {
        jumpOffLadder();
      } else {
        const ladder = player.ladder;
        if (!ladder) {
          player.climbing = false;
        } else {
          const dir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
          const hdir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          player.vy = dir * PHYS.climbSpeed;
          player.y += player.vy * dt;

          if (hdir !== 0) {
            player.x += hdir * 96 * dt;
            player.facing = hdir;
            if (Math.abs(player.x - ladder.x) > ladder.w * 0.5 + 8) {
              dropFromLadder(hdir);
              return;
            }
          } else {
            player.x = lerp(player.x, ladder.x, Math.min(1, dt * 16));
          }

          if (dir !== 0) {
            player.climbPhase += dt * 9.5;
            game.climbTick -= dt;
            if (game.climbTick <= 0) {
              game.climbTick = 0.19;
              audio.step();
            }
          } else {
            player.climbPhase += dt * 1.4;
          }

          if (dir < 0 && player.y <= ladder.top + 0.4) {
            finishClimb(ladder.top);
          } else if (dir > 0 && player.y >= ladder.bottom - 0.4) {
            finishClimb(ladder.bottom);
          } else {
            player.y = clamp(player.y, ladder.top, ladder.bottom);
          }
        }
      }
      return;
    }

    const upLadder = input.up || input.down ? findLadder(input.up, input.down) : null;
    game.nearLadder = findLadder(true, true);
    if (upLadder) {
      startClimb(upLadder);
      return;
    }

    if (player.jumpBuffer > 0 && (player.grounded || player.coyote > 0)) {
      doJump();
    }

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const wasGrounded = player.grounded;
    if (dir !== 0) {
      const accel = wasGrounded ? PHYS.groundAccel : PHYS.airAccel;
      player.vx += dir * accel * dt;
      if (Math.abs(player.vx) > PHYS.moveSpeed) {
        player.vx = Math.sign(player.vx) * PHYS.moveSpeed;
      }
      player.facing = dir;
    } else {
      const friction = wasGrounded ? PHYS.groundFriction : PHYS.airFriction;
      player.vx = moveToward(player.vx, 0, friction * dt);
    }

    player.x += player.vx * dt;
    const edge = PHYS.playerW / 2 + 2;
    if (player.x < edge) {
      player.x = edge;
      player.vx = 0;
    } else if (player.x > W - edge) {
      player.x = W - edge;
      player.vx = 0;
    }

    if (wasGrounded) player.coyote = PHYS.coyote;
    player.grounded = false;
    player.vy = Math.min(player.vy + PHYS.gravity * dt, PHYS.maxFall);

    // The feather suspends falling. Climbing is handled earlier, so going
    // down a ladder still works normally while it is active.
    if (game.featherTime > 0 && !wasGrounded && player.vy > 0) {
      player.vy = 0;
    }

    const prevFeet = player.y;
    player.y += player.vy * dt;

    if (player.vy >= 0) {
      let landing = null;
      const halfW = PHYS.playerW / 2;
      for (const c of world.clouds) {
        if (player.x + halfW * 0.72 < c.x || player.x - halfW * 0.72 > c.x + c.w) continue;
        if (prevFeet <= c.y + 1.5 && player.y >= c.y - 0.5) {
          if (!landing || c.y < landing.y) landing = c;
        }
      }
      if (landing) {
        const impact = player.vy;
        player.y = landing.y;
        player.vy = 0;
        player.grounded = true;
        player.ground = landing;
        player.coyote = PHYS.coyote;
        if (impact > 145) {
          player.squash = clamp(impact / 1150, 0.08, 0.42);
          const power = clamp(impact * 0.16, 45, 160);
          dust(player.x, player.y, impact > 420 ? 9 : 5, power, 'rgba(255,255,255,0.78)');
          audio.land();
          if (impact > 560) game.shake = Math.max(game.shake, 4.5);
        }
      }
    }

    if (!input.jumpHeld && player.vy < -115 && !player.jumpCut) {
      player.vy *= 0.55;
      player.jumpCut = true;
    }

    if (player.grounded && Math.abs(player.vx) > 55) {
      player.walkPhase += dt * (6.8 + Math.abs(player.vx) * 0.045);
      player.stepTimer = (player.stepTimer || 0) - dt;
      if (player.stepTimer <= 0) {
        player.stepTimer = 0.24;
        audio.step();
        if (Math.random() < 0.6) {
          dust(player.x - player.facing * 4, player.y, 1, 26, 'rgba(255,255,255,0.42)');
        }
      }
    } else if (player.grounded) {
      player.walkPhase += dt * 1.2;
    }

    if (!wasGrounded && player.grounded && player.vy === 0) {
      // landing handled above
    }
  }

  function updateScarf(dt) {
    const neckX = player.x - player.facing * 1.5;
    const neckY = player.y - 30 + Math.sin(game.time * 2.2 + player.idle) * 0.8;
    const last = player.scarf[0];
    if (!last || Math.abs(last.x - neckX) > 1.2 || Math.abs(last.y - neckY) > 1.2) {
      player.scarf.unshift({ x: neckX, y: neckY, sway: 0 });
    }
    while (player.scarf.length > 13) player.scarf.pop();
    for (let i = 0; i < player.scarf.length; i++) {
      const p = player.scarf[i];
      const t = i / Math.max(1, player.scarf.length - 1);
      p.sway = Math.sin(game.time * 5.4 - i * 0.6) * (1.8 + i * 0.42) - player.vx * 0.03 * t;
    }
  }

  function collectStars() {
    const cx = player.x;
    const cy = player.y - 21;
    for (const s of world.stars) {
      if (s.taken) continue;
      const dx = s.x - cx;
      const dy = s.y - cy;
      if (dx * dx + dy * dy < 31 * 31) {
        s.taken = true;
        game.starsCollected += 1;
        game.flash = Math.max(game.flash, 0.22);
        audio.star();
        sparkle(s.x, s.y, 15, '#ffe09a');
        spawnParticle({
          x: s.x,
          y: s.y - 8,
          vy: -38,
          life: 0.95,
          maxLife: 0.95,
          size: 12,
          color: '#ffe4a6',
          kind: 'text',
          text: '+20',
          drag: 0.98,
        });
        updateScore();
      }
    }
  }

  function collectItems() {
    const cx = player.x;
    const cy = player.y - 21;
    for (const item of world.items) {
      if (item.taken) continue;
      const dx = item.x - cx;
      const dy = item.y - cy;
      if (dx * dx + dy * dy > ITEM.pickupRadius * ITEM.pickupRadius) continue;

      item.taken = true;
      game.itemsCollected += 1;
      game.flash = Math.max(game.flash, 0.2);

      if (item.type === 'magnet') {
        game.magnetTime = Math.max(game.magnetTime, ITEM.magnetDuration);
        audio.magnet();
        sparkle(item.x, item.y, 18, '#86ecff');
        spawnParticle({
          x: item.x, y: item.y - 10, vy: -42, life: 1.05, maxLife: 1.05,
          size: 12, color: '#9df2ff', kind: 'text', text: '磁铁!', drag: 0.98,
        });
        showToast('磁铁 · 星光会被吸过来', 1600);
      } else {
        game.featherTime = Math.max(game.featherTime, ITEM.featherDuration);
        audio.feather();
        sparkle(item.x, item.y, 18, '#fff1c2');
        spawnParticle({
          x: item.x, y: item.y - 10, vy: -42, life: 1.05, maxLife: 1.05,
          size: 12, color: '#fff2c8', kind: 'text', text: '羽毛!', drag: 0.98,
        });
        showToast('羽毛 · 踩空不会下落', 1600);
      }
    }
  }

  function updatePowerups(dt) {
    if (game.magnetTime > 0) {
      game.magnetTime = Math.max(0, game.magnetTime - dt);
      const px = player.x;
      const py = player.y - 21;
      for (const s of world.stars) {
        if (s.taken) continue;
        const dx = px - s.x;
        const dy = py - s.y;
        const d = Math.hypot(dx, dy);
        if (d > ITEM.magnetRange || d < 2) continue;
        const pull = ITEM.magnetPull * (0.45 + 0.55 * (1 - d / ITEM.magnetRange));
        s.x += (dx / d) * pull * dt;
        s.y += (dy / d) * pull * dt;
        if (Math.random() < 0.045) {
          spawnParticle({
            x: s.x, y: s.y, vx: dx * 0.2, vy: dy * 0.2, life: 0.35,
            maxLife: 0.35, size: rand(1, 2.4), color: 'rgba(130,232,255,0.8)', kind: 'dot',
          });
        }
      }
    }

    if (game.featherTime > 0) {
      game.featherTime = Math.max(0, game.featherTime - dt);
      if (!player.grounded && !player.climbing && Math.random() < 0.16) {
        spawnParticle({
          x: player.x + rand(-12, 12),
          y: player.y - rand(8, 34),
          vx: rand(-8, 8),
          vy: rand(6, 18),
          life: rand(0.4, 0.8),
          maxLife: 0.8,
          size: rand(1, 2.4),
          color: 'rgba(255,246,214,0.75)',
          kind: 'dot',
        });
      }
    }

    updatePowerupHud();
  }

  function updatePowerupHud() {
    const m = game.magnetTime;
    const f = game.featherTime;
    if (m > 0) {
      els.powerMagnet.classList.remove('off');
      els.magnetTime.textContent = Math.ceil(m) + 's';
      els.magnetBar.style.width = ((m / ITEM.magnetDuration) * 100).toFixed(1) + '%';
    } else {
      els.powerMagnet.classList.add('off');
    }
    if (f > 0) {
      els.powerFeather.classList.remove('off');
      els.featherTime.textContent = Math.ceil(f) + 's';
      els.featherBar.style.width = ((f / ITEM.featherDuration) * 100).toFixed(1) + '%';
    } else {
      els.powerFeather.classList.add('off');
    }
  }

  /* ------------------------------------------------------------
     hidden guide ghost (landscape help mode)
     ------------------------------------------------------------ */
  function isLandscape() {
    return W > H + 40;
  }

  function isTouchUi() {
    return window.matchMedia('(hover: none), (pointer: coarse), (max-width: 860px)').matches;
  }

  function laddersFromCloud(cloud) {
    const out = [];
    if (!cloud) return out;
    for (const l of world.ladders) {
      if (Math.abs(l.bottom - cloud.y) > 4) continue;
      if (l.x < cloud.x - 8 || l.x > cloud.x + cloud.w + 8) continue;
      if (l.top > l.bottom - 12) continue;
      out.push(l);
    }
    return out;
  }

  function cloudAtTop(ladder) {
    for (const c of world.clouds) {
      if (Math.abs(c.y - ladder.top) > 4) continue;
      if (ladder.x < c.x - 4 || ladder.x > c.x + c.w + 4) continue;
      return c;
    }
    return null;
  }

  function jumpTargets(cloud) {
    const out = [];
    for (const c of world.clouds) {
      if (c === cloud) continue;
      if (c.y > cloud.y + 6 || c.y < cloud.y - 20) continue;
      const gap = c.x > cloud.x + cloud.w
        ? c.x - (cloud.x + cloud.w)
        : cloud.x - (c.x + c.w);
      if (gap <= 4 || gap > 94) continue;
      out.push({ cloud: c, gap });
    }
    return out;
  }

  // Dijkstra over clouds: ladders are the cheapest edges, a short hop to a
  // neighbouring cloud is the fallback. The goal is the highest anchor cloud
  // that is cheap to reach, because anchors always continue upward.
  function planGuideRoute(start) {
    if (!start) return [];
    const nodes = world.clouds.filter((c) => c.y > start.y - 1500 && c.y < start.y + 80);
    const index = new Map();
    for (let i = 0; i < nodes.length; i++) index.set(nodes[i], i);
    if (!index.has(start)) return [];

    const n = nodes.length;
    const dist = new Array(n).fill(Infinity);
    const prev = new Array(n).fill(-1);
    const prevEdge = new Array(n).fill(null);
    const done = new Array(n).fill(false);
    dist[index.get(start)] = 0;

    for (let k = 0; k < n; k++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!done[i] && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      }
      if (u < 0) break;
      done[u] = true;
      const cloud = nodes[u];

      for (const ladder of laddersFromCloud(cloud)) {
        const to = cloudAtTop(ladder);
        if (!to || !index.has(to)) continue;
        const v = index.get(to);
        const cost = (ladder.bottom - ladder.top) / 240 + 0.2;
        if (dist[u] + cost < dist[v]) {
          dist[v] = dist[u] + cost;
          prev[v] = u;
          prevEdge[v] = { type: 'ladder', ladder, from: cloud, to };
        }
      }

      for (const nb of jumpTargets(cloud)) {
        if (!index.has(nb.cloud)) continue;
        const v = index.get(nb.cloud);
        const cost = 0.85 + nb.gap / 300;
        if (dist[u] + cost < dist[v]) {
          dist[v] = dist[u] + cost;
          prev[v] = u;
          prevEdge[v] = { type: 'jump', from: cloud, to: nb.cloud, gap: nb.gap };
        }
      }
    }

    let goal = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      const c = nodes[i];
      if (!c.anchor) continue;
      if (c.y > start.y - 12) continue;
      if (!Number.isFinite(dist[i])) continue;
      const score = dist[i] + Math.abs(c.y - start.y) / 820;
      if (score < bestScore) {
        bestScore = score;
        goal = i;
      }
    }
    if (goal < 0) return [];

    const steps = [];
    let cur = goal;
    let guard = 0;
    while (cur >= 0 && prevEdge[cur] && guard++ < 40) {
      steps.push(prevEdge[cur]);
      cur = prev[cur];
    }
    steps.reverse();
    return steps;
  }

  function guideResetToPlayer() {
    guide.trail.length = 0;
    guide.path = [];
    guide.step = 0;
    guide.ladder = null;
    guide.jump = null;
    guide.state = 'idle';
    guide.waitFor = 0;
    guide.lostFor = 0;
    guide.phase = 0;
    guide.x = player.x;
    guide.y = player.y;
    guide.facing = 1;
    guide.cloud = null;
    for (const c of world.clouds) {
      if (Math.abs(c.y - player.y) > 6) continue;
      if (player.x < c.x - 6 || player.x > c.x + c.w + 6) continue;
      guide.cloud = c;
    }
    if (!guide.cloud) guide.cloud = world.clouds.find((c) => c.base) || world.clouds[0] || null;
  }

  function findSupportCloud(x, y) {
    let best = null;
    let bestDy = 10;
    for (const c of world.clouds) {
      if (x < c.x - 10 || x > c.x + c.w + 10) continue;
      const dy = Math.abs(c.y - y);
      if (dy < bestDy) {
        bestDy = dy;
        best = c;
      }
    }
    return best;
  }

  function updateGuide(dt) {
    if (!guide.on) return;
    guide.phase += dt;
    guide.bob = Math.sin(guide.phase * 2.6) * 2.4;

    guide.trail.unshift({ x: guide.x, y: guide.y, facing: guide.facing });
    if (guide.trail.length > 30) guide.trail.pop();

    if (!isLandscape()) return;

    if (guide.cloud && !world.clouds.includes(guide.cloud)) {
      guide.cloud = findSupportCloud(guide.x, guide.y);
    }
    if (!guide.cloud) {
      guide.cloud = findSupportCloud(guide.x, guide.y);
      if (!guide.cloud) {
        // Drift down until a cloud is under the ghost again.
        guide.state = 'idle';
        guide.y += 120 * dt;
        return;
      }
      guide.y = guide.cloud.y;
    }

    const lead = player.y - guide.y; // positive when the ghost is above the player

    // The ghost owns a fixed lead band instead of racing off: full speed while
    // it is close, easing down between 200 and 330px, and hovering once it
    // holds the full distance. It never snaps to a new position.
    const pace = clamp(1 - (lead - 200) / 130, 0.2, 1);

    if (guide.state === 'wait') {
      guide.waitFor += dt;
      if (lead < 250) {
        guide.state = guide.path.length ? 'walk' : 'idle';
        guide.waitFor = 0;
      }
      return;
    }

    // Hovering is allowed on clouds and ladders but never in the middle of a
    // hop; the planned route is kept, so it resumes the moment the player
    // closes the gap.
    if (guide.state !== 'jump' && guide.state !== 'climb' && lead > 330) {
      guide.state = 'wait';
      guide.waitFor = 0;
      return;
    }
    if (guide.state === 'climb' && lead > 330 && pace <= 0.2) {
      guide.state = 'wait';
      guide.waitFor = 0;
      return;
    }

    if (!guide.path.length) {
      const steps = planGuideRoute(guide.cloud);
      if (steps.length) {
        guide.path = steps;
        guide.step = 0;
        guide.state = 'walk';
        guide.lostFor = 0;
      } else {
        guide.state = 'idle';
      }
      return;
    }

    const step = guide.path[guide.step];
    if (!step) {
      guide.path = [];
      guide.state = 'idle';
      return;
    }
    if (step.from !== guide.cloud) {
      guide.path = [];
      guide.step = 0;
      guide.state = 'idle';
      return;
    }

    if (guide.state === 'climb') {
      const ladder = guide.ladder;
      if (!ladder) {
        guide.state = 'walk';
        return;
      }
      guide.x = ladder.x;
      // Finish the current ladder quickly if the player is far behind, then
      // hover at the top instead of freezing mid-climb.
      guide.y -= 168 * (lead > 400 ? 1 : Math.max(0.3, pace)) * dt;
      guide.facing = 1;
      if (guide.y <= ladder.top + 0.5) {
        guide.y = ladder.top;
        guide.cloud = step.to;
        guide.ladder = null;
        guide.step += 1;
        guide.state = 'walk';
        if (guide.step >= guide.path.length) {
          guide.path = [];
          guide.step = 0;
          guide.state = 'idle';
        }
      }
      return;
    }

    if (guide.state === 'jump') {
      const j = guide.jump;
      if (!j) {
        guide.state = 'walk';
        return;
      }
      j.t += dt;
      const t = clamp(j.t / j.dur, 0, 1);
      guide.x = lerp(j.x0, j.x1, t);
      guide.y = lerp(j.y0, j.y1, t) - Math.sin(Math.PI * t) * j.arc;
      guide.facing = j.x1 >= j.x0 ? 1 : -1;
      if (t >= 1) {
        guide.cloud = step.to;
        guide.x = j.x1;
        guide.y = step.to.y;
        guide.jump = null;
        guide.step += 1;
        guide.state = 'walk';
        if (guide.step >= guide.path.length) {
          guide.path = [];
          guide.step = 0;
          guide.state = 'idle';
        }
      }
      return;
    }

    let targetX;
    if (step.type === 'ladder') {
      targetX = step.ladder.x;
    } else {
      const toMid = step.to.x + step.to.w / 2;
      const fromMid = guide.cloud.x + guide.cloud.w / 2;
      targetX = toMid >= fromMid
        ? guide.cloud.x + guide.cloud.w - 12
        : guide.cloud.x + 12;
    }

    const dx = targetX - guide.x;
    if (Math.abs(dx) < 3) {
      guide.x = targetX;
      if (step.type === 'ladder') {
        guide.state = 'climb';
        guide.ladder = step.ladder;
        guide.x = step.ladder.x;
      } else {
        const x1 = step.to.x + step.to.w / 2;
        const dist = Math.hypot(x1 - guide.x, step.to.y - guide.y);
        guide.state = 'jump';
        guide.jump = {
          x0: guide.x,
          y0: guide.y,
          x1,
          y1: step.to.y,
          t: 0,
          dur: clamp(dist / 300, 0.3, 0.58),
          arc: 30 + Math.abs(x1 - guide.x) * 0.12,
        };
      }
      return;
    }
    const speed = 244 * Math.max(0.22, pace);
    guide.x += Math.sign(dx) * Math.min(speed * dt, Math.abs(dx));
    guide.facing = dx >= 0 ? 1 : -1;
  }

  function setGuideEnabled(on) {
    if (on && !isLandscape()) return;
    guide.on = on;
    if (els.guideChip) els.guideChip.classList.toggle('hidden', !on);
    try {
      sessionStorage.setItem('cloudladder.help.v1', on ? '1' : '0');
    } catch (e) {
      /* session storage can be unavailable */
    }
    if (on) {
      guideResetToPlayer();
      showToast('辅助路线已开启 · 虚影只演示走法 · 不计纪录', 2600);
    } else {
      guide.trail.length = 0;
      showToast('辅助路线已关闭 · 成绩重新计入', 2000);
    }
  }

  function activateGuide() {
    setGuideEnabled(!guide.on);
  }

  function guidePersisted() {
    try {
      return sessionStorage.getItem('cloudladder.help.v1') === '1';
    } catch (e) {
      return false;
    }
  }

  function restoreGuideMode() {
    if (!isLandscape()) return;
    if (!guidePersisted()) return;
    guide.on = true;
    if (els.guideChip) els.guideChip.classList.remove('hidden');
  }

  function resetGuideForRun() {
    if (!guide.on) return;
    guideResetToPlayer();
  }

  /* ------------------------------------------------------------
     update
     ------------------------------------------------------------ */
  function updateParticles(dt) {
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const p = world.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        world.particles.splice(i, 1);
        continue;
      }
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.kind === 'ring') p.size += 150 * dt;
      if (p.kind === 'text') p.vy -= 18 * dt;
    }
  }

  function updateMotes(dt) {
    const drift = 8 + scrollSpeed() * 0.12;
    for (const m of world.motes) {
      m.x += m.vx * dt;
      m.y += (m.vy + drift) * dt;
      if (m.y > H + 10) {
        m.y = -10;
        m.x = Math.random() * W;
      }
      if (m.x < -10) m.x = W + 10;
      else if (m.x > W + 10) m.x = -10;
    }
  }

  function scrollSpeed() {
    // Logistic curve between the floor and the ceiling. The historical best
    // sets the scale: a higher record keeps the sea slower at the same height,
    // while the (now higher) ceiling means a single run cannot outrun it.
    const min = 24;
    const max = 96;
    // With no record yet the curve is anchored at ~112m so a fresh player is
    // not dropped straight into the top speed.
    const best = Math.max(900, game.skyBestAltitude);
    const h = Math.max(0, game.maxAltitude);
    const d = max - min;
    return 2 * min - max + (2 * d) / (Math.exp(-h / best) + 1);
  }

  function updateCamera(dt) {
    game.cameraY -= scrollSpeed() * dt;

    const screenY = player.y - game.cameraY;
    const followLine = H * 0.28;
    if (screenY < followLine) {
      const target = player.y - followLine;
      game.cameraY = lerp(game.cameraY, target, Math.min(1, dt * 6.5));
    }
    if (player.y - game.cameraY < 52) game.cameraY = player.y - 52;

    game.shake = Math.max(0, game.shake - dt * 26);
    game.flash = Math.max(0, game.flash - dt * 2.6);
  }

  function updateWorldUi() {
    const screenY = player.y - game.cameraY;
    const ratio = clamp(1 - screenY / H, 0, 1);
    els.railFill.style.height = (ratio * 100).toFixed(1) + '%';
    els.railDot.style.top = (clamp(screenY / H, 0, 1) * 100).toFixed(1) + '%';
    const danger = smoothstep(0.64, 0.92, screenY / H);
    els.dangerWash.style.opacity = danger.toFixed(3);
  }

  function update(dt) {
    game.time += dt;

    if (game.mode === 'playing') {
      game.elapsed += dt;
      updatePlayer(dt);
      input.jumpPressed = false;
      updateGuide(dt);
      maybeShowBridgeHint();
      collectItems();
      updatePowerups(dt);
      collectStars();
      updateScarf(dt);
      updateCamera(dt);
      updateScore();
      ensureWorld();
      updateParticles(dt);
      updateMotes(dt);
      updateWorldUi();
      if (!game.hintFaded && game.elapsed > 9) {
        game.hintFaded = true;
        document.getElementById('hint').style.opacity = '0.28';
      }
      if (player.y - game.cameraY > H + 34) gameOver();
    } else if (game.mode === 'start') {
      updateScarf(dt);
      updateMotes(dt);
      updateParticles(dt);
      game.cameraY = -H * 0.64 + Math.sin(game.time * 0.24) * 7;
    } else if (game.mode === 'over') {
      updateScarf(dt);
      updateMotes(dt);
      updateParticles(dt);
      game.shake = Math.max(0, game.shake - dt * 26);
      game.flash = Math.max(0, game.flash - dt * 2.6);
    }
  }

  /* ------------------------------------------------------------
     main loop
     ------------------------------------------------------------ */
  let lastFrame = 0;
  let rafId = 0;

  function frame(now) {
    if (!lastFrame) lastFrame = now;
    const dt = clamp((now - lastFrame) / 1000, 0.0005, 0.034);
    lastFrame = now;
    update(dt);
    render();
    rafId = requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------
     mute + lifecycle
     ------------------------------------------------------------ */
  function setMuted(muted) {
    audio.setMuted(muted);
    els.muteBtn.classList.toggle('muted', muted);
    els.muteBtn.setAttribute('aria-label', muted ? '开启声音' : '静音');
    store.set('cloudladder.muted.v1', muted ? '1' : '0');
  }

  function initMute() {
    setMuted(store.get('cloudladder.muted.v1', '0') === '1');
  }

  function bindUi() {
    $('startBtn').addEventListener('click', startGame);
    $('restartBtn').addEventListener('click', startGame);
    $('resumeBtn').addEventListener('click', resumeGame);
    els.pauseBtn.addEventListener('click', () => {
      if (game.mode === 'playing') pauseGame();
      else if (game.mode === 'paused') resumeGame();
    });
    els.muteBtn.addEventListener('click', () => {
      setMuted(!audio.muted);
      audio.ensure();
    });

    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', () => {
      if (game.mode === 'playing') pauseGame();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.mode === 'playing') pauseGame();
    });
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => {
      window.setTimeout(resize, 160);
    });
  }

  /* ------------------------------------------------------------
     boot
     ------------------------------------------------------------ */
  resize();
  bindUi();
  bindTouchControls();
  initMute();
  refreshBestLabels();
  applyStorageState();
  setupAttract();
  restoreGuideMode();
  rafId = requestAnimationFrame(frame);

  /* ------------------------------------------------------------
     rendering helpers + sky
     ------------------------------------------------------------ */
  const rgb = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a == null ? 1 : a) + ')';

  function mixColor(a, b, t) {
    return [
      Math.round(lerp(a[0], b[0], t)),
      Math.round(lerp(a[1], b[1], t)),
      Math.round(lerp(a[2], b[2], t)),
    ];
  }

  function hash(n) {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function roundedRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  const SKY_KEYS = [
    { at: 0, top: [6, 19, 52], mid: [22, 72, 130], low: [104, 174, 211] },
    { at: 0.5, top: [14, 58, 78], mid: [76, 136, 127], low: [224, 207, 150] },
    { at: 1, top: [128, 88, 24], mid: [231, 169, 56], low: [255, 239, 170] },
  ];

  // Height 0 -> blue; height = historical best -> exactly halfway through the
  // palette; height approaching infinity -> yellow. The h/(h+best) curve is
  // scale-free and always passes through 0.5 at h = best.
  function heightProgress() {
    const ref = game.skyBestAltitude > 1 ? game.skyBestAltitude : 1600;
    const h = Math.max(0, game.maxAltitude);
    return h / (h + ref);
  }

  function dayInfo() {
    const cycle = 100; // seconds per full day/night loop
    const daylight = clamp(0.5 + 0.5 * Math.cos((game.elapsed / cycle) * TAU), 0, 1);
    const darkness = clamp(1 - daylight, 0, 1);
    return { daylight, darkness };
  }

  function skyPalette() {
    const t = clamp(heightProgress(), 0, 1);
    let a = SKY_KEYS[0];
    let b = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (t >= SKY_KEYS[i].at && t <= SKY_KEYS[i + 1].at) {
        a = SKY_KEYS[i];
        b = SKY_KEYS[i + 1];
        break;
      }
    }
    const local = clamp((t - a.at) / Math.max(0.0001, b.at - a.at), 0, 1);
    const day = dayInfo();
    const nightBlend = day.darkness * 0.9;
    return {
      top: mixColor(mixColor(a.top, b.top, local), [2, 4, 12], nightBlend),
      mid: mixColor(mixColor(a.mid, b.mid, local), [4, 8, 22], nightBlend),
      low: mixColor(mixColor(a.low, b.low, local), [14, 22, 44], nightBlend),
      daylight: day.daylight,
      darkness: day.darkness,
      progress: t,
    };
  }

  function drawCelestial(daylight, darkness) {
    const sunAlpha = smoothstep(0.28, 0.62, daylight);
    const moonAlpha = smoothstep(0.58, 0.9, darkness);

    if (sunAlpha > 0.02) {
      const x = W * 0.79;
      const y = H * 0.15 + (1 - daylight) * H * 0.18;
      const r = 22 + (1 - daylight) * 9;
      const halo = ctx.createRadialGradient(x, y, 1, x, y, r * 4.2);
      halo.addColorStop(0, 'rgba(255,243,193,' + (0.36 * sunAlpha).toFixed(3) + ')');
      halo.addColorStop(0.35, 'rgba(255,205,120,' + (0.15 * sunAlpha).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, r * 4.2, 0, TAU);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,247,205,' + (0.72 * sunAlpha).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }

    if (moonAlpha > 0.02) {
      const x = W * 0.76;
      const y = H * 0.17 + (1 - darkness) * H * 0.05;
      const alpha = moonAlpha * 0.85;
      const halo = ctx.createRadialGradient(x, y, 1, x, y, 70);
      halo.addColorStop(0, 'rgba(206,224,255,' + (0.2 * alpha).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(170,195,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, 70, 0, TAU);
      ctx.fill();

      ctx.fillStyle = 'rgba(232,240,255,' + (0.9 * alpha).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, TAU);
      ctx.fill();

      ctx.fillStyle = 'rgba(150,170,205,' + (0.25 * alpha).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x - 5, y - 4, 4.5, 0, TAU);
      ctx.arc(x + 7, y + 5, 3.2, 0, TAU);
      ctx.arc(x + 1, y - 9, 2.4, 0, TAU);
      ctx.fill();
    }
  }

  function drawSky() {
    const p = skyPalette();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(p.top));
    g.addColorStop(0.5, rgb(p.mid));
    g.addColorStop(1, rgb(p.low));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const glow = (0.06 + 0.22 * p.progress) * Math.pow(p.daylight, 1.4);
    if (glow > 0.005) {
      const glowColor = mixColor([126, 178, 220], [255, 194, 91], p.progress);
      const hg = ctx.createRadialGradient(
        W * 0.5, H * 1.12, 0,
        W * 0.5, H * 1.12, Math.max(W, H) * 0.72
      );
      hg.addColorStop(0, rgb(glowColor, Math.min(0.3, glow)));
      hg.addColorStop(0.42, rgb(glowColor, Math.min(0.14, glow * 0.45)));
      hg.addColorStop(1, rgb(glowColor, 0));
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, W, H);
    }

    drawCelestial(p.daylight, p.darkness);
    drawSkyStars(p.darkness);
    drawNebula(p.darkness);

    if (p.darkness > 0.01) {
      ctx.fillStyle = 'rgba(1,2,8,' + (p.darkness * 0.1).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawSkyStars(darkness) {
    const rise = smoothstep(0.22, 0.82, darkness);
    if (rise < 0.02) return;
    const time = game.time;
    ctx.save();
    for (const s of skyStars) {
      const y = mod(s.y * H - game.cameraY * s.depth, H + 20) - 10;
      const x = s.x * W;
      if (x < -4 || x > W + 4) continue;
      const tw = 0.55 + 0.45 * Math.sin(time * s.speed + s.phase);
      const alpha = rise * (0.28 + tw * 0.58);
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.warm ? '#ffe2bf' : '#e7eeff';
      const r = s.size * (0.75 + tw * 0.45);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      if (s.size > 1.5) {
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillRect(x - r * 2.6, y - 0.35, r * 5.2, 0.7);
        ctx.fillRect(x - 0.35, y - r * 2.6, 0.7, r * 5.2);
      }
    }
    ctx.restore();
  }

  function drawNebula(darkness) {
    const a = smoothstep(0.3, 0.86, darkness);
    if (a < 0.01) return;
    const t = game.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    const blobs = [
      { x: W * 0.18 + Math.sin(t * 0.035) * 24, y: H * 0.26 + Math.cos(t * 0.028) * 18, r: Math.max(W, H) * 0.46, c: '124,105,235' },
      { x: W * 0.82 + Math.cos(t * 0.031) * 26, y: H * 0.62 + Math.sin(t * 0.024) * 22, r: Math.max(W, H) * 0.38, c: '62,157,188' },
      { x: W * 0.52 + Math.sin(t * 0.02 + 2) * 30, y: H * 0.08, r: Math.max(W, H) * 0.3, c: '194,104,182' },
    ];

    for (const b of blobs) {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, 'rgba(' + b.c + ',' + (0.075 * a).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(' + b.c + ',' + (0.03 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + b.c + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    ctx.restore();
  }

  const bgCloudSprites = new Map();

  function getBgCloudSprite(color) {
    const key = color.join(',');
    const cached = bgCloudSprites.get(key);
    if (cached) return cached;

    const cw = 320;
    const ch = 140;
    const sprite = document.createElement('canvas');
    sprite.width = cw;
    sprite.height = ch;
    const c = sprite.getContext('2d');

    c.save();
    c.translate(cw / 2, ch / 2);
    c.scale(1, 0.4);
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 150);
    g.addColorStop(0, rgb(color, 1));
    g.addColorStop(0.52, rgb(color, 0.72));
    g.addColorStop(1, rgb(color, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 150, 0, TAU);
    c.fill();
    c.restore();

    c.save();
    c.translate(cw * 0.36, ch * 0.44);
    c.scale(1.25, 0.5);
    const g2 = c.createRadialGradient(0, 0, 0, 0, 0, 72);
    g2.addColorStop(0, rgb(color, 0.62));
    g2.addColorStop(1, rgb(color, 0));
    c.fillStyle = g2;
    c.beginPath();
    c.arc(0, 0, 72, 0, TAU);
    c.fill();
    c.restore();

    c.save();
    c.translate(cw * 0.66, ch * 0.48);
    c.scale(1.15, 0.46);
    const g3 = c.createRadialGradient(0, 0, 0, 0, 0, 62);
    g3.addColorStop(0, rgb(color, 0.5));
    g3.addColorStop(1, rgb(color, 0));
    c.fillStyle = g3;
    c.beginPath();
    c.arc(0, 0, 62, 0, TAU);
    c.fill();
    c.restore();

    bgCloudSprites.set(key, sprite);
    return sprite;
  }

  function drawSoftCloud(x, y, w, alpha, color) {
    if (alpha <= 0.002) return;
    const c = color || [255, 225, 236];
    const sprite = getBgCloudSprite(c);
    const dw = w * 1.12;
    const dh = dw * (140 / 320);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - dw / 2, y - dh / 2, dw, dh);
    ctx.globalAlpha = 1;
  }

  function drawBackgroundClouds() {
    const dim = 0.3 + 0.7 * Math.pow(dayInfo().daylight, 0.7);
    drawBgLayer(0.1, 360, 1.02, 0.035 * dim, [255, 228, 240]);
    drawBgLayer(0.22, 300, 0.88, 0.048 * dim, [223, 216, 255]);
    drawBgLayer(0.4, 260, 0.8, 0.036 * dim, [200, 217, 255]);
  }

  function drawBgLayer(parallax, tileH, scale, alpha, color) {
    const scroll = game.cameraY * parallax;
    const off = mod(scroll, tileH);
    const baseIndex = Math.floor(scroll / tileH);
    const rows = Math.ceil(H / tileH) + 2;

    for (let i = -1; i < rows; i++) {
      const idx = baseIndex + i;
      const yy = i * tileH + off;
      if (yy < -tileH || yy > H + tileH) continue;

      for (let j = 0; j < 3; j++) {
        const hs = hash(idx * 17.17 + j * 5.31);
        const hx = hash(idx * 9.73 + j * 3.37);
        const hy = hash(idx * 4.21 + j * 8.83);
        const x = (hx * 1.3 - 0.15) * W;
        const y = yy + hy * tileH * 0.6;
        const w = (110 + hs * 210) * scale;
        drawSoftCloud(x, y, w, alpha * (0.65 + hs * 0.55), color);
      }
    }
  }

  function drawVignette() {
    const g = ctx.createRadialGradient(
      W * 0.5, H * 0.44, Math.min(W, H) * 0.2,
      W * 0.5, H * 0.5, Math.max(W, H) * 0.76
    );
    g.addColorStop(0, 'rgba(5,5,18,0)');
    g.addColorStop(0.68, 'rgba(5,5,18,0.08)');
    g.addColorStop(1, 'rgba(5,5,18,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const fog = ctx.createLinearGradient(0, H * 0.7, 0, H);
    fog.addColorStop(0, 'rgba(206,196,235,0)');
    fog.addColorStop(1, 'rgba(206,196,235,0.055)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, H * 0.7, W, H * 0.3);

    if (game.flash > 0.001) {
      ctx.fillStyle = 'rgba(255,234,190,' + (game.flash * 0.16).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ------------------------------------------------------------
     world rendering
     ------------------------------------------------------------ */
  function render() {
    drawSky();
    drawBackgroundClouds();

    const shake = game.shake;
    const ox = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;
    const oy = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;

    ctx.save();
    ctx.translate(ox, oy);
    drawLadders();
    drawClouds();
    drawStars();
    drawItems();
    drawPowerupAuras();
    drawGuide();
    drawScarf();
    drawPlayer();
    drawParticles();
    ctx.restore();

    drawMotes();
    drawVignette();
  }

  function drawClouds() {
    const night = dayInfo().darkness;
    for (const c of world.clouds) {
      const sy = c.y - game.cameraY;
      if (sy > H + 90 || sy < -140) continue;
      drawCloud(c, sy, night);
    }
  }

  function drawCloud(c, sy, night) {
    const x = c.x;
    const w = c.w;
    const h = c.h;
    const cx = x + w / 2;
    const warm = c.tint > 0.62;

    const top = mixColor(warm ? [255, 249, 247] : [255, 250, 255], [56, 76, 112], night * 0.86);
    const mid = mixColor(warm ? [250, 227, 230] : [238, 233, 255], [40, 58, 92], night * 0.88);
    const low = mixColor(warm ? [221, 199, 225] : [206, 205, 238], [25, 38, 68], night * 0.9);

    // soft shadow cast into the sky
    ctx.save();
    ctx.translate(cx, sy + h + 6);
    ctx.scale(1, 0.22);
    const sg = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.45);
    sg.addColorStop(0, 'rgba(40,26,78,0.13)');
    sg.addColorStop(0.55, 'rgba(40,26,78,0.05)');
    sg.addColorStop(1, 'rgba(40,26,78,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.45, 0, TAU);
    ctx.fill();
    ctx.restore();

    const g = ctx.createLinearGradient(0, sy, 0, sy + h * 1.05);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.52, rgb(mid));
    g.addColorStop(1, rgb(low));
    ctx.fillStyle = g;

    roundedRectPath(ctx, x, sy, w, h * 0.68, Math.min(19, h * 0.4));
    ctx.fill();

    const puffs = Math.max(3, Math.round(w / 43));
    const pw = w / puffs;
    for (let i = 0; i < puffs; i++) {
      const px = x + pw * (i + 0.5);
      const pr = h * (0.41 + hash(c.seed + i * 7.73) * 0.14);
      ctx.beginPath();
      ctx.arc(px, sy + h * 0.53, pr, 0, TAU);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(x + 2, sy + h * 0.46, h * 0.34, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w - 2, sy + h * 0.46, h * 0.34, 0, TAU);
    ctx.fill();

    // lit top edge
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.15 * (1 - night * 0.6)).toFixed(3) + ')';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 11, sy + 1);
    ctx.lineTo(x + w - 11, sy + 1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 + 0.36 * (1 - night)).toFixed(3) + ')';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // a soft sheen along the crown
    ctx.save();
    ctx.globalAlpha = 0.22 * (1 - night * 0.6);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, sy + h * 0.32, w * 0.34, h * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // tiny glints on bigger clouds
    if (w > 120) {
      const tw = 0.45 + 0.55 * Math.sin(game.time * 2.1 + c.seed);
      const gx = x + w * (0.22 + hash(c.seed * 2.1) * 0.56);
      const gy = sy + h * (0.22 + hash(c.seed * 4.7) * 0.2);
      ctx.save();
      ctx.globalAlpha = 0.36 * tw * (1 - night * 0.8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx - 3, gy);
      ctx.lineTo(gx + 3, gy);
      ctx.moveTo(gx, gy - 3);
      ctx.lineTo(gx, gy + 3);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawLadders() {
    for (const l of world.ladders) {
      const top = l.top - game.cameraY;
      const bot = l.bottom - game.cameraY;
      if (bot < -60 || top > H + 60) continue;

      const near = player.ladder === l || game.nearLadder === l;
      const x = l.x;
      const drawTop = top - 7;
      const drawBot = bot + 9;

      ctx.save();
      ctx.lineCap = 'round';

      // shadow rails
      ctx.strokeStyle = 'rgba(35,24,70,0.2)';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(x - 11 + 2, drawTop + 2);
      ctx.lineTo(x - 11 + 2, drawBot + 2);
      ctx.moveTo(x + 11 + 2, drawTop + 2);
      ctx.lineTo(x + 11 + 2, drawBot + 2);
      ctx.stroke();

      if (near) {
        ctx.shadowColor = 'rgba(255,207,132,0.62)';
        ctx.shadowBlur = 12;
      }

      ctx.strokeStyle = near ? 'rgba(255,229,175,0.95)' : 'rgba(255,240,213,0.6)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - 11, drawTop);
      ctx.lineTo(x - 11, drawBot);
      ctx.moveTo(x + 11, drawTop);
      ctx.lineTo(x + 11, drawBot);
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = near ? 'rgba(255,221,160,0.9)' : 'rgba(255,240,213,0.47)';
      ctx.lineWidth = 1.9;
      for (let yy = drawBot - 4; yy > drawTop; yy -= 14) {
        ctx.beginPath();
        ctx.moveTo(x - 11, yy);
        ctx.lineTo(x + 11, yy);
        ctx.stroke();
      }

      // little knots at either end
      ctx.fillStyle = near ? 'rgba(255,232,186,0.95)' : 'rgba(255,242,218,0.62)';
      for (const yy of [drawTop, drawBot]) {
        ctx.beginPath();
        ctx.arc(x - 11, yy, 2.2, 0, TAU);
        ctx.arc(x + 11, yy, 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawStars() {
    for (const s of world.stars) {
      if (s.taken) continue;
      const bob = Math.sin(game.time * 2.3 + s.phase) * 4;
      const sy = s.y - game.cameraY + bob;
      if (sy < -60 || sy > H + 60) continue;

      const pulse = 1 + Math.sin(game.time * 2.7 + s.phase) * 0.05;

      ctx.save();
      const halo = ctx.createRadialGradient(s.x, sy, 1, s.x, sy, s.r * 2.9);
      halo.addColorStop(0, 'rgba(255,223,148,0.35)');
      halo.addColorStop(0.5, 'rgba(255,196,109,0.11)');
      halo.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(s.x, sy, s.r * 2.9, 0, TAU);
      ctx.fill();

      ctx.translate(s.x, sy);
      ctx.rotate(game.time * s.spin + s.phase * 0.3);
      ctx.scale(pulse, pulse);

      const starG = ctx.createLinearGradient(0, -s.r, 0, s.r);
      starG.addColorStop(0, '#fffbe6');
      starG.addColorStop(0.5, '#ffe09a');
      starG.addColorStop(1, '#ffb45f');
      ctx.fillStyle = starG;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? s.r : s.r * 0.44;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,249,220,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,244,0.95)';
      ctx.beginPath();
      ctx.arc(0, 0, s.r * 0.19, 0, TAU);
      ctx.fill();
      ctx.restore();

      // four-point flare
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(game.time * 3 + s.phase);
      ctx.strokeStyle = 'rgba(255,244,208,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x - s.r * 1.7, sy);
      ctx.lineTo(s.x + s.r * 1.7, sy);
      ctx.moveTo(s.x, sy - s.r * 1.7);
      ctx.lineTo(s.x, sy + s.r * 1.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------
     items + power-up effects
     ------------------------------------------------------------ */
  function drawItems() {
    for (const item of world.items) {
      if (item.taken) continue;
      const bob = Math.sin(game.time * 2.1 + item.phase) * 3.5;
      const sy = item.y - game.cameraY + bob;
      if (sy < -70 || sy > H + 70) continue;

      ctx.save();
      const isMagnet = item.type === 'magnet';
      const halo = ctx.createRadialGradient(item.x, sy, 1, item.x, sy, 38);
      if (isMagnet) {
        halo.addColorStop(0, 'rgba(123,232,255,0.3)');
        halo.addColorStop(0.45, 'rgba(255,126,112,0.12)');
        halo.addColorStop(1, 'rgba(123,232,255,0)');
      } else {
        halo.addColorStop(0, 'rgba(255,240,190,0.34)');
        halo.addColorStop(0.5, 'rgba(196,231,255,0.12)');
        halo.addColorStop(1, 'rgba(255,240,190,0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(item.x, sy, 38, 0, TAU);
      ctx.fill();

      ctx.translate(item.x, sy);
      ctx.rotate(Math.sin(game.time * 1.6 + item.phase) * 0.12);
      const pulse = 1 + Math.sin(game.time * 2.6 + item.phase) * 0.05;
      ctx.scale(pulse * 1.2, pulse * 1.2);

      if (isMagnet) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#ff7d69';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI);
        ctx.stroke();

        ctx.strokeStyle = '#ffe1c9';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(-8.5, 0);
        ctx.lineTo(-8.5, -10);
        ctx.moveTo(8.5, 0);
        ctx.lineTo(8.5, -10);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 11.5, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      } else {
        const fg = ctx.createLinearGradient(0, -13, 0, 13);
        fg.addColorStop(0, '#fffdf0');
        fg.addColorStop(0.55, '#ffe8b0');
        fg.addColorStop(1, '#bdeaff');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.quadraticCurveTo(11, -4, 5, 9);
        ctx.quadraticCurveTo(0, 14, -5, 9);
        ctx.quadraticCurveTo(-11, -4, 0, -13);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(173,211,235,0.5)';
        ctx.lineWidth = 0.8;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(0, i * 4);
          ctx.lineTo(5, i * 4 - 3);
          ctx.moveTo(0, i * 4);
          ctx.lineTo(-5, i * 4 - 3);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  function drawPowerupAuras() {
    if (game.magnetTime <= 0 && game.featherTime <= 0) return;
    const sx = player.x;
    const sy = player.y - game.cameraY;

    if (game.featherTime > 0) {
      const wing = 0.55 + 0.12 * Math.sin(game.time * 7);
      ctx.save();
      ctx.translate(sx, sy - 24);
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#fff1bf';
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.rotate(-0.2);
        ctx.beginPath();
        ctx.moveTo(3, -2);
        ctx.quadraticCurveTo(24, -16 * wing, 29, 1);
        ctx.quadraticCurveTo(20, 10, 4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    if (game.magnetTime > 0) {
      ctx.save();
      ctx.translate(sx, sy - 21);
      ctx.rotate(game.time * 0.9);
      ctx.strokeStyle = 'rgba(123,232,255,0.34)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(123,232,255,0.5)';
      for (let i = 0; i < 3; i++) {
        const a = game.time * 1.2 + i * (TAU / 3);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 46, Math.sin(a) * 46, 1.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------
     character
     ------------------------------------------------------------ */
  function drawScarf() {
    const n = player.scarf.length;
    if (n < 2) return;
    const pts = new Array(n);
    for (let i = 0; i < n; i++) {
      const s = player.scarf[i];
      const t = i / Math.max(1, n - 1);
      pts[i] = {
        x: s.x + s.sway * (0.3 + t * 0.85),
        y: s.y - game.cameraY + Math.sin(game.time * 4.6 - i * 0.5) * t * 1.8,
      };
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < n; i++) {
      const t = (i - 1) / (n - 1);
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.lineWidth = 6.4 * (1 - t) + 1.2;
      ctx.strokeStyle =
        'rgba(255,' + Math.round(132 + t * 48) + ',' + Math.round(112 + t * 38) + ',' +
        (0.9 * (1 - t * 0.62)).toFixed(3) + ')';
      ctx.stroke();
    }
    ctx.restore();
  }

  function limb(x1, y1, x2, y2, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function drawPlayer() {
    const sx = player.x;
    const sy = player.y - game.cameraY;
    const bob = player.grounded && !player.climbing
      ? Math.sin(player.walkPhase * 2) * 0.7
      : 0;

    // contact shadow on the cloud
    if (player.grounded && !player.climbing) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#2b2054';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, 13, 3.4, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    const stretch = player.stretch;
    const squash = player.squash;
    const scaleX = 1 - stretch * 0.4 + squash * 0.6;
    const scaleY = 1 + stretch - squash * 0.5;

    ctx.save();
    ctx.translate(sx, sy + bob);
    ctx.scale(player.facing * scaleX, scaleY);

    const climbing = player.climbing;
    const walking = player.grounded && Math.abs(player.vx) > 16;
    const airborne = !player.grounded && !climbing;
    const t = player.walkPhase;
    const swing = Math.sin(t) * (5.2 + Math.abs(player.vx) * 0.016);
    const climb = Math.sin(player.climbPhase) * 4.5;

    // backpack
    ctx.fillStyle = '#f4a75e';
    roundedRectPath(ctx, -13, -27.5, 7.5, 13, 3.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(93,56,73,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // legs
    const pants = '#353760';
    const shoe = '#252747';
    if (climbing) {
      limb(-3.4, -12, -5.2 + climb * 0.25, -2.5, 4.4, pants);
      limb(3.4, -12, 5.2 - climb * 0.25, -0.5, 4.4, pants);
      ctx.fillStyle = shoe;
      ctx.beginPath();
      ctx.arc(-5.2 + climb * 0.25, -2.5, 2.5, 0, TAU);
      ctx.arc(5.2 - climb * 0.25, -0.5, 2.5, 0, TAU);
      ctx.fill();
    } else if (airborne) {
      limb(-3.2, -12, -5.5, -4, 4.4, pants);
      limb(3.2, -12, 6, -2.5, 4.4, pants);
      ctx.fillStyle = shoe;
      ctx.beginPath();
      ctx.arc(-5.5, -4, 2.4, 0, TAU);
      ctx.arc(6, -2.5, 2.4, 0, TAU);
      ctx.fill();
    } else {
      const s1 = walking ? swing : 0;
      const s2 = walking ? -swing : 0;
      limb(-3.2, -12, -3 + s1, -1, 4.5, pants);
      limb(3.2, -12, 3 + s2, -1, 4.5, pants);
      ctx.fillStyle = shoe;
      ctx.beginPath();
      ctx.ellipse(-3 + s1, -0.5, 3.2, 2.1, 0, 0, TAU);
      ctx.ellipse(3 + s2, -0.5, 3.2, 2.1, 0, 0, TAU);
      ctx.fill();
    }

    // arms
    const skin = '#ffd6b2';
    const sleeve = '#5cc2c8';
    if (climbing) {
      limb(-7, -26, -8.2, -37 + climb, 4.5, sleeve);
      limb(7, -26, 8.2, -37 - climb, 4.5, sleeve);
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(-8.2, -37 + climb, 2.5, 0, TAU);
      ctx.arc(8.2, -37 - climb, 2.5, 0, TAU);
      ctx.fill();
    } else if (airborne) {
      limb(-7, -26, -13.5, -31, 4.4, sleeve);
      limb(7, -26, 13.5, -31, 4.4, sleeve);
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(-13.5, -31, 2.4, 0, TAU);
      ctx.arc(13.5, -31, 2.4, 0, TAU);
      ctx.fill();
    } else {
      const a1 = walking ? Math.sin(t + Math.PI) * 4 : 0;
      const a2 = walking ? Math.sin(t) * 4 : 0;
      limb(-7, -26, -10, -18 + a1, 4.4, sleeve);
      limb(7, -26, 10, -18 + a2, 4.4, sleeve);
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(-10, -18 + a1, 2.4, 0, TAU);
      ctx.arc(10, -18 + a2, 2.4, 0, TAU);
      ctx.fill();
    }

    // scarf band
    const band = ctx.createLinearGradient(0, -32, 0, -26);
    band.addColorStop(0, '#ff9d86');
    band.addColorStop(1, '#f57266');
    ctx.fillStyle = band;
    roundedRectPath(ctx, -8.4, -31.5, 16.8, 5.6, 2.6);
    ctx.fill();

    // jacket
    const jacket = ctx.createLinearGradient(0, -30, 0, -11);
    jacket.addColorStop(0, '#96e6d9');
    jacket.addColorStop(0.55, '#5fc7c9');
    jacket.addColorStop(1, '#3b97aa');
    ctx.fillStyle = jacket;
    roundedRectPath(ctx, -9.2, -29.5, 18.4, 18, 6.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(29,74,92,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5.4, -27.6);
    ctx.lineTo(-6.2, -14.5);
    ctx.stroke();

    // zipper
    ctx.strokeStyle = 'rgba(28,75,92,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1.5, -27);
    ctx.lineTo(1.5, -13);
    ctx.stroke();

    // head
    const headY = -39.5;
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, headY, 10.6, 0, TAU);
    ctx.fill();

    // ear
    ctx.beginPath();
    ctx.arc(-7.5, headY + 1, 2.7, 0, TAU);
    ctx.fillStyle = '#f7c39f';
    ctx.fill();

    // face shadow
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = '#b56a5f';
    ctx.beginPath();
    ctx.arc(0, headY - 1, 10.4, Math.PI * 0.08, Math.PI * 0.52);
    ctx.fill();
    ctx.restore();

    // beanie
    const hat = ctx.createLinearGradient(0, -51, 0, -39);
    hat.addColorStop(0, '#ff9f82');
    hat.addColorStop(1, '#f47266');
    ctx.fillStyle = hat;
    ctx.beginPath();
    ctx.arc(0, headY, 10.9, Math.PI * 1.01, Math.PI * 1.99);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#e2635c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10.2, headY);
    ctx.lineTo(10.2, headY);
    ctx.stroke();

    ctx.fillStyle = '#ffe3a8';
    ctx.beginPath();
    ctx.arc(0, headY - 12.2, 2.9, 0, TAU);
    ctx.fill();

    // eyes (drawn toward the facing side; the whole rig is mirrored)
    ctx.fillStyle = '#2b2544';
    ctx.beginPath();
    ctx.arc(3.1, headY - 1.2, 1.45, 0, TAU);
    ctx.arc(6.5, headY - 1.2, 1.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(3.5, headY - 1.75, 0.5, 0, TAU);
    ctx.arc(6.85, headY - 1.7, 0.42, 0, TAU);
    ctx.fill();

    // cheek + nose + smile
    ctx.fillStyle = 'rgba(255,122,112,0.3)';
    ctx.beginPath();
    ctx.ellipse(1.1, headY + 3.3, 3.1, 1.8, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#e4a17e';
    ctx.beginPath();
    ctx.arc(8.5, headY + 1.1, 0.9, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#965550';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(5.3, headY + 3.2, 2.2, Math.PI * 0.12, Math.PI * 0.8);
    ctx.stroke();

    ctx.restore();
  }

  function guideGhostBody(x, y, facing, alpha, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * scale, scale);
    ctx.globalAlpha = alpha;
    const fill = 'rgba(168, 240, 255, 1)';
    ctx.shadowColor = 'rgba(150, 235, 255, 0.8)';
    ctx.shadowBlur = 15;

    ctx.strokeStyle = fill;
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3.2, -12);
    ctx.lineTo(-3.4, -2.5);
    ctx.moveTo(3.2, -12);
    ctx.lineTo(3.4, -1.5);
    ctx.stroke();

    ctx.fillStyle = fill;
    roundedRectPath(ctx, -9.2, -29.5, 18.4, 18, 6.2);
    ctx.fill();

    ctx.strokeStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-7, -26);
    ctx.lineTo(-10.5, -18);
    ctx.moveTo(7, -26);
    ctx.lineTo(10.5, -18);
    ctx.stroke();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, -39.5, 10.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -39.5, 10.9, Math.PI * 1.01, Math.PI * 1.99);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -51.7, 2.9, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawGuide() {
    if (!guide.on || !isLandscape()) return;
    if (game.mode !== 'playing' && game.mode !== 'paused' && game.mode !== 'over') return;

    for (let i = 24; i >= 6; i -= 6) {
      const p = guide.trail[i];
      if (!p) continue;
      const sy = p.y - game.cameraY;
      if (sy < -90 || sy > H + 90) continue;
      guideGhostBody(p.x, sy, p.facing, 0.07, 0.94);
    }

    const sy = guide.y - game.cameraY;
    if (sy < -110 || sy > H + 90) return;

    const glow = ctx.createRadialGradient(guide.x, sy + 2, 2, guide.x, sy + 2, 34);
    glow.addColorStop(0, 'rgba(150,240,255,0.16)');
    glow.addColorStop(1, 'rgba(150,240,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(guide.x, sy + 2, 34, 0, TAU);
    ctx.fill();

    guideGhostBody(guide.x, sy + guide.bob, guide.facing, 0.7, 1);

    if (guide.state === 'wait') {
      ctx.save();
      ctx.globalAlpha = 0.4 + Math.sin(guide.phase * 4) * 0.16;
      ctx.strokeStyle = 'rgba(170,245,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(guide.x - 6, sy + 12);
      ctx.lineTo(guide.x, sy + 18);
      ctx.lineTo(guide.x + 6, sy + 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------
     particles + foreground motes
     ------------------------------------------------------------ */
  function drawParticles() {
    for (const p of world.particles) {
      const sy = p.y - game.cameraY;
      if (sy < -50 || sy > H + 50) continue;
      const t = clamp(p.life / p.maxLife, 0, 1);

      ctx.save();
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;

      if (p.kind === 'ring') {
        ctx.globalAlpha = t * 0.7;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(p.x, sy, p.size, p.size * 0.44, 0, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.translate(p.x, sy);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 2.1);
        ctx.lineTo(p.size * 0.55, 0);
        ctx.lineTo(0, p.size * 2.1);
        ctx.lineTo(-p.size * 0.55, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'text') {
        ctx.globalAlpha = t;
        ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(255,196,110,0.7)';
        ctx.shadowBlur = 8;
        ctx.fillText(p.text, p.x, sy);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, sy, p.size * (0.45 + t * 0.55), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawMotes() {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const m of world.motes) {
      const tw = 0.55 + 0.45 * Math.sin(game.time * 0.9 + m.phase);
      ctx.globalAlpha = m.alpha * tw;
      ctx.fillStyle = m.size > 1.5 ? '#ffe6c4' : '#dfe8ff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------
     read-only debug hook for smoke tests
     ------------------------------------------------------------ */
  window.__cloudLadder = {
    get state() {
      return {
        mode: game.mode,
        score: game.score,
        meters: game.meters,
        stars: game.starsCollected,
        starTotal: game.starTotal,
        starRate: starRateText(),
        itemsCollected: game.itemsCollected,
        cameraY: game.cameraY,
        elapsed: game.elapsed,
        bestAltitude: game.bestAltitude,
        speed: scrollSpeed(),
        storage: { available: store.available, reason: store.reason },
        heightProgress: heightProgress(),
        daylight: dayInfo().daylight,
        darkness: dayInfo().darkness,
        magnet: game.magnetTime,
        feather: game.featherTime,
        player: {
          x: player.x,
          y: player.y,
          vx: player.vx,
          vy: player.vy,
          grounded: player.grounded,
          climbing: player.climbing,
          ladderLock: player.ladderLock,
          ladder: player.ladder
            ? { x: player.ladder.x, top: player.ladder.top, bottom: player.ladder.bottom }
            : null,
        },
        ladders: world.ladders.map((l) => ({ x: l.x, top: l.top, bottom: l.bottom })),
        clouds: world.clouds.map((c) => ({
          x: c.x,
          y: c.y,
          w: c.w,
          anchor: !!c.anchor,
          bridge: !!c.bridge,
          companion: !!c.companion,
        })),
        stars: world.stars.filter((s) => !s.taken).map((s) => ({ x: s.x, y: s.y })),
        items: world.items.filter((i) => !i.taken).map((i) => ({ type: i.type, x: i.x, y: i.y })),
        input: {
          left: input.left,
          right: input.right,
          up: input.up,
          down: input.down,
          joyX: input.joyX,
          joyY: input.joyY,
        },
        guide: {
          on: guide.on,
          state: guide.state,
          x: guide.x,
          y: guide.y,
          step: guide.step,
          path: guide.path.length,
          cloudY: guide.cloud ? guide.cloud.y : null,
        },
      };
    },
    start: startGame,
    landscape: isLandscape,
  };

  // __END__
})();
