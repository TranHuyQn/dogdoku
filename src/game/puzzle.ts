// Dogdoku core puzzle engine — original clean-room implementation.
// Rules (classic Queens / Star Battle family):
//   N×N board split into N connected colour regions. Place N dogs so that
//   every region, every row and every column holds exactly one dog, and no
//   two dogs touch — not even diagonally.
//
// Generator (đợt 1 gameplay, 29/12/2026):
//   1. Place a valid solution.
//   2. Grow connected regions around it with a deliberately uneven size
//      distribution: a few small "anchor" regions (1–3 cells, fewer/smaller
//      as the tier rises) give the player an obvious opening move, the rest
//      share the remaining cells unevenly.
//   3. Repair uniqueness by reassigning boundary cells that break
//      alternative solutions found by the backtracking solver (anchor caps
//      are respected so the opening single survives).
//   4. Grade the board with a logic solver that only uses human techniques
//      in tiers — 1: single, 2: region↔line pointing/claiming,
//      3: locked sets + adjacency intersection, 4: contradiction chains.
//      A board is accepted only if it has an opening single and the logic
//      solver finishes it without guessing at the tier allowed for the
//      level. The resulting step profile is the difficulty score/label.
//
// Seeds are deterministic per level/day, and generated puzzles are cached
// by (size, seed, options) so re-renders never regenerate a board.

export type LogicTier = 1 | 2 | 3 | 4;

export interface DifficultyInfo {
  /** Weighted logic-step score; higher = harder. */
  score: number;
  label: string;
  /** Highest technique tier the logic solver actually needed. */
  maxTierUsed: number;
  /** Regions of size 1 at the start = obvious opening moves. */
  openingSingles: number;
  singles: number;
  regionLineSteps: number;
  lockedSetSteps: number;
  chainSteps: number;
  eliminations: number;
  /** Sum of 1/(singles available) per placement: a narrow forced path scores higher. */
  choicePressure: number;
  /** True when the logic solver solved the whole board without guessing. */
  solvedByLogic: boolean;
}

export interface Puzzle {
  size: number;
  /** regions[row][col] = region id 0..size-1 */
  regions: number[][];
  /** solution[row] = column of the dog in that row */
  solution: number[];
  /** Golden-bone cells (the Dogdoku twist). Never solution cells; each is
   *  orthogonally adjacent to at least one solution cell, so it can always
   *  be collected by placing that dog correctly. */
  bones: { row: number; col: number }[];
  seed: number;
  /** Technique tier this board was generated/graded for. */
  tier: LogicTier;
  difficulty: DifficultyInfo;
}

export interface GenerateOptions {
  /** Highest logic tier allowed when grading/accepting the board. */
  maxTier?: LogicTier;
  /** Number of small anchor regions to grow (first one is always size 1). */
  anchorCount?: number;
  /** Reject boards the logic solver finishes below this tier (too easy). */
  minTierUsed?: number;
  /** Reject boards scoring above this (too hard for the slot). */
  maxScore?: number;
  /** Reject boards scoring below this (too easy for the slot). */
  minScore?: number;
  /** Golden bones to place (special Golden-Bone boards carry more). */
  boneCount?: number;
}

/**
 * Campaign difficulty band (đợt 3 mục 9). Hard/SuperHard/Golden-Bone boards
 * occur on a clear, labelled cycle — never as unlabelled spikes:
 *   hard    from level 21, every 5  (21, 26, 31, 36, …)
 *   special from level 33, every 5  (33, 38, 43, 48, …) — Golden Bone, 1 heart
 *   super   from level 35, every 10 (35, 45, 55, 65, …)
 * The three cycles never overlap. Normal boards are score-capped below the
 * "Khó" threshold, hard boards must score inside the Khó band and super
 * boards inside the Siêu khó band (see labelForScore / optionsForLevel).
 */
export type LevelBand = 'normal' | 'hard' | 'super' | 'special';

export function bandForLevel(level: number): LevelBand {
  if (level >= 33 && level % 5 === 3) return 'special';
  if (level >= 35 && level % 10 === 5) return 'super';
  if (level >= 21 && level % 5 === 1) return 'hard';
  return 'normal';
}

export function isSpecialLevel(level: number): boolean {
  return bandForLevel(level) === 'special';
}

/** Visible badge for a band; normal boards carry their score label instead. */
export function bandLabel(band: LevelBand): string | null {
  if (band === 'hard') return 'KHÓ';
  if (band === 'super') return 'SIÊU KHÓ';
  if (band === 'special') return 'XƯƠNG VÀNG';
  return null;
}

/**
 * Dynamic-difficulty relief (đợt 3 mục 9), decided by the app from the
 * player's recent results and always shown to the player:
 *   easier   — regenerate the frontier board one tier/score-band lower
 *   givenDog — same board, one correct dog placed for free at the start
 */
export type ReliefMode = 'easier' | 'givenDog';

/** Deterministic PRNG (mulberry32) so levels/daily puzzles are stable. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Random valid placement: one dog per row/column, no touching. */
function placeSolution(n: number, rand: () => number): number[] | null {
  const sol = new Array<number>(n).fill(-1);
  const used = new Set<number>();
  const bt = (row: number): boolean => {
    if (row === n) return true;
    for (const c of shuffled([...Array(n).keys()], rand)) {
      if (used.has(c)) continue;
      if (row > 0 && Math.abs(sol[row - 1] - c) <= 1) continue;
      sol[row] = c;
      used.add(c);
      if (bt(row + 1)) return true;
      used.delete(c);
      sol[row] = -1;
    }
    return false;
  };
  return bt(0) ? sol : null;
}

/**
 * Grow N connected regions out of the solution cells. Anchor regions are
 * hard-capped at 1–3 cells (the opening footholds); the other regions get
 * uneven target sizes so the board never looks like N equal blobs.
 * Region id = row of its solution cell.
 */
function growRegions(
  n: number,
  sol: number[],
  rand: () => number,
  anchorCaps: Map<number, number>,
): number[][] {
  const reg: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  sol.forEach((c, row) => {
    reg[row][c] = row;
  });
  const size = new Array<number>(n).fill(1);

  // Target sizes: anchors take their cap, the rest share what's left unevenly.
  const target = new Array<number>(n).fill(1);
  let anchorCells = 0;
  anchorCaps.forEach((cap, g) => {
    target[g] = cap;
    anchorCells += cap;
  });
  const others = [...Array(n).keys()].filter((g) => !anchorCaps.has(g));
  const rest = n * n - anchorCells;
  if (others.length > 0) {
    const weights = others.map(() => 0.45 + rand() * 1.15);
    const wSum = weights.reduce((a, b) => a + b, 0);
    let assigned = 0;
    others.forEach((g, i) => {
      target[g] = Math.max(2, Math.round((rest * weights[i]) / wSum));
      assigned += target[g];
    });
    // Fix rounding drift on the largest region.
    const biggest = others.reduce((a, b) => (target[a] >= target[b] ? a : b));
    target[biggest] = Math.max(2, target[biggest] + (rest - assigned));
  }

  let left = n * n - n;
  while (left > 0) {
    // Candidate (cell, region) pairs on the frontier.
    const pairs: { r: number; c: number; g: number; w: number }[] = [];
    let total = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (reg[i][j] !== -1) continue;
        const neigh = new Set<number>();
        for (const [di, dj] of DIRS) {
          const a = i + di;
          const b = j + dj;
          if (a >= 0 && a < n && b >= 0 && b < n && reg[a][b] !== -1) neigh.add(reg[a][b]);
        }
        for (const g of neigh) {
          const cap = anchorCaps.get(g);
          if (cap !== undefined && size[g] >= cap) continue; // anchor full
          const hunger = Math.max(0, target[g] - size[g]);
          // Hungry regions grow fast; satisfied ones only mop up leftovers.
          const w = ((hunger + 0.3) * (hunger + 0.3)) / (1 + size[g] * 0.12);
          pairs.push({ r: i, c: j, g, w });
          total += w;
        }
      }
    }
    if (pairs.length === 0) {
      // Every frontier cell touches only full anchors (rare pocket): let the
      // smallest anchor overflow by one. The acceptance check still demands
      // an opening single, so a board that loses its last anchor is rejected.
      let placed = false;
      for (let i = 0; i < n && !placed; i++) {
        for (let j = 0; j < n && !placed; j++) {
          if (reg[i][j] !== -1) continue;
          for (const [di, dj] of DIRS) {
            const a = i + di;
            const b = j + dj;
            if (a >= 0 && a < n && b >= 0 && b < n && reg[a][b] !== -1) {
              reg[i][j] = reg[a][b];
              size[reg[a][b]]++;
              placed = true;
              break;
            }
          }
        }
      }
      if (!placed) break;
      left--;
      continue;
    }
    let x = rand() * total;
    let idx = 0;
    while (idx < pairs.length - 1 && x > pairs[idx].w) {
      x -= pairs[idx].w;
      idx++;
    }
    const p = pairs[idx];
    reg[p.r][p.c] = p.g;
    size[p.g]++;
    left--;
  }
  return reg;
}

