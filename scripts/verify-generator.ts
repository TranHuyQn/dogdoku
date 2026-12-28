// Verifies the Dogdoku generator: generates puzzles across sizes 4..9 and
// independently checks (a) exactly one solution via the backtracking solver,
// (b) the stored solution is valid, (c) every region is connected,
// (d) golden bones sit next to a solution dog and never on one.
// Run: npm run verify:generator   (or: npx tsx scripts/verify-generator.ts [count])
import {
  generatePuzzle,
  countSolutions,
  regionsAreConnected,
  puzzleForLevel,
} from '../src/game/puzzle';

const total = Number(process.argv[2] ?? 120);
const sizes = [4, 5, 6, 7, 8, 9];
const perSize = Math.ceil(total / sizes.length);

let checked = 0;
let failures = 0;
const t0 = Date.now();
const bySize: Record<number, { n: number; ms: number; maxMs: number }> = {};

function check(label: string, size: number, seed: number) {
  const start = Date.now();
  const p = generatePuzzle(size, seed);
  const genMs = Date.now() - start;
  const problems: string[] = [];

  const count = countSolutions(p.size, p.regions, 2);
  if (count !== 1) problems.push(`solutions=${count}`);

  // Stored solution validity: one per row/col/region, no touching.
  const cols = new Set(p.solution);
  if (cols.size !== size) problems.push('duplicate column');
  const regs = new Set(p.solution.map((c, r) => p.regions[r][c]));
  if (regs.size !== size) problems.push('duplicate region');
  for (let r = 1; r < size; r++) {
    if (Math.abs(p.solution[r] - p.solution[r - 1]) <= 1) problems.push(`dogs touch at row ${r}`);
  }
  if (!regionsAreConnected(p.size, p.regions)) problems.push('disconnected region');

  const solSet = new Set(p.solution.map((c, r) => r * size + c));
  for (const b of p.bones) {
    if (solSet.has(b.row * size + b.col)) problems.push('bone on solution cell');
    const adjacent = p.solution.some(
      (c, r) => Math.abs(r - b.row) + Math.abs(c - b.col) === 1,
    );
    if (!adjacent) problems.push('bone not collectable');
  }

  checked++;
  bySize[size] ??= { n: 0, ms: 0, maxMs: 0 };
  bySize[size].n++;
  bySize[size].ms += genMs;
  bySize[size].maxMs = Math.max(bySize[size].maxMs, genMs);

  if (problems.length) {
    failures++;
    console.error(`FAIL ${label} size=${size} seed=${seed}: ${problems.join(', ')}`);
  }
}

for (const size of sizes) {
  for (let i = 0; i < perSize; i++) {
    check(`seeded`, size, 100000 * size + i * 131 + 17);
  }
}
// Also verify the actual campaign levels 1..60 the player will see.
for (let level = 1; level <= 60; level++) {
  const p = puzzleForLevel(level);
  check(`level-${level}`, p.size, p.seed);
}

console.log('--- Dogdoku generator verification ---');
for (const size of sizes) {
  const s = bySize[size];
  if (s) {
    console.log(
      `size ${size}x${size}: ${s.n} puzzles, avg gen ${(s.ms / s.n).toFixed(1)}ms, max ${s.maxMs}ms`,
    );
  }
}
console.log(`total checked: ${checked}, failures: ${failures}, wall time: ${Date.now() - t0}ms`);
if (failures > 0) process.exit(1);
console.log('ALL PUZZLES HAVE A UNIQUE SOLUTION ✓');
