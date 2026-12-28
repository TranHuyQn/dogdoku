// Dogdoku core puzzle engine — original clean-room implementation.
// Rules (classic Queens / Star Battle family):
//   N×N board split into N connected colour regions. Place N dogs so that
//   every region, every row and every column holds exactly one dog, and no
//   two dogs touch — not even diagonally.
// Generator: place a valid solution, grow connected regions around it, then
// repair uniqueness by reassigning boundary cells that break alternative
// solutions found by the backtracking solver. Every generated puzzle is
// verified to have exactly one solution before it is returned.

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
}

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

/** Grow N connected regions out of the solution cells, biased to balance sizes. */
function growRegions(n: number, sol: number[], rand: () => number): number[][] {
  const reg: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  sol.forEach((c, row) => {
    reg[row][c] = row;
  });
  const size = new Array<number>(n).fill(1);
  let left = n * n - n;
  while (left > 0) {
    const frontier: { r: number; c: number; neigh: number[] }[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (reg[i][j] !== -1) continue;
        const ns = new Set<number>();
        for (const [di, dj] of DIRS) {
          const a = i + di;
          const b = j + dj;
          if (a >= 0 && a < n && b >= 0 && b < n && reg[a][b] !== -1) ns.add(reg[a][b]);
        }
        if (ns.size) frontier.push({ r: i, c: j, neigh: [...ns] });
      }
    }
    let total = 0;
    const weights = frontier.map((f) => {
      const m = Math.min(...f.neigh.map((g) => size[g]));
      const w = 1 / (m * m);
      total += w;
      return w;
    });
    let x = rand() * total;
    let idx = 0;
    while (x > weights[idx]) {
      x -= weights[idx];
      idx++;
    }
    const f = frontier[idx];
    const g = f.neigh.reduce((a, b) => (size[a] <= size[b] ? a : b));
    reg[f.r][f.c] = g;
    size[g]++;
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

function tryGenerate(n: number, rand: () => number): { regions: number[][]; solution: number[] } | null {
  for (let attempt = 0; attempt < 80; attempt++) {
    const sol = placeSolution(n, rand);
    if (!sol) continue;
    const reg = growRegions(n, sol, rand);
    for (let iter = 0; iter < 400; iter++) {
      const alts = solve(n, reg, { cap: 1, exclude: sol });
      if (alts.length === 0) return { regions: reg, solution: sol };
      const alt = alts[0];
      // Break this alternative: move one of its dog cells into a neighbouring
      // region. The alternative uses every region once, so reassigning the
      // cell always invalidates it; the intended solution is untouched
      // because the cell is not an intended dog cell.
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
          if (regionStaysConnected(n, reg, g, row, c)) {
            reg[row][c] = h;
            done = true;
            break;
          }
        }
        if (done) break;
      }
      if (!done) break; // stuck: regrow from scratch
    }
  }
  return null;
}

/** Pick golden-bone cells: non-solution cells next to a solution dog. */
function placeBones(n: number, sol: number[], rand: () => number): { row: number; col: number }[] {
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
  const want = n <= 5 ? 1 : n <= 7 ? 2 : 3;
  return shuffled(candidates, rand).slice(0, want);
}

/**
 * Generate a puzzle of the given size from a seed. Deterministic: the same
 * (size, seed) always yields the same puzzle. If a seed fails to converge,
 * the next seed is tried internally so this always returns a valid,
 * unique-solution puzzle.
 */
export function generatePuzzle(size: number, seed: number): Puzzle {
  let s = seed >>> 0;
  for (;;) {
    const rand = mulberry32(s);
    const built = tryGenerate(size, rand);
    if (built) {
      const bones = placeBones(size, built.solution, rand);
      return { size, regions: built.regions, solution: built.solution, bones, seed: s };
    }
    s = (s + 1) >>> 0;
  }
}

/** Board size progression: 4→5→6→7 fast onboarding, then 7/8/9 mix. */
export function sizeForLevel(level: number): number {
  if (level <= 1) return 4;
  if (level === 2) return 5;
  if (level === 3) return 6;
  if (level === 4) return 7;
  const pattern = [7, 8, 7, 8, 9, 8, 7, 9];
  return pattern[(level - 5) % pattern.length];
}

export function difficultyForLevel(level: number): string {
  const n = sizeForLevel(level);
  if (n <= 5) return 'Dễ';
  if (n === 6) return 'Vừa';
  if (n === 7) return level <= 8 ? 'Vừa' : 'Khó';
  if (n === 8) return 'Khó';
  return 'Rất khó';
}

export function seedForLevel(level: number): number {
  return (level * 7919 + 104729) >>> 0;
}

export function puzzleForLevel(level: number): Puzzle {
  return generatePuzzle(sizeForLevel(level), seedForLevel(level));
}

/** Daily puzzle: same for everyone on a given local date, size 6–8 by weekday. */
export function dailyPuzzle(date: Date): Puzzle {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const seed = (y * 10000 + m * 100 + d) * 31 + 7;
  const size = 6 + (date.getDay() % 3); // 6,7,8 rotation
  return generatePuzzle(size, seed >>> 0);
}

export function dateKey(date: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
