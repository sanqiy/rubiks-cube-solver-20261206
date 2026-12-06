// Rubik's Cube solver — Kociemba two-phase search, written from scratch.
// One run answers 10 cubes from MAKEFUN_INPUT_DIR, writing each solution to
// MAKEFUN_OUTPUT_DIR/<id>/solution.txt. Deterministic: the search is cut off
// by a fixed node budget, never by the clock, and reads no environment
// variable as a source of variation.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube data
// Faces in Kociemba order. A move number is face * 3 + power, power 0 = a
// quarter turn clockwise, 1 = a half turn, 2 = a counter-clockwise quarter.
const FACES = 'URFDLB';
const N_MOVE = 18;

// One clockwise quarter turn of each face, as cubie permutations. cp/co
// cover the 8 corners (URF UFL ULB UBR DFR DLF DBL DRB), ep/eo the 12 edges
// (UR UF UL UB DR DF DL DB FR FL BL BR). newX[to] = oldX[perm[to]] with the
// orientation delta added. These six turns are the geometry of the cube.
const CP = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const CO = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Facelet positions (into the 54-letter string) of each corner / edge, in
// the order of the cubie lists above. Corner colours are named by their
// three faces, edge colours by their two faces.
const CORNER_AT = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_NAME = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_AT = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_NAME = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The 18 moves as cubie permutations, built by composing quarter turns.
const MV_CP: number[][] = [];
const MV_CO: number[][] = [];
const MV_EP: number[][] = [];
const MV_EO: number[][] = [];
const MV_INV: number[] = [];
function composeMove(face: number, turns: number): void {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let t = 0; t < turns; t++) {
    const ncp = new Array(8);
    const nco = new Array(8);
    const nep = new Array(12);
    const neo = new Array(12);
    for (let i = 0; i < 8; i++) { ncp[i] = cp[CP[face][i]]; nco[i] = (co[CP[face][i]] + CO[face][i]) % 3; }
    for (let i = 0; i < 12; i++) { nep[i] = ep[EP[face][i]]; neo[i] = (eo[EP[face][i]] + EO[face][i]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
  }
  MV_CP.push(cp); MV_CO.push(co); MV_EP.push(ep); MV_EO.push(eo);
}
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) composeMove(f, p + 1);
for (let m = 0; m < 18; m++) MV_INV.push((m / 3 | 0) * 3 + (m % 3 === 0 ? 2 : m % 3 === 1 ? 1 : 0));

function moveName(m: number): string {
  return FACES[m / 3 | 0] + ['', '2', "'"][m % 3];
}

