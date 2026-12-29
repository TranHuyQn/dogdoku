import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  findLogicHint,
  locateDogCell,
  tierForDogPlacement,
  type Puzzle,
} from '../game/puzzle';
import {
  BONE_POINTS,
  comboBonus,
  DOG_POINTS_BY_TIER,
  heartsBonus,
  praiseForCombo,
  SPECIAL_BONE_POINTS,
  starsFor,
  timeBonus,
} from '../game/scoring';
import { playPraise, playSfx, setMusicPausedForAd } from '../audio';
import type { ToolKind } from '../storage';
import { COLORS, REGION_PALETTES } from '../theme';
import { Dog, DogSilhouette, GoldenBone, HeartIcon } from '../components/Dog';
import {
  AnimatedPressable,
  Backdrop,
  ChunkyButton,
  Entrance,
  IdleBob,
  LockIcon,
  SparkleIcon,
  StarIcon,
} from '../components/ui';
import { AD_CONFIG, showRewardedAdStub } from '../monetization';

export interface WinResult {
  score: number;
  timeSec: number;
  heartsLeft: number;
  bonesCollected: number;
  stars: number;
}

interface Props {
  puzzle: Puzzle;
  title: string;
  subtitle: string;
  isTutorial?: boolean;
  /** Lượt gợi ý logic + chỉ chỗ dùng chung (đợt 2 mục 5). */
  hints: number;
  mouseTools: number;
  healTools: number;
  premium: boolean;
  settings: { music: boolean; sfx: boolean; haptics: boolean; autoX: boolean };
  /** Tự X là tiện ích mở khóa ở mốc màn (đợt 1 mục 6). */
  autoXUnlocked: boolean;
  autoXUnlockLevel: number;
  /** Công cụ mở khóa theo mốc (đợt 2 mục 7). */
  draftUnlocked: boolean;
  draftUnlockLevel: number;
  mouseUnlocked: boolean;
  mouseUnlockLevel: number;
  healUnlocked: boolean;
  healUnlockLevel: number;
  /** Screenshot/demo helpers (web only): pre-place some correct dogs / show win. */
  demoPrefillDogs?: number;
  demoWin?: boolean;
  interstitialDue?: boolean;
  /** Bàn Xương Vàng đặc biệt (đợt 3 mục 9): 1 tim, được bỏ qua, thưởng lớn. */
  special?: boolean;
  initialHearts?: number;
  bonePoints?: number;
  winBonusPoints?: number;
  /** Độ khó động: cho sẵn 1 chó đúng + lý do hiển thị minh bạch. */
  givenDog?: boolean;
  reliefNotice?: string | null;
  /** Phần thưởng sẽ nhận khi thắng (mảnh tranh/quà công cụ), hiện ở modal. */
  winRewardText?: string | null;
  /** Thắng daily: chuỗi ngày sau khi thắng + kỷ lục, hiện ở modal thắng
   * như màn Daily Streak trong video gameplay. */
  dailyStreak?: { current: number; best: number } | null;
  onLose?: (info: { score: number; timeSec: number; bonesCollected: number }) => void;
  onSkip?: () => void;
  onRestartWithRelief?: () => void;
  onConsumeTool: (kind: ToolKind) => void;
  onRefundTool: (kind: ToolKind) => void;
  /** Quảng cáo thưởng xem xong: +1 lượt công cụ vào kho. */
  onEarnTool: (kind: ToolKind) => void;
  onToggleAutoX: () => void;
  onToggleSetting: (key: 'music' | 'sfx') => void;
  /** Nhân đôi điểm xong: lưu thật vào kỷ lục (sửa bug đợt 2 mục 8). */
  onScoreDoubled: (score: number) => void;
  onWin: (r: WinResult) => void;
  onExit: () => void;
  onNext?: () => void;
}

// empty, X, dog, red X (đặt sai, vĩnh viễn), certain X (chuột kiểm tra)
type CellState = 0 | 1 | 2 | 3 | 4;
/** Nháp: 0 trống, 1 X nháp, 2 chó nháp (mục 7). */
type DraftCell = 0 | 1 | 2;

interface Snapshot {
  cells: CellState[][];
  locked: string[];
  score: number;
  bones: string[];
  hearts: number;
  combo: number;
  starCapped: boolean;
  redOrder: string[];
  draft: DraftCell[][];
  scoredX: string[];
  /** Công cụ đã tiêu cho hành động này: undo phải hoàn lượt (mục 7). */
  refund: ToolKind | null;
}

interface FlyingBone {
  id: string;
  row: number;
  col: number;
}

const key = (r: number, c: number) => `${r},${c}`;

/**
 * Ô chó cho sẵn khi relief (mục 9): ưu tiên vùng nhỏ nhất (nước mở đầu) và
 * không kề xương để xương vẫn là phần thưởng người chơi tự nhặt.
 */
function givenDogCell(puzzle: Puzzle): { r: number; c: number } {
  const n = puzzle.size;
  const regionSize = new Array<number>(n).fill(0);
  puzzle.regions.forEach((row) => row.forEach((g) => regionSize[g]++));
  const boneSet = new Set(puzzle.bones.map((b) => key(b.row, b.col)));
  const rows = [...Array(n).keys()].sort(
    (a, b) =>
      regionSize[puzzle.regions[a][puzzle.solution[a]]] -
      regionSize[puzzle.regions[b][puzzle.solution[b]]],
  );
  for (const r of rows) {
    const c = puzzle.solution[r];
    const nearBone = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) =>
      boneSet.has(key(r + dr, c + dc)),
    );
    if (!nearBone) return { r, c };
  }
  return { r: rows[0], c: puzzle.solution[rows[0]] };
}

function startBoard(puzzle: Puzzle, givenDog: boolean, autoX: boolean) {
  const n = puzzle.size;
  const cells: CellState[][] = Array.from({ length: n }, () =>
    new Array<CellState>(n).fill(0),
  );
  const locked = new Set<string>();
  const bones = new Set<string>();
  const scoredX = new Set<string>();
  if (givenDog) {
    const { r, c } = givenDogCell(puzzle);
    cells[r][c] = 2;
    locked.add(key(r, c));
    const boneSet = new Set(puzzle.bones.map((b) => key(b.row, b.col)));
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const k = key(r + dr, c + dc);
      if (boneSet.has(k)) bones.add(k);
    }
    if (autoX) {
      const region = puzzle.regions[r][c];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (i === r && j === c) continue;
          const excluded =
            i === r || j === c || puzzle.regions[i][j] === region ||
            (Math.abs(i - r) <= 1 && Math.abs(j - c) <= 1);
          if (excluded && cells[i][j] === 0) {
            cells[i][j] = 1;
            scoredX.add(key(i, j));
          }
        }
      }
    }
  }
  return { cells, locked, bones, scoredX };
}

