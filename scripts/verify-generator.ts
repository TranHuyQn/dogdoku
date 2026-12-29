// Verifies the Dogdoku generator (đợt 1 gameplay):
//   * every campaign level 1–60 and a batch of seeded boards per size;
//   * exactly one solution (independent backtracking solver);
//   * stored solution valid, regions connected, golden bones collectable;
//   * an opening single exists (obvious first move) — báo % màn campaign;
//   * the logic solver (single → region-line → locked set → chain) solves
//     the board without guessing at the tier allowed for that level/size.
// Prints per-size and per-tier statistics plus generation timing.
// Run: npm run verify:generator   (or: npx tsx scripts/verify-generator.ts [count])
import {
  analyzePuzzle,
  countSolutions,
  generatePuzzle,
  puzzleForLevel,
  regionsAreConnected,
  type Puzzle,
} from '../src/game/puzzle';

const total = Number(process.argv[2] ?? 120);
const sizes = [4, 5, 6, 7, 8, 9];
const perSize = Math.ceil(total / sizes.length);

interface Bucket {
  n: number;
  ms: number;
  maxMs: number;
  opening: number;
  solvedByLogic: number;
  scoreMin: number;
  scoreMax: number;
  scoreSum: number;
  maxTierUsed: Record<number, number>;
  labels: Record<string, number>;
}

const newBucket = (): Bucket => ({
  n: 0,
  ms: 0,
  maxMs: 0,
  opening: 0,
  solvedByLogic: 0,
  scoreMin: Infinity,
  scoreMax: -Infinity,
  scoreSum: 0,
  maxTierUsed: {},
  labels: {},
});

let checked = 0;
let failures = 0;
const t0 = Date.now();
const bySize = new Map<number, Bucket>();
const byTier = new Map<number, Bucket>();
const campaign = newBucket();
let campaignGenMax = 0;
let campaignGenSum = 0;
let firstNineLevel = -1;

function record(bucket: Bucket, p: Puzzle, genMs: number) {
  bucket.n++;
  bucket.ms += genMs;
  bucket.maxMs = Math.max(bucket.maxMs, genMs);
  if (p.difficulty.openingSingles >= 1) bucket.opening++;
  if (p.difficulty.solvedByLogic) bucket.solvedByLogic++;
  bucket.scoreMin = Math.min(bucket.scoreMin, p.difficulty.score);
  bucket.scoreMax = Math.max(bucket.scoreMax, p.difficulty.score);
  bucket.scoreSum += p.difficulty.score;
  bucket.maxTierUsed[p.difficulty.maxTierUsed] =
    (bucket.maxTierUsed[p.difficulty.maxTierUsed] ?? 0) + 1;
  bucket.labels[p.difficulty.label] = (bucket.labels[p.difficulty.label] ?? 0) + 1;
}

function check(label: string, p: Puzzle, genMs: number) {
  const size = p.size;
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

  // Independent re-grade: opening single + logic-only solve at the board tier.
  const graded = analyzePuzzle(p.size, p.regions, p.tier);
  if (graded.openingSingles < 1) problems.push('no opening single');
  if (!graded.solvedByLogic) problems.push(`logic solver stuck at tier ${p.tier}`);
  if (graded.score !== p.difficulty.score) problems.push('difficulty score mismatch');

  checked++;
  if (!bySize.has(size)) bySize.set(size, newBucket());
  record(bySize.get(size)!, p, genMs);
  if (!byTier.has(p.tier)) byTier.set(p.tier, newBucket());
  record(byTier.get(p.tier)!, p, genMs);

  if (problems.length) {
    failures++;
    console.error(`FAIL ${label} size=${size} seed=${p.seed}: ${problems.join(', ')}`);
  }
}

// Seeded boards across sizes (daily/random path uses the same defaults).
for (const size of sizes) {
  for (let i = 0; i < perSize; i++) {
    const seed = 100000 * size + i * 131 + 17;
    const start = Date.now();
    const p = generatePuzzle(size, seed);
    check(`seeded`, p, Date.now() - start);
  }
}

// The actual campaign levels 1..60 the player will see.
for (let level = 1; level <= 60; level++) {
  const start = Date.now();
  const p = puzzleForLevel(level);
  const genMs = Date.now() - start;
  campaignGenSum += genMs;
  campaignGenMax = Math.max(campaignGenMax, genMs);
  if (p.size === 9 && firstNineLevel === -1) firstNineLevel = level;
  record(campaign, p, genMs);
  check(`level-${level}`, p, genMs);
}

const fmtBucket = (b: Bucket) =>
  `${b.n} boards, opening-single ${b.opening}/${b.n} (${((b.opening / b.n) * 100).toFixed(1)}%), ` +
  `logic-solved ${b.solvedByLogic}/${b.n}, score ${b.scoreMin}–${b.scoreMax} ` +
  `(avg ${(b.scoreSum / b.n).toFixed(1)}), tier-used ${JSON.stringify(b.maxTierUsed)}, ` +
  `labels ${JSON.stringify(b.labels)}, avg gen ${(b.ms / b.n).toFixed(1)}ms, max ${b.maxMs}ms`;

console.log('--- Dogdoku generator verification (đợt 1) ---');
for (const size of sizes) {
  const b = bySize.get(size);
  if (b) console.log(`size ${size}x${size}: ${fmtBucket(b)}`);
}
for (const tier of [1, 2, 3, 4]) {
  const b = byTier.get(tier);
  if (b) console.log(`tier ${tier}: ${fmtBucket(b)}`);
}
console.log(
  `campaign 1-60: opening-single ${campaign.opening}/60 ` +
    `(${((campaign.opening / 60) * 100).toFixed(1)}%, trước đợt 1: 0/60), ` +
    `logic-solved ${campaign.solvedByLogic}/60, score ${campaign.scoreMin}–${campaign.scoreMax}, ` +
    `labels ${JSON.stringify(campaign.labels)}, 9x9 đầu tiên ở màn ${firstNineLevel}, ` +
    `gen avg ${(campaignGenSum / 60).toFixed(1)}ms, max ${campaignGenMax}ms`,
);
console.log(`total checked: ${checked}, failures: ${failures}, wall time: ${Date.now() - t0}ms`);
if (failures > 0) process.exit(1);
console.log('ALL PUZZLES: UNIQUE SOLUTION + OPENING SINGLE + LOGIC-SOLVABLE ✓');