// A cubie cube: four plain arrays.
interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }
function solvedCubie(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
// Scratch buffers shared by applyMove (single-threaded, synchronous use).
const S_CP = new Array(8);
const S_CO = new Array(8);
const S_EP = new Array(12);
const S_EO = new Array(12);
function applyMove(c: Cubie, m: number): void {
  const p = MV_CP[m], o = MV_CO[m], q = MV_EP[m], e = MV_EO[m];
  for (let i = 0; i < 8; i++) { S_CP[i] = c.cp[p[i]]; S_CO[i] = (c.co[p[i]] + o[i]) % 3; }
  for (let i = 0; i < 12; i++) { S_EP[i] = c.ep[q[i]]; S_EO[i] = (c.eo[q[i]] + e[i]) % 2; }
  for (let i = 0; i < 8; i++) { c.cp[i] = S_CP[i]; c.co[i] = S_CO[i]; }
  for (let i = 0; i < 12; i++) { c.ep[i] = S_EP[i]; c.eo[i] = S_EO[i]; }
}

// Facelet string -> cubie cube (null when the string names no real cube).
function fromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCubie();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    const at = CORNER_AT[i];
    let ori = 0;
    while (ori < 3 && s[at[ori]] !== 'U' && s[at[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[at[ori]];
    const b = s[at[(ori + 1) % 3]];
    const d = s[at[(ori + 2) % 3]];
    const j = CORNER_NAME.findIndex((nm) => nm[0] === a && nm[1] === b && nm[2] === d);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const at = EDGE_AT[i];
    const a = s[at[0]];
    const b = s[at[1]];
    let j = EDGE_NAME.findIndex((nm) => nm[0] === a && nm[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_NAME.findIndex((nm) => nm[0] === b && nm[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// ------------------------------------------------------------ coordinates
// Phase 1 coordinates: corner twist (3^7), edge flip (2^11) and the
// combination of the 4 middle-slice edges among the 12 edge slots (C(12,4)).
// Phase 2 coordinates: corner permutation (8!), permutation of the 8 U/D
// edges (8!) and permutation of the 4 slice edges (4!).
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM: number[][] = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push([]);
  for (let k = 0; k <= 4; k++) {
    BINOM[n][k] = k === 0 ? 1 : k > n ? 0 : BINOM[n - 1][k - 1] + BINOM[n - 1][k];
  }
}
// Combination index of a sorted 4-subset of {0..11} (colex order).
function combIndex(set4: number[]): number {
  let idx = 0;
  for (let i = 0; i < 4; i++) idx += BINOM[set4[i]][i + 1];
  return idx;
}
function twistOf(co: number[]): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}
function flipOf(eo: number[]): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f += eo[i] * (1 << i);
  return f;
}
function slicePosOf(ep: number[]): number {
  const set4: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) set4.push(i);
  return combIndex(set4);
}
const SOLVED_SLICE_POS = combIndex([8, 9, 10, 11]);
function permIndex(p: number[]): number {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[p.length - 1 - i];
  }
  return idx;
}
function permFromIndex(idx: number, n: number, out: number[]): void {
  const pool: number[] = [];
  for (let i = 0; i < n; i++) pool.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    out[i] = pool.splice(q, 1)[0];
    idx -= q * f;
  }
}

// Move tables over coordinates, built by applying each move to a decoded
// representative and re-encoding. Flat Int32Arrays: table[coord * 18 + m].
function buildCoordTables(): {
  twistMv: Int32Array; flipMv: Int32Array; sliceMv: Int32Array;
  cornerMv: Int32Array; edgeMv: Int32Array; slicePermMv: Int32Array;
} {
  const twistMv = new Int32Array(2187 * 18);
  const flipMv = new Int32Array(2048 * 18);
  const sliceMv = new Int32Array(495 * 18);
  const co = new Array(8);
  const eo = new Array(12);
  const ep = new Array(12);
  for (let t = 0; t < 2187; t++) {
    let rest = t;
    let sum = 0;
    for (let i = 0; i < 7; i++) { co[i] = rest % 3; sum += co[i]; rest = (rest / 3) | 0; }
    co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      const p = MV_CP[m], o = MV_CO[m];
      let nt = 0;
      for (let i = 0; i < 7; i++) nt += ((co[p[i]] + o[i]) % 3) * POW3[i];
      twistMv[t * 18 + m] = nt;
    }
  }
  for (let f = 0; f < 2048; f++) {
    let sum = 0;
    for (let i = 0; i < 11; i++) { eo[i] = (f >> i) & 1; sum += eo[i]; }
    eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) {
      const q = MV_EP[m], e = MV_EO[m];
      let nf = 0;
      for (let i = 0; i < 11; i++) nf += ((eo[q[i]] + e[i]) % 2) << i;
      flipMv[f * 18 + m] = nf;
    }
  }
  for (let s = 0; s < 495; s++) {
    // Decode the combination: the set whose colex index is s.
    let mask = 0;
    let rest = s;
    let need = 4;
    for (let slot = 11; slot >= 0 && need > 0; slot--) {
      const c = BINOM[slot][need];
      if (rest >= c) { rest -= c; mask |= (1 << slot); need--; }
    }
    for (let m = 0; m < 18; m++) {
      const q = MV_EP[m];
      let nmask = 0;
      for (let to = 0; to < 12; to++) if (mask & (1 << q[to])) nmask |= (1 << to);
      const set4: number[] = [];
      for (let i = 0; i < 12; i++) if (nmask & (1 << i)) set4.push(i);
      sliceMv[s * 18 + m] = combIndex(set4);
    }
  }
  // Phase 2 move tables over the 10 subgroup moves U U2 U' D D2 D' R2 L2 F2 B2.
  const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
  const cornerMv = new Int32Array(40320 * 10);
  const edgeMv = new Int32Array(40320 * 10);
  const slicePermMv = new Int32Array(24 * 10);
  const arr = new Array(8);
  const out = new Array(8);
  for (let p = 0; p < 40320; p++) {
    permFromIndex(p, 8, arr);
    for (let k = 0; k < 10; k++) {
      const m = P2[k];
      const cpT = MV_CP[m];
      for (let i = 0; i < 8; i++) out[i] = arr[cpT[i]];
      cornerMv[p * 10 + k] = permIndex(out);
      const epT = MV_EP[m];
      for (let i = 0; i < 8; i++) out[i] = arr[epT[i]];
      edgeMv[p * 10 + k] = permIndex(out);
    }
  }
  const s4 = new Array(4);
  const o4 = new Array(4);
  for (let p = 0; p < 24; p++) {
    permFromIndex(p, 4, s4);
    for (let k = 0; k < 10; k++) {
      const epT = MV_EP[P2[k]];
      for (let i = 0; i < 4; i++) o4[i] = s4[epT[8 + i] - 8];
      slicePermMv[p * 10 + k] = permIndex(o4);
    }
  }
  return { twistMv, flipMv, sliceMv, cornerMv, edgeMv, slicePermMv };
}