export default function GameScreen(props: Props) {
  const { puzzle } = props;
  const n = puzzle.size;
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = () => setMeasuredWidth(window.innerWidth - 16);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);
  const availableBoardWidth = Math.min(measuredWidth || Math.min(width - 16, 560), 560);
  const boardSize = Math.max(240, availableBoardWidth - 8);
  const cellSize = boardSize / n;

  const emptyBoard = useCallback(
    (): CellState[][] => Array.from({ length: n }, () => new Array<CellState>(n).fill(0)),
    [n],
  );

  const emptyDraft = useCallback(
    (): DraftCell[][] => Array.from({ length: n }, () => new Array<DraftCell>(n).fill(0)),
    [n],
  );

  const maxHearts = props.initialHearts ?? (props.special ? 1 : 3);
  const bonePoints = props.bonePoints ?? (props.special ? SPECIAL_BONE_POINTS : BONE_POINTS);
  const initialBoard = useMemo(
    () => startBoard(puzzle, !!props.givenDog, props.settings.autoX),
    // Chỉ dựng bàn khởi đầu một lần cho phiên chơi này.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [cells, setCells] = useState<CellState[][]>(initialBoard.cells);
  const [locked, setLocked] = useState<Set<string>>(initialBoard.locked);
  const [hearts, setHearts] = useState(maxHearts);
  const [score, setScore] = useState(0);
  const [bonesGot, setBonesGot] = useState<Set<string>>(initialBoard.bones);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [toast, setToast] = useState<string | null>(null);
  const [adBusy, setAdBusy] = useState<string | null>(null);
  const [doubled, setDoubled] = useState(false);
  const [lastTouched, setLastTouched] = useState<string | null>(null);
  const [pressedCell, setPressedCell] = useState<string | null>(null);
  const [boardActive, setBoardActive] = useState(false);
  const [flyingBones, setFlyingBones] = useState<FlyingBone[]>([]);
  const [boardNonce, setBoardNonce] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Đợt 2: combo/khen, trần sao, thứ tự X đỏ (hồi tim), nháp, chuột, gợi ý.
  const [combo, setCombo] = useState(0);
  const [starCapped, setStarCapped] = useState(false);
  const [redOrder, setRedOrder] = useState<string[]>([]);
  const [draftMode, setDraftMode] = useState(false);
  const [draftCells, setDraftCells] = useState<DraftCell[][]>(emptyDraft);
  const [mouseMode, setMouseMode] = useState(false);
  const [mouseSel, setMouseSel] = useState<Set<string>>(new Set());
  const [hintInfo, setHintInfo] = useState<{
    reason: string;
    highlight: Set<string>;
  } | null>(null);
  const [praise, setPraise] = useState<{
    id: number;
    text: string;
    points: number;
    r: number;
    c: number;
  } | null>(null);
  const [revivesUsed, setRevivesUsed] = useState(0);
  const history = useRef<Snapshot[]>([]);
  // Gương đồng bộ cho gesture handler (tránh closure cũ khi vuốt nhanh).
  const cellsRef = useRef(cells);
  const lockedRef = useRef(locked);
  const heartsRef = useRef(hearts);
  const scoreRef = useRef(score);
  const bonesRef = useRef(bonesGot);
  const statusRef = useRef(status);
  const comboRef = useRef(0);
  const starCappedRef = useRef(false);
  const redOrderRef = useRef<string[]>([]);
  const draftModeRef = useRef(false);
  const draftRef = useRef<DraftCell[][]>(emptyDraft());
  const mouseModeRef = useRef(false);
  const mouseSelRef = useRef<Set<string>>(new Set());
  /** Ô X đã tính điểm/combo lần đầu — chống farm điểm bằng bật/tắt X. */
  const scoredXRef = useRef<Set<string>>(new Set(initialBoard.scoredX));
  const lastTapRef = useRef<{ cell: string; time: number } | null>(null);
  const boneWarnedRef = useRef<Set<string>>(new Set());
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  interface GestureState {
    startR: number;
    startC: number;
    /** normal: chơi thật; draft: nháp; mouse: chọn ô kiểm tra. */
    kind: 'normal' | 'draft' | 'mouse';
    mode: 'pending' | 'painting';
    axis: 'h' | 'v' | null;
    paintTo: 0 | 1 | null;
    lastIndex: number;
    doubleTap: boolean;
    longPressed: boolean;
    historyPushed: boolean;
  }
  const gestureRef = useRef<GestureState | null>(null);
  const setCellsBoth = useCallback((draft: CellState[][]) => {
    cellsRef.current = draft;
    setCells(draft);
  }, []);
  const setLockedBoth = useCallback((next: Set<string>) => {
    lockedRef.current = next;
    setLocked(next);
  }, []);
  const setHeartsBoth = useCallback((next: number) => {
    heartsRef.current = next;
    setHearts(next);
  }, []);
  const setScoreBoth = useCallback((next: number) => {
    scoreRef.current = next;
    setScore(next);
  }, []);
  const setBonesBoth = useCallback((next: Set<string>) => {
    bonesRef.current = next;
    setBonesGot(next);
  }, []);
  const setStatusBoth = useCallback((next: 'playing' | 'won' | 'lost') => {
    statusRef.current = next;
    setStatus(next);
  }, []);
  const setComboBoth = useCallback((next: number) => {
    comboRef.current = next;
    setCombo(next);
  }, []);
  const setStarCappedBoth = useCallback((next: boolean) => {
    starCappedRef.current = next;
    setStarCapped(next);
  }, []);
  const setRedOrderBoth = useCallback((next: string[]) => {
    redOrderRef.current = next;
    setRedOrder(next);
  }, []);
  const setDraftModeBoth = useCallback((next: boolean) => {
    draftModeRef.current = next;
    setDraftMode(next);
  }, []);
  const setDraftBoth = useCallback((next: DraftCell[][]) => {
    draftRef.current = next;
    setDraftCells(next);
  }, []);
  const setMouseModeBoth = useCallback((next: boolean) => {
    mouseModeRef.current = next;
    setMouseMode(next);
  }, []);
  const setMouseSelBoth = useCallback((next: Set<string>) => {
    mouseSelRef.current = next;
    setMouseSel(next);
  }, []);

  const dogsList = useCallback(
    () =>
      [...lockedRef.current].map((k) => {
        const [r, c] = k.split(',').map(Number);
        return { r, c };
      }),
    [],
  );
  const xList = useCallback(() => {
    const out: { r: number; c: number }[] = [];
    cellsRef.current.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (cell === 1 || cell === 3 || cell === 4) out.push({ r, c });
      }),
    );
    return out;
  }, []);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const winReported = useRef(false);
  const loseReported = useRef(false);
  const previousBones = useRef<Set<string> | null>(null);
  const previousHearts = useRef(maxHearts);
  const previousScore = useRef(0);
  const heartAnims = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const scorePop = useRef(new Animated.Value(0)).current;
  const boneCounterPop = useRef(new Animated.Value(0)).current;

  const boneSet = useMemo(
    () => new Set(puzzle.bones.map((b) => key(b.row, b.col))),
    [puzzle],
  );

  const buzz = useCallback(
    (kind: 'light' | 'success' | 'error') => {
      if (!props.settings.haptics || Platform.OS === 'web') return;
      if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (kind === 'success')
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (kind === 'error')
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    },
    [props.settings.haptics],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  // Nhạc nền tạm dừng khi quảng cáo stub hiện (đợt 2 mục 4).
  useEffect(() => {
    setMusicPausedForAd(!!adBusy);
    return () => setMusicPausedForAd(false);
  }, [adBusy]);

  useEffect(() => {
    // Đồng hồ dừng khi mở cài đặt hoặc quảng cáo stub (đợt 1 mục 13).
    if (status !== 'playing' || settingsOpen || adBusy) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [status, settingsOpen, adBusy]);

  // Presentation-only: newly collected bones sparkle and fly to the counter.
  useEffect(() => {
    if (previousBones.current === null) {
      previousBones.current = new Set(bonesGot);
      return;
    }
    const fresh = [...bonesGot].filter((k) => !previousBones.current?.has(k));
    previousBones.current = new Set(bonesGot);
    if (fresh.length === 0) return;
    const flights = fresh.map((k) => {
      const [row, col] = k.split(',').map(Number);
      return { id: `${k}-${Date.now()}-${Math.random()}`, row, col };
    });
    setFlyingBones((prev) => [...prev, ...flights]);
    Animated.sequence([
      Animated.timing(boneCounterPop, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.spring(boneCounterPop, { toValue: 0, speed: 18, bounciness: 12, useNativeDriver: true }),
    ]).start();
  }, [bonesGot, boneCounterPop]);

  // Presentation-only: the heart that was just lost shakes, twists and fades.
  useEffect(() => {
    const prev = previousHearts.current;
    if (hearts < prev) {
      const lostIndex = hearts;
      const v = heartAnims[lostIndex];
      v.setValue(0);
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: -1, duration: 150, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.spring(v, { toValue: 0, speed: 16, bounciness: 10, useNativeDriver: true }),
      ]).start();
    } else if (hearts > prev) {
      heartAnims.forEach((v, i) => {
        if (i >= hearts) return;
        v.setValue(0);
        Animated.sequence([
          Animated.delay(i * 90),
          Animated.timing(v, { toValue: 1, duration: 170, useNativeDriver: true }),
          Animated.spring(v, { toValue: 0, speed: 16, bounciness: 12, useNativeDriver: true }),
        ]).start();
      });
    }
    previousHearts.current = hearts;
  }, [hearts, heartAnims]);

  useEffect(() => {
    if (score !== previousScore.current) {
      previousScore.current = score;
      scorePop.setValue(0);
      Animated.sequence([
        Animated.timing(scorePop, { toValue: 1, duration: 150, useNativeDriver: true }),
        Animated.spring(scorePop, { toValue: 0, speed: 18, bounciness: 11, useNativeDriver: true }),
      ]).start();
    }
  }, [score, scorePop]);

  const pushHistory = useCallback((refund: ToolKind | null = null) => {
    history.current.push({
      cells: cellsRef.current.map((row) => [...row]),
      locked: [...lockedRef.current],
      score: scoreRef.current,
      bones: [...bonesRef.current],
      hearts: heartsRef.current,
      combo: comboRef.current,
      starCapped: starCappedRef.current,
      redOrder: [...redOrderRef.current],
      draft: draftRef.current.map((row) => [...row]),
      scoredX: [...scoredXRef.current],
      refund,
    });
    if (history.current.length > 80) history.current.shift();
  }, []);

  /**
   * Apply a correct dog at (r,c) onto a draft board; returns score gained
   * (base points by solver tier + golden bones). Combo bonus is added by
   * the caller for player placements.
   */
  const applyCorrectDog = useCallback(
    (
      draft: CellState[][],
      r: number,
      c: number,
      bonesDraft: Set<string>,
      basePoints: number,
    ): number => {
      draft[r][c] = 2;
      let gained = basePoints;
      // Twist: golden bones next to a correctly placed dog are collected.
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const a = r + dr;
        const b = c + dc;
        const k = key(a, b);
        if (boneSet.has(k) && !bonesDraft.has(k)) {
          bonesDraft.add(k);
          gained += bonePoints;
        }
      }
      if (props.settings.autoX) {
        const region = puzzle.regions[r][c];
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            if (i === r && j === c) continue;
            const excluded =
              i === r || j === c || puzzle.regions[i][j] === region ||
              (Math.abs(i - r) <= 1 && Math.abs(j - c) <= 1);
            if (excluded && draft[i][j] === 0) {
              draft[i][j] = 1; // kể cả ô xương: hiện X mờ dưới xương
              scoredXRef.current.add(key(i, j)); // X tự động không tính điểm khi gạch lại
            }
          }
        }
      }
      return gained;
    },
    [bonePoints, boneSet, n, props.settings.autoX, puzzle.regions],
  );

  const finishIfWon = useCallback(
    (lockedCount: number, finalScore: number, bonesCount: number, heartsNow: number) => {
      if (lockedCount < n) return false;
      // Điểm v2: thưởng thời gian mức phụ (trần 50), sao trần 2 nếu đã
      // dùng gợi ý/chỉ chỗ/công cụ/cứu hộ trong màn.
      const total =
        finalScore + heartsBonus(heartsNow) + timeBonus(n, elapsed) + (props.winBonusPoints ?? 0);
      setScoreBoth(total);
      setStatusBoth('won');
      buzz('success');
      playSfx('win');
      if (!winReported.current) {
        winReported.current = true;
        props.onWin({
          score: total,
          timeSec: elapsed,
          heartsLeft: heartsNow,
          bonesCollected: bonesCount,
          stars: starsFor(heartsNow, starCappedRef.current, maxHearts),
        });
      }
      return true;
    },
    [n, elapsed, buzz, maxHearts, props, setScoreBoth, setStatusBoth],
  );

  // Demo/screenshot prefill (only used via web query params).
  useEffect(() => {
    const prefill = props.demoWin ? n : props.demoPrefillDogs ?? 0;
    if (!prefill) return;
    const draft = emptyBoard();
    const lock = new Set<string>();
    const bonesDraft = new Set<string>();
    let gained = 0;
    for (let r = 0; r < Math.min(prefill, n); r++) {
      const c = puzzle.solution[r];
      gained += applyCorrectDog(draft, r, c, bonesDraft, DOG_POINTS_BY_TIER[1]);
      lock.add(key(r, c));
    }
    if (!props.demoWin && n > 4) {
      // Manual X marks, a faint X under an uncollected bone, and one red X
      // from a wrong placement — the đợt 1 states, for screenshots/QA.
      const markX = (r: number, c: number) => {
        if (draft[r][c] === 0 && puzzle.solution[r] !== c) draft[r][c] = 1;
      };
      markX(n - 1, 0);
      markX(n - 2, n - 1);
      markX(n - 1, n - 1);
      markX(0, n - 1);
      for (const b of puzzle.bones) {
        if (!bonesDraft.has(key(b.row, b.col)) && draft[b.row][b.col] === 0) {
          draft[b.row][b.col] = 1;
          break;
        }
      }
      outer: for (let r = n - 1; r >= 0 && maxHearts > 1; r--) {
        for (let c = 0; c < n; c++) {
          if (draft[r][c] === 0 && puzzle.solution[r] !== c && !boneSet.has(key(r, c))) {
            draft[r][c] = 3;
            break outer;
          }
        }
      }
      setHeartsBoth(Math.max(1, maxHearts - 1));
      setComboBoth(5);
      // Banner gợi ý mẫu cho screenshot/QA: vùng của chú chó kế tiếp.
      const nextRow = Math.min(prefill, n - 1);
      const nextRegion = puzzle.regions[nextRow][puzzle.solution[nextRow]];
      const highlight = new Set<string>();
      puzzle.regions.forEach((row, r) =>
        row.forEach((g, c) => {
          if (g === nextRegion) highlight.add(key(r, c));
        }),
      );
      setHintInfo({
        reason:
          'Gợi ý: vùng màu được tô sáng chỉ còn một ô khả thi — chú chó của vùng này phải ở đó.',
        highlight,
      });
    }
    setCellsBoth(draft);
    setLockedBoth(lock);
    setBonesBoth(bonesDraft);
    setElapsed(props.demoWin ? 74 : 38);
    if (props.demoWin) {
      const total = gained + heartsBonus(3) + timeBonus(n, 74);
      setScoreBoth(total);
      setStatusBoth('won');
    } else {
      setScoreBoth(gained);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Chữ khen bay lên + âm thanh khen leo thang khi combo chạm mốc. */
  const maybePraise = useCallback(
    (oldCombo: number, newCombo: number, r: number, c: number, points: number): boolean => {
      for (let comboAt = oldCombo + 1; comboAt <= newCombo; comboAt++) {
        const praiseHit = praiseForCombo(comboAt);
        if (praiseHit) {
          setPraise({ id: Date.now(), text: praiseHit.text, points, r, c });
          playPraise(praiseHit.tier);
          return true;
        }
      }
      return false;
    },
    [],
  );

  /**
   * Khen "Sạch vùng!" như chữ "Clear!" trong video gameplay: khi một vùng
   * màu vừa được giải quyết trọn (chó đã đặt và mọi ô còn lại đã gạch X),
   * hiện chữ khen tại ô vừa chạm. Mỗi vùng chỉ khen một lần mỗi màn.
   */
  const clearedRegionsRef = useRef<Set<number>>(
    (() => {
      // Vùng đã sạch sẵn từ bàn khởi đầu (chó cho sẵn + tự X) không khen.
      const done = new Set<number>();
      for (let region = 0; region < n; region++) {
        let clear = true;
        for (let i = 0; i < n && clear; i++) {
          for (let j = 0; j < n; j++) {
            if (puzzle.regions[i][j] === region && initialBoard.cells[i][j] === 0) {
              clear = false;
              break;
            }
          }
        }
        if (clear) done.add(region);
      }
      return done;
    })(),
  );
  const checkRegionClears = useCallback(
    (board: CellState[][], r: number, c: number, showPraise = true) => {
      const region = puzzle.regions[r][c];
      if (clearedRegionsRef.current.has(region)) return;
      let hasDog = false;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (puzzle.regions[i][j] !== region) continue;
          if (board[i][j] === 0) return; // vùng chưa sạch
          if (board[i][j] === 2) hasDog = true;
        }
      }
      clearedRegionsRef.current.add(region);
      if (hasDog && showPraise) {
        setPraise({ id: Date.now(), text: 'Sạch vùng!', points: 0, r, c });
        playPraise(1);
      }
    },
    [n, puzzle.regions],
  );

  /**
   * Tính điểm/combo cho các ô X vừa gạch (mục 8): X đúng +10 điểm và nối
   * combo (chỉ lần đầu gạch ô đó), X lên ô đáp án làm đứt combo, xóa X
   * trung tính. Âm thanh X/xóa X phát tại đây.
   */
  const applyXMarks = useCallback(
    (changed: { r: number; c: number }[], paintTo: 0 | 1) => {
      if (changed.length === 0) return;
      if (paintTo === 0) {
        playSfx('erase');
        return;
      }
      playSfx('x');
      let correctNew = 0;
      let hitSolution = false;
      for (const cell of changed) {
        if (puzzle.solution[cell.r] === cell.c) {
          hitSolution = true;
        } else if (!scoredXRef.current.has(key(cell.r, cell.c))) {
          scoredXRef.current.add(key(cell.r, cell.c));
          correctNew++;
        }
      }
      if (hitSolution) {
        setComboBoth(0);
        return;
      }
      if (correctNew > 0) {
        const oldCombo = comboRef.current;
        const newCombo = oldCombo + correctNew;
        setComboBoth(newCombo);
        // X đúng +10 điểm/ô (thang điểm v3 nhân 10 như điểm chó).
        setScoreBoth(scoreRef.current + correctNew * 10);
        const last = changed[changed.length - 1];
        const praised = maybePraise(oldCombo, newCombo, last.r, last.c, correctNew * 10);
        if (!praised) checkRegionClears(cellsRef.current, last.r, last.c);
      }
    },
    [maybePraise, checkRegionClears, puzzle.solution, setComboBoth, setScoreBoth],
  );

  /** Đặt chó tại (r,c): đúng thì khóa, sai thì ô thành X đỏ vĩnh viễn + mất tim. */
  const placeDog = useCallback(
    (r: number, c: number, opts: { viaTool?: boolean } = {}): boolean => {
      const k = key(r, c);
      if (lockedRef.current.has(k)) {
        showToast('Chú chó này đã đúng vị trí rồi!');
        return false;
      }
      if (cellsRef.current[r][c] === 3) {
        showToast('Ô này đã đặt sai — X đỏ giữ nguyên trong màn.');
        return false;
      }
      if (cellsRef.current[r][c] === 4) {
        showToast('X xanh là ô chắc chắn trống — chuột kiểm tra đã xác nhận.');
        return false;
      }
      // Ô xương: lần đầu chỉ cảnh báo nhẹ, không mất tim (đợt 1 mục 6).
      if (boneSet.has(k) && !boneWarnedRef.current.has(k)) {
        boneWarnedRef.current.add(k);
        buzz('light');
        showToast('Xương vàng không phải chỗ của chó — đặt chó kề bên để nhặt xương.');
        return false;
      }
      if (puzzle.solution[r] === c) {
        // Điểm theo bậc suy luận của nước đi (mục 8), tính trên bàn hiện tại.
        const tier = tierForDogPlacement(puzzle, dogsList(), xList(), r, c);
        const draft = cellsRef.current.map((row) => [...row]);
        const bonesDraft = new Set(bonesRef.current);
        const bonesBefore = bonesDraft.size;
        let gained = applyCorrectDog(draft, r, c, bonesDraft, DOG_POINTS_BY_TIER[tier]);
        const bonesNow = bonesDraft.size - bonesBefore;
        const oldCombo = comboRef.current;
        let praised = false;
        if (opts.viaTool) {
          // Công cụ đặt hộ: không nối combo, không khen.
          setComboBoth(0);
        } else {
          // Xương vàng cộng thêm combo (mục 11): mỗi xương nhặt được nối
          // thêm một mắt xích vào chuỗi hành động đúng.
          const newCombo = oldCombo + 1 + bonesNow;
          setComboBoth(newCombo);
          gained += comboBonus(newCombo);
          praised = maybePraise(oldCombo, newCombo, r, c, gained);
        }
        const newLocked = new Set(lockedRef.current);
        newLocked.add(k);
        const newScore = scoreRef.current + gained;
        setCellsBoth(draft);
        setLockedBoth(newLocked);
        setBonesBoth(bonesDraft);
        setScoreBoth(newScore);
        buzz('success');
        playSfx('dog');
        if (bonesNow > 0) {
          playSfx('bone');
          if (bonesNow >= 2) playPraise(2);
          if (!praised && !opts.viaTool) {
            setPraise({
              id: Date.now(),
              text: 'Xương vàng!',
              points: bonesNow * bonePoints,
              r,
              c,
            });
          }
          showToast(
            `Nhặt ${bonesNow} xương vàng! +${bonesNow * bonePoints} điểm` +
              (props.special ? ' — thưởng cuối bàn tính theo số xương.' : ''),
          );
        }
        if (!praised && bonesNow === 0) {
          // Popup +điểm bay lên tại ô mỗi chú chó đúng, như video gameplay
          // (+576 tại ô vừa đặt mèo). Khen combo/xương đã hiện thì thôi.
          setPraise({ id: Date.now(), text: '', points: gained, r, c });
        }
        // Vùng vừa sạch nhờ đặt chó: ghi nhận, không đè popup điểm/khen.
        checkRegionClears(draft, r, c, false);
        finishIfWon(newLocked.size, newScore, bonesDraft.size, heartsRef.current);
        return true;
      }
      const draft = cellsRef.current.map((row) => [...row]);
      draft[r][c] = 3; // chó sai biến mất, X đỏ ở lại, không xóa được
      setCellsBoth(draft);
      setRedOrderBoth([...redOrderRef.current, k]);
      setComboBoth(0);
      const h = heartsRef.current - 1;
      setHeartsBoth(h);
      buzz('error');
      playSfx('wrong');
      if (h <= 0) {
        setStatusBoth('lost');
        if (!loseReported.current) {
          loseReported.current = true;
          props.onLose?.({
            score: scoreRef.current,
            timeSec: elapsed,
            bonesCollected: bonesRef.current.size,
          });
        }
      } else {
        showToast(
          boneSet.has(k)
            ? `Chưa đúng vị trí — chó đứng kề xương để nhặt. Còn ${h} tim.`
            : `Chưa đúng vị trí. Còn ${h} tim.`,
        );
      }
      return false;
    },
    [
      applyCorrectDog,
      boneSet,
      buzz,
      checkRegionClears,
      dogsList,
      finishIfWon,
      maybePraise,
      puzzle,
      setBonesBoth,
      setCellsBoth,
      setComboBoth,
      setHeartsBoth,
      setLockedBoth,
      setRedOrderBoth,
      setScoreBoth,
      setStatusBoth,
      showToast,
      xList,
      bonePoints,
    ],
  );

  // Thao tác đợt 1 mục 2: chạm 1 lần bật/tắt X (áp dụng ngay khi chạm đầu),
  // chạm đúp trong ~0,35s hoặc chạm giữ lâu đặt chó, vuốt sơn X hàng loạt
  // theo trạng thái ô bắt đầu, khóa trục vuốt + chống vuốt chéo nhầm.
  // Responder phải ỔN ĐỊNH qua các lần render (tạo lại giữa chừng sẽ đứt
  // gesture vuốt), nên mọi dependency đi qua refs.
  const gestureDeps = useRef({
    cellSize,
    n,
    adBusy,
    buzz,
    showToast,
    placeDog,
    pushHistory,
    applyXMarks,
  });
  gestureDeps.current = {
    cellSize,
    n,
    adBusy,
    buzz,
    showToast,
    placeDog,
    pushHistory,
    applyXMarks,
  };
  const panResponder = useRef(
    PanResponder.create({
    onStartShouldSetPanResponder: () =>
      statusRef.current === 'playing' && !gestureDeps.current.adBusy,
    onMoveShouldSetPanResponder: () =>
      statusRef.current === 'playing' && !gestureDeps.current.adBusy,
    onPanResponderGrant: (e) => {
      const { locationX, locationY } = e.nativeEvent;
      const c = Math.floor(locationX / gestureDeps.current.cellSize);
      const r = Math.floor(locationY / gestureDeps.current.cellSize);
      if (r < 0 || r >= gestureDeps.current.n || c < 0 || c >= gestureDeps.current.n) return;
      const k = key(r, c);
      setBoardActive(true);
      setPressedCell(k);
      setLastTouched(k);
      // Banner gợi ý giữ nguyên khi chạm bàn: xóa lúc này làm layout nhảy
      // giữa hai chạm của chạm đúp; banner chỉ thay khi dùng công cụ khác.
      gestureDeps.current.buzz('light'); // phản hồi rung tức thì khi chạm đầu
      const startState = cellsRef.current[r][c];

      // --- Chuột kiểm tra: chạm để chọn/bỏ chọn tối đa 3 ô.
      if (mouseModeRef.current) {
        gestureRef.current = {
          startR: r, startC: c, kind: 'mouse', mode: 'pending', axis: null,
          paintTo: null, lastIndex: 0, doubleTap: false, longPressed: false,
          historyPushed: false,
        };
        if (lockedRef.current.has(k) || startState === 2) {
          gestureDeps.current.showToast('Ô này đã có chó đúng rồi.');
          return;
        }
        if (startState === 3 || startState === 4) {
          gestureDeps.current.showToast('Ô này đã chắc chắn trống rồi.');
          return;
        }
        const sel = new Set(mouseSelRef.current);
        if (sel.has(k)) {
          sel.delete(k);
        } else if (sel.size >= 3) {
          gestureDeps.current.showToast('Chuột kiểm tra tối đa 3 ô mỗi lượt.');
          return;
        } else {
          sel.add(k);
        }
        setMouseSelBoth(sel);
        playSfx('click');
        return;
      }

      const now = Date.now();
      const doubleTap =
        lastTapRef.current?.cell === k && now - lastTapRef.current.time <= 350;
      const drafting = draftModeRef.current;
      const draftState = draftRef.current[r][c];
      const gesture = {
        startR: r,
        startC: c,
        kind: drafting ? ('draft' as const) : ('normal' as const),
        mode: 'pending' as const,
        axis: null,
        paintTo: drafting
          ? draftState === 0
            ? (1 as const)
            : draftState === 1
              ? (0 as const)
              : null
          : startState === 0
            ? (1 as const)
            : startState === 1
              ? (0 as const)
              : null,
        lastIndex: 0,
        doubleTap,
        longPressed: false,
        historyPushed: false,
      };
      gestureRef.current = gesture;
      if (lockedRef.current.has(k)) {
        gestureDeps.current.showToast('Chú chó này đã đúng vị trí rồi!');
        return;
      }
      if (startState === 3) {
        gestureDeps.current.showToast('Ô này đã đặt sai — X đỏ giữ nguyên trong màn.');
        return;
      }
      if (startState === 4) {
        gestureDeps.current.showToast('X xanh là ô chắc chắn trống — chuột kiểm tra đã xác nhận.');
        return;
      }
      if (drafting && startState !== 0) {
        gestureDeps.current.showToast('Chỉ nháp trên ô trống.');
        return;
      }
      if (!doubleTap) {
        // Chạm đầu: bật/tắt X ngay (chạm đúp sẽ ghi đè bằng chó khi thả tay).
        gestureDeps.current.pushHistory();
        gesture.historyPushed = true;
        if (drafting) {
          const draft = draftRef.current.map((row) => [...row]);
          draft[r][c] = draftState === 0 ? 1 : 0;
          setDraftBoth(draft);
          playSfx(draftState === 0 ? 'x' : 'erase');
        } else {
          const draft = cellsRef.current.map((row) => [...row]);
          draft[r][c] = startState === 0 ? 1 : 0;
          setCellsBoth(draft);
          gestureDeps.current.applyXMarks([{ r, c }], startState === 0 ? 1 : 0);
        }
      }
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = setTimeout(() => {
        const g = gestureRef.current;
        if (!g || g.mode !== 'pending' || g.longPressed || g.kind === 'mouse') return;
        g.longPressed = true;
        lastTapRef.current = null;
        if (!g.historyPushed) {
          gestureDeps.current.pushHistory();
          g.historyPushed = true;
        }
        if (g.kind === 'draft') {
          const draft = draftRef.current.map((row) => [...row]);
          draft[g.startR][g.startC] = draft[g.startR][g.startC] === 2 ? 0 : 2;
          setDraftBoth(draft);
          playSfx('click');
        } else {
          gestureDeps.current.placeDog(g.startR, g.startC);
        }
      }, 480);
    },
    onPanResponderMove: (_e, gs) => {
      const g = gestureRef.current;
      if (!g || g.longPressed || g.kind === 'mouse') return;
      const dist = Math.hypot(gs.dx, gs.dy);
      if (g.mode === 'pending') {
        if (dist < Math.max(10, gestureDeps.current.cellSize * 0.32)) return;
        // Chống vuốt chéo nhầm: chưa khóa trục khi hướng còn mơ hồ.
        if (Math.abs(gs.dx) > Math.abs(gs.dy) * 1.35) g.axis = 'h';
        else if (Math.abs(gs.dy) > Math.abs(gs.dx) * 1.35) g.axis = 'v';
        else if (dist > gestureDeps.current.cellSize * 0.85) g.axis = Math.abs(gs.dx) >= Math.abs(gs.dy) ? 'h' : 'v';
        else return;
        g.mode = 'painting';
        g.lastIndex = g.axis === 'h' ? g.startC : g.startR;
        lastTapRef.current = null;
        if (longPressTimer.current) clearTimeout(longPressTimer.current);
      }
      if (g.paintTo === null || !g.axis) return;
      const rawIndex =
        g.axis === 'h'
          ? g.startC + Math.round(gs.dx / gestureDeps.current.cellSize)
          : g.startR + Math.round(gs.dy / gestureDeps.current.cellSize);
      const index = Math.max(0, Math.min(gestureDeps.current.n - 1, rawIndex));
      if (index === g.lastIndex) return;
      const step = index > g.lastIndex ? 1 : -1;
      const changedCells: { r: number; c: number }[] = [];
      if (g.kind === 'draft') {
        const draft = draftRef.current.map((row) => [...row]);
        for (let i = g.lastIndex + step; ; i += step) {
          const r = g.axis === 'h' ? g.startR : i;
          const c = g.axis === 'h' ? i : g.startC;
          setLastTouched(key(r, c));
          setPressedCell(key(r, c));
          if (cellsRef.current[r][c] === 0 && draft[r][c] === 0 && g.paintTo === 1) {
            draft[r][c] = 1;
            changedCells.push({ r, c });
          } else if (draft[r][c] === 1 && g.paintTo === 0) {
            draft[r][c] = 0;
            changedCells.push({ r, c });
          }
          if (i === index) break;
        }
        g.lastIndex = index;
        if (changedCells.length > 0) {
          if (!g.historyPushed) {
            gestureDeps.current.pushHistory();
            g.historyPushed = true;
          }
          setDraftBoth(draft);
          playSfx(g.paintTo === 1 ? 'x' : 'erase');
          gestureDeps.current.buzz('light');
        }
        return;
      }
      const draft = cellsRef.current.map((row) => [...row]);
      for (let i = g.lastIndex + step; ; i += step) {
        const r = g.axis === 'h' ? g.startR : i;
        const c = g.axis === 'h' ? i : g.startC;
        setLastTouched(key(r, c));
        setPressedCell(key(r, c));
        if (draft[r][c] === 0 && g.paintTo === 1) {
          draft[r][c] = 1;
          changedCells.push({ r, c });
        } else if (draft[r][c] === 1 && g.paintTo === 0) {
          draft[r][c] = 0;
          changedCells.push({ r, c });
        }
        if (i === index) break;
      }
      g.lastIndex = index;
      if (changedCells.length > 0) {
        if (!g.historyPushed) {
          gestureDeps.current.pushHistory();
          g.historyPushed = true;
        }
        setCellsBoth(draft);
        gestureDeps.current.applyXMarks(changedCells, g.paintTo);
        gestureDeps.current.buzz('light');
      }
    },
    onPanResponderRelease: () => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      setPressedCell(null);
      setBoardActive(false);
      if (!g || g.longPressed || g.mode === 'painting' || g.kind === 'mouse') {
        lastTapRef.current = null;
        return;
      }
      if (g.doubleTap) {
        lastTapRef.current = null;
        if (!g.historyPushed) gestureDeps.current.pushHistory();
        if (g.kind === 'draft') {
          const draft = draftRef.current.map((row) => [...row]);
          draft[g.startR][g.startC] = draft[g.startR][g.startC] === 2 ? 0 : 2;
          setDraftBoth(draft);
          playSfx('click');
        } else {
          gestureDeps.current.placeDog(g.startR, g.startC);
        }
      } else {
        lastTapRef.current = { cell: key(g.startR, g.startC), time: Date.now() };
      }
    },
    onPanResponderTerminate: () => {
      gestureRef.current = null;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      setPressedCell(null);
      setBoardActive(false);
      lastTapRef.current = null;
    },
    }),
  ).current;

  const TOOL_LABEL: Record<ToolKind, string> = {
    hint: 'gợi ý',
    mouse: 'chuột kiểm tra',
    heal: 'hồi tim',
  };

  /**
   * Hoàn tác miễn phí, không hoàn tim (X đỏ giữ nguyên). Undo ngay sau khi
   * dùng gợi ý/chỉ chỗ/công cụ thì hoàn lượt tương ứng (sửa bẫy cũ mục 7);
   * undo hồi tim thì tim và X đỏ quay lại như trước khi hồi.
   */
  const onUndo = () => {
    const snap = history.current.pop();
    if (!snap || status !== 'playing') return;
    const restored = snap.cells.map((row, r) =>
      row.map((cell, c) => (cellsRef.current[r][c] === 3 ? (3 as CellState) : cell)),
    );
    setCellsBoth(restored);
    setLockedBoth(new Set(snap.locked));
    setScoreBoth(snap.score);
    setBonesBoth(new Set(snap.bones));
    setComboBoth(snap.combo);
    setStarCappedBoth(snap.starCapped);
    setDraftBoth(snap.draft.map((row) => [...row]));
    scoredXRef.current = new Set(snap.scoredX);
    const redsStillThere = new Set<string>();
    restored.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (cell === 3) redsStillThere.add(key(r, c));
      }),
    );
    const mergedRedOrder = [
      ...snap.redOrder.filter((k) => redsStillThere.has(k)),
      ...redOrderRef.current.filter(
        (k) => redsStillThere.has(k) && !snap.redOrder.includes(k),
      ),
    ];
    setRedOrderBoth(mergedRedOrder);
    if (snap.refund === 'heal') {
      setHeartsBoth(snap.hearts);
      if (snap.hearts <= 0) setStatusBoth('lost');
    }
    if (snap.refund) {
      props.onRefundTool(snap.refund);
      showToast(`Đã hoàn tác và hoàn 1 lượt ${TOOL_LABEL[snap.refund]}.`);
    }
    setHintInfo(null);
    setPraise(null);
    setMouseModeBoth(false);
    setMouseSelBoth(new Set());
    buzz('light');
    playSfx('click');
  };

  /** Hết lượt: xem quảng cáo thưởng để +1 lượt vào kho rồi dùng luôn. */
  const earnToolViaAd = async (kind: ToolKind): Promise<boolean> => {
    setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
    const ok = await showRewardedAdStub(kind);
    setAdBusy(null);
    if (ok) {
      props.onEarnTool(kind);
      showToast(`Đã nhận +1 lượt ${TOOL_LABEL[kind]}!`);
    }
    return ok;
  };

  const exitToolModes = () => {
    setDraftModeBoth(false);
    setMouseModeBoth(false);
    setMouseSelBoth(new Set());
  };

  // --- Mục 5: Gợi ý logic (giải thích + thực hiện nước suy luận) ---
  const doHint = (): boolean => {
    const hint = findLogicHint(puzzle, dogsList(), xList());
    if (!hint) {
      showToast('Không còn nước suy luận nào — thử Chỉ chỗ nhé!');
      return false;
    }
    pushHistory('hint');
    props.onConsumeTool('hint');
    setStarCappedBoth(true);
    setComboBoth(0);
    exitToolModes();
    playSfx('hint');
    if (hint.kind === 'fix-x') {
      const draft = cellsRef.current.map((row) => [...row]);
      hint.cells.forEach(({ r, c }) => {
        if (draft[r][c] === 1) draft[r][c] = 0;
      });
      setCellsBoth(draft);
    } else if (hint.kind === 'eliminate') {
      const draft = cellsRef.current.map((row) => [...row]);
      hint.cells.forEach(({ r, c }) => {
        if (draft[r][c] === 0) draft[r][c] = 1;
        scoredXRef.current.add(key(r, c));
      });
      setCellsBoth(draft);
    } else {
      const { r, c } = hint.cells[0];
      setLastTouched(key(r, c));
      placeDog(r, c, { viaTool: true });
    }
    setHintInfo({
      reason: `Gợi ý: ${hint.reason}`,
      highlight: new Set(hint.highlight.map(({ r, c }) => key(r, c))),
    });
    return true;
  };

  const onHint = async () => {
    if (status !== 'playing' || adBusy) return;
    if (props.hints > 0) {
      doHint();
    } else if (await earnToolViaAd('hint')) {
      doHint();
    }
  };

  // --- Mục 5: Chỉ chỗ (đặt hộ 1 chó đúng ở vùng gần hoàn thành nhất) ---
  const doLocate = (): boolean => {
    const target = locateDogCell(puzzle, dogsList(), xList());
    if (!target) {
      showToast('Mọi chú chó đã về nhà rồi!');
      return false;
    }
    pushHistory('hint');
    props.onConsumeTool('hint');
    setStarCappedBoth(true);
    setComboBoth(0);
    exitToolModes();
    playSfx('hint');
    setLastTouched(key(target.r, target.c));
    // Nếu người chơi đã gạch X lên ô đáp án này, gỡ X trước khi đặt chó.
    if (cellsRef.current[target.r][target.c] === 1) {
      const draft = cellsRef.current.map((row) => [...row]);
      draft[target.r][target.c] = 0;
      setCellsBoth(draft);
    }
    placeDog(target.r, target.c, { viaTool: true });
    const region = puzzle.regions[target.r][target.c];
    const highlight = new Set<string>();
    puzzle.regions.forEach((row, r) =>
      row.forEach((g, c) => {
        if (g === region) highlight.add(key(r, c));
      }),
    );
    setHintInfo({
      reason: 'Chỉ chỗ: một chú chó đã được đặt về đúng nhà trong vùng màu được tô sáng.',
      highlight,
    });
    return true;
  };

  const onLocate = async () => {
    if (status !== 'playing' || adBusy) return;
    if (props.hints > 0) {
      doLocate();
    } else if (await earnToolViaAd('hint')) {
      doLocate();
    }
  };

  // --- Mục 7: Nháp (mở màn 11) ---
  const onDraftTool = () => {
    if (status !== 'playing' || adBusy) return;
    if (!props.draftUnlocked) {
      showToast(`Chế độ nháp mở khóa ở màn ${props.draftUnlockLevel}.`);
      return;
    }
    const next = !draftMode;
    setDraftModeBoth(next);
    setMouseModeBoth(false);
    setMouseSelBoth(new Set());
    playSfx('click');
    if (next) {
      showToast('Đang nháp: chạm = X nháp, chạm đúp = chó nháp. Nháp không mất tim.');
    }
  };

  const clearDraft = () => {
    pushHistory();
    setDraftBoth(emptyDraft());
    playSfx('erase');
    showToast('Đã xóa toàn bộ nháp.');
  };

  /**
   * Áp dụng nháp: X nháp thành X thật (tính điểm/combo như gạch tay),
   * chó nháp đặt thật từng con — sai thì mất tim như đặt thường và dừng
   * lại, phần nháp chưa áp dụng vẫn giữ nguyên.
   */
  const applyDraft = () => {
    const draftMarks = draftRef.current;
    const xCells: { r: number; c: number }[] = [];
    const dogCells: { r: number; c: number }[] = [];
    draftMarks.forEach((row, r) =>
      row.forEach((mark, c) => {
        if (mark === 1 && cellsRef.current[r][c] === 0) xCells.push({ r, c });
        if (mark === 2 && !lockedRef.current.has(key(r, c))) dogCells.push({ r, c });
      }),
    );
    if (xCells.length === 0 && dogCells.length === 0) {
      showToast('Chưa có nháp nào để áp dụng.');
      return;
    }
    pushHistory();
    setDraftModeBoth(false);
    const remaining = draftMarks.map((row) => [...row]);
    if (xCells.length > 0) {
      const draft = cellsRef.current.map((row) => [...row]);
      xCells.forEach(({ r, c }) => {
        draft[r][c] = 1;
        remaining[r][c] = 0;
      });
      setCellsBoth(draft);
      applyXMarks(xCells, 1);
    }
    let stopped = false;
    for (const { r, c } of dogCells) {
      if (statusRef.current !== 'playing') {
        stopped = true;
        break;
      }
      const placed = placeDog(r, c);
      remaining[r][c] = 0;
      if (!placed) {
        stopped = true;
        break;
      }
    }
    setDraftBoth(remaining);
    if (!stopped) showToast('Đã áp dụng nháp.');
  };

  // --- Mục 7: Chuột kiểm tra (mở màn 21, tối đa 3 ô) ---
  const enterMouseMode = () => {
    setDraftModeBoth(false);
    setMouseModeBoth(true);
    setMouseSelBoth(new Set());
    playSfx('mouse');
    showToast('Chọn tối đa 3 ô, rồi bấm Kiểm tra.');
  };

  const onMouseTool = async () => {
    if (status !== 'playing' || adBusy) return;
    if (!props.mouseUnlocked) {
      showToast(`Chuột kiểm tra mở khóa ở màn ${props.mouseUnlockLevel}.`);
      return;
    }
    if (mouseMode) {
      setMouseModeBoth(false);
      setMouseSelBoth(new Set());
      return;
    }
    if (props.mouseTools > 0) {
      enterMouseMode();
    } else if (await earnToolViaAd('mouse')) {
      enterMouseMode();
    }
  };

  const confirmMouse = () => {
    const sel = [...mouseSelRef.current].map((k) => {
      const [r, c] = k.split(',').map(Number);
      return { r, c };
    });
    if (sel.length === 0) {
      showToast('Hãy chọn ít nhất 1 ô để chuột kiểm tra.');
      return;
    }
    pushHistory('mouse');
    props.onConsumeTool('mouse');
    setStarCappedBoth(true);
    setComboBoth(0);
    setMouseModeBoth(false);
    setMouseSelBoth(new Set());
    playSfx('mouse');
    const draft = cellsRef.current.map((row) => [...row]);
    const bonesDraft = new Set(bonesRef.current);
    const bonesBefore = bonesDraft.size;
    const newLocked = new Set(lockedRef.current);
    let gained = 0;
    let dogsFound = 0;
    let emptyFound = 0;
    // Ô trống chắc chắn trước, để bậc điểm của chó tìm thấy tính đúng.
    sel.forEach(({ r, c }) => {
      if (puzzle.solution[r] !== c) {
        draft[r][c] = 4;
        scoredXRef.current.add(key(r, c));
        emptyFound++;
      }
    });
    setCellsBoth(draft.map((row) => [...row]));
    sel.forEach(({ r, c }) => {
      if (puzzle.solution[r] !== c) return;
      const tier = tierForDogPlacement(puzzle, dogsList(), xList(), r, c);
      gained += applyCorrectDog(draft, r, c, bonesDraft, DOG_POINTS_BY_TIER[tier]);
      newLocked.add(key(r, c));
      dogsFound++;
      // Cập nhật gương để chó tiếp theo (nếu có) tính bậc trên bàn mới.
      setCellsBoth(draft.map((row) => [...row]));
      setLockedBoth(new Set(newLocked));
    });
    const newScore = scoreRef.current + gained;
    setCellsBoth(draft);
    setLockedBoth(newLocked);
    setBonesBoth(bonesDraft);
    setScoreBoth(newScore);
    if (dogsFound > 0) playSfx('dog');
    if (bonesDraft.size > bonesBefore) playSfx('bone');
    setHintInfo({
      reason: `Chuột kiểm tra: ${dogsFound} ô có chó, ${emptyFound} ô chắc chắn trống (X xanh).`,
      highlight: new Set(sel.map(({ r, c }) => key(r, c))),
    });
    finishIfWon(newLocked.size, newScore, bonesDraft.size, heartsRef.current);
  };

  // --- Mục 7: Hồi tim (mở màn 31) ---
  const doHeal = () => {
    pushHistory('heal');
    props.onConsumeTool('heal');
    setStarCappedBoth(true);
    setComboBoth(0);
    exitToolModes();
    const order = [...redOrderRef.current];
    const lastRed = order.pop();
    if (lastRed) {
      const [r, c] = lastRed.split(',').map(Number);
      const draft = cellsRef.current.map((row) => [...row]);
      if (draft[r][c] === 3) draft[r][c] = 0;
      setCellsBoth(draft);
      setRedOrderBoth(order);
    }
    const heartsNow = Math.min(maxHearts, heartsRef.current + 1);
    setHeartsBoth(heartsNow);
    if (statusRef.current === 'lost') setStatusBoth('playing');
    playSfx('heal');
    buzz('success');
    showToast(`Đã hồi 1 tim và xóa X đỏ gần nhất. Còn ${heartsNow} tim.`);
  };

  const onHeal = async () => {
    if (props.special) {
      showToast('Bàn Xương Vàng chỉ có 1 tim — không hồi tim/cứu hộ, nhưng được bỏ qua.');
      return;
    }
    if ((status !== 'playing' && status !== 'lost') || adBusy) return;
    if (!props.healUnlocked) {
      showToast(`Hồi tim mở khóa ở màn ${props.healUnlockLevel}.`);
      return;
    }
    if (redOrderRef.current.length === 0) {
      showToast('Chưa có lỗi nào trong màn — Hồi tim chỉ dùng khi đã đặt sai.');
      return;
    }
    if (heartsRef.current >= maxHearts) {
      showToast('Tim đã đầy, chưa cần hồi tim.');
      return;
    }
    if (props.healTools > 0) {
      doHeal();
    } else if (await earnToolViaAd('heal')) {
      doHeal();
    }
  };

  const restart = () => {
    const start = startBoard(puzzle, !!props.givenDog, props.settings.autoX);
    setCellsBoth(start.cells);
    setLockedBoth(start.locked);
    setHeartsBoth(maxHearts);
    setScoreBoth(0);
    setBonesBoth(start.bones);
    setElapsed(0);
    setStatusBoth('playing');
    setDoubled(false);
    setLastTouched(null);
    setPressedCell(null);
    setComboBoth(0);
    setStarCappedBoth(false);
    setRedOrderBoth([]);
    setDraftModeBoth(false);
    setDraftBoth(emptyDraft());
    setMouseModeBoth(false);
    setMouseSelBoth(new Set());
    setHintInfo(null);
    setPraise(null);
    setRevivesUsed(0);
    scoredXRef.current = new Set(start.scoredX);
    lastTapRef.current = null;
    boneWarnedRef.current = new Set();
    clearedRegionsRef.current = new Set();
    setFlyingBones([]);
    setBoardNonce((x) => x + 1);
    history.current = [];
    winReported.current = false;
    loseReported.current = false;
    playSfx('click');
  };

  // --- Mục 12: cứu hộ quảng cáo +2 tim, tối đa 2 lần/màn, Premium không
  // còn cứu hộ miễn phí (quà công cụ ngày thay thế). ---
  const revive = async () => {
    if (props.special) return; // 1 tim duy nhất, không cứu hộ quảng cáo
    if (revivesUsed >= AD_CONFIG.reviveMaxPerLevel || adBusy) return;
    setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
    const ok = await showRewardedAdStub('revive');
    setAdBusy(null);
    if (ok) {
      const used = revivesUsed + 1;
      setRevivesUsed(used);
      setStarCappedBoth(true);
      setComboBoth(0);
      setHeartsBoth(AD_CONFIG.reviveHearts);
      setStatusBoth('playing');
      playSfx('heal');
      showToast(
        `Đã nhận thêm ${AD_CONFIG.reviveHearts} tim (cứu hộ ${used}/${AD_CONFIG.reviveMaxPerLevel}).`,
      );
    }
  };

  // --- Mục 8+12: nhân đôi điểm lưu thật vào kỷ lục; Premium miễn phí. ---
  const applyDouble = () => {
    const next = scoreRef.current * 2;
    setScoreBoth(next);
    setDoubled(true);
    props.onScoreDoubled(next);
    playSfx('bone');
    showToast('Điểm đã nhân đôi và lưu vào kỷ lục!');
  };

  const doubleScore = async () => {
    if (doubled || adBusy) return;
    if (props.premium) {
      applyDouble();
      return;
    }
    setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
    const ok = await showRewardedAdStub('double-score');
    setAdBusy(null);
    if (ok) applyDouble();
  };

  const pressNext = async () => {
    if (!props.onNext) return;
    if (props.interstitialDue) {
      setAdBusy('Quảng cáo xen kẽ (bản demo — trần: tối đa 1 lần / 3 màn, từ màn 10)…');
      await new Promise((res) => setTimeout(res, 1400));
      setAdBusy(null);
    }
    props.onNext();
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');
  const stars = starsFor(hearts, starCapped, maxHearts);
  const levelMatch = props.title.match(/^Màn\s+(.+)$/);
  const headerLabel = levelMatch ? 'Màn' : 'Thử thách';
  const headerValue = levelMatch ? levelMatch[1] : 'Hôm nay';
  const placedRegions = new Set(
    [...locked].map((k) => {
      const [r, c] = k.split(',').map(Number);
      return puzzle.regions[r][c];
    }),
  );

  return (
    <View style={styles.root}>
      <Backdrop variant="game" />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        onLayout={(e) => setMeasuredWidth(e.nativeEvent.layout.width - 16)}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!boardActive}
      >
        <Entrance style={styles.fullWidth}>
          <View style={styles.header}>
            <AnimatedPressable
              onPress={props.onExit}
              style={styles.circleBtn}
              innerStyle={styles.circleBtnInner}
              accessibilityLabel="Quay lại"
            >
              <BackIcon />
            </AnimatedPressable>

            <View style={styles.headerStats}>
              <View style={styles.headerStat}>
                <Text style={styles.headerLabel}>{headerLabel}</Text>
                <Text style={styles.headerValue}>{headerValue}</Text>
              </View>
              <View style={styles.headerStat}>
                <Text style={styles.headerLabel}>Điểm</Text>
                <Animated.View
                  style={{
                    transform: [
                      { scale: scorePop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.13] }) },
                    ],
                  }}
                >
                  <Text style={styles.headerValue}>{score}</Text>
                </Animated.View>
              </View>
            </View>

            <AnimatedPressable
              onPress={() => setSettingsOpen(true)}
              style={styles.circleBtn}
              innerStyle={styles.circleBtnInner}
              accessibilityLabel="Cài đặt"
            >
              <GearIcon />
            </AnimatedPressable>
          </View>
          <Text style={styles.subtitle}>{props.subtitle}</Text>
        </Entrance>

        <Entrance delay={60} style={styles.fullWidth}>
          <View style={styles.statusPill}>
            <View style={styles.hearts}>
              {Array.from({ length: maxHearts }, (_, i) => i).map((i) => {
                const v = heartAnims[i];
                return (
                  <Animated.View
                    key={i}
                    style={{
                      transform: [
                        { scale: v.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.82, 1, 1.42] }) },
                        { rotate: v.interpolate({ inputRange: [-1, 0, 1], outputRange: ['14deg', '0deg', '-16deg'] }) },
                        { translateY: v.interpolate({ inputRange: [-1, 0, 1], outputRange: [3, 0, -5] }) },
                      ],
                      opacity: v.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.58, 1, 1] }),
                    }}
                  >
                    <HeartIcon size={27} filled={i < hearts} />
                  </Animated.View>
                );
              })}
            </View>
            <View style={styles.pillDivider} />
            <Animated.View
              style={[
                styles.boneCounter,
                {
                  transform: [
                    { scale: boneCounterPop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
                    { rotate: boneCounterPop.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] }) },
                  ],
                },
              ]}
            >
              <GoldenBone size={25} />
              <Text style={styles.pillText}>
                {bonesGot.size}/{puzzle.bones.length}
              </Text>
            </Animated.View>
            <View style={styles.pillDivider} />
            <Text style={styles.pillText}>
              {mm}:{ss}
            </Text>
            {combo >= 2 && (
              <>
                <View style={styles.pillDivider} />
                <Text style={[styles.pillText, styles.comboText]}>Combo ×{combo}</Text>
              </>
            )}
          </View>
        </Entrance>

        {props.reliefNotice && (
          <View style={styles.hintBanner}>
            <SparkleIcon size={17} />
            <Text style={styles.hintBannerText}>{props.reliefNotice}</Text>
          </View>
        )}

        <Entrance delay={110} style={styles.fullWidth}>
          <View style={styles.rulesCard}>
            <View style={styles.rulesRow}>
              <RuleCard kind="color" text="1 chó mỗi màu" />
              <RuleCard kind="rowcol" text="1 chó mỗi cột và hàng" />
              <RuleCard kind="touch" text="Chó không được chạm nhau" />
            </View>
            <View style={styles.boneRule}>
              <GoldenBone size={21} />
              <Text style={styles.boneRuleText}>
                Chó cạnh xương vàng: +{bonePoints} điểm
                {props.special ? ' • thắng bàn đặc biệt thưởng theo số xương nhặt được' : ''}
              </Text>
            </View>
            {props.special && (
              <>
                <Text style={styles.tutorialText}>
                  Bàn Xương Vàng: chỉ 1 tim, sai là kết thúc — nhưng được bỏ qua bất cứ lúc
                  nào, không mất chuỗi thắng và không chặn màn tiếp theo.
                </Text>
                {props.onSkip && (
                  <GhostButton label="Bỏ qua bàn đặc biệt ›" onPress={props.onSkip} wide />
                )}
              </>
            )}
            <Text style={styles.tutorialText}>
              Chạm: đánh dấu X • Chạm đúp hoặc giữ lâu: đặt chó • Vuốt: gạch X hàng loạt
            </Text>
            {props.isTutorial && (
              <Text style={styles.tutorialText}>
                Mẹo mở đầu: vùng màu chỉ có 1 ô chắc chắn là chỗ của một chú chó.
              </Text>
            )}
          </View>
        </Entrance>

        <Entrance delay={160}>
          <View style={[styles.boardFrame, { width: boardSize + 8 }]}>
            <View style={styles.progressRow}>
              {Array.from({ length: n }, (_, region) => (
                <View key={region} style={styles.progressItem}>
                  <DogSilhouette
                    variant={region}
                    size={Math.min(34, Math.max(24, cellSize * 0.68))}
                    placed={placedRegions.has(region)}
                  />
                  <View
                    style={[
                      styles.progressDot,
                      placedRegions.has(region) && styles.progressDotPlaced,
                    ]}
                  />
                </View>
              ))}
            </View>
            <View
              testID="board"
              style={[styles.board, { width: boardSize, height: boardSize }]}
              {...panResponder.panHandlers}
            >
              {cells.map((rowArr, r) => (
                // pointerEvents="none" bắt buộc: trên native, locationX/Y của
                // sự kiện chạm tính theo view đích sâu nhất (ô con), không phải
                // theo bàn cờ gắn PanResponder — không tắt thì chạm ô nào cũng
                // ra ô (0,0). Tắt chạm ở hàng ô để bàn cờ là view đích duy nhất.
                <View key={r} style={styles.boardRow} pointerEvents="none">
                  {rowArr.map((cell, c) => {
                    const region = puzzle.regions[r][c];
                    const k = key(r, c);
                    return (
                      <BoardCell
                        key={`${boardNonce}-${c}`}
                        size={cellSize}
                        region={region}
                        cell={cell}
                        isBone={boneSet.has(k)}
                        boneCollected={bonesGot.has(k)}
                        selected={lastTouched === k}
                        pressed={pressedCell === k}
                        draft={draftCells[r][c]}
                        hintHighlight={hintInfo?.highlight.has(k) ?? false}
                        mouseSelected={mouseSel.has(k)}
                        celebrate={status === 'won'}
                        entranceDelay={(r + c) * 24}
                      />
                    );
                  })}
                </View>
              ))}

              {praise && (
                <PraisePop
                  key={praise.id}
                  text={praise.text}
                  points={praise.points}
                  left={praise.c * cellSize + cellSize / 2}
                  top={praise.r * cellSize}
                  onDone={() => setPraise(null)}
                />
              )}
              {flyingBones.map((flight) => (
                <FlyingBoneView
                  key={flight.id}
                  flight={flight}
                  points={bonePoints}
                  cellSize={cellSize}
                  boardSize={boardSize}
                  onDone={() => setFlyingBones((prev) => prev.filter((f) => f.id !== flight.id))}
                />
              ))}
            </View>
          </View>
        </Entrance>

        {hintInfo && (
          <View style={styles.hintBanner}>
            <HintIconSmall />
            <Text style={styles.hintBannerText}>{hintInfo.reason}</Text>
          </View>
        )}

        {draftMode && (
          <View style={styles.modeBar}>
            <Text style={styles.modeBarText}>
              Đang nháp — không mất tim, không tính điểm. Chó nháp khi áp dụng tính như đặt thật.
            </Text>
            <View style={styles.modeBarRow}>
              <GhostButton label="Áp dụng nháp" onPress={applyDraft} />
              <GhostButton label="Xóa nháp" onPress={clearDraft} />
              <GhostButton label="Thoát nháp" onPress={() => setDraftModeBoth(false)} />
            </View>
          </View>
        )}

        {mouseMode && (
          <View style={styles.modeBar}>
            <Text style={styles.modeBarText}>
              Chuột kiểm tra: đã chọn {mouseSel.size}/3 ô. Ô có chó sẽ lật chó đúng, ô trống thành
              X xanh chắc chắn.
            </Text>
            <View style={styles.modeBarRow}>
              <GhostButton label={`Kiểm tra (${mouseSel.size}/3)`} onPress={confirmMouse} />
              <GhostButton
                label="Hủy"
                onPress={() => {
                  setMouseModeBoth(false);
                  setMouseSelBoth(new Set());
                }}
              />
            </View>
          </View>
        )}

        {toast && <Toast key={toast} message={toast} />}

        <Entrance delay={210} style={styles.fullWidth}>
          <View style={styles.toolbar}>
            <ToolButton
              label="Gợi ý"
              badge={String(props.hints)}
              onPress={onHint}
              icon={<HintIcon />}
            />
            <ToolButton
              label="Chỉ chỗ"
              badge={String(props.hints)}
              onPress={onLocate}
              icon={<LocateIcon />}
            />
            <ToolButton
              label={props.draftUnlocked ? 'Nháp' : `Nháp\nMàn ${props.draftUnlockLevel}`}
              active={draftMode}
              locked={!props.draftUnlocked}
              onPress={onDraftTool}
              icon={<DraftIcon active={draftMode} />}
            />
            <ToolButton
              label={props.mouseUnlocked ? 'Chuột' : `Chuột\nMàn ${props.mouseUnlockLevel}`}
              badge={props.mouseUnlocked ? String(props.mouseTools) : undefined}
              active={mouseMode}
              locked={!props.mouseUnlocked}
              onPress={onMouseTool}
              icon={<MouseIcon active={mouseMode} />}
            />
          </View>
          <View style={[styles.toolbar, styles.toolbarSecond]}>
            <ToolButton
              label={props.healUnlocked ? 'Hồi tim' : `Hồi tim\nMàn ${props.healUnlockLevel}`}
              badge={props.healUnlocked ? String(props.healTools) : undefined}
              locked={!props.healUnlocked}
              onPress={onHeal}
              icon={<HealIcon />}
            />
            <ToolButton label="Hoàn tác" onPress={onUndo} icon={<UndoIcon />} />
            <ToolButton label="Chơi lại" onPress={restart} icon={<RestartIcon />} />
            <ToolButton
              label={
                !props.autoXUnlocked
                  ? `Tự X\nMàn ${props.autoXUnlockLevel}`
                  : props.settings.autoX
                    ? 'Tự X: Bật'
                    : 'Tự X: Tắt'
              }
              active={props.autoXUnlocked && props.settings.autoX}
              locked={!props.autoXUnlocked}
              onPress={
                props.autoXUnlocked
                  ? props.onToggleAutoX
                  : () =>
                      showToast(
                        `Tự đánh dấu X mở khóa ở màn ${props.autoXUnlockLevel} — vuốt để gạch X nhé!`,
                      )
              }
              icon={<AutoXIcon active={props.autoXUnlocked && props.settings.autoX} />}
            />
          </View>
        </Entrance>
      </ScrollView>

      {settingsOpen && !adBusy && status === 'playing' && (
        <View style={styles.overlay}>
          <ModalCard>
            <Text style={styles.modalTitle}>Cài đặt</Text>
            <View style={styles.settingsList}>
              <View style={styles.settingsRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingsLabel}>Tự đánh dấu X</Text>
                  <Text style={styles.settingsHint}>
                    {props.autoXUnlocked
                      ? 'Tự gạch các ô bị loại trừ quanh chú chó đúng.'
                      : `Tiện ích mở khóa khi tới màn ${props.autoXUnlockLevel}. Trước đó vuốt để gạch X hàng loạt.`}
                  </Text>
                </View>
                <AnimatedPressable
                  onPress={
                    props.autoXUnlocked
                      ? props.onToggleAutoX
                      : () =>
                          showToast(
                            `Tự đánh dấu X mở khóa ở màn ${props.autoXUnlockLevel}.`,
                          )
                  }
                  style={[
                    styles.togglePill,
                    props.autoXUnlocked && props.settings.autoX && styles.togglePillActive,
                  ]}
                  innerStyle={styles.togglePillInner}
                  accessibilityLabel="Bật hoặc tắt tự đánh dấu X"
                >
                  {!props.autoXUnlocked && <LockIcon size={15} />}
                  <Text
                    style={[
                      styles.togglePillText,
                      props.autoXUnlocked &&
                        props.settings.autoX &&
                        styles.togglePillTextActive,
                    ]}
                  >
                    {!props.autoXUnlocked
                      ? `Màn ${props.autoXUnlockLevel}`
                      : props.settings.autoX
                        ? 'Bật'
                        : 'Tắt'}
                  </Text>
                </AnimatedPressable>
              </View>
              {(
                [
                  ['music', 'Nhạc nền', 'Vòng piano nhẹ, tạm dừng khi quảng cáo hiện.'],
                  ['sfx', 'Hiệu ứng', 'Tiếng đánh X, đặt chó, khen combo…'],
                ] as const
              ).map(([settingKey, label, hint]) => (
                <View key={settingKey} style={styles.settingsRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingsLabel}>{label}</Text>
                    <Text style={styles.settingsHint}>{hint}</Text>
                  </View>
                  <AnimatedPressable
                    onPress={() => props.onToggleSetting(settingKey)}
                    style={[
                      styles.togglePill,
                      props.settings[settingKey] && styles.togglePillActive,
                    ]}
                    innerStyle={styles.togglePillInner}
                    accessibilityLabel={`Bật hoặc tắt ${label.toLowerCase()}`}
                  >
                    <Text
                      style={[
                        styles.togglePillText,
                        props.settings[settingKey] && styles.togglePillTextActive,
                      ]}
                    >
                      {props.settings[settingKey] ? 'Bật' : 'Tắt'}
                    </Text>
                  </AnimatedPressable>
                </View>
              ))}
              <Text style={styles.settingsHint}>
                Rung: {props.settings.haptics ? 'Bật' : 'Tắt'} (đổi ở màn hình chính)
              </Text>
            </View>
            <ChunkyButton
              label="Đóng"
              onPress={() => setSettingsOpen(false)}
              style={styles.modalPrimary}
            />
          </ModalCard>
        </View>
      )}

      {adBusy && (
        <View style={styles.overlay}>
          <ModalCard>
            <IdleBob distance={5} rotate={3}>
              <Dog variant={4} size={78} />
            </IdleBob>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.modalText}>{adBusy}</Text>
          </ModalCard>
        </View>
      )}

      {status === 'lost' && !adBusy && (
        <View style={styles.overlay}>
          <ModalCard>
            <IdleBob distance={3} rotate={5}>
              <Dog variant={2} size={92} />
            </IdleBob>
            <Text style={styles.modalTitle}>
              {props.special ? 'Bàn đặc biệt kết thúc' : 'Hết tim rồi!'}
            </Text>
            <Text style={styles.modalText}>
              Còn {n - locked.size} chú chó chưa về nhà.
              {props.special
                ? ' Bàn Xương Vàng chỉ có 1 tim — thua không mất chuỗi thắng, không chặn màn tiếp theo. Chơi lại hoặc bỏ qua đều được.'
                : revivesUsed < AD_CONFIG.reviveMaxPerLevel
                  ? ` Xem quảng cáo để nhận thêm ${AD_CONFIG.reviveHearts} tim và chơi tiếp bàn này? (Cứu hộ tối đa ${AD_CONFIG.reviveMaxPerLevel} lần/màn, đã dùng ${revivesUsed}.)`
                  : ' Đã dùng hết lượt cứu hộ quảng cáo của màn này.'}
            </Text>
            {!props.special && revivesUsed < AD_CONFIG.reviveMaxPerLevel && (
              <ChunkyButton
                label={`Xem quảng cáo, +${AD_CONFIG.reviveHearts} tim`}
                onPress={revive}
                style={styles.modalPrimary}
              />
            )}
            {!props.special && props.healUnlocked && props.healTools > 0 && redOrder.length > 0 && (
              <GhostButton
                label={`Hồi tim (còn ${props.healTools} lượt)`}
                onPress={onHeal}
                wide
              />
            )}
            <GhostButton label="Chơi lại từ đầu" onPress={restart} wide />
            {props.onRestartWithRelief && (
              <GhostButton
                label="Chơi lại với hỗ trợ giảm độ khó"
                onPress={props.onRestartWithRelief}
                wide
              />
            )}
            {props.special && props.onSkip && (
              <ChunkyButton
                label="Bỏ qua, mở màn tiếp theo ›"
                onPress={props.onSkip}
                style={styles.modalPrimary}
              />
            )}
            <GhostButton label="Về màn hình chính" onPress={props.onExit} wide />
          </ModalCard>
        </View>
      )}

      {status === 'won' && !adBusy && (
        <View style={styles.overlay}>
          <Confetti />
          <ModalCard>
            <View style={styles.winDogs}>
              <IdleBob delay={180} distance={8} rotate={4}>
                <Dog variant={6} size={68} />
              </IdleBob>
              <IdleBob distance={13} rotate={2}>
                <Dog variant={0} size={104} />
              </IdleBob>
              <IdleBob delay={360} distance={8} rotate={4}>
                <Dog variant={3} size={68} />
              </IdleBob>
            </View>
            <Text style={styles.modalTitle}>Tất cả chó đã về nhà!</Text>
            {props.dailyStreak ? (
              <View style={styles.dailyStreakBox}>
                <Text style={styles.dailyStreakNumber}>{props.dailyStreak.current}</Text>
                <Text style={styles.dailyStreakLabel}>
                  Chuỗi ngày hiện tại • Kỷ lục {props.dailyStreak.best}
                </Text>
                <View style={styles.dailyStreakDots}>
                  {Array.from({ length: 7 }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dailyStreakDot,
                        i < Math.min(props.dailyStreak!.current, 7) &&
                          styles.dailyStreakDotOn,
                      ]}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            <View style={styles.starsRow}>
              {[0, 1, 2].map((i) => (
                <AnimatedStar key={i} filled={i < stars} delay={260 + i * 260} size={i === 1 ? 54 : 44} />
              ))}
            </View>
            <Text style={styles.modalText}>
              Điểm: {score} • Thời gian: {mm}:{ss} • Tim còn: {hearts}
              {'\n'}Xương vàng: {bonesGot.size}/{puzzle.bones.length}
              {props.winBonusPoints ? `\nThưởng thắng bàn đặc biệt: +${props.winBonusPoints} điểm` : ''}
              {props.winRewardText ? `\nPhần thưởng: ${props.winRewardText}` : ''}
              {starCapped ? '\nĐã dùng công cụ/cứu hộ: màn này tối đa 2 sao.' : ''}
              {doubled ? '\nĐiểm đã nhân đôi và lưu vào kỷ lục.' : ''}
            </Text>
            {!doubled && (
              <GhostButton
                label={
                  props.premium
                    ? 'Nhân đôi điểm (Premium miễn phí)'
                    : 'Xem quảng cáo, nhân đôi điểm'
                }
                onPress={doubleScore}
                wide
              />
            )}
            {props.onNext && (
              <ChunkyButton label="Màn tiếp theo ›" onPress={pressNext} style={styles.modalPrimary} />
            )}
            <GhostButton label="Về màn hình chính" onPress={props.onExit} wide />
          </ModalCard>
        </View>
      )}
    </View>
  );
}