/**
 * Bitmask backtracking solver. Returns up to `cap` solutions.
 * If `exclude` is given, that solution is skipped (used to hunt for an
 * alternative solution during uniqueness repair).
 */
export function solve(
  n: number,
  regions: number[][],
  opts: { cap?: number; exclude?: number[] } = {},
): number[][] {
  const cap = opts.cap ?? 2;
  const sols: number[][] = [];
  const sol = new Array<number>(n).fill(-1);
  const full = (1 << n) - 1;
  const bt = (row: number, colMask: number, regMask: number, prev: number): void => {
    if (sols.length >= cap) return;
    if (row === n) {
      if (!opts.exclude || sol.some((c, i) => c !== opts.exclude![i])) sols.push([...sol]);
      return;
    }
    let avail = full & ~colMask;
    if (prev >= 0) {
      avail &= ~(1 << prev);
      if (prev > 0) avail &= ~(1 << (prev - 1));
      if (prev < n - 1) avail &= ~(1 << (prev + 1));
    }
    while (avail) {
      const bit = avail & -avail;
      avail ^= bit;
      const c = 31 - Math.clz32(bit);
      const g = regions[row][c];
      if (regMask & (1 << g)) continue;
      sol[row] = c;
      bt(row + 1, colMask | bit, regMask | (1 << g), c);
      sol[row] = -1;
      if (sols.length >= cap) return;
    }
  };
  bt(0, 0, 0, -1);
  return sols;
}

/** Count solutions, stopping at `cap` (default 2 = enough to prove uniqueness). */
export function countSolutions(n: number, regions: number[][], cap = 2): number {
  return solve(n, regions, { cap }).length;
}

/** Is region `g` still one connected piece if cell (ei,ej) is removed? */
function regionStaysConnected(
  n: number,
  reg: number[][],
  g: number,
  ei: number,
  ej: number,
): boolean {
  let total = 0;
  let start: [number, number] | null = null;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (reg[i][j] === g && !(i === ei && j === ej)) {
        total++;
        if (!start) start = [i, j];
      }
    }
  }
  if (!total || !start) return false;
  const seen = new Set<number>([start[0] * n + start[1]]);
  const queue: [number, number][] = [start];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    for (const [di, dj] of DIRS) {
      const a = i + di;
      const b = j + dj;
      const k = a * n + b;
      if (
        a >= 0 && a < n && b >= 0 && b < n &&
        reg[a][b] === g && !(a === ei && b === ej) && !seen.has(k)
      ) {
        seen.add(k);
        queue.push([a, b]);
      }
    }
  }
  return seen.size === total;
}

