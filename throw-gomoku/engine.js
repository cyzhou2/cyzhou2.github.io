/* 投掷五子棋 —— 纯规则 / AI 引擎，不依赖 DOM，可在 Node 中单测 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TGEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SIZE = 19;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  const SCATTER_SIGMA = 0.72;   // 以格为单位的标准差
  const AIM_RING = 1.8;         // 默认散布圈半径，同时也是默认硬截断半径
  const SCATTER_LIMIT = AIM_RING;
  const COLLISION_RADIUS = 0.9; // 两枚棋子中心距小于此值视为撞击

  // 长按/拖动蓄力：范围从默认值收紧到最小，再张开到最大，循环往复。
  // 最小半径的停留时间刻意很短，形成“窗口期”。
  const THROW_RANGE_MIN = 0.55;
  const THROW_RANGE_MAX = 2.2;
  const THROW_CYCLE_MS = 1100;
  const THROW_SHRINK_MS = 360;
  const THROW_MIN_HOLD_MS = 70;
  const THROW_EXPAND_MS = 390;
  const THROW_MAX_HOLD_MS = 70;
  const THROW_RETURN_MS = 210;

  function createBoard() { return new Uint8Array(SIZE * SIZE); }
  function idx(x, y) { return y * SIZE + x; }
  function inBounds(x, y) { return x >= 0 && x < SIZE && y >= 0 && y < SIZE; }
  function get(board, x, y) { return inBounds(x, y) ? board[idx(x, y)] : -1; }
  function put(board, x, y, color) { if (inBounds(x, y)) board[idx(x, y)] = color; }
  function cloneBoard(board) { return board.slice(); }
  function opposite(color) { return color === BLACK ? WHITE : BLACK; }
  function colorName(color) { return color === BLACK ? '黑' : '白'; }

  /** 返回包含 (x,y) 的整条五连（含长连），无则 null */
  function checkWin(board, x, y, color) {
    if (!inBounds(x, y) || board[idx(x, y)] !== color) return null;
    for (const [dx, dy] of DIRS) {
      const cells = [[x, y]];
      for (const sign of [-1, 1]) {
        let nx = x + dx * sign;
        let ny = y + dy * sign;
        while (inBounds(nx, ny) && board[idx(nx, ny)] === color) {
          if (sign === -1) cells.unshift([nx, ny]); else cells.push([nx, ny]);
          nx += dx * sign;
          ny += dy * sign;
        }
      }
      if (cells.length >= 5) return { cells, dir: [dx, dy], length: cells.length };
    }
    return null;
  }

  function wouldWin(board, x, y, color) {
    if (!inBounds(x, y) || board[idx(x, y)] !== EMPTY) return false;
    board[idx(x, y)] = color;
    const win = checkWin(board, x, y, color);
    board[idx(x, y)] = EMPTY;
    return !!win;
  }

  function isFull(board) {
    for (let i = 0; i < board.length; i++) if (board[i] === EMPTY) return false;
    return true;
  }

  function countStones(board) {
    let n = 0;
    for (let i = 0; i < board.length; i++) if (board[i] !== EMPTY) n++;
    return n;
  }

  /** 连续落点 -> 最近的棋盘交叉点；出界返回 valid:false */
  function snapToGrid(gx, gy) {
    const x = Math.round(gx);
    const y = Math.round(gy);
    if (!inBounds(x, y)) return { valid: false, x: null, y: null };
    return { valid: true, x, y };
  }

  /** 距离 (gx,gy) 最近的空交叉点，用于碰撞后归位 */
  function nearestEmptyCell(board, gx, gy) {
    let best = null;
    let bestD = Infinity;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[idx(x, y)] !== EMPTY) continue;
        const dx = x - gx;
        const dy = y - gy;
        const d = dx * dx + dy * dy;
        if (d < bestD - 1e-9) {
          bestD = d;
          best = { x, y, dist: Math.sqrt(d) };
        }
      }
    }
    return best;
  }

  function anyEmptyCell(board) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[idx(x, y)] === EMPTY) return { x, y };
      }
    }
    return null;
  }

  function gaussian(rng) {
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /**
   * 投掷散布：以瞄准点为中心的高斯偏移，并截断在最大半径内。
   * aim 坐标为格坐标（可为小数，可为界外）。
   */
  /**
   * 蓄力时间 -> 当前允许的投掷半径。
   * t=0 从 base 开始，先收紧到最小区间并停留极短时间，再张开到最大，最后回到 base。
   * base 允许被作弊面板改大/改小，最小/最大按同一比例缩放。
   */
  function throwRangeInfo(elapsedMs, base) {
    const b = Number.isFinite(base) && base > 0 ? base : AIM_RING;
    const min = b * (THROW_RANGE_MIN / AIM_RING);
    const max = b * (THROW_RANGE_MAX / AIM_RING);
    const raw = Number.isFinite(elapsedMs) ? elapsedMs : 0;
    const t = ((raw % THROW_CYCLE_MS) + THROW_CYCLE_MS) % THROW_CYCLE_MS;
    const a0 = THROW_SHRINK_MS;
    const a1 = a0 + THROW_MIN_HOLD_MS;
    const a2 = a1 + THROW_EXPAND_MS;
    const a3 = a2 + THROW_MAX_HOLD_MS;
    let radius;
    let phase;
    if (t < a0) {
      phase = 'shrink';
      radius = b + (min - b) * (t / a0);
    } else if (t < a1) {
      phase = 'min';
      radius = min;
    } else if (t < a2) {
      phase = 'expand';
      radius = min + (max - min) * ((t - a1) / THROW_EXPAND_MS);
    } else if (t < a3) {
      phase = 'max';
      radius = max;
    } else {
      phase = 'return';
      radius = max + (b - max) * ((t - a3) / THROW_RETURN_MS);
    }
    return {
      radius,
      min,
      max,
      base: b,
      phase,
      elapsed: t,
      ratio: (radius - min) / Math.max(1e-9, max - min),
    };
  }

  function throwRangeAt(elapsedMs, base) {
    return throwRangeInfo(elapsedMs, base).radius;
  }

  function scatter(aimGX, aimGY, rng, opts) {
    rng = rng || Math.random;
    const sigma = (opts && opts.sigma) || SCATTER_SIGMA;
    const limit = (opts && opts.limit) || SCATTER_LIMIT;
    let dx = gaussian(rng) * sigma;
    let dy = gaussian(rng) * sigma;
    const d = Math.hypot(dx, dy);
    if (d > limit) {
      const k = limit / d;
      dx *= k;
      dy *= k;
    }
    return { x: aimGX + dx, y: aimGY + dy, dx, dy };
  }

  function findCollision(board, gx, gy, radius) {
    const r = radius == null ? COLLISION_RADIUS : radius;
    let best = null;
    let bestD = Infinity;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[idx(x, y)] === EMPTY) continue;
        const d = Math.hypot(x - gx, y - gy);
        if (d < r && d < bestD) {
          bestD = d;
          best = { x, y, dist: d, color: board[idx(x, y)] };
        }
      }
    }
    return best;
  }

  /** 生成候选点：已有棋子周围两格内的空点 */
  function candidates(board, radius) {
    const r = radius == null ? 2 : radius;
    const set = new Set();
    let stones = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[idx(x, y)] === EMPTY) continue;
        stones++;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (inBounds(nx, ny) && board[idx(nx, ny)] === EMPTY) set.add(idx(nx, ny));
          }
        }
      }
    }
    if (stones === 0) return [{ x: 9, y: 9, score: 0 }];
    const list = Array.from(set, (i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
    if (list.length === 0) {
      const e = anyEmptyCell(board);
      if (e) list.push(e);
    }
    return list;
  }

  const WINDOW_SCORE = [0, 3, 45, 900, 80000, 30000000];

  // 标准五子棋 AI：把棋型窗口 + alpha-beta 搜索复用起来。
  // 这里预先把所有长度为 5 的窗口存好，避免每个叶子节点重新生成。
  const SEARCH_WINDOW_SCORE = [0, 2, 20, 320, 8000, 600000];
  const SEARCH_WIN = 1e12;
  const SEARCH_WINDOWS = (() => {
    const list = [];
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (const [dx, dy] of dirs) {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const ex = x + dx * 4;
          const ey = y + dy * 4;
          if (!inBounds(ex, ey)) continue;
          const cells = [];
          for (let k = 0; k < 5; k++) {
            cells.push(idx(x + dx * k, y + dy * k));
          }
          list.push(cells);
        }
      }
    }
    return list;
  })();

  /**
   * 假设 color 落在 (x,y)，这个点对 color 的价值。
   * 4 个方向 × 所有包含该点的五格窗口 + 连子活口评估。
   */
  function scorePoint(board, x, y, color) {
    if (!inBounds(x, y) || board[idx(x, y)] !== EMPTY) return -1;
    board[idx(x, y)] = color;
    let total = 0;

    for (const [dx, dy] of DIRS) {
      for (let start = -4; start <= 0; start++) {
        let own = 0;
        let blocked = 0;
        for (let k = 0; k < 5; k++) {
          const nx = x + (start + k) * dx;
          const ny = y + (start + k) * dy;
          if (!inBounds(nx, ny)) { blocked++; break; }
          const v = board[idx(nx, ny)];
          if (v === color) own++;
          else if (v !== EMPTY) { blocked++; break; }
        }
        if (blocked === 0) total += WINDOW_SCORE[own];
      }

      let run = 1;
      let open = 0;
      for (const sign of [-1, 1]) {
        let nx = x + dx * sign;
        let ny = y + dy * sign;
        while (inBounds(nx, ny) && board[idx(nx, ny)] === color) {
          run++;
          nx += dx * sign;
          ny += dy * sign;
        }
        if (inBounds(nx, ny) && board[idx(nx, ny)] === EMPTY) open++;
      }
      if (run >= 5) total += 80000000;
      else if (run === 4) total += open === 2 ? 3000000 : (open === 1 ? 650000 : 0);
      else if (run === 3) total += open === 2 ? 120000 : (open === 1 ? 12000 : 0);
      else if (run === 2) total += open === 2 ? 1800 : (open === 1 ? 220 : 0);
    }

    board[idx(x, y)] = EMPTY;
    return total;
  }

  function centerBonus(x, y) {
    const d = Math.max(Math.abs(x - 9), Math.abs(y - 9));
    return (9 - d) * 6;
  }

  /**
   * 正常五子棋式决策：先看己方成五，再看对方成五，再做攻防形状评分。
   * 返回瞄准的交叉点；实际投到哪里由掷骰决定。
   */
  function chooseMove(board, aiColor, rng) {
    rng = rng || Math.random;
    const opp = opposite(aiColor);
    if (countStones(board) === 0) {
      return { x: 9, y: 9, score: 0, reason: 'center' };
    }
    const list = candidates(board, 2);
    if (!list.length) return null;

    // 1. 直接获胜
    let wins = [];
    for (const c of list) {
      if (wouldWin(board, c.x, c.y, aiColor)) wins.push(c);
    }
    if (wins.length) {
      wins.sort((a, b) => centerBonus(b.x, b.y) - centerBonus(a.x, a.y));
      const w = wins[0];
      return { x: w.x, y: w.y, score: Infinity, reason: 'win' };
    }

    // 2. 封堵对方立即成五
    let blocks = [];
    for (const c of list) {
      if (wouldWin(board, c.x, c.y, opp)) {
        let own = scorePoint(board, c.x, c.y, aiColor);
        blocks.push({ ...c, own });
      }
    }
    if (blocks.length) {
      blocks.sort((a, b) => (b.own + centerBonus(b.x, b.y)) - (a.own + centerBonus(a.x, a.y)));
      const b = blocks[0];
      return { x: b.x, y: b.y, score: 90000000 + b.own, reason: 'block' };
    }

    // 3. 攻防形状评分
    let best = null;
    for (const c of list) {
      const own = scorePoint(board, c.x, c.y, aiColor);
      const def = scorePoint(board, c.x, c.y, opp);
      const neigh = neighborDensity(board, c.x, c.y);
      const score = own * 1.0 + def * 1.08 + centerBonus(c.x, c.y) + neigh * 4 + rng() * 3;
      if (!best || score > best.score) {
        best = { x: c.x, y: c.y, score, own, def, reason: 'shape' };
      }
    }
    return best;
  }

  function neighborDensity(board, x, y) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (get(board, x + dx, y + dy) > 0) n++;
      }
    }
    return n;
  }

  /** 标准棋型评估：从 color 视角看所有五格窗口，正分有利 */
  function evaluateBoard(board, color) {
    const opp = opposite(color);
    let score = 0;
    for (let w = 0; w < SEARCH_WINDOWS.length; w++) {
      const cells = SEARCH_WINDOWS[w];
      let own = 0;
      let other = 0;
      for (let k = 0; k < 5; k++) {
        const v = board[cells[k]];
        if (v === color) own++;
        else if (v === opp) { other++; break; }
      }
      if (other) continue;
      if (own) score += SEARCH_WINDOW_SCORE[own];
    }
    // 对方向的反向窗口分数由下一层视角处理；这里只奖励自己的棋型，惩罚已隐含在对手视角。
    return score;
  }

  function orderedCandidates(board, color, limit) {
    const raw = candidates(board, 2);
    if (!raw.length) return [];
    const opp = opposite(color);
    const scored = raw.map((c) => {
      const own = scorePoint(board, c.x, c.y, color);
      const def = scorePoint(board, c.x, c.y, opp);
      return {
        x: c.x,
        y: c.y,
        order: own * 1.0 + def * 1.08 + centerBonus(c.x, c.y) + neighborDensity(board, c.x, c.y) * 4,
      };
    });
    scored.sort((a, b) => b.order - a.order);
    return scored.slice(0, limit);
  }

  function negamax(board, color, depth, alpha, beta, ply, innerLimit) {
    if (depth <= 0) return evaluateBoard(board, color);
    const moves = orderedCandidates(board, color, innerLimit);
    if (!moves.length) return 0;
    const opp = opposite(color);
    let best = -Infinity;
    for (const m of moves) {
      const i = idx(m.x, m.y);
      board[i] = color;
      let value;
      if (checkWin(board, m.x, m.y, color)) {
        value = SEARCH_WIN - ply * 1000;
      } else {
        value = -negamax(board, opp, depth - 1, -beta, -alpha, ply + 1, innerLimit);
      }
      board[i] = EMPTY;
      if (value > best) best = value;
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    return best;
  }

  /**
   * 老手/大师：标准五子棋式 alpha-beta。
   * 老手 2 层，大师 4 层；候选点按攻防棋型排序，窗口评估做叶子。
   */
  function chooseMoveAdvanced(board, aiColor, level) {
    if (countStones(board) === 0) {
      return { x: 9, y: 9, score: 0, reason: 'center' };
    }
    const opp = opposite(aiColor);
    const all = candidates(board, 2);
    if (!all.length) return null;

    // 一步成五必须先走，避免搜索为了“更好形状”错过直接胜利。
    const wins = all.filter((c) => wouldWin(board, c.x, c.y, aiColor));
    if (wins.length) {
      wins.sort((a, b) => centerBonus(b.x, b.y) - centerBonus(a.x, a.y));
      return { x: wins[0].x, y: wins[0].y, score: Infinity, reason: 'win' };
    }

    const master = level === 'master';
    const depth = master ? 4 : 2;
    const rootLimit = master ? 14 : 18;
    const innerLimit = master ? 9 : 12;
    const moves = orderedCandidates(board, aiColor, rootLimit);
    let best = null;
    let alpha = -Infinity;
    for (const m of moves) {
      const i = idx(m.x, m.y);
      board[i] = aiColor;
      let score;
      if (checkWin(board, m.x, m.y, aiColor)) {
        score = SEARCH_WIN;
      } else {
        score = -negamax(board, opp, depth - 1, -Infinity, -alpha, 1, innerLimit);
      }
      board[i] = EMPTY;
      if (!best || score > best.score) {
        best = { x: m.x, y: m.y, score, reason: master ? 'master-search' : 'veteran-search' };
      }
      if (score > alpha) alpha = score;
    }
    return best;
  }

  /** 供 UI 判断瞄准点附近有没有碰撞风险 */
  function collisionRisk(board, gx, gy) {
    return !!findCollision(board, gx, gy, COLLISION_RADIUS + 0.18);
  }

  return {
    SIZE, EMPTY, BLACK, WHITE, DIRS,
    SCATTER_SIGMA, SCATTER_LIMIT, COLLISION_RADIUS, AIM_RING,
    THROW_RANGE_MIN, THROW_RANGE_MAX, THROW_CYCLE_MS,
    THROW_SHRINK_MS, THROW_MIN_HOLD_MS, THROW_EXPAND_MS, THROW_MAX_HOLD_MS, THROW_RETURN_MS,
    createBoard, idx, inBounds, get, put, cloneBoard, opposite, colorName,
    checkWin, wouldWin, isFull, countStones,
    throwRangeInfo, throwRangeAt,
    snapToGrid, nearestEmptyCell, anyEmptyCell,
    scatter, findCollision, candidates, scorePoint, chooseMove, chooseMoveAdvanced,
    evaluateBoard, neighborDensity, collisionRisk,
  };
});
