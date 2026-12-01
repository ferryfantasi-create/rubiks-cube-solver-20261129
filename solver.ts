// A Kociemba two-phase solver, written from scratch for the rubiks-cube-solver-01 bounty.
// The algorithm is Herbert Kociemba's two-phase method (the same family as the public
// min2phase / Cube Explorer / cubejs solvers the bounty names): phase 1 searches into the
// subgroup G1 = <U, D, R2, F2, L2, B2> with twist/flip/slice coordinates and pruning
// tables, phase 2 finishes inside G1 with corner/edge permutation coordinates.
// The search is the classic d1-major order: phase 1 is tried at increasing
// depth, and every G1 state it reaches is finished by phase 2 from its lower
// bound up, so the search keeps every shorter solution it finds until the
// node budget is spent. All budgets are node counts, never wall time, so two
// runs are byte-identical.

// ---------------------------------------------------------------- cube model
// A cube in cubie form: cp/co (8 corners), ep/eo (12 edges). A move is face*3+power:
// power 0 = quarter turn, 1 = half turn, 2 = counter-quarter turn (half-turn metric).

export const FACES = 'URFDLB';

// The six face turns as cubie permutations and orientation deltas. For a face turn,
// cp[to] names the corner that moves to slot `to`, co[to] its twist added there;
// ep/eo the same for edges. (The standard cubie model; these values are the
// definition of a face turn.)
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