export function regionsAreConnected(n: number, reg: number[][]): boolean {
  for (let g = 0; g < n; g++) {
    // Removing nothing: use a sentinel outside the board.
    if (!regionStaysConnected(n, reg, g, -1, -1)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Logic solver — human techniques in tiers, used to grade difficulty and to
// reject boards that would force guessing.
//   Tier 1 single:            a row/column/region with one candidate left.
//   Tier 2 region↔line:       a region's candidates all sit in one row/col
//                             (pointing), or a row/col's candidates all sit
//                             in one region (claiming).
//   Tier 3 locked set:        k rows/cols/regions whose candidates touch only
//                             k columns/rows/regions lock those out for the
//                             rest; plus adjacency intersection (a cell that
//                             touches every candidate of a unit is excluded).
//   Tier 4 chain:             assume a candidate is the dog (or is excluded),
//                             propagate tiers 1–3; a contradiction proves the
//                             opposite. One level deep — no recursive guessing.
// ---------------------------------------------------------------------------

interface LogicState {
  /** cand[row] = bitmask of candidate columns. */
  cand: number[];
  placed: number[]; // row -> col, -1 if none
  placedCol: boolean[];
  placedReg: boolean[];
  contra: boolean;
}

interface LogicStats {
  singles: number;
  regionLineSteps: number;
  lockedSetSteps: number;
  chainSteps: number;
  eliminations: number;
  /** Sum of 1/(singles available) per placement: a narrow forced path scores higher. */
  choicePressure: number;
  maxTierUsed: number;
}

function regionCellsOf(n: number, regions: number[][]): { r: number; c: number }[][] {
  const cells: { r: number; c: number }[][] = Array.from({ length: n }, () => []);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) cells[regions[r][c]].push({ r, c });
  }
  return cells;
}

class LogicSolver {
  private readonly regionCells: { r: number; c: number }[][];
  readonly stats: LogicStats = {
    singles: 0,
    regionLineSteps: 0,
    lockedSetSteps: 0,
    chainSteps: 0,
    eliminations: 0,
    choicePressure: 0,
    maxTierUsed: 0,
  };

  constructor(
    private readonly n: number,
    private readonly regions: number[][],
  ) {
    this.regionCells = regionCellsOf(n, regions);
  }

  freshState(): LogicState {
    return {
      cand: new Array<number>(this.n).fill((1 << this.n) - 1),
      placed: new Array<number>(this.n).fill(-1),
      placedCol: new Array<boolean>(this.n).fill(false),
      placedReg: new Array<boolean>(this.n).fill(false),
      contra: false,
    };
  }

  private clone(st: LogicState): LogicState {
    return {
      cand: [...st.cand],
      placed: [...st.placed],
      placedCol: [...st.placedCol],
      placedReg: [...st.placedReg],
      contra: st.contra,
    };
  }

  private isCand(st: LogicState, r: number, c: number): boolean {
    return (st.cand[r] & (1 << c)) !== 0;
  }

  /** Eliminate one candidate. Returns true if it changed anything. */
  private eliminate(st: LogicState, r: number, c: number, count: boolean): boolean {
    if (!this.isCand(st, r, c)) return false;
    if (st.placed[r] === c) {
      st.contra = true;
      return false;
    }
    st.cand[r] &= ~(1 << c);
    if (count) this.stats.eliminations++;
    // A unit left with no candidate and no dog is a contradiction.
    if (st.placed[r] === -1 && st.cand[r] === 0) st.contra = true;
    if (!st.placedCol[c]) {
      let any = false;
      for (let i = 0; i < this.n; i++) if (this.isCand(st, i, c)) { any = true; break; }
      if (!any) st.contra = true;
    }
    const g = this.regions[r][c];
    if (!st.placedReg[g]) {
      const any = this.regionCells[g].some((cell) => this.isCand(st, cell.r, cell.c));
      if (!any) st.contra = true;
    }
    return true;
  }

  private place(st: LogicState, r: number, c: number, count: boolean): void {
    if (!this.isCand(st, r, c) || st.placed[r] !== -1 || st.placedCol[c]) {
      st.contra = true;
      return;
    }
    const g = this.regions[r][c];
    if (st.placedReg[g]) {
      st.contra = true;
      return;
    }
    st.placed[r] = c;
    st.placedCol[c] = true;
    st.placedReg[g] = true;
    for (let j = 0; j < this.n; j++) if (j !== c) this.eliminate(st, r, j, count);
    for (let i = 0; i < this.n; i++) if (i !== r) this.eliminate(st, i, c, count);
    for (const cell of this.regionCells[g]) {
      if (cell.r !== r || cell.c !== c) this.eliminate(st, cell.r, cell.c, count);
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const a = r + dr;
        const b = c + dc;
        if (a >= 0 && a < this.n && b >= 0 && b < this.n) this.eliminate(st, a, b, count);
      }
    }
  }

  private candidatesInRow(st: LogicState, r: number): number[] {
    const out: number[] = [];
    for (let c = 0; c < this.n; c++) if (this.isCand(st, r, c)) out.push(c);
    return out;
  }

  /** Tier 1: place every single (one at a time, rescanning). */
  private applySingles(st: LogicState, count: boolean): boolean {
    let progressed = false;
    for (;;) {
      if (st.contra) return progressed;
      let found: { r: number; c: number } | null = null;
      for (let r = 0; r < this.n && !found; r++) {
        if (st.placed[r] !== -1) continue;
        const cs = this.candidatesInRow(st, r);
        if (cs.length === 1) found = { r, c: cs[0] };
      }
      for (let c = 0; c < this.n && !found; c++) {
        if (st.placedCol[c]) continue;
        const rows: number[] = [];
        for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) rows.push(r);
        if (rows.length === 1) found = { r: rows[0], c };
      }
      for (let g = 0; g < this.n && !found; g++) {
        if (st.placedReg[g]) continue;
        const cs = this.regionCells[g].filter((cell) => this.isCand(st, cell.r, cell.c));
        if (cs.length === 1) found = cs[0];
      }
      if (!found) return progressed;
      if (count) {
        const singleCells = new Set<number>();
        for (let r = 0; r < this.n; r++) {
          if (st.placed[r] !== -1) continue;
          const cs = this.candidatesInRow(st, r);
          if (cs.length === 1) singleCells.add(r * this.n + cs[0]);
        }
        for (let c = 0; c < this.n; c++) {
          if (st.placedCol[c]) continue;
          const rows: number[] = [];
          for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) rows.push(r);
          if (rows.length === 1) singleCells.add(rows[0] * this.n + c);
        }
        for (let g = 0; g < this.n; g++) {
          if (st.placedReg[g]) continue;
          const cs = this.regionCells[g].filter((cell) => this.isCand(st, cell.r, cell.c));
          if (cs.length === 1) singleCells.add(cs[0].r * this.n + cs[0].c);
        }
        this.stats.choicePressure += 1 / Math.max(1, singleCells.size);
      }
      this.place(st, found.r, found.c, count);
      if (count) {
        this.stats.singles++;
        this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 1);
      }
      progressed = true;
    }
  }

  /** Tier 2: region↔line pointing/claiming eliminations. */
  private applyRegionLine(st: LogicState, count: boolean): boolean {
    let changed = false;
    const elim = (r: number, c: number) => {
      if (this.eliminate(st, r, c, count)) changed = true;
    };
    for (let g = 0; g < this.n; g++) {
      if (st.placedReg[g]) continue;
      const cs = this.regionCells[g].filter((cell) => this.isCand(st, cell.r, cell.c));
      if (cs.length === 0) continue;
      const rows = new Set(cs.map((x) => x.r));
      const cols = new Set(cs.map((x) => x.c));
      if (rows.size === 1) {
        const r = cs[0].r;
        for (let c = 0; c < this.n; c++) if (this.regions[r][c] !== g) elim(r, c);
      }
      if (cols.size === 1) {
        const c = cs[0].c;
        for (let r = 0; r < this.n; r++) if (this.regions[r][c] !== g) elim(r, c);
      }
    }
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] !== -1) continue;
      const cs = this.candidatesInRow(st, r);
      const regs = new Set(cs.map((c) => this.regions[r][c]));
      if (regs.size === 1 && cs.length > 0) {
        const g = this.regions[r][cs[0]];
        for (const cell of this.regionCells[g]) if (cell.r !== r) elim(cell.r, cell.c);
      }
    }
    for (let c = 0; c < this.n; c++) {
      if (st.placedCol[c]) continue;
      const rows: number[] = [];
      for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) rows.push(r);
      const regs = new Set(rows.map((r) => this.regions[r][c]));
      if (regs.size === 1 && rows.length > 0) {
        const g = this.regions[rows[0]][c];
        for (const cell of this.regionCells[g]) if (cell.c !== c) elim(cell.r, cell.c);
      }
    }
    if (changed && count) {
      this.stats.regionLineSteps++;
      this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 2);
    }
    return changed;
  }

  /** Tier 3a: locked sets between two unit types (rows/cols/regions). */
  private applyLockedSets(st: LogicState, count: boolean): boolean {
    let changed = false;
    const elim = (r: number, c: number) => {
      if (this.eliminate(st, r, c, count)) changed = true;
    };
    type UnitType = 'row' | 'col' | 'region';
    const unitCells = (type: UnitType, id: number): { r: number; c: number }[] => {
      if (type === 'row') return [...Array(this.n).keys()].map((c) => ({ r: id, c }));
      if (type === 'col') return [...Array(this.n).keys()].map((r) => ({ r, c: id }));
      return this.regionCells[id];
    };
    const unitPlaced = (type: UnitType, id: number): boolean =>
      type === 'row' ? st.placed[id] !== -1 : type === 'col' ? st.placedCol[id] : st.placedReg[id];
    const otherId = (type: UnitType, r: number, c: number): number =>
      type === 'row' ? r : type === 'col' ? c : this.regions[r][c];

    const types: UnitType[] = ['row', 'col', 'region'];
    for (const aType of types) {
      for (const bType of types) {
        if (aType === bType) continue;
        const open = [...Array(this.n).keys()].filter((id) => !unitPlaced(aType, id));
        // Candidate other-ids per open unit.
        const othersOf = new Map<number, Set<number>>();
        for (const id of open) {
          const s = new Set<number>();
          for (const cell of unitCells(aType, id)) {
            if (this.isCand(st, cell.r, cell.c)) s.add(otherId(bType, cell.r, cell.c));
          }
          othersOf.set(id, s);
        }
        for (let k = 2; k <= Math.min(4, open.length - 1); k++) {
          const subset: number[] = [];
          const visit = (start: number): void => {
            if (subset.length === k) {
              const union = new Set<number>();
              subset.forEach((id) => othersOf.get(id)!.forEach((x) => union.add(x)));
              if (union.size !== k) return;
              const inSubset = new Set(subset);
              for (const id of open) {
                if (inSubset.has(id)) continue;
                for (const cell of unitCells(aType, id)) {
                  if (union.has(otherId(bType, cell.r, cell.c))) elim(cell.r, cell.c);
                }
              }
              return;
            }
            for (let i = start; i < open.length; i++) {
              subset.push(open[i]);
              visit(i + 1);
              subset.pop();
            }
          };
          visit(0);
        }
      }
    }
    if (changed && count) {
      this.stats.lockedSetSteps++;
      this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 3);
    }
    return changed;
  }

  /** Tier 3b: a cell touching every candidate of a unit cannot hold a dog. */
  private applyAdjacencyIntersection(st: LogicState, count: boolean): boolean {
    let changed = false;
    const units: { r: number; c: number }[][] = [];
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] === -1) units.push(this.candidatesInRow(st, r).map((c) => ({ r, c })));
    }
    for (let c = 0; c < this.n; c++) {
      if (st.placedCol[c]) continue;
      const cells: { r: number; c: number }[] = [];
      for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) cells.push({ r, c });
      units.push(cells);
    }
    for (let g = 0; g < this.n; g++) {
      if (!st.placedReg[g]) {
        units.push(this.regionCells[g].filter((cell) => this.isCand(st, cell.r, cell.c)));
      }
    }
    for (const cands of units) {
      if (cands.length < 2) continue;
      const candSet = new Set(cands.map((x) => x.r * this.n + x.c));
      // Cells adjacent to the first candidate, kept only if adjacent to all.
      let common: Set<number> | null = null;
      for (const cell of cands) {
        const neigh = new Set<number>();
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const a = cell.r + dr;
            const b = cell.c + dc;
            if (a >= 0 && a < this.n && b >= 0 && b < this.n) neigh.add(a * this.n + b);
          }
        }
        common = common === null ? neigh : new Set<number>([...common].filter((x: number) => neigh.has(x)));
        if (common.size === 0) break;
      }
      if (!common) continue;
      for (const key of common) {
        if (candSet.has(key)) continue;
        const r = Math.floor(key / this.n);
        const c = key % this.n;
        if (this.eliminate(st, r, c, count)) changed = true;
      }
    }
    if (changed && count) {
      this.stats.lockedSetSteps++;
      this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 3);
    }
    return changed;
  }

  /** Tier 4: contradiction chains, one assumption deep over tiers 1–3. */
  private applyChain(st: LogicState, count: boolean): boolean {
    // Probe candidates in the most constrained units first.
    const probes: { r: number; c: number; unitSize: number }[] = [];
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] !== -1) continue;
      const cs = this.candidatesInRow(st, r);
      cs.forEach((c) => probes.push({ r, c, unitSize: cs.length }));
    }
    probes.sort((a, b) => a.unitSize - b.unitSize);

    for (const p of probes) {
      if (!this.isCand(st, p.r, p.c)) continue;
      const trial = this.clone(st);
      this.place(trial, p.r, p.c, false);
      this.propagate(trial, 3, false);
      if (trial.contra) {
        this.eliminate(st, p.r, p.c, count);
        if (count) {
          this.stats.chainSteps++;
          this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 4);
        }
        return true;
      }
    }
    for (const p of probes) {
      if (!this.isCand(st, p.r, p.c)) continue;
      const trial = this.clone(st);
      this.eliminate(trial, p.r, p.c, false);
      this.propagate(trial, 3, false);
      if (trial.contra) {
        this.place(st, p.r, p.c, count);
        if (count) {
          this.stats.chainSteps++;
          this.stats.singles++;
          this.stats.maxTierUsed = Math.max(this.stats.maxTierUsed, 4);
        }
        return true;
      }
    }
    return false;
  }

  /** Propagate techniques up to maxTier until no progress. */
  propagate(st: LogicState, maxTier: LogicTier, count: boolean): void {
    for (;;) {
      if (st.contra) return;
      if (this.applySingles(st, count)) continue;
      if (maxTier >= 2 && this.applyRegionLine(st, count)) continue;
      if (maxTier >= 3 && this.applyLockedSets(st, count)) continue;
      if (maxTier >= 3 && this.applyAdjacencyIntersection(st, count)) continue;
      if (maxTier >= 4 && this.applyChain(st, count)) continue;
      return;
    }
  }

  /** Build a solver state from the player's board (dogs placed + X marks). */
  stateFrom(
    dogs: { r: number; c: number }[],
    excluded: { r: number; c: number }[],
  ): LogicState {
    const st = this.freshState();
    for (const d of dogs) this.place(st, d.r, d.c, false);
    for (const x of excluded) {
      if (st.placed[x.r] !== x.c) this.eliminate(st, x.r, x.c, false);
    }
    return st;
  }

  /**
   * Find the lowest-tier reasoning step available in this state, for the
   * Hint tool (đợt 2 mục 5). Returns the move plus a truthful Vietnamese
   * explanation: tiers 1–3 are explained concretely, tier 4 is labelled
   * "chuỗi suy luận" instead of inventing a reason.
   */
  findStep(st: LogicState): HintStep | null {
    if (st.contra) return null;
    const cell = (r: number, c: number) => ({ r, c });

    // --- Tier 1: single candidate in a row / column / region.
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] !== -1) continue;
      const cs = this.candidatesInRow(st, r);
      if (cs.length === 1) {
        return {
          kind: 'place',
          tier: 1,
          cells: [cell(r, cs[0])],
          highlight: [...Array(this.n).keys()].map((c) => cell(r, c)),
          reason: `Hàng ${r + 1} chỉ còn một ô khả thi — chú chó của hàng này phải ở ô được đánh dấu.`,
        };
      }
    }
    for (let c = 0; c < this.n; c++) {
      if (st.placedCol[c]) continue;
      const rows: number[] = [];
      for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) rows.push(r);
      if (rows.length === 1) {
        return {
          kind: 'place',
          tier: 1,
          cells: [cell(rows[0], c)],
          highlight: [...Array(this.n).keys()].map((r) => cell(r, c)),
          reason: `Cột ${c + 1} chỉ còn một ô khả thi — chú chó của cột này phải ở ô được đánh dấu.`,
        };
      }
    }
    for (let g = 0; g < this.n; g++) {
      if (st.placedReg[g]) continue;
      const cs = this.regionCells[g].filter((x) => this.isCand(st, x.r, x.c));
      if (cs.length === 1) {
        return {
          kind: 'place',
          tier: 1,
          cells: [cs[0]],
          highlight: this.regionCells[g],
          reason:
            'Vùng màu được tô sáng chỉ còn một ô khả thi — chú chó của vùng này phải ở ô được đánh dấu.',
        };
      }
    }

    // --- Tier 2: region↔line pointing / claiming.
    for (let g = 0; g < this.n; g++) {
      if (st.placedReg[g]) continue;
      const cs = this.regionCells[g].filter((x) => this.isCand(st, x.r, x.c));
      if (cs.length < 2) continue;
      const rows = new Set(cs.map((x) => x.r));
      const cols = new Set(cs.map((x) => x.c));
      if (rows.size === 1) {
        const r = cs[0].r;
        const elim = [...Array(this.n).keys()]
          .filter((c) => this.regions[r][c] !== g && this.isCand(st, r, c))
          .map((c) => cell(r, c));
        if (elim.length > 0) {
          return {
            kind: 'eliminate',
            tier: 2,
            cells: elim,
            highlight: this.regionCells[g],
            reason: `Mọi ô khả thi của vùng màu được tô sáng đều nằm trên hàng ${r + 1}, nên các ô còn lại của hàng đó gạch X được.`,
          };
        }
      }
      if (cols.size === 1) {
        const c = cs[0].c;
        const elim = [...Array(this.n).keys()]
          .filter((r) => this.regions[r][c] !== g && this.isCand(st, r, c))
          .map((r) => cell(r, c));
        if (elim.length > 0) {
          return {
            kind: 'eliminate',
            tier: 2,
            cells: elim,
            highlight: this.regionCells[g],
            reason: `Mọi ô khả thi của vùng màu được tô sáng đều nằm trong cột ${c + 1}, nên các ô còn lại của cột đó gạch X được.`,
          };
        }
      }
    }
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] !== -1) continue;
      const cs = this.candidatesInRow(st, r);
      const regs = new Set(cs.map((c) => this.regions[r][c]));
      if (regs.size === 1 && cs.length >= 2) {
        const g = this.regions[r][cs[0]];
        const elim = this.regionCells[g].filter(
          (x) => x.r !== r && this.isCand(st, x.r, x.c),
        );
        if (elim.length > 0) {
          return {
            kind: 'eliminate',
            tier: 2,
            cells: elim,
            highlight: [...Array(this.n).keys()].map((c) => cell(r, c)),
            reason: `Mọi ô khả thi của hàng ${r + 1} đều thuộc cùng một vùng màu, nên phần còn lại của vùng đó gạch X được.`,
          };
        }
      }
    }
    for (let c = 0; c < this.n; c++) {
      if (st.placedCol[c]) continue;
      const rows: number[] = [];
      for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) rows.push(r);
      const regs = new Set(rows.map((r) => this.regions[r][c]));
      if (regs.size === 1 && rows.length >= 2) {
        const g = this.regions[rows[0]][c];
        const elim = this.regionCells[g].filter(
          (x) => x.c !== c && this.isCand(st, x.r, x.c),
        );
        if (elim.length > 0) {
          return {
            kind: 'eliminate',
            tier: 2,
            cells: elim,
            highlight: [...Array(this.n).keys()].map((r) => cell(r, c)),
            reason: `Mọi ô khả thi của cột ${c + 1} đều thuộc cùng một vùng màu, nên phần còn lại của vùng đó gạch X được.`,
          };
        }
      }
    }

    // --- Tier 3a: locked sets between two unit types.
    type UnitType = 'row' | 'col' | 'region';
    const unitName: Record<UnitType, string> = {
      row: 'hàng',
      col: 'cột',
      region: 'vùng màu',
    };
    const unitCells = (type: UnitType, id: number): { r: number; c: number }[] => {
      if (type === 'row') return [...Array(this.n).keys()].map((c) => ({ r: id, c }));
      if (type === 'col') return [...Array(this.n).keys()].map((r) => ({ r, c: id }));
      return this.regionCells[id];
    };
    const unitPlaced = (type: UnitType, id: number): boolean =>
      type === 'row' ? st.placed[id] !== -1 : type === 'col' ? st.placedCol[id] : st.placedReg[id];
    const otherId = (type: UnitType, r: number, c: number): number =>
      type === 'row' ? r : type === 'col' ? c : this.regions[r][c];
    const types: UnitType[] = ['row', 'col', 'region'];
    for (const aType of types) {
      for (const bType of types) {
        if (aType === bType) continue;
        const open = [...Array(this.n).keys()].filter((id) => !unitPlaced(aType, id));
        const othersOf = new Map<number, Set<number>>();
        for (const id of open) {
          const s = new Set<number>();
          for (const x of unitCells(aType, id)) {
            if (this.isCand(st, x.r, x.c)) s.add(otherId(bType, x.r, x.c));
          }
          othersOf.set(id, s);
        }
        for (let k = 2; k <= Math.min(4, open.length - 1); k++) {
          const subset: number[] = [];
          let found: HintStep | null = null;
          const visit = (start: number): void => {
            if (found) return;
            if (subset.length === k) {
              const union = new Set<number>();
              subset.forEach((id) => othersOf.get(id)!.forEach((x) => union.add(x)));
              if (union.size !== k) return;
              if (subset.some((id) => othersOf.get(id)!.size === 0)) return;
              const inSubset = new Set(subset);
              const elim: { r: number; c: number }[] = [];
              for (const id of open) {
                if (inSubset.has(id)) continue;
                for (const x of unitCells(aType, id)) {
                  if (union.has(otherId(bType, x.r, x.c)) && this.isCand(st, x.r, x.c)) {
                    elim.push(x);
                  }
                }
              }
              if (elim.length === 0) return;
              const highlight: { r: number; c: number }[] = [];
              subset.forEach((id) =>
                unitCells(aType, id).forEach((x) => {
                  if (this.isCand(st, x.r, x.c)) highlight.push(x);
                }),
              );
              found = {
                kind: 'eliminate',
                tier: 3,
                cells: elim,
                highlight,
                reason: `${k} ${unitName[aType]} được tô sáng chỉ còn chỗ trong ${k} ${unitName[bType]}, nên các ô khả thi còn lại trong những ${unitName[bType]} đó gạch X được.`,
              };
              return;
            }
            for (let i = start; i < open.length && !found; i++) {
              subset.push(open[i]);
              visit(i + 1);
              subset.pop();
            }
          };
          visit(0);
          if (found) return found;
        }
      }
    }

    // --- Tier 3b: adjacency intersection.
    const units: { cells: { r: number; c: number }[]; desc: string }[] = [];
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] === -1) {
        units.push({
          cells: this.candidatesInRow(st, r).map((c) => ({ r, c })),
          desc: `hàng ${r + 1}`,
        });
      }
    }
    for (let c = 0; c < this.n; c++) {
      if (st.placedCol[c]) continue;
      const cells: { r: number; c: number }[] = [];
      for (let r = 0; r < this.n; r++) if (this.isCand(st, r, c)) cells.push({ r, c });
      units.push({ cells, desc: `cột ${c + 1}` });
    }
    for (let g = 0; g < this.n; g++) {
      if (!st.placedReg[g]) {
        units.push({
          cells: this.regionCells[g].filter((x) => this.isCand(st, x.r, x.c)),
          desc: 'vùng màu được tô sáng',
        });
      }
    }
    for (const unit of units) {
      const cands = unit.cells;
      if (cands.length < 2) continue;
      const candSet = new Set(cands.map((x) => x.r * this.n + x.c));
      let common: Set<number> | null = null;
      for (const x of cands) {
        const neigh = new Set<number>();
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const a = x.r + dr;
            const b = x.c + dc;
            if (a >= 0 && a < this.n && b >= 0 && b < this.n) neigh.add(a * this.n + b);
          }
        }
        common =
          common === null
            ? neigh
            : new Set<number>([...(common as Set<number>)].filter((key: number) => neigh.has(key)));
        if (common.size === 0) break;
      }
      if (!common) continue;
      const elim = [...(common as Set<number>)]
        .filter((key) => !candSet.has(key))
        .map((key) => cell(Math.floor(key / this.n), key % this.n))
        .filter((x) => this.isCand(st, x.r, x.c));
      if (elim.length > 0) {
        return {
          kind: 'eliminate',
          tier: 3,
          cells: elim,
          highlight: cands,
          reason: `Ô sắp gạch X chạm mọi ô khả thi của ${unit.desc} — chó không được chạm nhau, nên ô đó không thể có chó.`,
        };
      }
    }

    // --- Tier 4: contradiction chain (labelled, not dressed up).
    const probes: { r: number; c: number; unitSize: number }[] = [];
    for (let r = 0; r < this.n; r++) {
      if (st.placed[r] !== -1) continue;
      const cs = this.candidatesInRow(st, r);
      cs.forEach((c) => probes.push({ r, c, unitSize: cs.length }));
    }
    probes.sort((a, b) => a.unitSize - b.unitSize);
    for (const p of probes) {
      if (!this.isCand(st, p.r, p.c)) continue;
      const trial = this.clone(st);
      this.place(trial, p.r, p.c, false);
      this.propagate(trial, 3, false);
      if (trial.contra) {
        return {
          kind: 'eliminate',
          tier: 4,
          cells: [cell(p.r, p.c)],
          highlight: [cell(p.r, p.c)],
          reason:
            'Chuỗi suy luận: thử đặt chó vào ô được đánh dấu sẽ dẫn tới mâu thuẫn, nên ô đó gạch X được.',
        };
      }
    }
    for (const p of probes) {
      if (!this.isCand(st, p.r, p.c)) continue;
      const trial = this.clone(st);
      this.eliminate(trial, p.r, p.c, false);
      this.propagate(trial, 3, false);
      if (trial.contra) {
        return {
          kind: 'place',
          tier: 4,
          cells: [cell(p.r, p.c)],
          highlight: [cell(p.r, p.c)],
          reason:
            'Chuỗi suy luận: nếu ô được đánh dấu không có chó thì bàn không còn cách giải, nên chó phải ở đó.',
        };
      }
    }
    return null;
  }

  /** Lowest tier whose propagation places the dog at (r,c) from this state. */
  tierToPlace(st: LogicState, r: number, c: number): LogicTier {
    for (const tier of [1, 2, 3, 4] as LogicTier[]) {
      const trial = this.clone(st);
      this.propagate(trial, tier, false);
      if (!trial.contra && trial.placed[r] === c) return tier;
    }
    return 4;
  }

  run(maxTier: LogicTier): { solved: boolean; placed: number[] } {
    const st = this.freshState();
    this.propagate(st, maxTier, true);
    const solved = !st.contra && st.placed.every((c) => c !== -1);
    return { solved, placed: st.placed };
  }
}