function BackIcon() {
  return (
    <Svg width={26} height={26} viewBox="0 0 100 100">
      <Path
        d="M68 18 L34 50 L68 82"
        fill="none"
        stroke={COLORS.ink}
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function GearIcon() {
  return (
    <Svg width={27} height={27} viewBox="0 0 100 100">
      <Path
        d="M43 12 H57 L61 25 C65 27 69 30 72 34 L85 31 L92 43 L82 52 C83 57 83 62 82 67 L92 76 L85 88 L72 85 C69 89 65 92 61 94 L57 107 H43 L39 94 C35 92 31 89 28 85 L15 88 L8 76 L18 67 C17 62 17 57 18 52 L8 43 L15 31 L28 34 C31 30 35 27 39 25 Z"
        fill={COLORS.muted}
        transform="translate(0 -7)"
      />
      <Circle cx="50" cy="50" r="14" fill="#FFFFFF" />
    </Svg>
  );
}

function HintIcon() {
  return (
    <Svg width={34} height={34} viewBox="0 0 100 100">
      <Path
        d="M50 8 C68 8 82 22 82 40 C82 52 75 60 68 67 C64 71 62 75 62 80 H38 C38 75 36 71 32 67 C25 60 18 52 18 40 C18 22 32 8 50 8 Z"
        fill="#EBC27A"
      />
      <Path d="M38 84 H62 M41 92 H59" stroke="#9A7B6E" strokeWidth="6" strokeLinecap="round" />
      <Path d="M39 31 C42 24 47 20 54 19" fill="none" stroke="#FFF7E8" strokeWidth="6" strokeLinecap="round" />
    </Svg>
  );
}

function UndoIcon() {
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Path
        d="M38 24 L20 42 L38 60"
        fill="none"
        stroke={COLORS.ink}
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M24 42 H58 C74 42 84 52 84 66 C84 80 74 88 60 88 H38"
        fill="none"
        stroke={COLORS.ink}
        strokeWidth="9"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function RestartIcon() {
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Path
        d="M76 28 A30 30 0 1 0 82 58"
        fill="none"
        stroke={COLORS.ink}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <Path d="M58 12 L78 27 L55 34 Z" fill={COLORS.ink} />
    </Svg>
  );
}

function AutoXIcon({ active }: { active: boolean }) {
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Circle cx="50" cy="50" r="38" fill={active ? '#DDEADF' : '#F4EDE4'} />
      <Path
        d="M34 34 L66 66 M66 34 L34 66"
        stroke={active ? COLORS.greenDark : COLORS.muted}
        strokeWidth="10"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function HintIconSmall() {
  return (
    <Svg width={20} height={20} viewBox="0 0 100 100">
      <Path
        d="M50 8 C68 8 82 22 82 40 C82 52 75 60 68 67 C64 71 62 75 62 80 H38 C38 75 36 71 32 67 C25 60 18 52 18 40 C18 22 32 8 50 8 Z"
        fill="#EBC27A"
      />
      <Path d="M38 84 H62 M41 92 H59" stroke="#9A7B6E" strokeWidth="7" strokeLinecap="round" />
    </Svg>
  );
}

function LocateIcon() {
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Circle cx="50" cy="42" r="26" fill="none" stroke={COLORS.accent} strokeWidth="8" />
      <Circle cx="50" cy="42" r="9" fill={COLORS.accent} />
      <Path
        d="M50 6 V20 M50 64 V78 M14 42 H28 M72 42 H86"
        stroke={COLORS.accent}
        strokeWidth="8"
        strokeLinecap="round"
      />
      <Path d="M34 88 C40 80 60 80 66 88" fill="none" stroke={COLORS.muted} strokeWidth="7" strokeLinecap="round" />
    </Svg>
  );
}

function DraftIcon({ active }: { active: boolean }) {
  const stroke = active ? COLORS.greenDark : COLORS.muted;
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Path
        d="M22 78 L28 56 L66 18 C72 12 82 12 88 18 C94 24 94 34 88 40 L50 78 Z"
        fill={active ? '#DDEADF' : '#F4EDE4'}
        stroke={stroke}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <Path d="M58 26 L80 48" stroke={stroke} strokeWidth="6" strokeLinecap="round" />
      <Path d="M18 90 H58" stroke={stroke} strokeWidth="7" strokeLinecap="round" strokeDasharray="2 10" />
    </Svg>
  );
}

function MouseIcon({ active }: { active: boolean }) {
  const body = active ? '#B9D2BE' : '#D8C6B4';
  return (
    <Svg width={34} height={34} viewBox="0 0 100 100">
      <Circle cx="30" cy="30" r="15" fill={body} />
      <Circle cx="70" cy="30" r="15" fill={body} />
      <Circle cx="30" cy="30" r="7" fill="#F0A6BA" />
      <Circle cx="70" cy="30" r="7" fill="#F0A6BA" />
      <Path
        d="M50 24 C70 24 84 42 84 62 C84 80 68 90 50 90 C32 90 16 80 16 62 C16 42 30 24 50 24 Z"
        fill={body}
      />
      <Circle cx="38" cy="56" r="5" fill={COLORS.ink} />
      <Circle cx="62" cy="56" r="5" fill={COLORS.ink} />
      <Path d="M44 72 C47 69 53 69 56 72 C53 76 47 76 44 72 Z" fill="#D66A6A" />
      <Path
        d="M14 68 H30 M86 68 H70 M18 80 L32 74 M82 80 L68 74"
        stroke={COLORS.muted}
        strokeWidth="4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

function HealIcon() {
  return (
    <Svg width={32} height={32} viewBox="0 0 100 100">
      <Path
        d="M50 88 C22 66 12 50 12 34 C12 20 22 12 34 12 C42 12 48 16 50 22 C52 16 58 12 66 12 C78 12 88 20 88 34 C88 50 78 66 50 88 Z"
        fill="#F0A6BA"
      />
      <Path
        d="M50 34 V62 M36 48 H64"
        stroke="#FFFFFF"
        strokeWidth="11"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Chữ khen combo bay lên từ ô vừa chơi đúng (mục 8). */
function PraisePop({
  text,
  points,
  left,
  top,
  onDone,
}: {
  text: string;
  points: number;
  left: number;
  top: number;
  onDone: () => void;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 1150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onDone();
    });
    // One-shot animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.praisePop,
        {
          left: left - 70,
          top,
          opacity: v.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, -52] }) },
            { scale: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.7, 1.12, 1] }) },
          ],
        },
      ]}
    >
      {text ? <Text style={styles.praiseText}>{text}</Text> : null}
      {points > 0 ? <Text style={styles.praisePoints}>+{points}</Text> : null}
    </Animated.View>
  );
}