// Breadth-first pruning table over a pair of coordinates. dist[a * nb + b]
// is the shortest distance from (a0, b0) using the given move tables.
// Values fit in a byte (max depth well under 127).
function buildPrune(
  na: number, nb: number, a0: number, b0: number,
  mvA: Int32Array, mvB: Int32Array, nMoves: number,
): Int8Array {
  const dist = new Int8Array(na * nb).fill(-1);
  const queue = new Int32Array(na * nb);
  let head = 0, tail = 0;
  dist[a0 * nb + b0] = 0;
  queue[tail++] = a0 * nb + b0;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / nb) | 0;
    const b = cur - a * nb;
    const d = dist[cur];
    const baseA = a * nMoves;
    const baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const nxt = mvA[baseA + m] * nb + mvB[baseB + m];
      if (dist[nxt] < 0) { dist[nxt] = d + 1; queue[tail++] = nxt; }
    }
  }
  return dist;
}

// ------------------------------------------------------------------ search
// Phase 2 moves (the subgroup H): U U2 U' D D2 D' R2 L2 F2 B2, indexed 0..9.
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

// Opposite faces: U<->D, R<->L, F<->B. A move is skipped when its face
// repeats the previous face, or when it is the smaller-indexed face of an
// opposite pair that follows its partner (the two orders commute).
function opposite(a: number, b: number): boolean {
  return (a === 0 && b === 3) || (a === 3 && b === 0) || (a === 1 && b === 4) ||
    (a === 4 && b === 1) || (a === 2 && b === 5) || (a === 5 && b === 2);
}

interface Tables {
  twistMv: Int32Array; flipMv: Int32Array; sliceMv: Int32Array;
  cornerMv: Int32Array; edgeMv: Int32Array; slicePermMv: Int32Array;
  tfPrun: Int8Array; tsPrun: Int8Array; fsPrun: Int8Array;
  csPrun: Int8Array; esPrun: Int8Array;
}

class Solver {
  t: Tables;
  nodes = 0;
  nodeLimit = 0;
  aborted = false;
  // Phase 2 per-hit node caps, reset for every subgroup-H path tried.
  hitNodes = 0;
  // Move order used by the phase 1 search. Rotating it changes which
  // prefix cluster the depth-first search explores first, so retrying an
  // aborted attempt under a rotated order samples a different part of the
  // subgroup-H path space instead of re-walking the same prefix.
  order: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  // Nodes spent by this cube across all its attempts (for the global cap).
  used = 0;
  passNodes = 0;
  hitLimit = 150000;
  passLimit = 50000;
  hitAborted = false;
  solDepth2 = 0;
  cube: Cubie = solvedCubie();
  path1: number[] = [];
  path2: number[] = [];

  constructor(t: Tables) { this.t = t; }

  h1(twist: number, flip: number, slice: number): number {
    const a = this.t.tfPrun[twist * 2048 + flip];
    const b = this.t.tsPrun[twist * 495 + slice];
    const c = this.t.fsPrun[flip * 495 + slice];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  }
  h2(cpIdx: number, epIdx: number, spIdx: number): number {
    const a = this.t.csPrun[cpIdx * 24 + spIdx];
    const b = this.t.esPrun[epIdx * 24 + spIdx];
    return a > b ? a : b;
  }

  // Depth-first phase 2 search from (cpIdx, epIdx, spIdx), exact depth
  // limit `maxDepth`. First solution found (shortest for this limit only
  // when called with increasing limits) is left in path2.
  dfs2(depth: number, maxDepth: number, cpIdx: number, epIdx: number, spIdx: number, prevFace: number): boolean {
    if (this.hitAborted || this.aborted) return false;
    if (++this.hitNodes > this.hitLimit) { this.hitAborted = true; return false; }
    if (++this.passNodes > this.passLimit) { this.hitAborted = true; return false; }
    if (++this.nodes > this.nodeLimit) { this.aborted = true; return false; }
    const h = this.h2(cpIdx, epIdx, spIdx);
    if (h === 0) { this.solDepth2 = depth; return true; }
    if (depth + h > maxDepth) return false;
    for (let k = 0; k < 10; k++) {
      const face = P2_FACE[k];
      if (face === prevFace) continue;
      if (opposite(face, prevFace) && face < prevFace) continue;
      const ncp = this.t.cornerMv[cpIdx * 10 + k];
      const nep = this.t.edgeMv[epIdx * 10 + k];
      const nsp = this.t.slicePermMv[spIdx * 10 + k];
      this.path2[depth] = P2[k];
      if (this.dfs2(depth + 1, maxDepth, ncp, nep, nsp, face)) return true;
      if (this.hitAborted || this.aborted) return false;
    }
    return false;
  }