/**
 * Score bands (recalibrated đợt 3 so the labelled cycle is honest):
 * normal boards are capped < 95 ("Vừa" at most), scheduled hard boards must
 * land in 95–139 ("Khó"), super boards at 140+ ("Siêu khó"). A board the
 * player meets without a Khó/Siêu khó badge is therefore never a hard board.
 */
export function labelForScore(score: number): string {
  if (score < 50) return 'Dễ';
  if (score < 95) return 'Vừa';
  if (score < 140) return 'Khó';
  return 'Siêu khó';
}

/** Grade a board with the logic solver (no guessing allowed). */
export function analyzePuzzle(
  size: number,
  regions: number[][],
  maxTier: LogicTier = 4,
): DifficultyInfo {
  const regionSizes = new Array<number>(size).fill(0);
  regions.forEach((row) => row.forEach((g) => regionSizes[g]++));
  const openingSingles = regionSizes.filter((s) => s === 1).length;
  const solver = new LogicSolver(size, regions);
  const { solved } = solver.run(maxTier);
  const s = solver.stats;
  // Region-size profile: bigger average regions hide the dog better.
  const profile =
    regionSizes.reduce((acc, sz) => acc + Math.log2(Math.max(1, sz)), 0) / size;
  const score = Math.round(
    size * 2 +
      s.singles +
      s.regionLineSteps * 6 +
      s.lockedSetSteps * 12 +
      s.chainSteps * 24 +
      s.choicePressure * 4 +
      profile * 8 -
      openingSingles * 2,
  );
  return {
    score,
    label: labelForScore(score),
    maxTierUsed: s.maxTierUsed,
    openingSingles,
    singles: s.singles,
    regionLineSteps: s.regionLineSteps,
    lockedSetSteps: s.lockedSetSteps,
    chainSteps: s.chainSteps,
    eliminations: s.eliminations,
    choicePressure: Math.round(s.choicePressure * 100) / 100,
    solvedByLogic: solved,
  };
}