function ToolButton({
  label,
  icon,
  badge,
  active = false,
  locked = false,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  badge?: string;
  active?: boolean;
  locked?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.toolWrap}>
      <AnimatedPressable
        onPress={onPress}
        style={[styles.toolBtn, active && styles.toolBtnActive]}
        innerStyle={styles.toolBtnInner}
        accessibilityLabel={label}
      >
        {icon}
        {badge !== undefined && (
          <View style={styles.toolBadge}>
            <Text style={styles.toolBadgeText}>{badge}</Text>
          </View>
        )}
        {locked && (
          <View style={styles.toolLockBadge}>
            <LockIcon size={14} />
          </View>
        )}
      </AnimatedPressable>
      <Text style={styles.toolLabel}>{label}</Text>
    </View>
  );
}

function RuleCard({ kind, text }: { kind: 'color' | 'rowcol' | 'touch'; text: string }) {
  // Sơ đồ 3×3: 'rx' = ô cùng vùng màu bị gạch X, 'x' = ô bị loại bởi luật,
  // 'dog' = chó, '' = ô trống chưa xét.
  // - color: một vùng màu (teal) chứa đúng 1 chó, các ô còn lại của vùng gạch X.
  // - rowcol: chó ở giữa, toàn bộ hàng và cột của chó bị gạch X (mỗi hàng/cột
  //   chỉ 1 chó), bốn góc ngoài hàng/cột để trống.
  // - touch: cả 8 ô quanh chó bị gạch X.
  const patterns: Record<typeof kind, string[]> = {
    color: ['rx', 'rx', 'rx', 'rx', 'dog', '', 'rx', '', ''],
    rowcol: ['', 'x', '', 'x', 'dog', 'x', '', 'x', ''],
    touch: ['x', 'x', 'x', 'x', 'dog', 'x', 'x', 'x', 'x'],
  };
  return (
    <View style={styles.ruleCard}>
      <View style={styles.ruleDiagram}>
        {patterns[kind].map((cell, i) => (
          <View
            key={i}
            style={[
              styles.ruleCell,
              cell === 'x' && styles.ruleCellX,
              cell === 'rx' && styles.ruleCellRegionX,
              cell === 'dog' && styles.ruleCellDog,
            ]}
          >
            {(cell === 'x' || cell === 'rx') && <Text style={styles.ruleX}>×</Text>}
            {cell === 'dog' && <DogSilhouette variant={5} size={13} />}
          </View>
        ))}
      </View>
      <Text style={styles.ruleCardText}>{text}</Text>
    </View>
  );
}