  // Try to finish the subgroup-H state the phase 1 path leaves, within
  // `limit` phase 2 moves. Iterative deepening, so the phase 2 answer for
  // this H path is its shortest: the outer loop re-runs the whole attempt
  // at a smaller total when it wants a shorter solution, and a short
  // phase 2 here is what makes the first answer short. A per-pass and a
  // per-path node cap keep one bad H path from eating the attempt's
  // budget; when either trips, this H path is abandoned, not retried
  // deeper. Returns the phase 2 moves, or null.
  tryPhase2(limit: number): number[] | null {
    const cpIdx = permIndex(this.cube.cp);
    const epArr = this.cube.ep.slice(0, 8);
    const epIdx = permIndex(epArr);
    const spArr = this.cube.ep.slice(8, 12).map((v) => v - 8);
    const spIdx = permIndex(spArr);
    const h = this.h2(cpIdx, epIdx, spIdx);
    if (h > limit) return null;
    this.hitNodes = 0;
    this.hitAborted = false;
    for (let d = h; d <= limit; d++) {
      this.passNodes = 0;
      this.path2.length = d;
      if (this.dfs2(0, d, cpIdx, epIdx, spIdx, -1)) return this.path2.slice(0, this.solDepth2);
      if (this.aborted || this.hitAborted) return null;
    }
    return null;
  }

  // Depth-first phase 1 search to exact depth `maxDepth`, enumerating
  // subgroup-H paths. Each H path is tried in phase 2 with `p2Limit`
  // moves; the first success (and the search stops after `collectCap`
  // H paths) is returned as a full move list.
  dfs1(depth: number, maxDepth: number, twist: number, flip: number, slice: number,
    prevFace: number, p2Limit: number, collectCap: number,
    found: { n: number; sol: number[] | null }): void {
    if (this.aborted || found.sol !== null) return;
    if (++this.nodes > this.nodeLimit) { this.aborted = true; return; }
    const h = this.h1(twist, flip, slice);
    if (h === 0) {
      found.n++;
      const sol2 = this.tryPhase2(p2Limit);
      if (sol2 !== null) found.sol = this.path1.slice(0, depth).concat(sol2);
      return;
    }
    if (depth + h > maxDepth) return;
    if (depth >= maxDepth) return;
    for (let oi = 0; oi < 18; oi++) {
      const m = this.order[oi];
      const face = m / 3 | 0;
      if (face === prevFace) continue;
      if (opposite(face, prevFace) && face < prevFace) continue;
      const nt = this.t.twistMv[twist * 18 + m];
      const nf = this.t.flipMv[flip * 18 + m];
      const ns = this.t.sliceMv[slice * 18 + m];
      applyMove(this.cube, m);
      this.path1[depth] = m;
      this.dfs1(depth + 1, maxDepth, nt, nf, ns, face, p2Limit, collectCap, found);
      applyMove(this.cube, MV_INV[m]);
      if (this.aborted || found.sol !== null || found.n >= collectCap) return;
    }
  }

  // One attempt: find a solution of at most `total` moves. Phase 1 depths
  // are tried shortest-first so the first H path has the largest phase 2
  // allowance. Returns the move list, or null when the node budget runs out
  // (or no solution exists within `total`).
  attempt(cube: Cubie, total: number, nodeSlice: number, collectCap: number, shift: number): number[] | null {
    this.cube = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
    this.nodes = 0;
    this.nodeLimit = nodeSlice;
    this.aborted = false;
    for (let i = 0; i < 18; i++) this.order[i] = (i + shift) % 18;
    const twist = twistOf(cube.co);
    const flip = flipOf(cube.eo);
    const slice = slicePosOf(cube.ep);
    const h = this.h1(twist, flip, slice);
    // Phase 1 depths up to 13: the shortest total solution can route
    // through a 13-move phase 1 prefix with a very short phase 2 (i004
    // and i010 on the practice set need exactly that for 20 moves).
    const top = total < 13 ? total : 13;
    for (let d1 = h; d1 <= top; d1++) {
      const found = { n: 0, sol: null as number[] | null };
      this.path1.length = d1;
      this.dfs1(0, d1, twist, flip, slice, -1, total - d1, collectCap, found);
      if (found.sol !== null) { this.used += this.nodes; return found.sol; }
      if (this.aborted) { this.used += this.nodes; return null; }
    }
    this.used += this.nodes;
    return null;
  }