// ---------------------------------------------------------------------------
// Generation with acceptance grading
// ---------------------------------------------------------------------------

function defaultTierForSize(n: number): LogicTier {
  if (n <= 6) return 2;
  if (n <= 8) return 3;
  return 4;
}

function defaultAnchorCount(n: number, tier: LogicTier): number {
  if (tier === 1) return Math.max(2, Math.ceil(n / 2));
  if (tier === 2) return Math.max(2, Math.round(n / 3));
  if (tier === 3) return 2;
  return 1;
}

/** Anchor caps by tier: first anchor is always a size-1 opening single. */
function anchorCapsFor(count: number, tier: LogicTier): number[] {
  const patterns: Record<LogicTier, number[]> = {
    1: [1, 1, 2, 1, 2, 3],
    2: [1, 2, 3, 2, 3],
    3: [1, 2, 3],
    4: [1, 3, 2],
  };
  return Array.from({ length: count }, (_, i) => patterns[tier][i % patterns[tier].length]);
}

interface BuiltBoard {
  regions: number[][];
  solution: number[];
  difficulty: DifficultyInfo;
}

function tryGenerate(
  n: number,
  rand: () => number,
  tier: LogicTier,
  anchorCount: number,
  opts: GenerateOptions,
): BuiltBoard | null {
  const caps = anchorCapsFor(anchorCount, tier);
  for (let attempt = 0; attempt < 160; attempt++) {
    const sol = placeSolution(n, rand);
    if (!sol) continue;
    const anchorRows = shuffled([...Array(n).keys()], rand).slice(0, anchorCount);
    const anchorCaps = new Map<number, number>();
    anchorRows.forEach((row, i) => anchorCaps.set(row, caps[i]));
    const reg = growRegions(n, sol, rand, anchorCaps);
    const size = new Array<number>(n).fill(0);
    reg.forEach((row) => row.forEach((g) => size[g]++));

    let unique = false;
    for (let iter = 0; iter < 400; iter++) {
      const alts = solve(n, reg, { cap: 1, exclude: sol });
      if (alts.length === 0) {
        unique = true;
        break;
      }
      const alt = alts[0];
      // Break this alternative: move one of its dog cells into a neighbouring
      // region. The alternative uses every region once, so reassigning the
      // cell always invalidates it; the intended solution is untouched
      // because the cell is not an intended dog cell. Anchor caps are
      // respected so the opening single is not grown away.
      const rows = shuffled(
        [...Array(n).keys()].filter((i) => alt[i] !== sol[i]),
        rand,
      );
      let done = false;
      for (const row of rows) {
        const c = alt[row];
        const g = reg[row][c];
        const neigh = new Set<number>();
        for (const [di, dj] of DIRS) {
          const a = row + di;
          const b = c + dj;
          if (a >= 0 && a < n && b >= 0 && b < n && reg[a][b] !== g) neigh.add(reg[a][b]);
        }
        for (const h of shuffled([...neigh], rand)) {
          const cap = anchorCaps.get(h);
          if (cap !== undefined && size[h] >= cap) continue;
          if (regionStaysConnected(n, reg, g, row, c)) {
            reg[row][c] = h;
            size[g]--;
            size[h]++;
            done = true;
            break;
          }
        }
        if (done) break;
      }
      if (!done) break; // stuck: regrow from scratch
    }
    if (!unique) continue;

    const difficulty = analyzePuzzle(n, reg, tier);
    if (difficulty.openingSingles < 1) continue; // no obvious first move
    if (!difficulty.solvedByLogic) continue; // would force guessing
    if (opts.minTierUsed !== undefined && difficulty.maxTierUsed < opts.minTierUsed) continue;
    if (opts.maxScore !== undefined && difficulty.score > opts.maxScore) continue;
    if (opts.minScore !== undefined && difficulty.score < opts.minScore) continue;
    return { regions: reg, solution: sol, difficulty };
  }
  return null;
}