function GhostButton({
  label,
  onPress,
  wide = false,
}: {
  label: string;
  onPress: () => void;
  wide?: boolean;
}) {
  return (
    <AnimatedPressable
      onPress={onPress}
      accessibilityLabel={label}
      style={[styles.ghostBtn, wide && styles.ghostBtnWide]}
      innerStyle={styles.ghostInner}
    >
      <Text style={styles.ghostBtnText}>{label}</Text>
    </AnimatedPressable>
  );
}

function Toast({ message }: { message: string }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, speed: 22, bounciness: 9, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View
      style={[
        styles.toast,
        {
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
          ],
        },
      ]}
    >
      <SparkleIcon size={17} />
      <Text style={styles.toastText}>{message}</Text>
    </Animated.View>
  );
}

interface BoardCellProps {
  size: number;
  region: number;
  cell: CellState;
  isBone: boolean;
  boneCollected: boolean;
  selected: boolean;
  pressed: boolean;
  draft: DraftCell;
  hintHighlight: boolean;
  mouseSelected: boolean;
  celebrate: boolean;
  entranceDelay: number;
}

// Memo: đồng hồ tick mỗi giây không render lại cả bàn (đợt 1 mục 13).
const BoardCell = React.memo(function BoardCell(props: BoardCellProps) {
  const palette = REGION_PALETTES[props.region % REGION_PALETTES.length];
  const entrance = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const wrong = props.cell === 3;

  useEffect(() => {
    Animated.spring(entrance, {
      toValue: 1,
      delay: props.entranceDelay,
      speed: 24,
      bounciness: 7,
      useNativeDriver: true,
    }).start();
    // Entrance runs once for this mounted tile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!wrong) return;
    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 70, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0.7, duration: 65, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -0.45, duration: 60, useNativeDriver: true }),
      Animated.spring(shake, { toValue: 0, speed: 28, bounciness: 8, useNativeDriver: true }),
    ]).start();
  }, [wrong, shake]);

  useEffect(() => {
    Animated.spring(press, {
      toValue: props.pressed ? 1 : 0,
      speed: 46,
      bounciness: props.pressed ? 2 : 10,
      useNativeDriver: true,
    }).start();
  }, [props.pressed, press]);

  const radius = Math.max(6, props.size * 0.16);
  const highlighted = props.selected || props.pressed;

  return (
    <View
      style={{ width: props.size, height: props.size, padding: Math.max(1.5, props.size * 0.03) }}
    >
      <Animated.View
        style={[
          styles.tile,
          {
            borderRadius: radius,
            backgroundColor: palette.base,
            opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
            transform: [
              { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
              { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) },
              { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [0, 2] }) },
              { translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] }) },
              { rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: ['-2.5deg', '2.5deg'] }) },
            ],
          },
        ]}
      >
        {props.hintHighlight && (
          <View style={[styles.tileHint, { borderRadius: radius }]} />
        )}
        {highlighted && <View style={[styles.tileSelection, { borderRadius: radius }]} />}
        {wrong && <View style={[styles.tileWrong, { borderRadius: radius }]} />}
        {props.mouseSelected && (
          <View style={[styles.tileMouse, { borderRadius: radius }]} />
        )}

        {props.cell === 1 && (
          <XMark size={props.size * 0.5} faint={props.isBone} />
        )}
        {wrong && <XMark size={props.size * 0.58} red />}
        {props.cell === 4 && <XMark size={props.size * 0.55} certain />}
        {props.cell === 0 && props.draft === 1 && (
          <>
            <View style={[styles.tileDraft, { borderRadius: radius }]} />
            <XMark size={props.size * 0.44} draft />
          </>
        )}
        {props.cell === 0 && props.draft === 2 && (
          <>
            <View style={[styles.tileDraft, { borderRadius: radius }]} />
            <View style={styles.draftDog}>
              <DogSilhouette variant={props.region} size={props.size * 0.72} />
            </View>
          </>
        )}
        {props.isBone && props.cell !== 2 && (
          <BoneMarker size={props.size * 0.66} collected={props.boneCollected} />
        )}
        {props.cell === 2 && (
          <DogPop celebrate={props.celebrate} wrong={false}>
            <Dog variant={props.region} size={props.size * 0.84} />
          </DogPop>
        )}
      </Animated.View>
    </View>
  );
});

