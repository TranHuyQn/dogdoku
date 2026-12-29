// Verifies the Dogdoku generator (đợt 1 + đợt 3 gameplay):
//   * every campaign level 1–120 (61+ endless, 8/9/10×10) and seeded boards
//     per size 4–10;
//   * labelled difficulty bands: normal < 95 (never unlabelled-hard), hard
//     95–139 from level 21 every 5, super >= 140 from 35 every 10, Golden
//     Bone special 80–139 with 5–6 bones from 33 every 5;
//   * relief variants (easier board) and daily sizes by progress;
//   * exactly one solution (independent backtracking solver);
//   * stored solution valid, regions connected, golden bones collectable;
//   * an opening single exists (obvious first move) — báo % màn campaign;
//   * the logic solver (single → region-line → locked set → chain) solves
//     the board without guessing at the tier allowed for that level/size.
// Prints per-size and per-tier statistics plus generation timing.
// Run: npm run verify:generator   (or: npx tsx scripts/verify-generator.ts [count])
import {
  analyzePuzzle,
  bandForLevel,
  countSolutions,
  dailyPuzzle,
  dailySizeForProgress,
  generatePuzzle,
  puzzleForLevel,
  regionsAreConnected,
  sizeForLevel,
  type Puzzle,
} from '../src/game/puzzle';

const total = Number(process.argv[2] ?? 120);
const sizes = [4, 5, 6, 7, 8, 9, 10];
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
const endless = newBucket();
let campaignGenMax = 0;
let campaignGenSum = 0;
let endlessGenMax = 0;
let endlessGenSum = 0;
let firstNineLevel = -1;
let firstTenLevel = -1;
const bandCounts: Record<string, number> = {};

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

  const levelMatch = label.match(/^level-(\d+)$/);
  if (levelMatch) {
    const level = Number(levelMatch[1]);
    const band = bandForLevel(level);
    const score = p.difficulty.score;
    if (band === 'normal' && score >= 95) problems.push(`normal board scores ${score} (>=95, unlabelled hard)`);
    if (band === 'hard' && (score < 95 || score > 139)) problems.push(`hard board scores ${score} (want 95-139)`);
    if (band === 'super' && score < 140) problems.push(`super board scores ${score} (want >=140)`);
    if (band === 'special') {
      if (score < 80 || score > 139) problems.push(`special board scores ${score} (want 80-139)`);
      if (p.bones.length < 5) problems.push(`special board has ${p.bones.length} bones (want >=5)`);
    }
    if (p.size !== sizeForLevel(level)) problems.push('size mismatch with sizeForLevel');
  }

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

// The actual campaign levels 1..60 plus a 61..120 endless sample.
for (let level = 1; level <= 120; level++) {
  const start = Date.now();
  const p = puzzleForLevel(level);
  const genMs = Date.now() - start;
  bandCounts[bandForLevel(level)] = (bandCounts[bandForLevel(level)] ?? 0) + 1;
  if (level <= 60) {
    campaignGenSum += genMs;
    campaignGenMax = Math.max(campaignGenMax, genMs);
    record(campaign, p, genMs);
  } else {
    endlessGenSum += genMs;
    endlessGenMax = Math.max(endlessGenMax, genMs);
    record(endless, p, genMs);
  }
  if (p.size === 9 && firstNineLevel === -1) firstNineLevel = level;
  if (p.size === 10 && firstTenLevel === -1) firstTenLevel = level;
  check(`level-${level}`, p, genMs);
}

// Relief 'easier' variants must score in the band below and stay logic-solvable.
for (const level of [30, 36, 61, 66, 90]) {
  const start = Date.now();
  const p = puzzleForLevel(level, { relief: 'easier' });
  const genMs = Date.now() - start;
  if (p.difficulty.score >= 95) {
    failures++;
    console.error(`FAIL relief level-${level}: easier board scores ${p.difficulty.score} (>=95)`);
  }
  check(`relief-${level}`, p, genMs);
}

// Daily size by progress: new 7×7, mid 8×8, veteran 9×10 (10×10 weekends).
const dailyCases: { unlocked: number; date: Date; want: number }[] = [
  { unlocked: 1, date: new Date(2026, 11, 29), want: 7 },
  { unlocked: 20, date: new Date(2026, 11, 29), want: 8 },
  { unlocked: 40, date: new Date(2026, 11, 29), want: 9 },
  { unlocked: 60, date: new Date(2026, 11, 29), want: 9 },
  { unlocked: 60, date: new Date(2027, 0, 2), want: 10 }, // Saturday
];
for (const c of dailyCases) {
  const size = dailySizeForProgress(c.unlocked, c.date);
  if (size !== c.want) {
    failures++;
    console.error(`FAIL daily size unlocked=${c.unlocked}: got ${size}, want ${c.want}`);
  }
  const start = Date.now();
  const p = dailyPuzzle(c.date, c.unlocked);
  check(`daily-${c.unlocked}-${c.want}`, p, Date.now() - start);
}

const fmtBucket = (b: Bucket) =>
  `${b.n} boards, opening-single ${b.opening}/${b.n} (${((b.opening / b.n) * 100).toFixed(1)}%), ` +
  `logic-solved ${b.solvedByLogic}/${b.n}, score ${b.scoreMin}–${b.scoreMax} ` +
  `(avg ${(b.scoreSum / b.n).toFixed(1)}), tier-used ${JSON.stringify(b.maxTierUsed)}, ` +
  `labels ${JSON.stringify(b.labels)}, avg gen ${(b.ms / b.n).toFixed(1)}ms, max ${b.maxMs}ms`;

console.log('--- Dogdoku generator verification (đợt 1 + đợt 3) ---');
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
console.log(
  `endless 61-120: opening-single ${endless.opening}/60, logic-solved ${endless.solvedByLogic}/60, ` +
    `score ${endless.scoreMin}–${endless.scoreMax}, labels ${JSON.stringify(endless.labels)}, ` +
    `10x10 đầu tiên ở màn ${firstTenLevel}, gen avg ${(endlessGenSum / 60).toFixed(1)}ms, ` +
    `max ${endlessGenMax}ms, bands 1-120 ${JSON.stringify(bandCounts)}`,
);
console.log(
  'cell size on a 360px phone (board ~344px): 9x9 ≈38px, 10x10 ≈34px, 11x11 ≈31px — ' +
    '11x11 rejected as too small to tap, 10x10 is the phone limit',
);
console.log(`total checked: ${checked}, failures: ${failures}, wall time: ${Date.now() - t0}ms`);
if (failures > 0) process.exit(1);
console.log('ALL PUZZLES: UNIQUE SOLUTION + OPENING SINGLE + LOGIC-SOLVABLE ✓');