/** Pick golden-bone cells: non-solution cells next to a solution dog. */
function placeBones(
  n: number,
  sol: number[],
  rand: () => number,
  boneCount?: number,
): { row: number; col: number }[] {
  const solSet = new Set(sol.map((c, r) => r * n + c));
  const candidates: { row: number; col: number }[] = [];
  sol.forEach((c, r) => {
    for (const [di, dj] of DIRS) {
      const a = r + di;
      const b = c + dj;
      if (a >= 0 && a < n && b >= 0 && b < n && !solSet.has(a * n + b)) {
        if (!candidates.some((x) => x.row === a && x.col === b)) candidates.push({ row: a, col: b });
      }
    }
  });
  const want = boneCount ?? (n <= 5 ? 1 : n <= 7 ? 2 : n <= 9 ? 3 : 4);
  return shuffled(candidates, rand).slice(0, want);
}

const puzzleCache = new Map<string, Puzzle>();

/**
 * Generate a puzzle of the given size from a seed. Deterministic: the same
 * (size, seed, options) always yields the same puzzle, and results are
 * cached so re-renders never regenerate. If a seed fails to produce an
 * acceptable board, the next seed is tried internally.
 */
export function generatePuzzle(size: number, seed: number, opts: GenerateOptions = {}): Puzzle {
  const tier = opts.maxTier ?? defaultTierForSize(size);
  const anchorCount = opts.anchorCount ?? defaultAnchorCount(size, tier);
  // Daily/random boards get a score ceiling too, so no single day spikes.
  const effectiveOpts: GenerateOptions = {
    ...opts,
    maxScore: opts.maxScore ?? (size >= 10 ? 320 : size === 9 ? 280 : size === 8 ? 200 : size === 7 ? 140 : undefined),
  };
  const cacheKey = [
    size,
    seed >>> 0,
    tier,
    anchorCount,
    effectiveOpts.minTierUsed ?? '',
    effectiveOpts.minScore ?? '',
    effectiveOpts.maxScore ?? '',
    effectiveOpts.boneCount ?? '',
  ].join(':');
  const cached = puzzleCache.get(cacheKey);
  if (cached) return cached;

  let s = seed >>> 0;
  for (;;) {
    const rand = mulberry32(s);
    const built = tryGenerate(size, rand, tier, anchorCount, effectiveOpts);
    if (built) {
      const bones = placeBones(size, built.solution, rand, effectiveOpts.boneCount);
      const puzzle: Puzzle = {
        size,
        regions: built.regions,
        solution: built.solution,
        bones,
        seed: s,
        tier,
        difficulty: built.difficulty,
      };
      puzzleCache.set(cacheKey, puzzle);
      // Campaign vô hạn: trần cache để phiên chơi dài không phình bộ nhớ.
      if (puzzleCache.size > 64) {
        const oldest = puzzleCache.keys().next().value;
        if (oldest !== undefined) puzzleCache.delete(oldest);
      }
      return puzzle;
    }
    s = (s + 1) >>> 0;
  }
}

