/* 平行宇宙棋 · 规则引擎
 * 16 x 8 棋盘：左宇宙 alpha（x 0..7）、右宇宙 beta（x 8..15）。
 * 每方在两边各有一整套棋子；每个棋子都有一个“平行自我”。
 * 走一个棋子时，它的平行自我同步行动；跨过中线时，平行自我绕外侧虚构空间
 * 到达目标格的镜像格。一个棋子被吃，它的平行自我一起消失。
 */
(function (global) {
  'use strict';

  const W = 16;
  const H = 8;
  const N = W * H;
  const EMPTY = -1;
  const WHITE = 0;
  const BLACK = 1;
  const PAWN = 0;
  const KNIGHT = 1;
  const BISHOP = 2;
  const ROOK = 3;
  const QUEEN = 4;
  const KING = 5;
  const TYPE_CHARS = ['p', 'n', 'b', 'r', 'q', 'k'];
  const TYPE_LETTERS = ['P', 'N', 'B', 'R', 'Q', 'K'];
  const TYPE_NAMES = ['兵', '马', '象', '车', '后', '王'];
  const VALUE = [100, 320, 330, 500, 900, 0];
  const UNI_NAMES = ['左', '右'];
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const START_BACK = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK];

  function sq(x, y) { return y * W + x; }
  function xOf(s) { return s & 15; }
  function yOf(s) { return s >> 4; }
  function inBoard(x, y) { return x >= 0 && x < W && y >= 0 && y < H; }
  function universeOfX(x) { return x < 8 ? 0 : 1; }
  function localX(x) { return x & 7; }
  function mirrorX(x, universe) { return universe * 8 + (x & 7); }
  function otherUniverse(u) { return 1 - u; }
  function lastRank(color) { return color === WHITE ? 7 : 0; }
  function startRank(color) { return color === WHITE ? 1 : 6; }
  function homeRank(color) { return color === WHITE ? 0 : 7; }
  function pawnDir(color) { return color === WHITE ? 1 : -1; }
  function colorName(color) { return color === WHITE ? '白' : '黑'; }
  function uniName(x) { return UNI_NAMES[universeOfX(x)]; }
  function coord(s) {
    return FILES[localX(xOf(s))] + (yOf(s) + 1);
  }
  function coordUni(s) { return uniName(xOf(s)) + coord(s); }

  function createEmptyState() {
    const board = new Int16Array(N).fill(EMPTY);
    const pos = new Int16Array(64).fill(-1);
    const alive = new Uint8Array(64);
    const type = new Uint8Array(64);
    const color = new Uint8Array(64);
    const twin = new Int16Array(64).fill(-1);
    const moved = new Uint8Array(64);
    const ep = new Int16Array(2).fill(-1);
    return {
      board,
      pos,
      alive,
      type,
      color,
      twin,
      moved,
      ep,
      turn: WHITE,
      kings: { 0: [], 1: [] },
      moveCount: 0,
    };
  }

  function addPiece(state, id, side, kind, x, y) {
    if (id < 0 || id >= 64) throw new Error('piece id out of range: ' + id);
    if (state.alive[id]) throw new Error('piece id already used: ' + id);
    const s = sq(x, y);
    state.board[s] = id;
    state.pos[id] = s;
    state.alive[id] = 1;
    state.type[id] = kind;
    state.color[id] = side;
    state.moved[id] = 0;
    if (kind === KING) state.kings[side].push(id);
    return id;
  }

  function linkTwins(state, a, b) {
    state.twin[a] = b;
    state.twin[b] = a;
  }

  function createInitialState() {
    const state = createEmptyState();
    // 每半 16 子，左右同构；左子与右子互为平行自我。
    for (let u = 0; u < 2; u++) {
      const base = u * 8;
      for (let lx = 0; lx < 8; lx++) {
        const wId = u * 16 + lx;
        addPiece(state, wId, WHITE, START_BACK[lx], base + lx, 0);
        const wpId = u * 16 + 8 + lx;
        addPiece(state, wpId, WHITE, PAWN, base + lx, 1);
        const bId = 32 + u * 16 + lx;
        addPiece(state, bId, BLACK, START_BACK[lx], base + lx, 7);
        const bpId = 32 + u * 16 + 8 + lx;
        addPiece(state, bpId, BLACK, PAWN, base + lx, 6);
      }
    }
    for (let i = 0; i < 16; i++) {
      linkTwins(state, i, 16 + i);         // 白方
      linkTwins(state, 32 + i, 48 + i);    // 黑方
    }
    state.turn = WHITE;
    return state;
  }

  function cloneState(state) {
    return {
      board: state.board.slice(),
      pos: state.pos.slice(),
      alive: state.alive.slice(),
      type: state.type.slice(),
      color: state.color,
      twin: state.twin,
      moved: state.moved.slice(),
      ep: state.ep.slice(),
      kings: state.kings,
      turn: state.turn,
      moveCount: state.moveCount,
    };
  }

  function pieceAt(state, x, y) {
    if (!inBoard(x, y)) return -1;
    return state.board[sq(x, y)];
  }

  function isEnemy(state, a, b) {
    return a >= 0 && b >= 0 && state.color[a] !== state.color[b];
  }

  function killPair(state, id, captured) {
    if (id < 0 || !state.alive[id]) return;
    const pair = [id, state.twin[id]];
    for (let k = 0; k < 2; k++) {
      const victim = pair[k];
      if (victim < 0 || !state.alive[victim]) continue;
      if (state.type[victim] === KING) continue; // 王不会被吃
      state.alive[victim] = 0;
      const at = state.pos[victim];
      if (at >= 0 && state.board[at] === victim) state.board[at] = EMPTY;
      state.pos[victim] = -1;
      if (captured) captured.push(victim);
    }
  }

  const KNIGHT_DELTAS = [
    [1, 2], [2, 1], [-1, 2], [-2, 1],
    [1, -2], [2, -1], [-1, -2], [-2, -1],
  ];
  const KING_DELTAS = [
    [1, 0], [1, 1], [0, 1], [-1, 1],
    [-1, 0], [-1, -1], [0, -1], [1, -1],
  ];
  const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const QUEEN_DIRS = BISHOP_DIRS.concat(ROOK_DIRS);

  function pathClear(state, fx, fy, tx, ty) {
    const dx = Math.sign(tx - fx);
    const dy = Math.sign(ty - fy);
    let x = fx + dx;
    let y = fy + dy;
    while (x !== tx || y !== ty) {
      if (state.board[sq(x, y)] !== EMPTY) return false;
      x += dx;
      y += dy;
    }
    return true;
  }

  function isPseudoLegalMove(state, id, tx, ty) {
    if (id < 0 || !state.alive[id]) return false;
    if (!inBoard(tx, ty)) return false;
    const fx = xOf(state.pos[id]);
    const fy = yOf(state.pos[id]);
    if (fx === tx && fy === ty) return false;
    const to = sq(tx, ty);
    const target = state.board[to];
    if (target !== EMPTY) {
      if (state.color[target] === state.color[id]) return false;
      if (state.type[target] === KING) return false; // 王只能被将死，不能被吃
    }
    const dx = tx - fx;
    const dy = ty - fy;
    const kind = state.type[id];
    if (kind === PAWN) {
      const dir = pawnDir(state.color[id]);
      if (dx === 0) {
        if (dy === dir && target === EMPTY) return true;
        if (dy === 2 * dir && fy === startRank(state.color[id]) && target === EMPTY) {
          return state.board[sq(fx, fy + dir)] === EMPTY;
        }
        return false;
      }
      if (Math.abs(dx) === 1 && dy === dir && target !== EMPTY) return true;
      return false;
    }
    if (kind === KNIGHT) {
      return (Math.abs(dx) === 1 && Math.abs(dy) === 2) ||
             (Math.abs(dx) === 2 && Math.abs(dy) === 1);
    }
    if (kind === BISHOP) {
      return Math.abs(dx) === Math.abs(dy) && pathClear(state, fx, fy, tx, ty);
    }
    if (kind === ROOK) {
      return (dx === 0 || dy === 0) && pathClear(state, fx, fy, tx, ty);
    }
    if (kind === QUEEN) {
      return ((dx === 0 || dy === 0) || (Math.abs(dx) === Math.abs(dy))) &&
             pathClear(state, fx, fy, tx, ty);
    }
    if (kind === KING) {
      return Math.max(Math.abs(dx), Math.abs(dy)) === 1;
    }
    return false;
  }

  function pieceTargets(state, id) {
    const out = [];
    const fx = xOf(state.pos[id]);
    const fy = yOf(state.pos[id]);
    const kind = state.type[id];
    if (kind === PAWN) {
      const dir = pawnDir(state.color[id]);
      const oneY = fy + dir;
      if (inBoard(fx, oneY) && state.board[sq(fx, oneY)] === EMPTY) {
        if (isPseudoLegalMove(state, id, fx, oneY)) out.push(sq(fx, oneY));
        if (fy === startRank(state.color[id])) {
          const twoY = fy + 2 * dir;
          if (inBoard(fx, twoY) && state.board[sq(fx, twoY)] === EMPTY &&
              isPseudoLegalMove(state, id, fx, twoY)) {
            out.push(sq(fx, twoY));
          }
        }
      }
      for (const ddx of [-1, 1]) {
        const tx = fx + ddx;
        const ty = fy + dir;
        if (inBoard(tx, ty) && isPseudoLegalMove(state, id, tx, ty)) out.push(sq(tx, ty));
      }
      return out;
    }
    const deltas = kind === KNIGHT ? KNIGHT_DELTAS
      : kind === KING ? KING_DELTAS
      : kind === BISHOP ? BISHOP_DIRS
      : kind === ROOK ? ROOK_DIRS
      : QUEEN_DIRS;
    if (kind === KNIGHT || kind === KING) {
      for (const [dx, dy] of deltas) {
        const tx = fx + dx;
        const ty = fy + dy;
        if (inBoard(tx, ty) && isPseudoLegalMove(state, id, tx, ty)) out.push(sq(tx, ty));
      }
      return out;
    }
    for (const [dx, dy] of deltas) {
      let x = fx + dx;
      let y = fy + dy;
      while (inBoard(x, y)) {
        if (isPseudoLegalMove(state, id, x, y)) out.push(sq(x, y));
        if (state.board[sq(x, y)] !== EMPTY) break;
        x += dx;
        y += dy;
      }
    }
    return out;
  }

  // 补充 a/h 外圈接缝：平面扫描只能覆盖左右宇宙中间接缝，
  // 左 a↔右 h 的外圈移动需要单独按圆柱坐标扫描。
  function wrappedTargets(state, id) {
    const out = [];
    const seen = new Set();
    const fx = xOf(state.pos[id]);
    const fy = yOf(state.pos[id]);
    const kind = state.type[id];
    const add = (tx, ty) => {
      if (!inBoard(tx, ty)) return false;
      const to = sq(tx, ty);
      if (to === state.pos[id] || seen.has(to)) return false;
      const occupant = state.board[to];
      if (occupant !== EMPTY) {
        if (state.color[occupant] === state.color[id]) return false;
        if (state.type[occupant] === KING) return false;
        seen.add(to);
        out.push(to);
        return true;
      }
      seen.add(to);
      out.push(to);
      return false;
    };

    if (kind === PAWN) {
      const dir = pawnDir(state.color[id]);
      const ty = fy + dir;
      if (inBoard(0, ty)) {
        for (const ddx of [-1, 1]) {
          const tx = (fx + ddx + W) % W;
          const occupant = state.board[sq(tx, ty)];
          if (occupant !== EMPTY && state.color[occupant] !== state.color[id] &&
              state.type[occupant] !== KING) add(tx, ty);
        }
      }
      return out;
    }

    if (kind === KNIGHT || kind === KING) {
      const deltas = kind === KNIGHT ? KNIGHT_DELTAS : KING_DELTAS;
      for (const [dx, dy] of deltas) {
        const tx = (fx + dx + W) % W;
        const ty = fy + dy;
        if (inBoard(tx, ty)) add(tx, ty);
      }
      return out;
    }

    const dirs = kind === BISHOP ? BISHOP_DIRS
      : kind === ROOK ? ROOK_DIRS
      : QUEEN_DIRS;
    for (const [dx, dy] of dirs) {
      let x = fx;
      let y = fy;
      for (let step = 0; step < W; step++) {
        x = (x + dx + W) % W;
        y += dy;
        if (y < 0 || y >= H) break;
        if (x === fx && y === fy) break;
        const capture = add(x, y);
        if (capture || state.board[sq(x, y)] !== EMPTY) break;
      }
    }
    return out;
  }

  function mergedTargets(state, id) {
    const out = pieceTargets(state, id);
    const seen = new Set(out);
    for (const to of wrappedTargets(state, id)) {
      if (!seen.has(to)) {
        seen.add(to);
        out.push(to);
      }
    }
    return out;
  }

  function castleInfo(state, kingId, wing) {
    const side = state.color[kingId];
    const twinId = state.twin[kingId];
    if (twinId < 0) return null;
    if (!state.alive[kingId] || !state.alive[twinId]) return null;
    if (state.type[kingId] !== KING || state.type[twinId] !== KING) return null;
    if (state.moved[kingId] || state.moved[twinId]) return null;

    const kFrom = state.pos[kingId];
    const tKFrom = state.pos[twinId];
    const kx = xOf(kFrom), ky = yOf(kFrom);
    const tkx = xOf(tKFrom), tky = yOf(tKFrom);
    if (localX(kx) !== 4 || ky !== homeRank(side)) return null;
    if (localX(tkx) !== 4 || tky !== ky) return null;

    const u = universeOfX(kx);
    const tu = universeOfX(tkx);
    const rookFile = wing === 'K' ? 7 : 0;
    const rookFrom = sq(u * 8 + rookFile, ky);
    const tRookFrom = sq(tu * 8 + rookFile, tky);
    const rookId = state.board[rookFrom];
    const tRookId = state.board[tRookFrom];
    if (rookId < 0 || tRookId < 0) return null;
    if (state.type[rookId] !== ROOK || state.type[tRookId] !== ROOK) return null;
    if (state.twin[rookId] !== tRookId) return null;
    if (state.moved[rookId] || state.moved[tRookId]) return null;

    const clearFiles = wing === 'K' ? [5, 6] : [1, 2, 3];
    for (const f of clearFiles) {
      if (state.board[sq(u * 8 + f, ky)] !== EMPTY) return null;
      if (state.board[sq(tu * 8 + f, tky)] !== EMPTY) return null;
    }

    // 王不能正在被将军（两个宇宙的王都算）
    if (isInCheck(state, side)) return null;

    // 王经过/落点的格子不能受攻击；isSquareAttacked 会扫描整个 16×8，
    // 因此棋盘另一侧的火力也会截断易位路线。
    const pathFiles = wing === 'K' ? [4, 5, 6] : [4, 3, 2];
    for (const f of pathFiles) {
      if (isSquareAttacked(state, u * 8 + f, ky, 1 - side)) return null;
      if (isSquareAttacked(state, tu * 8 + f, tky, 1 - side)) return null;
    }

    return {
      kingId, twinId, kFrom, tKFrom,
      ky, tky, u, tu,
      to: sq(u * 8 + (wing === 'K' ? 6 : 2), ky),
      tTo: sq(tu * 8 + (wing === 'K' ? 6 : 2), tky),
      rookId, tRookId, rookFrom, tRookFrom,
      rookTo: sq(u * 8 + (wing === 'K' ? 5 : 3), ky),
      tRookTo: sq(tu * 8 + (wing === 'K' ? 5 : 3), tky),
    };
  }

  function generateCastlingMoves(state, side) {
    const out = [];
    for (const kingId of state.kings[side]) {
      if (!state.alive[kingId]) continue;
      for (const wing of ['K', 'Q']) {
        const info = castleInfo(state, kingId, wing);
        if (!info) continue;
        out.push({
          id: kingId,
          twinId: info.twinId,
          from: info.kFrom,
          tFrom: info.tKFrom,
          to: info.to,
          tTo: info.tTo,
          fx: xOf(info.kFrom), fy: yOf(info.kFrom),
          tfx: xOf(info.tKFrom), tfy: yOf(info.tKFrom),
          tx: xOf(info.to), ty: yOf(info.to),
          ttx: xOf(info.tTo), tty: yOf(info.tTo),
          cross: false,
          castle: wing,
          rookId: info.rookId,
          tRookId: info.tRookId,
          rookFrom: info.rookFrom,
          tRookFrom: info.tRookFrom,
          rookTo: info.rookTo,
          tRookTo: info.tRookTo,
          promotion: false,
          promo: QUEEN,
        });
      }
    }
    return out;
  }

  function generateEnPassantMoves(state, side) {
    const out = [];
    const ep0 = state.ep[0];
    const ep1 = state.ep[1];
    if (ep0 < 0 || ep1 < 0) return out;
    if (localX(xOf(ep0)) !== localX(xOf(ep1)) || yOf(ep0) !== yOf(ep1)) return out;

    const dir = pawnDir(side);
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id] || state.color[id] !== side || state.type[id] !== PAWN) continue;
      const twinId = state.twin[id];
      if (twinId < 0 || !state.alive[twinId] || state.type[twinId] !== PAWN) continue;

      const from = state.pos[id];
      const px = xOf(from), py = yOf(from);
      const u = universeOfX(px);
      const ep = state.ep[u];
      if (ep < 0) continue;
      const epLocal = localX(xOf(ep));
      const epY = yOf(ep);
      const targetX = u * 8 + epLocal;
      const capY = epY - dir;
      if (py !== capY || Math.abs(px - targetX) !== 1) continue;

      const victimSq = sq(targetX, capY);
      const victimId = state.board[victimSq];
      if (victimId < 0 || state.color[victimId] === side || state.type[victimId] !== PAWN) continue;

      const tFrom = state.pos[twinId];
      const qx = xOf(tFrom), qy = yOf(tFrom);
      const tu = universeOfX(qx);
      const epQ = state.ep[tu];
      if (epQ < 0) continue;
      if (localX(xOf(epQ)) !== epLocal || yOf(epQ) !== epY) continue;
      const targetXQ = tu * 8 + epLocal;
      if (qy !== capY || Math.abs(qx - targetXQ) !== 1) continue;
      if (Math.sign(targetX - px) !== Math.sign(targetXQ - qx)) continue;

      const to = sq(targetX, epY);
      const tTo = sq(targetXQ, epY);
      if (state.board[to] !== EMPTY || state.board[tTo] !== EMPTY) continue;

      const victimQSq = sq(targetXQ, capY);
      const tVictimId = state.board[victimQSq];
      if (tVictimId < 0 || state.color[tVictimId] === side || state.type[tVictimId] !== PAWN) continue;

      out.push({
        id, twinId, from, to, tFrom, tTo,
        fx: px, fy: py, tfx: qx, tfy: qy,
        tx: xOf(to), ty: yOf(to), ttx: xOf(tTo), tty: yOf(tTo),
        cross: false,
        ep: true,
        epVictimId: victimId,
        tEpVictimId: tVictimId,
        promotion: false,
        promo: QUEEN,
      });
    }
    return out;
  }

  function generatePseudoMoves(state, side) {
    const moves = [];
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id] || state.color[id] !== side) continue;
      const twinId = state.twin[id];
      if (twinId < 0 || !state.alive[twinId]) continue; // 双生同生共死
      const from = state.pos[id];
      const tFrom = state.pos[twinId];
      const fx = xOf(from), fy = yOf(from);
      const targets = mergedTargets(state, id);
      for (const to of targets) {
        const tx = xOf(to), ty = yOf(to);
        if (to === tFrom) continue; // 不能落在平行自我当前格
        const cross = universeOfX(tx) !== universeOfX(fx);
        let tTo;
        if (cross) {
          // 平行自我绕外侧虚构空间，到达“目标格在本侧宇宙的镜像格”。
          const destUni = universeOfX(fx);
          const ttx = destUni * 8 + localX(tx);
          const tty = ty;
          tTo = sq(ttx, tty);
          if (tTo === from) continue;
          const occupant = state.board[tTo];
          if (occupant !== EMPTY) {
            if (state.color[occupant] === state.color[twinId]) continue;
            if (state.type[occupant] === KING) continue;
          }
        } else {
          const dx = tx - fx;
          const dy = ty - fy;
          const qx = xOf(tFrom) + dx;
          const qy = yOf(tFrom) + dy;
          if (!inBoard(qx, qy)) continue;
          if (universeOfX(qx) !== universeOfX(xOf(tFrom))) continue;
          if (!isPseudoLegalMove(state, twinId, qx, qy)) continue;
          tTo = sq(qx, qy);
          if (tTo === from) continue;
        }
        const promotion =
          (state.type[id] === PAWN && ty === lastRank(state.color[id])) ||
          (state.type[twinId] === PAWN && yOf(tTo) === lastRank(state.color[twinId]));
        moves.push({
          id, twinId, from, to, tFrom, tTo,
          fx, fy, tx, ty,
          tfx: xOf(tFrom), tfy: yOf(tFrom),
          ttx: xOf(tTo), tty: yOf(tTo),
          cross, promotion, promo: QUEEN,
        });
      }
    }
    for (const m of generateCastlingMoves(state, side)) moves.push(m);
    for (const m of generateEnPassantMoves(state, side)) moves.push(m);
    return moves;
  }

  // 兼容旧的全局名
  global.ParallelChess = global.ParallelChess || {};
  Object.assign(global.ParallelChess, {
    W, H, N, EMPTY, WHITE, BLACK,
    PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
    TYPE_CHARS, TYPE_LETTERS, TYPE_NAMES, VALUE, UNI_NAMES, FILES,
    sq, xOf, yOf, inBoard, universeOfX, localX, mirrorX,
    otherUniverse, lastRank, startRank, homeRank, pawnDir,
    colorName, uniName, coord, coordUni,
    createEmptyState, createInitialState, addPiece, linkTwins,
    cloneState, pieceAt, isEnemy, killPair,
    KNIGHT_DELTAS, KING_DELTAS, BISHOP_DIRS, ROOK_DIRS, QUEEN_DIRS,
    pathClear, isPseudoLegalMove, pieceTargets, generatePseudoMoves,
  });

  function applyMove(state, move) {
    if (!move) return null;
    if (!state.alive[move.id] || !state.alive[move.twinId]) return null;
    if (state.pos[move.id] !== move.from || state.pos[move.twinId] !== move.tFrom) return null;
    if (move.to === move.tFrom || move.tTo === move.from) return null;
    if (move.to === move.tTo) return null;

    const s = cloneState(state);
    const p = move.id;
    const q = move.twinId;
    const captured = [];

    if (move.castle) {
      if (s.board[move.from] !== p || s.board[move.tFrom] !== q) return null;
      if (s.board[move.rookFrom] !== move.rookId || s.board[move.tRookFrom] !== move.tRookId) return null;
      if (s.board[move.to] !== EMPTY || s.board[move.tTo] !== EMPTY) return null;
      if (s.board[move.rookTo] !== EMPTY || s.board[move.tRookTo] !== EMPTY) return null;

      s.board[move.from] = EMPTY;
      s.board[move.tFrom] = EMPTY;
      s.board[move.rookFrom] = EMPTY;
      s.board[move.tRookFrom] = EMPTY;
      s.board[move.to] = p;
      s.board[move.tTo] = q;
      s.board[move.rookTo] = move.rookId;
      s.board[move.tRookTo] = move.tRookId;
      s.pos[p] = move.to;
      s.pos[q] = move.tTo;
      s.pos[move.rookId] = move.rookTo;
      s.pos[move.tRookId] = move.tRookTo;
      s.moved[p] = s.moved[q] = 1;
      s.moved[move.rookId] = s.moved[move.tRookId] = 1;
      s.ep[0] = s.ep[1] = -1;
      s.turn = 1 - s.turn;
      s.moveCount++;
      return { state: s, captured };
    }

    if (move.ep) {
      if (s.board[move.to] !== EMPTY || s.board[move.tTo] !== EMPTY) return null;
      const v1 = move.epVictimId;
      const v2 = move.tEpVictimId;
      if (v1 < 0 || v2 < 0) return null;
      if (!s.alive[v1] || s.color[v1] === s.color[p] || s.type[v1] !== PAWN) return null;
      if (!s.alive[v2] || s.color[v2] === s.color[q] || s.type[v2] !== PAWN) return null;

      s.board[move.from] = EMPTY;
      s.board[move.tFrom] = EMPTY;
      killPair(s, v1, captured);
      killPair(s, v2, captured);
      s.board[move.to] = p;
      s.board[move.tTo] = q;
      s.pos[p] = move.to;
      s.pos[q] = move.tTo;
      s.moved[p] = s.moved[q] = 1;
      s.ep[0] = s.ep[1] = -1;
      s.turn = 1 - s.turn;
      s.moveCount++;
      return { state: s, captured };
    }

    s.board[move.from] = EMPTY;
    s.board[move.tFrom] = EMPTY;

    let victim = s.board[move.to];
    if (victim !== EMPTY) {
      if (!isEnemy(s, victim, p) || s.type[victim] === KING) return null;
      killPair(s, victim, captured);
    }
    s.board[move.to] = p;
    s.pos[p] = move.to;

    victim = s.board[move.tTo];
    if (victim !== EMPTY) {
      if (!isEnemy(s, victim, q) || s.type[victim] === KING) return null;
      killPair(s, victim, captured);
    }
    s.board[move.tTo] = q;
    s.pos[q] = move.tTo;

    if (s.type[p] === PAWN && yOf(move.to) === lastRank(s.color[p])) {
      s.type[p] = move.promo == null ? QUEEN : move.promo;
    }
    if (s.type[q] === PAWN && yOf(move.tTo) === lastRank(s.color[q])) {
      s.type[q] = move.promo == null ? QUEEN : move.promo;
    }
    s.moved[p] = s.moved[q] = 1;

    // 过路兵目标只在“双生兵同时从起点前进两格”后保留一回合。
    s.ep[0] = -1;
    s.ep[1] = -1;
    if (s.type[p] === PAWN && s.type[q] === PAWN &&
        yOf(move.from) === startRank(s.color[p]) &&
        yOf(move.tFrom) === startRank(s.color[q]) &&
        Math.abs(yOf(move.to) - yOf(move.from)) === 2 &&
        Math.abs(yOf(move.tTo) - yOf(move.tFrom)) === 2) {
      const dir = pawnDir(s.color[p]);
      s.ep[universeOfX(xOf(move.from))] = sq(xOf(move.from), yOf(move.from) + dir);
      s.ep[universeOfX(xOf(move.tFrom))] = sq(xOf(move.tFrom), yOf(move.tFrom) + dir);
    }

    s.turn = 1 - s.turn;
    s.moveCount++;
    return { state: s, captured };
  }

  function wrappedDx(px, tx) {
    const d = Math.abs(px - tx);
    return Math.min(d, W - d);
  }

  function isSquareAttacked(state, tx, ty, bySide) {
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id] || state.color[id] !== bySide) continue;
      const px = xOf(state.pos[id]);
      const py = yOf(state.pos[id]);
      const kind = state.type[id];
      if (kind === PAWN) {
        const dir = pawnDir(bySide);
        if (py + dir === ty && wrappedDx(px, tx) === 1) return true;
        continue;
      }
      if (kind === KNIGHT) {
        const dx = wrappedDx(px, tx), dy = Math.abs(py - ty);
        if ((dx === 1 && dy === 2) || (dx === 2 && dy === 1)) return true;
        continue;
      }
      if (kind === KING) {
        if (Math.max(wrappedDx(px, tx), Math.abs(py - ty)) === 1) return true;
        continue;
      }
      const dirs = kind === BISHOP ? BISHOP_DIRS
        : kind === ROOK ? ROOK_DIRS
        : QUEEN_DIRS;
      for (let d = 0; d < dirs.length; d++) {
        let x = px + dirs[d][0];
        let y = py + dirs[d][1];
        for (let step = 0; step < W; step++) {
          x = (x + W) % W;
          if (!inBoard(x, y)) break;
          if (x === tx && y === ty) return true;
          if (state.board[sq(x, y)] !== EMPTY) break;
          x += dirs[d][0];
          y += dirs[d][1];
        }
      }
    }
    return false;
  }

  function isInCheck(state, side) {
    const kings = state.kings[side];
    for (let i = 0; i < kings.length; i++) {
      const id = kings[i];
      if (!state.alive[id]) continue;
      const at = state.pos[id];
      if (isSquareAttacked(state, xOf(at), yOf(at), 1 - side)) return true;
    }
    return false;
  }

  function attackersOfSquare(state, tx, ty, bySide) {
    const out = [];
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id] || state.color[id] !== bySide) continue;
      const px = xOf(state.pos[id]);
      const py = yOf(state.pos[id]);
      const kind = state.type[id];
      if (kind === PAWN) {
        const dir = pawnDir(bySide);
        if (py + dir === ty && wrappedDx(px, tx) === 1) out.push(id);
        continue;
      }
      if (kind === KNIGHT) {
        const dx = wrappedDx(px, tx), dy = Math.abs(py - ty);
        if ((dx === 1 && dy === 2) || (dx === 2 && dy === 1)) out.push(id);
        continue;
      }
      if (kind === KING) {
        if (Math.max(wrappedDx(px, tx), Math.abs(py - ty)) === 1) out.push(id);
        continue;
      }
      const dirs = kind === BISHOP ? BISHOP_DIRS
        : kind === ROOK ? ROOK_DIRS
        : QUEEN_DIRS;
      let hit = false;
      for (let d = 0; d < dirs.length && !hit; d++) {
        let x = px + dirs[d][0];
        let y = py + dirs[d][1];
        for (let step = 0; step < W; step++) {
          x = (x + W) % W;
          if (!inBoard(x, y)) break;
          if (x === tx && y === ty) { out.push(id); hit = true; break; }
          if (state.board[sq(x, y)] !== EMPTY) break;
          x += dirs[d][0];
          y += dirs[d][1];
        }
      }
    }
    return out;
  }

  function moveIsCapture(state, move) {
    if (!move) return false;
    if (move.ep) return true;
    return state.board[move.to] !== EMPTY || state.board[move.tTo] !== EMPTY;
  }

  function quickScore(state, move) {
    let score = 0;
    if (move.ep) {
      for (const victimId of [move.epVictimId, move.tEpVictimId]) {
        if (victimId < 0 || !state.alive[victimId]) continue;
        const tw = state.twin[victimId];
        score += 1000 + VALUE[state.type[victimId]] +
          (tw >= 0 && state.alive[tw] ? VALUE[state.type[tw]] : 0);
      }
    } else {
      const v1 = state.board[move.to];
      if (v1 !== EMPTY && isEnemy(state, v1, move.id)) {
        const t1 = state.twin[v1];
        score += 1000 + VALUE[state.type[v1]] +
          (t1 >= 0 && state.alive[t1] ? VALUE[state.type[t1]] : 0);
      }
      const v2 = state.board[move.tTo];
      if (v2 !== EMPTY && isEnemy(state, v2, move.twinId)) {
        const t2 = state.twin[v2];
        score += 1000 + VALUE[state.type[v2]] +
          (t2 >= 0 && state.alive[t2] ? VALUE[state.type[t2]] : 0);
      }
    }
    if (move.promotion) score += 800;
    if (move.cross) score += 30;
    if (move.castle) score += 60;
    score += centerWeight(move.tx, move.ty) + centerWeight(move.ttx, move.tty) * 0.7;
    score += Math.random() * 4;
    return score;
  }

  function centerWeight(x, y) {
    const lx = localX(x);
    const center = 3.5 - Math.abs(lx - 3.5);
    const rank = 3.5 - Math.abs(y - 3.5);
    return center * 2 + rank * 1.5;
  }

  function generateMoves(state, side, opts) {
    const o = opts || {};
    const pseudo = generatePseudoMoves(state, side);
    if (o.order) {
      for (let i = 0; i < pseudo.length; i++) pseudo[i].order = quickScore(state, pseudo[i]);
      pseudo.sort((a, b) => b.order - a.order);
    }
    const legal = [];
    const cap = o.cap == null ? Infinity : o.cap;
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const res = applyMove(state, m);
      if (!res) continue;
      if (isInCheck(res.state, side)) continue;
      m.next = res.state;
      m.captured = res.captured;
      if (o.checks) m.givesCheck = isInCheck(res.state, 1 - side);
      legal.push(m);
      if (legal.length >= cap) break;
    }
    if (o.order && o.checks) {
      legal.sort((a, b) => (b.givesCheck ? 1 : 0) - (a.givesCheck ? 1 : 0) ||
        (b.order || 0) - (a.order || 0));
    }
    return legal;
  }

  function getStatus(state) {
    const side = state.turn;
    const check = isInCheck(state, side);
    const moves = generateMoves(state, side, { order: false });
    if (moves.length === 0) {
      if (check) {
        return { kind: 'checkmate', winner: 1 - side, check: true, moves };
      }
      return { kind: 'stalemate', winner: null, check: false, moves };
    }
    return { kind: check ? 'check' : 'playing', winner: null, check, moves };
  }

  function notationSquare(globalX, y, includeBoard) {
    return (includeBoard ? (globalX < 8 ? 'l' : 'r') : '') +
      FILES[localX(globalX)] + (y + 1);
  }

  function notationFor(state, move, id, fromSq, toSq) {
    const fromX = xOf(fromSq);
    const toX = xOf(toSq);
    const cross = universeOfX(fromX) !== universeOfX(toX);
    const capture = move.ep ||
      (state.board[toSq] !== EMPTY && isEnemy(state, state.board[toSq], id));
    const piece = TYPE_LETTERS[state.type[id]];
    const source = notationSquare(fromX, yOf(fromSq), cross);
    const dest = notationSquare(toX, yOf(toSq), cross);
    let out = piece + source + '->' + (capture ? 'x' : '') + dest;
    if (state.type[id] === PAWN && yOf(toSq) === lastRank(state.color[id])) {
      out += ':' + TYPE_LETTERS[move.promo == null ? QUEEN : move.promo];
    }
    if (move.ep) out += ' e.p.';
    return out;
  }

  function moveText(state, move) {
    if (move.castle) {
      const main = move.castle === 'K' ? 'O-O' : 'O-O-O';
      return { main, twin: main, text: main + '  ∥  ' + main };
    }
    const main = notationFor(state, move, move.id, move.from, move.to);
    const twin = notationFor(state, move, move.twinId, move.tFrom, move.tTo);
    return { main, twin, text: main + '  ∥  ' + twin };
  }

  function pieceSquare(kind, color, x, y, ownPawnFiles, oppPawnFiles) {
    const lx = localX(x);
    const rank = color === WHITE ? y : 7 - y;
    const center = 3.5 - Math.abs(lx - 3.5);
    const seam = Math.min(lx, 7 - lx);
    let v = 0;
    if (kind === PAWN) {
      v = rank * 8 + center * 3 + (seam === 0 ? 2 : 0);
      if (rank === 6) v += 22;
    } else if (kind === KNIGHT) {
      v = center * 9 + (rank === 0 ? -8 : 0) + (seam === 0 ? 3 : 0);
    } else if (kind === BISHOP) {
      v = center * 5 + (rank === 0 ? -6 : 0) + (seam === 0 ? 2 : 0);
    } else if (kind === ROOK) {
      v = (rank === 6 ? 18 : 0) + center * 1.5 + (seam === 0 ? 4 : 0);
      const own = ownPawnFiles[x];
      const opp = oppPawnFiles[x];
      if (own === 0) v += opp === 0 ? 14 : 7;
    } else if (kind === QUEEN) {
      v = center * 3 + rank * 2 + (seam === 0 ? 3 : 0);
    } else if (kind === KING) {
      v = rank === 0 ? 12 : rank === 1 ? 2 : -rank * 7;
      v -= center * 4;
      if (lx === 6 || lx === 1) v += 5;
    }
    return v;
  }

  function evaluate(state, side) {
    const wPawnFiles = new Uint8Array(16);
    const bPawnFiles = new Uint8Array(16);
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id] || state.type[id] !== PAWN) continue;
      const x = xOf(state.pos[id]);
      if (state.color[id] === WHITE) wPawnFiles[x]++;
      else bPawnFiles[x]++;
    }
    let white = 0;
    let black = 0;
    let wBishops = 0;
    let bBishops = 0;
    for (let id = 0; id < 64; id++) {
      if (!state.alive[id]) continue;
      const c = state.color[id];
      const kind = state.type[id];
      const x = xOf(state.pos[id]);
      const y = yOf(state.pos[id]);
      const ownFiles = c === WHITE ? wPawnFiles : bPawnFiles;
      const oppFiles = c === WHITE ? bPawnFiles : wPawnFiles;
      const v = VALUE[kind] + pieceSquare(kind, c, x, y, ownFiles, oppFiles);
      if (c === WHITE) {
        white += v;
        if (kind === BISHOP) wBishops++;
      } else {
        black += v;
        if (kind === BISHOP) bBishops++;
      }
    }
    if (wBishops >= 2) white += (wBishops - 1) * 12;
    if (bBishops >= 2) black += (bBishops - 1) * 12;

    // 双生对齐：同一个局部格时，配合更顺，给一点默契分。
    for (let id = 0; id < 64; id++) {
      const t = state.twin[id];
      if (t <= id || !state.alive[id] || !state.alive[t]) continue;
      const p = state.pos[id];
      const q = state.pos[t];
      if (localX(xOf(p)) === localX(xOf(q)) && yOf(p) === yOf(q)) {
        if (state.color[id] === WHITE) white += 3;
        else black += 3;
      }
    }

    if (isInCheck(state, WHITE)) white -= 90;
    if (isInCheck(state, BLACK)) black -= 90;

    let score = white - black;
    if (side === BLACK) score = -score;
    return score + 8; // 先行之利
  }

  global.ParallelChess.applyMove = applyMove;
  global.ParallelChess.isSquareAttacked = isSquareAttacked;
  global.ParallelChess.isInCheck = isInCheck;
  global.ParallelChess.quickScore = quickScore;
  global.ParallelChess.centerWeight = centerWeight;
  global.ParallelChess.generateMoves = generateMoves;
  global.ParallelChess.getStatus = getStatus;
  global.ParallelChess.moveText = moveText;
  global.ParallelChess.notationSquare = notationSquare;
  global.ParallelChess.attackersOfSquare = attackersOfSquare;
  global.ParallelChess.moveIsCapture = moveIsCapture;
  global.ParallelChess.castleInfo = castleInfo;
  global.ParallelChess.generateCastlingMoves = generateCastlingMoves;
  global.ParallelChess.generateEnPassantMoves = generateEnPassantMoves;
  global.ParallelChess.pieceSquare = pieceSquare;
  global.ParallelChess.evaluate = evaluate;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.ParallelChess;
  }
})(typeof window !== 'undefined' ? window : globalThis);
