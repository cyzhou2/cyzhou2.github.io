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
  const AIM_RING = 1.8;         // UI 散布圈半径，同时也是硬截断半径
  const SCATTER_LIMIT = AIM_RING;
  const COLLISION_RADIUS = 0.9; // 两枚棋子中心距小于此值视为撞击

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

  /** 供 UI 判断瞄准点附近有没有碰撞风险 */
  function collisionRisk(board, gx, gy) {
    return !!findCollision(board, gx, gy, COLLISION_RADIUS + 0.18);
  }

  return {
    SIZE, EMPTY, BLACK, WHITE, DIRS,
    SCATTER_SIGMA, SCATTER_LIMIT, COLLISION_RADIUS, AIM_RING,
    createBoard, idx, inBounds, get, put, cloneBoard, opposite, colorName,
    checkWin, wouldWin, isFull, countStones,
    snapToGrid, nearestEmptyCell, anyEmptyCell,
    scatter, findCollision, candidates, scorePoint, chooseMove, neighborDensity,
    collisionRisk,
  };
});