// ---------------------------------------------------------------------------
// Campaign progression — size grows slowly (9×9 first appears at level 29),
// technique tier rises in bands, anchors shrink as the tier rises.
// ---------------------------------------------------------------------------

/**
 * Board size progression: slow onboarding (9×9 first at level 29), then an
 * endless campaign from level 61 mixing 8/9/10×10 with 10×10 growing more
 * frequent. 11×11 is deliberately NOT used: on a ~360px-wide phone the board
 * is ~344px, so an 11×11 cell would be ~31px — too small to tap reliably
 * (10×10 ≈ 34px is the phone limit; see README đợt 3).
 */
export function sizeForLevel(level: number): number {
  if (level <= 2) return 4;
  if (level <= 5) return 5;
  if (level <= 9) return 6;
  if (level <= 14) return [7, 6, 7, 7, 7][level - 10];
  if (level <= 20) return [7, 8, 7, 8, 7, 8][level - 15];
  if (level <= 27) return [8, 7, 8, 8, 7, 8, 8][level - 21];
  if (level <= 60) {
    const pattern = [8, 9, 8, 9, 9, 8, 9, 8];
    return pattern[(level - 28) % pattern.length];
  }
  // Endless campaign (61+): band boards alternate 9/10×10, normal boards mix
  // 8/9/10×10 with the 10×10 share rising every 40 levels.
  const band = bandForLevel(level);
  if (band === 'special') return Math.floor((level - 33) / 5) % 2 === 0 ? 9 : 10;
  if (band === 'super') return Math.floor((level - 35) / 10) % 2 === 0 ? 9 : 10;
  if (band === 'hard') return Math.floor((level - 21) / 5) % 3 === 2 ? 8 : Math.floor((level - 21) / 5) % 2 === 0 ? 9 : 10;
  const decade = Math.min(3, Math.floor((level - 61) / 40));
  const patterns = [
    [8, 9, 10, 9, 8, 9, 10, 9],
    [9, 8, 10, 9, 10, 8, 9, 10],
    [9, 10, 8, 10, 9, 10, 9, 10],
    [10, 9, 10, 9, 10, 8, 10, 9],
  ];
  return patterns[decade][(level - 61) % patterns[decade].length];
}

/** Highest logic technique a level may demand (before band/relief tweaks). */
export function tierForLevel(level: number): LogicTier {
  if (level <= 5) return 1;
  if (level <= 14) return 2;
  if (level <= 27) return 3;
  return 4;
}

function anchorCountForLevel(level: number): number {
  if (bandForLevel(level) !== 'normal' && level > 60) return 1;
  if (level <= 2) return 2;
  if (level <= 9) return 3;
  if (level <= 40) return 2;
  if (level <= 60) return 1;
  return 2; // endless normal boards: 2 anchors keeps the score cap reachable
}

function optionsForLevel(level: number, relief?: ReliefMode | null): GenerateOptions {
  const band = bandForLevel(level);
  const size = sizeForLevel(level);
  let tier = tierForLevel(level);
  // Endless normal 10×10 at tier 4 rarely scores under the normal cap and
  // generates slowly; tier 3 + 2 anchors is the honest "Vừa" 10×10.
  if (level > 60 && band === 'normal' && size >= 10) tier = 3;
  const opts: GenerateOptions = {
    maxTier: tier,
    anchorCount: anchorCountForLevel(level),
  };
  // Later bands must actually use deeper techniques, not just allow them.
  if (level >= 9) opts.minTierUsed = 2;
  if (level >= 28) opts.minTierUsed = 3;

  // Score bands per labelled cycle (đợt 3 mục 9): normal boards never reach
  // "Khó", hard boards must be Khó, super boards must be Siêu khó, and the
  // 1-heart Golden-Bone board is challenging but capped below Siêu khó.
  if (band === 'hard') {
    opts.minScore = 95;
    opts.maxScore = 139;
    opts.anchorCount = Math.min(opts.anchorCount ?? 2, level > 40 ? 1 : 2);
  } else if (band === 'super') {
    opts.minScore = 140;
    opts.maxScore = 320;
    opts.minTierUsed = 4;
    opts.anchorCount = 1;
  } else if (band === 'special') {
    opts.minScore = 80;
    opts.maxScore = 139;
    opts.minTierUsed = 3;
    opts.anchorCount = 1;
    opts.boneCount = size >= 9 ? 6 : 5;
  } else {
    opts.maxScore = 94;
  }

  if (relief === 'easier') {
    // One band lower, transparently: lower technique tier, one more anchor
    // foothold, and the score ceiling of the band below.
    opts.maxTier = Math.max(1, (opts.maxTier ?? 4) - 1) as LogicTier;
    opts.anchorCount = (opts.anchorCount ?? 1) + 1;
    opts.minScore = undefined;
    opts.minTierUsed = Math.min(opts.minTierUsed ?? 1, 2);
    opts.maxScore = band === 'super' ? 139 : band === 'normal' ? 80 : 94;
  }
  return opts;
}

/**
 * Levels 1–10 are curated tutorial boards: seeds searched and verified
 * offline (opening single obvious, difficulty score rising gently).
 * Filled in from the seed search; falls back to the formula seed if absent.
 */