export class Cube {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
  constructor(o?: { cp: number[]; co: number[]; ep: number[]; eo: number[] }) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone(): Cube { return new Cube(this); }
  /** Apply one face turn to this cube. */
  multiply(m: { cp: number[]; co: number[]; ep: number[]; eo: number[] }): Cube {
    const cp = new Array(8);
    const co = new Array(8);
    for (let to = 0; to < 8; to++) { const f = m.cp[to]; cp[to] = this.cp[f]; co[to] = (this.co[f] + m.co[to]) % 3; }
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 12; to++) { const f = m.ep[to]; ep[to] = this.ep[f]; eo[to] = (this.eo[f] + m.eo[to]) % 2; }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }
  /** Apply move number m (face*3+power). */
  turn(m: number): Cube {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.multiply(face);
    return this;
  }
  apply(moves: number[]): Cube { for (const m of moves) this.turn(m); return this; }
  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  /** Facelet string (Kociemba order U,R,F,D,L,B, 9 facelets each). */
  toFacelets(): string {
    const cornerFacelet = [
      [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
      [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
    ];
    const edgeFacelet = [
      [5, 10], [7, 19], [3, 37], [1, 46],
      [32, 16], [28, 25], [30, 43], [34, 52],
      [23, 12], [21, 41], [50, 39], [48, 14],
    ];
    const cornerColor = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
    const edgeColor = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++)
      for (let n = 0; n < 3; n++) out[cornerFacelet[i][(n + this.co[i]) % 3]] = cornerColor[this.cp[i]][n];
    for (let i = 0; i < 12; i++)
      for (let n = 0; n < 2; n++) out[edgeFacelet[i][(n + this.eo[i]) % 2]] = edgeColor[this.ep[i]][n];
    return out.join('');
  }
  /** The cube a facelet string names, or null when it names none. */
  static fromFacelets(s: string): Cube | null {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const cornerFacelet = [
      [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
      [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
    ];
    const edgeFacelet = [
      [5, 10], [7, 19], [3, 37], [1, 46],
      [32, 16], [28, 25], [30, 43], [34, 52],
      [23, 12], [21, 41], [50, 39], [48, 14],
    ];
    const cornerColor = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
    const edgeColor = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
    const c = new Cube();
    const seenC = new Set<number>();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[cornerFacelet[i][ori]] !== 'U' && s[cornerFacelet[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[cornerFacelet[i][(ori + 1) % 3]];
      const col2 = s[cornerFacelet[i][(ori + 2) % 3]];
      const j = cornerColor.findIndex((cc) => cc[0] === s[cornerFacelet[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const a = s[edgeFacelet[i][0]];
      const b = s[edgeFacelet[i][1]];
      let j = edgeColor.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) { j = edgeColor.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

export const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------- coordinates
// Kociemba's coordinates: twist (corner orientation, 3^7), flip (edge orientation,
// 2^11), slice (which 4 of the 12 edge slots hold the middle-slice edges FR/FL/BL/BR
// and their order, 495*24), and the permutation coordinates of 6 corners / 6 edges.

const factorial = (n: number): number => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const rotLeft = (a: number[], l: number, r: number): void => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotRight = (a: number[], l: number, r: number): void => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };

/** A permutation coordinate over the cubies start..end of the corners or edges. */
function permCoord(corners: boolean, start: number, end: number, fromEnd = false) {
  const span = end - start;
  const maxB = factorial(span + 1);
  const last = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(span + 1).fill(0);
  return {
    set(cube: Cube, index: number): Cube {
      for (let i = 0; i <= span; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= last; i++) perm[i] = -1;
      for (let j = 1; j <= span; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotRight(our, 0, j); k--; }
      }
      let x = span;
      if (fromEnd) {
        for (let j = 0; j <= last; j++) {
          const c = cnk(last - j, x + 1);
          if (a - c >= 0) { perm[j] = our[span - x]; a -= c; x--; }
        }
      } else {
        for (let j = last; j >= 0; j--) {
          const c = cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
    get(cube: Cube): number {
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= span; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = last; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) { a += cnk(last - j, x + 1); our[span - x] = perm[j]; x++; }
        }
      } else {
        for (let j = 0; j <= last; j++) {
          if (start <= perm[j] && perm[j] <= end) { a += cnk(j, x + 1); our[x] = perm[j]; x++; }
        }
      }
      for (let j = span; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotLeft(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube: Cube, v: number): Cube {
      let parity = 0;
      for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; cube.co[i] = o; parity += o; }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube: Cube): number { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  },
  flip: {
    set(cube: Cube, v: number): Cube {
      let parity = 0;
      for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; cube.eo[i] = o; parity += o; }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube: Cube): number { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  },
  slice: permCoord(false, 8, 11, true), // FR,FL,BL,BR positions+order (495*24)
  corners6: permCoord(true, 0, 5), // URF..DLF (20160)
  edges6: permCoord(false, 0, 5), // UR..DF (20160)
  edges3a: permCoord(false, 0, 2), // UR,UF,UL (1320)
  edges3b: permCoord(false, 3, 5), // UB,DR,DF (1320)
};

const cornerParity = (cube: Cube): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 11880; // 495 positions * 24 orders
const N_SLICE_POS = 495;
const N_SLICE_ORD = 24;
const N_C6 = 20160;
const N_E6 = 20160;
const N_E3 = 1320;
const N_PARITY = 2;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move of face f: never the same face twice, opposite faces
 * only in the order U-then-D, R-then-L, F-then-B (they commute, so one order suffices). */
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

interface Tables {
  twist: Int32Array; flip: Int32Array; slice: Int32Array;
  corners6: Int32Array; edges6: Int32Array; edges3a: Int32Array; edges3b: Int32Array;
  merge: Int32Array;
  pSliceTwist: Uint8Array; pSliceFlip: Uint8Array;
  pCorners: Uint8Array; pEdges: Uint8Array;
}
let T: Tables | null = null;

function buildMoveTable(coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const get = (COORD[coord] as { get(c: Cube): number }).get;
  const set = (COORD[coord] as { set(c: Cube, v: number): Cube }).set;
  for (let i = 0; i < size; i++) {
    set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube.multiply(BASIC[j]);
        table[i * 18 + j * 3 + k] = get(cube);
      }
      cube.multiply(BASIC[j]);
    }
  }
  return table;
}

function buildPruning(size: number, moves: number[] | Int8Array, next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) { table[j] = depth + 1; done++; }
      }
    }
  }
  return table;
}

/** Build every table once (about 1.5 s). */
export function initTables(): Tables {
  if (T) return T;
  const twist = buildMoveTable('twist', N_TWIST);
  const flip = buildMoveTable('flip', N_FLIP);
  const slice = buildMoveTable('slice', N_SLICE);
  const corners6 = buildMoveTable('corners6', N_C6);
  const edges6 = buildMoveTable('edges6', N_E6);
  const edges3a = buildMoveTable('edges3a', N_E3);
  const edges3b = buildMoveTable('edges3b', N_E3);
  // Merge the two 3-edge coordinates into the 6-edge one.
  const merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.edges3a.set(a, x);
      COORD.edges3b.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = v === -1 ? -1 : COORD.edges6.get(b);
    }
  }
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  const pSliceTwist = buildPruning(N_SLICE_POS * N_TWIST, all18, (i, m) => {
    const slicePos = i % N_SLICE_POS;
    const tw = (i / N_SLICE_POS) | 0;
    return twist[tw * 18 + m] * N_SLICE_POS + ((slice[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0);
  });
  const pSliceFlip = buildPruning(N_SLICE_POS * N_FLIP, all18, (i, m) => {
    const slicePos = i % N_SLICE_POS;
    const fl = (i / N_SLICE_POS) | 0;
    return flip[fl * 18 + m] * N_SLICE_POS + ((slice[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0);
  });
  const pCorners = buildPruning(N_SLICE_ORD * N_C6 * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const sliceOrd = ((i / 2) | 0) % N_SLICE_ORD;
    const c = (i / 2 / N_SLICE_ORD) | 0;
    return (corners6[c * 18 + m] * N_SLICE_ORD + slice[sliceOrd * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  const pEdges = buildPruning(N_SLICE_ORD * N_E6 * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const sliceOrd = ((i / 2) | 0) % N_SLICE_ORD;
    const c = (i / 2 / N_SLICE_ORD) | 0;
    return (edges6[c * 18 + m] * N_SLICE_ORD + slice[sliceOrd * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T = { twist, flip, slice, corners6, edges6, edges3a, edges3b, merge, pSliceTwist, pSliceFlip, pCorners, pEdges };
  return T;
}

// ---------------------------------------------------------------- search
export interface SolveOptions {
  /** Node budget for solving one cube. */
  nodes: number;
  /** Longest solution to accept. */
  maxLength?: number;
}

/**
 * Solve one cube with the classic d1-major two-phase search (the order the
 * public two-phase solvers use). Two passes:
 *  A) a quick first-solution search, capped at a small slice of the budget —
 *     this always yields a solution of at most maxLength;
 *  B) the same search with the rest of the budget, accepting every shorter
 *     solution it finds. Returns the shortest solution found (never null when
 *     a solution of at most maxLength exists, which it always does).
 */
export function solve(cube: Cube, opts: SolveOptions): { moves: number[] | null; nodes: number } {
  const t = initTables();
  const maxLength = opts.maxLength ?? 22;
  const budget = opts.nodes;
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const slice0 = COORD.slice.get(cube);
  const slicePos0 = (slice0 / N_SLICE_ORD) | 0;
  const parity0 = cornerParity(cube);
  const c60 = COORD.corners6.get(cube);
  const e3a0 = COORD.edges3a.get(cube);
  const e3b0 = COORD.edges3b.get(cube);

  const path = new Int8Array(64);
  let spent = 0;
  let stop = false;
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let nodeLimit = budget;
  let firstOnly = false;

  const dist1 = (flip: number, twist: number, slicePos: number): number =>
    Math.max(t.pSliceFlip[N_SLICE_POS * flip + slicePos], t.pSliceTwist[N_SLICE_POS * twist + slicePos]);
  const dist2 = (e6: number, c6: number, sliceOrd: number, parity: number): number =>
    Math.max(
      t.pEdges[(N_SLICE_ORD * e6 + sliceOrd) * 2 + parity],
      t.pCorners[(N_SLICE_ORD * c6 + sliceOrd) * 2 + parity],
    );

  // -- phase 2: depth-first inside G1, exactly `togo` moves left. --
  function phase2(depth: number, togo: number, e6: number, c6: number, sliceOrd: number, parity: number, last: number): boolean {
    if (++spent > nodeLimit) { stop = true; return false; }
    if (togo === 0) return dist2(e6, c6, sliceOrd, parity) === 0;
    if (dist2(e6, c6, sliceOrd, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, t.edges6[e6 * 18 + m], t.corners6[c6 * 18 + m], t.slice[sliceOrd * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // -- replay a phase-1 path into the phase-2 coordinates. --
  function replayPhase1(d1: number): { e6: number; c6: number; sliceOrd: number; parity: number } {
    let c6 = c60;
    let sl = slice0;
    let par = parity0;
    let e3a = e3a0;
    let e3b = e3b0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      c6 = t.corners6[c6 * 18 + m];
      sl = t.slice[sl * 18 + m];
      par = PARITY_MOVE[par][m];
      e3a = t.edges3a[e3a * 18 + m];
      e3b = t.edges3b[e3b * 18 + m];
    }
    return { e6: t.merge[e3a * 336 + e3b], c6, sliceOrd: sl, parity: par };
  }

  // -- phase 2 from a phase-1 path, trying depths from the lower bound up while
  //    the total stays under bestLen. Records the solution when one is found. --
  function startPhase2(d1: number): boolean {
    const s = replayPhase1(d1);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(s.e6, s.c6, s.sliceOrd, s.parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, s.e6, s.c6, s.sliceOrd, s.parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (firstOnly) stop = true;
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  // -- phase 1, classic order: depth-first to exactly `togo` moves. --
  function phase1A(depth: number, togo: number, flip: number, twist: number, slicePos: number, last: number): void {
    if (++spent > nodeLimit) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slicePos) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slicePos) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1A(depth + 1, togo - 1, t.flip[flip * 18 + m], t.twist[twist * 18 + m], (t.slice[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  // Pass A: first solution, classic order, capped at a small slice of the budget.
  // (A small cap: the improvement pass restarts the same search, so the nodes
  // pass A spends are spent twice; keep the cap small so the waste is small.)
  const classic = (): void => {
    for (let d1 = 0; d1 <= maxLength && !stop; d1++) phase1A(0, d1, flip0, twist0, slicePos0, 6);
  };
  firstOnly = true;
  nodeLimit = Math.min(budget, 300000);
  classic();
  firstOnly = false;
  stop = false;
  nodeLimit = budget;

  // Pass B: the same search with the rest of the budget, keeping every shorter
  // solution it finds.
  if (best !== null) {
    classic();
  } else {
    // Pass A found nothing in its cap (should not happen): run the classic
    // search again with the full budget, stopping at the first solution.
    firstOnly = true;
    classic();
    firstOnly = false;
    stop = false;
    if (best !== null) classic();
  }
  return { moves: best, nodes: Math.min(spent, budget) };
}