function XMark({
  size,
  faint = false,
  red = false,
  certain = false,
  draft = false,
}: {
  size: number;
  faint?: boolean;
  red?: boolean;
  certain?: boolean;
  draft?: boolean;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, speed: 34, bounciness: 9, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        opacity: v.interpolate({
          inputRange: [0, 1],
          outputRange: [0, faint ? 0.45 : draft ? 0.75 : 1],
        }),
        transform: [
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-18deg', '0deg'] }) },
        ],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M25 25 L75 75 M75 25 L25 75"
          stroke={
            red ? COLORS.red : certain ? '#2F7D6B' : draft ? '#64748F' : '#FFFFFF'
          }
          strokeWidth={red ? 17 : 14}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
}

function BoneMarker({ size, collected }: { size: number; collected: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (collected) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 720, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 720, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [collected, v]);

  return (
    <View style={styles.boneWrap}>
      {!collected && (
        <>
          <Animated.View
            style={[
              styles.boneSparkle,
              styles.boneSparkleA,
              {
                opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1.25] }) }],
              },
            ]}
          >
            <SparkleIcon size={Math.max(13, size * 0.28)} />
          </Animated.View>
          <Animated.View
            style={[
              styles.boneSparkle,
              styles.boneSparkleB,
              {
                opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
                transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.2, 0.65] }) }],
              },
            ]}
          >
            <SparkleIcon size={Math.max(10, size * 0.21)} color="#FFF3A6" />
          </Animated.View>
        </>
      )}
      <Animated.View
        style={{
          transform: [
            { scale: collected ? 0.82 : v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.08] }) },
            { rotate: collected ? '0deg' : v.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] }) },
            { translateY: collected ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [1, -3] }) },
          ],
        }}
      >
        <GoldenBone size={size} collected={collected} />
      </Animated.View>
    </View>
  );
}

