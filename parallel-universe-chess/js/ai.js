/* 平行宇宙棋 · 专用 AI
 * 这不是把原版象棋 AI 直接套过来：走法生成、双生同步、跨线吃子、
 * 双王安全都按本模式重写；评估函数额外考虑双生对齐与跨线通路。
 * 搜索采用“束搜索 + Alpha-Beta”，在 16x8 的高分支局面下控制思考时间。
 */
(function (global) {
  'use strict';

  const E = global.ParallelChess ||
    (typeof require !== 'undefined' ? require('./engine.js') : null);
  if (!E) throw new Error('ParallelChess engine is required before ai.js');

  const MATE = 1000000;
  const now = (typeof performance !== 'undefined' && performance.now)
    ? () => performance.now()
    : () => Date.now();

  const DIFFICULTIES = {
    easy: {
      key: 'easy', label: '轻松',
      depth: 1, beamRoot: 6, childCap: 14, beamChild: 6,
      time: 320, noise: 55, extraRandom: 3,
    },
    normal: {
      key: 'normal', label: '标准',
      depth: 2, beamRoot: 20, childCap: 30, beamChild: 14,
      time: 1000, noise: 12, extraRandom: 2,
    },
    hard: {
      key: 'hard', label: '困难',
      depth: 3, beamRoot: 20, childCap: 20, beamChild: 10,
      time: 1900, noise: 3, extraRandom: 1,
    },
  };

  function chooseMove(state, options) {
    const opts = options || {};
    const preset = Object.assign({}, DIFFICULTIES[opts.difficulty] || DIFFICULTIES.normal,
      opts.overrides || {});
    const side = opts.color == null ? state.turn : opts.color;
    const start = now();
    const ctx = {
      deadline: start + (opts.timeLimit || preset.time),
      childCap: preset.childCap,
      beamChild: preset.beamChild,
      nodes: 0,
      timeout: false,
    };

    const root = E.generateMoves(state, side, { order: true, checks: true, cap: Infinity });
    if (!root.length) return null;

    const pool = root.slice(0, Math.min(preset.beamRoot, root.length));
    if (preset.extraRandom > 0 && root.length > pool.length) {
      for (let k = 0; k < preset.extraRandom; k++) {
        const idx = pool.length + Math.floor(Math.random() * (root.length - pool.length));
        if (pool.indexOf(root[idx]) < 0) pool.push(root[idx]);
      }
    }

    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      if (ctx.timeout || now() > ctx.deadline) break;
      const move = pool[i];
      let nextState = move.next;
      if (!nextState) {
        const res = E.applyMove(state, move);
        if (!res) continue;
        nextState = res.state;
        move.next = nextState;
      }
      let score;
      if (preset.depth <= 1) {
        score = E.evaluate(nextState, side);
      } else {
        score = -negamax(nextState, 1 - side, preset.depth - 1,
          -Infinity, Infinity, 1, ctx);
      }
      score += (Math.random() * 2 - 1) * preset.noise;
      if (score > bestScore || (score === bestScore && Math.random() < 0.25)) {
        bestScore = score;
        best = move;
      }
    }

    if (!best) best = root[0];
    best.aiScore = Math.round(bestScore);
    best.aiNodes = ctx.nodes;
    best.aiMs = Math.round(now() - start);
    return best;
  }

  function negamax(state, side, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 31) === 0 && now() > ctx.deadline) {
      ctx.timeout = true;
      return E.evaluate(state, side);
    }
    if (depth <= 0) return E.evaluate(state, side);

    const moves = E.generateMoves(state, side, { order: true, checks: true, cap: ctx.childCap });
    if (!moves.length) {
      return E.isInCheck(state, side) ? -MATE + ply : 0;
    }
    const n = Math.min(moves.length, ctx.beamChild);
    let best = -Infinity;
    for (let i = 0; i < n; i++) {
      if (ctx.timeout) break;
      let child = moves[i].next;
      if (!child) {
        const res = E.applyMove(state, moves[i]);
        if (!res) continue;
        child = res.state;
        moves[i].next = child;
      }
      const score = -negamax(child, 1 - side, depth - 1,
        -beta, -alpha, ply + 1, ctx);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best === -Infinity ? E.evaluate(state, side) : best;
  }

  // 给界面/调参脚本使用的自对弈入口：双方都用同一个 AI，返回棋谱和结果。
  function playSelfGame(options) {
    const opts = options || {};
    const maxPlies = opts.maxPlies || 160;
    let state = E.createInitialState();
    const moves = [];
    for (let ply = 0; ply < maxPlies; ply++) {
      const status = E.getStatus(state);
      if (status.kind === 'checkmate' || status.kind === 'stalemate') {
        return { state, moves, result: status.kind, winner: status.winner, plies: ply };
      }
      const move = chooseMove(state, {
        difficulty: opts.difficulty || 'normal',
        timeLimit: opts.timeLimit,
      });
      if (!move) return { state, moves, result: 'no-move', winner: null, plies: ply };
      const text = E.moveText(state, move);
      const applied = E.applyMove(state, move);
      if (!applied) return { state, moves, result: 'error', winner: null, plies: ply };
      moves.push({ ply, text: text.text, move: move, captured: applied.captured });
      state = applied.state;
    }
    return { state, moves, result: 'max-plies', winner: null, plies: maxPlies };
  }

  const AI = {
    DIFFICULTIES,
    chooseMove,
    playSelfGame,
    MATE,
  };

  global.ParallelAI = AI;
  if (typeof module !== 'undefined' && module.exports) module.exports = AI;
})(typeof window !== 'undefined' ? window : globalThis);