const CURATED_SEEDS: Record<number, number> = {
  1: 1001668, // score 27, 2 opening singles, tier 1
  2: 1100043, // score 29, 2 opening singles, tier 1
  3: 1202044, // score 34, 2 opening singles, tier 1
  4: 1300160, // score 37, 2 opening singles, tier 1
  5: 1402679, // score 40, 2 opening singles, tier 1
  6: 1500980, // score 43, 2 opening singles, tier 1
  7: 1600465, // score 46, 2 opening singles, tier 1
  8: 1700135, // score 49, 2 opening singles, tier 1
  9: 1800952, // score 54, 2 opening singles, needs tier 2
  10: 1902768, // score 58, 2 opening singles, needs tier 2
};

export function seedForLevel(level: number): number {
  return (CURATED_SEEDS[level] ?? level * 7919 + 104729) >>> 0;
}

export function puzzleForLevel(
  level: number,
  opts: { relief?: ReliefMode | null } = {},
): Puzzle {
  const relief = opts.relief ?? null;
  // 'givenDog' keeps the exact same board; only 'easier' regenerates.
  const seed = seedForLevel(level) + (relief === 'easier' ? 555001 : 0);
  return generatePuzzle(sizeForLevel(level), seed >>> 0, optionsForLevel(level, relief));
}

/** Difficulty label from the board's logic score (cached generation). */
export function difficultyForLevel(level: number): string {
  return puzzleForLevel(level).difficulty.label;
}

/** Generate the next level's board in the background so "next" is instant. */
export function prefetchLevel(level: number, relief?: ReliefMode | null): void {
  if (level < 1) return;
  setTimeout(() => {
    try {
      puzzleForLevel(level, { relief });
    } catch {
      // Prefetch is best-effort only.
    }
  }, 60);
}

/**
 * Daily board size grows with the player's progress (đợt 3 mục 10):
 * newcomers 7×7, mid-progress 8×8, veterans 9×10 and 10×10 at weekends.
 * `unlockedLevel` is the frontier campaign level (1 for a new player).
 */
export function dailySizeForProgress(unlockedLevel: number, date: Date): number {
  if (unlockedLevel >= 56) return date.getDay() === 0 || date.getDay() === 6 ? 10 : 9;
  if (unlockedLevel >= 36) return 9;
  if (unlockedLevel >= 16) return 8;
  return 7;
}

/**
 * Daily puzzle for a local date. The seed includes the size, so players in
 * different progress tiers get the board sized for their tier; everyone in
 * the same tier shares the same daily board. Score-capped so no single day
 * spikes into Siêu khó.
 */
export function dailyPuzzle(date: Date, unlockedLevel = 1): Puzzle {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const size = dailySizeForProgress(unlockedLevel, date);
  const seed = (y * 10000 + m * 100 + d) * 31 + 7 + size * 100003;
  const opts: GenerateOptions =
    size >= 9
      ? { maxTier: 3, anchorCount: 2, maxScore: size >= 10 ? 125 : 115 }
      : size === 8
        ? { maxTier: 3, anchorCount: 2, maxScore: 110 }
        : { maxTier: 2, anchorCount: 2, maxScore: 95 };
  return generatePuzzle(size, seed >>> 0, opts);
}

export function dateKey(date: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

// ---------------------------------------------------------------------------
// Hint / Locate / move-difficulty (đợt 2 mục 5 + 8) — reuse the logic solver
// on the player's actual board state.
// ---------------------------------------------------------------------------

export interface HintStep {
  /** fix-x: remove wrong X marks; place: put a dog; eliminate: mark X cells. */
  kind: 'fix-x' | 'place' | 'eliminate';
  /** Solver tier of the step; 0 = fixing a wrong X. */
  tier: 0 | LogicTier;
  /** Cells the step acts on. */
  cells: { r: number; c: number }[];
  /** Cells to highlight while explaining (the region/line involved). */
  highlight: { r: number; c: number }[];
  /** One-line Vietnamese explanation, always true for the step performed. */
  reason: string;
}

/**
 * The next logic hint for the player's board. Wrong X marks (X on a solution
 * cell) are repaired first; otherwise the lowest-tier reasoning step the
 * solver can find is returned with its explanation.
 */
export function findLogicHint(
  puzzle: Puzzle,
  dogs: { r: number; c: number }[],
  xMarks: { r: number; c: number }[],
): HintStep | null {
  const dogSet = new Set(dogs.map((d) => d.r * puzzle.size + d.c));
  const wrongX = xMarks.filter(
    (x) => puzzle.solution[x.r] === x.c && !dogSet.has(x.r * puzzle.size + x.c),
  );
  if (wrongX.length > 0) {
    return {
      kind: 'fix-x',
      tier: 0,
      cells: wrongX,
      highlight: wrongX,
      reason:
        wrongX.length === 1
          ? 'Có một dấu X đang gạch lên ô đáp án — gợi ý đã xóa dấu X sai đó cho bạn.'
          : `Có ${wrongX.length} dấu X đang gạch lên ô đáp án — gợi ý đã xóa các dấu X sai đó cho bạn.`,
    };
  }
  const solver = new LogicSolver(puzzle.size, puzzle.regions);
  const st = solver.stateFrom(dogs, xMarks);
  return solver.findStep(st);
}

/**
 * Difficulty tier of placing the (correct) dog at (r,c) from the player's
 * current board — drives the score for that move (mục 8). Wrong X marks are
 * ignored so a stray X never inflates or blocks the estimate.
 */
export function tierForDogPlacement(
  puzzle: Puzzle,
  dogs: { r: number; c: number }[],
  xMarks: { r: number; c: number }[],
  r: number,
  c: number,
): LogicTier {
  const cleanX = xMarks.filter((x) => puzzle.solution[x.r] !== x.c);
  const solver = new LogicSolver(puzzle.size, puzzle.regions);
  const st = solver.stateFrom(dogs, cleanX);
  if (st.contra) return 2;
  return solver.tierToPlace(st, r, c);
}

/**
 * Locate tool: pick the unplaced dog whose region is closest to resolved
 * (fewest remaining candidates), so the free dog opens the hardest knot.
 */
export function locateDogCell(
  puzzle: Puzzle,
  dogs: { r: number; c: number }[],
  xMarks: { r: number; c: number }[],
): { r: number; c: number } | null {
  const n = puzzle.size;
  const dogRows = new Set(dogs.map((d) => d.r));
  const dogCols = new Set(dogs.map((d) => d.c));
  const dogRegs = new Set(dogs.map((d) => puzzle.regions[d.r][d.c]));
  const xSet = new Set(xMarks.map((x) => x.r * n + x.c));
  const isCandidate = (r: number, c: number): boolean => {
    if (xSet.has(r * n + c)) return false;
    if (dogRows.has(r) || dogCols.has(c) || dogRegs.has(puzzle.regions[r][c])) return false;
    return !dogs.some((d) => Math.abs(d.r - r) <= 1 && Math.abs(d.c - c) <= 1);
  };
  let best: { r: number; c: number; score: number } | null = null;
  for (let r = 0; r < n; r++) {
    if (dogRows.has(r)) continue;
    const c = puzzle.solution[r];
    const g = puzzle.regions[r][c];
    let regionCands = 0;
    let regionSize = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (puzzle.regions[i][j] !== g) continue;
        regionSize++;
        if (isCandidate(i, j)) regionCands++;
      }
    }
    let rowCands = 0;
    for (let j = 0; j < n; j++) if (isCandidate(r, j)) rowCands++;
    // Fewer candidates left = harder/more valuable to reveal.
    const score = regionCands * 100 + rowCands * 10 + regionSize;
    if (!best || score < best.score) best = { r, c, score };
  }
  return best ? { r: best.r, c: best.c } : null;
}