  // Solve one cube: first find any solution of at most 22 moves (retrying
  // under a rotated move order only when the find slice runs out), then
  // keep trying one move shorter while the per-cube node budget lasts.
  // One deep attempt per target beats several shallow rotated ones: a
  // failed attempt that exhausted its enumeration (not aborted) proves
  // there is no shorter solution in the enumerated space, so the loop
  // stops; an aborted one at the find stage is retried rotated.
  solve(cube: Cubie, cubeBudget: number): number[] | null {
    if (isSolved(cube)) return [];
    this.used = 0;
    let best: number[] | null = null;
    for (const shift of [0, 6, 12]) {
      if (this.used >= cubeBudget) break;
      const slice = Math.min(3000000, cubeBudget - this.used);
      best = this.attempt(cube, 22, slice, 100000, shift);
      if (best !== null) break;
      if (!this.aborted) break;
    }
    if (best === null) return null;
    while (best.length > 14) {
      if (this.used >= cubeBudget) break;
      // One deep attempt per target, using whatever this cube's budget
      // still holds: a failed attempt that exhausted its enumeration
      // (not aborted) proves there is no shorter solution in the
      // enumerated space, so the loop stops.
      const slice = Math.min(8000000, cubeBudget - this.used);
      const cand = this.attempt(cube, best.length - 1, slice, 100000, 0);
      if (cand === null) break;
      if (cand.length < best.length) best = cand;
      else break;
    }
    return best;
  }
}

// Merge consecutive turns of one face (U U -> U2, U U' -> nothing, ...).
function tidy(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = m / 3 | 0;
    const pow = m % 3;
    const turns = pow === 0 ? 1 : pow === 1 ? 2 : 3;
    const last = out.length - 1;
    if (last >= 0 && (out[last] / 3 | 0) === face) {
      const lp = out[last] % 3;
      const lturns = lp === 0 ? 1 : lp === 1 ? 2 : 3;
      const sum = (turns + lturns) % 4;
      if (sum === 0) out.pop();
      else out[last] = face * 3 + (sum === 1 ? 0 : sum === 2 ? 1 : 2);
    } else {
      out.push(m);
    }
  }
  return out;
}

// Replay a move list on a cube copy and check it ends solved.
function verifies(cube: Cubie, moves: number[]): boolean {
  const c = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
  for (const m of moves) applyMove(c, m);
  return isSolved(c);
}

// ---------------------------------------------------------------------- main
function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const tables = buildCoordTables();
  const t: Tables = {
    ...tables,
    tfPrun: buildPrune(2187, 2048, 0, 0, tables.twistMv, tables.flipMv, 18),
    tsPrun: buildPrune(2187, 495, 0, SOLVED_SLICE_POS, tables.twistMv, tables.sliceMv, 18),
    fsPrun: buildPrune(2048, 495, 0, SOLVED_SLICE_POS, tables.flipMv, tables.sliceMv, 18),
    csPrun: buildPrune(40320, 24, 0, 0,
      tables.cornerMv, tables.slicePermMv, 10),
    esPrun: buildPrune(40320, 24, 0, 0,
      tables.edgeMv, tables.slicePermMv, 10),
  };
  const solver = new Solver(t);
  const ids = readdirSync(inputDir).sort();
  // Global node budget across the set: at ~3M nodes/s this keeps the whole
  // run near 26 s worst case, far inside the 60 s wall even on a slower
  // grader CPU.
  // Each cube gets a fair share of what is left (remaining nodes divided
  // by cubes still to come), so a heavy early cube can never starve a
  // later one of any solution; unused budget flows forward to later cubes.
  let remaining = 72000000;
  for (let idx = 0; idx < ids.length; idx++) {
    const id = ids[idx];
    const text = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim();
    const cube = fromFacelets(text);
    let out = '';
    if (cube !== null) {
      const fair = remaining / (ids.length - idx);
      const budget = fair < 12000000 ? fair : 12000000;
      const moves = solver.solve(cube, budget);
      remaining -= solver.used;
      if (moves !== null) {
        const clean = tidy(moves);
        if (verifies(cube, clean)) out = clean.map(moveName).join(' ');
      }
    }
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), out + '\n');
  }
}

main();