function DogPop({
  children,
  celebrate,
  wrong,
}: {
  children: React.ReactNode;
  celebrate: boolean;
  wrong: boolean;
}) {
  const pop = useRef(new Animated.Value(0)).current;
  const wiggle = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, speed: 24, bounciness: 13, useNativeDriver: true }),
      Animated.timing(burst, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(wiggle, { toValue: 1, duration: 110, useNativeDriver: true }),
        Animated.timing(wiggle, { toValue: -1, duration: 150, useNativeDriver: true }),
        Animated.spring(wiggle, { toValue: 0, speed: 18, bounciness: 10, useNativeDriver: true }),
      ]),
    ]).start();
  }, [burst, pop, wiggle]);

  useEffect(() => {
    if (!celebrate) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(wiggle, { toValue: 1, duration: 260, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(wiggle, { toValue: -1, duration: 320, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [celebrate, wiggle]);

  return (
    <View style={styles.dogPopWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.dogBurstRing,
          {
            opacity: burst.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.75, 0] }),
            transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.35] }) }],
          },
        ]}
      />
      <Animated.View
        style={{
          transform: [
            { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) },
            {
              translateY: celebrate
                ? wiggle.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, -3, -7] })
                : wiggle.interpolate({ inputRange: [-1, 0, 1], outputRange: [1, 0, -2] }),
            },
            { rotate: wiggle.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] }) },
          ],
          opacity: wrong ? 0.96 : 1,
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

function FlyingBoneView({
  flight,
  points = 50,
  cellSize,
  boardSize,
  onDone,
}: {
  flight: FlyingBone;
  points?: number;
  cellSize: number;
  boardSize: number;
  onDone: () => void;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const fromX = flight.col * cellSize + cellSize / 2;
  const fromY = flight.row * cellSize + cellSize / 2;
  const toX = boardSize * 0.82;
  const toY = -205;

  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 880,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onDone();
    });
    // Flight is one-shot for this collected bone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View pointerEvents="none" style={[styles.flyingLayer, { left: fromX, top: fromY }]}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const angle = (i / 6) * Math.PI * 2;
        return (
          <Animated.View
            key={i}
            style={[
              styles.burstSparkle,
              {
                opacity: v.interpolate({ inputRange: [0, 0.18, 0.48, 1], outputRange: [0, 1, 0.9, 0] }),
                transform: [
                  {
                    translateX: v.interpolate({
                      inputRange: [0, 0.48],
                      outputRange: [0, Math.cos(angle) * cellSize * 0.52],
                      extrapolate: 'clamp',
                    }),
                  },
                  {
                    translateY: v.interpolate({
                      inputRange: [0, 0.48],
                      outputRange: [0, Math.sin(angle) * cellSize * 0.52],
                      extrapolate: 'clamp',
                    }),
                  },
                  { scale: v.interpolate({ inputRange: [0, 0.3, 0.48], outputRange: [0.4, 1.25, 0.7], extrapolate: 'clamp' }) },
                ],
              },
            ]}
          >
            <SparkleIcon size={16} />
          </Animated.View>
        );
      })}
      <Animated.View
        style={{
          opacity: v.interpolate({ inputRange: [0, 0.82, 1], outputRange: [1, 1, 0] }),
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, toX - fromX] }) },
            {
              translateY: v.interpolate({
                inputRange: [0, 0.45, 1],
                outputRange: [0, -cellSize * 0.9, toY - fromY],
              }),
            },
            { scale: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 1.28, 0.55] }) },
            { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '340deg'] }) },
          ],
        }}
      >
        <View style={styles.flyingBoneInner}>
          <GoldenBone size={Math.max(34, cellSize * 0.72)} />
          <Text style={styles.flyingScore}>+{points}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

function ModalCard({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, speed: 20, bounciness: 9, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View
      style={[
        styles.modal,
        {
          opacity: v,
          transform: [
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }) },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [34, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function AnimatedStar({ filled, delay, size }: { filled: boolean; delay: number; size: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, speed: 18, bounciness: 15, useNativeDriver: true }).start();
  }, [delay, v]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-80deg', '0deg'] }) },
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
        ],
      }}
    >
      <StarIcon size={size} filled={filled} />
    </Animated.View>
  );
}

const CONFETTI_COLORS = ['#C47A55', '#E0B34A', '#5FA8A0', '#F0A6BA', '#7FB6D9', '#8FBC7A', '#8B7BB8'];

function Confetti() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: 46 }, (_, i) => (
        <ConfettiPiece key={i} index={i} />
      ))}
    </View>
  );
}

function ConfettiPiece({ index }: { index: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const left = ((index * 37) % 100) + (index % 3);
  const delay = (index % 12) * 170;
  const duration = 3300 + (index % 7) * 320;
  const drift = ((index * 53) % 90) - 45;
  const size = 8 + (index % 4) * 2.4;
  const round = index % 3 === 0;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [delay, duration, v]);

  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -24,
        left: `${left}%`,
        width: round ? size : size * 0.55,
        height: size * 1.45,
        borderRadius: round ? 999 : 2,
        backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        opacity: v.interpolate({ inputRange: [0, 0.08, 0.86, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 820] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, drift, -drift / 2] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${index % 2 ? 620 : -540}deg`] }) },
        ],
      }}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: {
    paddingHorizontal: 8,
    paddingTop: 18,
    paddingBottom: 44,
    alignItems: 'center',
    width: '100%',
    maxWidth: 584,
    alignSelf: 'center',
  },
  fullWidth: { width: '100%', maxWidth: 560 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    minHeight: 64,
  },
  circleBtn: {
    width: 54,
    height: 54,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  circleBtnInner: { alignItems: 'center', justifyContent: 'center' },
  headerStats: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 54,
    paddingHorizontal: 10,
  },
  headerStat: { alignItems: 'center', minWidth: 76 },
  headerLabel: { fontSize: 19, fontWeight: '600', color: COLORS.muted, lineHeight: 24 },
  headerValue: { fontSize: 27, fontWeight: '800', color: COLORS.ink, lineHeight: 32 },
  subtitle: {
    marginTop: 2,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
  },
  statusPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  hearts: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  pillDivider: { width: 1, height: 24, backgroundColor: COLORS.border },
  boneCounter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pillText: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  comboText: { color: COLORS.accentDark },
  rulesCard: {
    marginTop: 14,
    width: '100%',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 24,
    padding: 9,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  rulesRow: { flexDirection: 'row', gap: 8 },
  ruleCard: {
    flex: 1,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FBF4EC',
    borderRadius: 16,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  ruleDiagram: {
    width: 39,
    height: 39,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
  },
  ruleCell: {
    width: 11.5,
    height: 11.5,
    borderRadius: 3,
    backgroundColor: '#E7D8C8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ruleCellX: { backgroundColor: '#B98A6B' },
  // Màu vùng teal như trên bàn cờ, để thẻ "1 chó mỗi màu" đọc ra vùng màu.
  ruleCellRegionX: { backgroundColor: '#5FA8A0' },
  ruleCellDog: { backgroundColor: '#FFFFFF' },
  ruleX: { color: '#FFFFFF', fontSize: 10, lineHeight: 11, fontWeight: '800', marginTop: -1 },
  ruleCardText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    color: COLORS.ink,
  },
  boneRule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 8,
  },
  boneRuleText: { fontSize: 13, fontWeight: '700', color: COLORS.accentDark },
  tutorialText: {
    paddingTop: 6,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
  },
  boardFrame: {
    marginTop: 14,
    borderRadius: 26,
    padding: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.05,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  progressRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    paddingBottom: 5,
  },
  progressItem: { alignItems: 'center', gap: 1 },
  progressDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#E7D8C8',
  },
  progressDotPlaced: { backgroundColor: COLORS.accent },
  board: { position: 'relative' },
  boardRow: { flexDirection: 'row' },
  tile: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSelection: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 2,
    bottom: 2,
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.95)',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  tileHint: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderWidth: 3,
    borderColor: '#E0B34A',
    backgroundColor: 'rgba(224,179,74,0.22)',
  },
  tileMouse: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderWidth: 3,
    borderColor: '#2F7D6B',
    backgroundColor: 'rgba(47,125,107,0.18)',
  },
  tileDraft: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 2,
    bottom: 2,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(100,116,143,0.85)',
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  draftDog: { position: 'absolute', opacity: 0.55, alignItems: 'center', justifyContent: 'center' },
  tileWrong: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2.5,
    borderColor: COLORS.red,
    backgroundColor: 'rgba(214,106,106,0.18)',
  },
  boneWrap: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  boneSparkle: { position: 'absolute', zIndex: 2 },
  boneSparkleA: { top: -7, left: -9 },
  boneSparkleB: { right: -8, bottom: -5 },
  dogPopWrap: { alignItems: 'center', justifyContent: 'center' },
  dogBurstRing: {
    position: 'absolute',
    width: '82%',
    height: '82%',
    borderRadius: 999,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  wrongRing: {
    borderWidth: 2.5,
    borderColor: COLORS.red,
    backgroundColor: 'rgba(255,255,255,0.20)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flyingLayer: { position: 'absolute', zIndex: 30, width: 1, height: 1 },
  burstSparkle: { position: 'absolute', left: -8, top: -8 },
  flyingBoneInner: { alignItems: 'center', marginLeft: -24, marginTop: -24 },
  flyingScore: {
    marginTop: -8,
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.goldDark,
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 13,
    borderRadius: 18,
    backgroundColor: '#FFF7E8',
    borderWidth: 1,
    borderColor: '#EFE0C8',
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    maxWidth: 520,
  },
  hintBannerText: { flex: 1, color: COLORS.ink, fontSize: 13.5, fontWeight: '700', lineHeight: 18 },
  modeBar: {
    marginTop: 13,
    borderRadius: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    width: '100%',
    maxWidth: 520,
    gap: 9,
  },
  modeBarText: { color: COLORS.muted, fontSize: 13, fontWeight: '700', lineHeight: 18, textAlign: 'center' },
  modeBarRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  praisePop: {
    position: 'absolute',
    zIndex: 40,
    width: 140,
    alignItems: 'center',
  },
  praiseText: {
    fontSize: 21,
    fontWeight: '900',
    color: COLORS.accentDark,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  praisePoints: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.goldDark,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 13,
    borderRadius: 999,
    backgroundColor: '#6F4B3E',
    paddingHorizontal: 16,
    paddingVertical: 9,
    maxWidth: 520,
  },
  toastText: { color: '#FFF', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 8,
    marginTop: 18,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  toolbarSecond: { marginTop: 12 },
  toolWrap: { alignItems: 'center', gap: 6, minWidth: 68 },
  toolBtn: {
    width: 60,
    height: 60,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.05,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  toolBtnActive: { backgroundColor: '#EEF4EE', borderColor: '#C8DCCB' },
  toolBtnInner: { alignItems: 'center', justifyContent: 'center' },
  toolBadge: {
    position: 'absolute',
    top: -5,
    right: -4,
    minWidth: 25,
    height: 25,
    borderRadius: 999,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.red,
    borderWidth: 2,
    borderColor: COLORS.bg,
  },
  toolBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', lineHeight: 16 },
  toolLockBadge: {
    position: 'absolute',
    top: -5,
    right: -4,
    width: 25,
    height: 25,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4EDE4',
    borderWidth: 2,
    borderColor: COLORS.bg,
  },
  toolLabel: { fontSize: 12.5, lineHeight: 15, fontWeight: '700', color: COLORS.ink, textAlign: 'center' },
  ghostBtn: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ghostBtnWide: { width: '100%' },
  ghostInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 17,
    paddingVertical: 11,
  },
  ghostBtnText: { color: COLORS.ink, fontSize: 14.5, fontWeight: '800', textAlign: 'center' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(111,75,62,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 50,
  },
  modal: {
    borderRadius: 28,
    padding: 24,
    width: '100%',
    maxWidth: 410,
    alignItems: 'center',
    gap: 11,
    overflow: 'hidden',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#8A6A55',
    shadowOpacity: 0.10,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 4,
  },
  winDogs: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginHorizontal: -10,
  },
  modalTitle: { fontSize: 25, fontWeight: '800', color: COLORS.ink, textAlign: 'center' },
  dailyStreakBox: { alignItems: 'center', marginTop: 10 },
  dailyStreakNumber: { fontSize: 44, fontWeight: '800', color: COLORS.accentDark, lineHeight: 48 },
  dailyStreakLabel: { fontSize: 13.5, fontWeight: '700', color: COLORS.muted, marginTop: 2 },
  dailyStreakDots: { flexDirection: 'row', gap: 7, marginTop: 9 },
  dailyStreakDot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#E7D8C8',
  },
  dailyStreakDotOn: { backgroundColor: COLORS.accent },
  modalText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 21,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 56,
  },
  modalPrimary: { width: '100%' },
  settingsList: { width: '100%', gap: 12 },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingsLabel: { fontSize: 15.5, fontWeight: '800', color: COLORS.ink },
  settingsHint: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: COLORS.muted },
  togglePill: {
    minWidth: 72,
    borderRadius: 999,
    backgroundColor: '#F4EDE4',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  togglePillActive: { backgroundColor: '#DDEADF', borderColor: '#B9D2BE' },
  togglePillInner: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  togglePillText: { fontSize: 14, fontWeight: '800', color: COLORS.muted },
  togglePillTextActive: { color: COLORS.greenDark },
});
