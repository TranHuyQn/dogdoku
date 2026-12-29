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
import type { Puzzle } from '../game/puzzle';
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
  hints: number;
  premium: boolean;
  settings: { sound: boolean; haptics: boolean; autoX: boolean };
  /** Tự X là tiện ích mở khóa ở mốc màn (đợt 1 mục 6). */
  autoXUnlocked: boolean;
  autoXUnlockLevel: number;
  /** Screenshot/demo helpers (web only): pre-place some correct dogs / show win. */
  demoPrefillDogs?: number;
  demoWin?: boolean;
  interstitialDue?: boolean;
  onConsumeHint: () => void;
  onToggleAutoX: () => void;
  onWin: (r: WinResult) => void;
  onExit: () => void;
  onNext?: () => void;
}

type CellState = 0 | 1 | 2 | 3; // empty, X, dog, red X (đặt sai, vĩnh viễn trong màn)

interface Snapshot {
  cells: CellState[][];
  locked: string[];
  score: number;
  bones: string[];
}

interface FlyingBone {
  id: string;
  row: number;
  col: number;
}

const key = (r: number, c: number) => `${r},${c}`;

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

  const [cells, setCells] = useState<CellState[][]>(emptyBoard);
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [bonesGot, setBonesGot] = useState<Set<string>>(new Set());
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
  const history = useRef<Snapshot[]>([]);
  // Gương đồng bộ cho gesture handler (tránh closure cũ khi vuốt nhanh).
  const cellsRef = useRef(cells);
  const lockedRef = useRef(locked);
  const heartsRef = useRef(hearts);
  const scoreRef = useRef(score);
  const bonesRef = useRef(bonesGot);
  const statusRef = useRef(status);
  const lastTapRef = useRef<{ cell: string; time: number } | null>(null);
  const boneWarnedRef = useRef<Set<string>>(new Set());
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  interface GestureState {
    startR: number;
    startC: number;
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
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const winReported = useRef(false);
  const previousBones = useRef<Set<string> | null>(null);
  const previousHearts = useRef(3);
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

  const pushHistory = useCallback(() => {
    history.current.push({
      cells: cellsRef.current.map((row) => [...row]),
      locked: [...lockedRef.current],
      score: scoreRef.current,
      bones: [...bonesRef.current],
    });
    if (history.current.length > 80) history.current.shift();
  }, []);

  /** Apply a correct dog at (r,c) onto a draft board; returns score gained. */
  const applyCorrectDog = useCallback(
    (draft: CellState[][], r: number, c: number, bonesDraft: Set<string>): number => {
      draft[r][c] = 2;
      let gained = 10;
      // Twist: golden bones next to a correctly placed dog are collected.
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const a = r + dr;
        const b = c + dc;
        const k = key(a, b);
        if (boneSet.has(k) && !bonesDraft.has(k)) {
          bonesDraft.add(k);
          gained += 50;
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
            if (excluded && draft[i][j] === 0) draft[i][j] = 1; // kể cả ô xương: hiện X mờ dưới xương
          }
        }
      }
      return gained;
    },
    [boneSet, n, props.settings.autoX, puzzle.regions],
  );

  const finishIfWon = useCallback(
    (lockedCount: number, finalScore: number, bonesCount: number, heartsNow: number) => {
      if (lockedCount < n) return false;
      const timeBonus = Math.max(0, n * 60 - elapsed) * 2;
      const total = finalScore + heartsNow * 30 + timeBonus;
      setScoreBoth(total);
      setStatusBoth('won');
      buzz('success');
      if (!winReported.current) {
        winReported.current = true;
        props.onWin({
          score: total,
          timeSec: elapsed,
          heartsLeft: heartsNow,
          bonesCollected: bonesCount,
          stars: heartsNow >= 3 ? 3 : heartsNow === 2 ? 2 : 1,
        });
      }
      return true;
    },
    [n, elapsed, buzz, props, setScoreBoth, setStatusBoth],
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
      gained += applyCorrectDog(draft, r, c, bonesDraft);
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
      outer: for (let r = n - 1; r >= 0; r--) {
        for (let c = 0; c < n; c++) {
          if (draft[r][c] === 0 && puzzle.solution[r] !== c && !boneSet.has(key(r, c))) {
            draft[r][c] = 3;
            break outer;
          }
        }
      }
      setHeartsBoth(2);
    }
    setCellsBoth(draft);
    setLockedBoth(lock);
    setBonesBoth(bonesDraft);
    setElapsed(props.demoWin ? 74 : 38);
    if (props.demoWin) {
      const total = gained + 3 * 30 + Math.max(0, n * 60 - 74) * 2;
      setScoreBoth(total);
      setStatusBoth('won');
    } else {
      setScoreBoth(gained);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Đặt chó tại (r,c): đúng thì khóa, sai thì ô thành X đỏ vĩnh viễn + mất tim. */
  const placeDog = useCallback(
    (r: number, c: number) => {
      const k = key(r, c);
      if (lockedRef.current.has(k)) {
        showToast('Chú chó này đã đúng vị trí rồi!');
        return;
      }
      if (cellsRef.current[r][c] === 3) {
        showToast('Ô này đã đặt sai — X đỏ giữ nguyên trong màn.');
        return;
      }
      // Ô xương: lần đầu chỉ cảnh báo nhẹ, không mất tim (đợt 1 mục 6).
      if (boneSet.has(k) && !boneWarnedRef.current.has(k)) {
        boneWarnedRef.current.add(k);
        buzz('light');
        showToast('Xương vàng không phải chỗ của chó — đặt chó kề bên để nhặt xương.');
        return;
      }
      if (puzzle.solution[r] === c) {
        const draft = cellsRef.current.map((row) => [...row]);
        const bonesDraft = new Set(bonesRef.current);
        const gained = applyCorrectDog(draft, r, c, bonesDraft);
        const newLocked = new Set(lockedRef.current);
        newLocked.add(k);
        const newScore = scoreRef.current + gained;
        setCellsBoth(draft);
        setLockedBoth(newLocked);
        setBonesBoth(bonesDraft);
        setScoreBoth(newScore);
        buzz('success');
        if (gained > 10) showToast(`Nhặt xương vàng! +${gained - 10} điểm`);
        finishIfWon(newLocked.size, newScore, bonesDraft.size, heartsRef.current);
      } else {
        const draft = cellsRef.current.map((row) => [...row]);
        draft[r][c] = 3; // chó sai biến mất, X đỏ ở lại, không xóa được
        setCellsBoth(draft);
        const h = heartsRef.current - 1;
        setHeartsBoth(h);
        buzz('error');
        if (h <= 0) {
          setStatusBoth('lost');
        } else {
          showToast(
            boneSet.has(k)
              ? `Chưa đúng vị trí — chó đứng kề xương để nhặt. Còn ${h} tim.`
              : `Chưa đúng vị trí. Còn ${h} tim.`,
          );
        }
      }
    },
    [
      applyCorrectDog,
      boneSet,
      buzz,
      finishIfWon,
      puzzle.solution,
      setBonesBoth,
      setCellsBoth,
      setHeartsBoth,
      setLockedBoth,
      setScoreBoth,
      setStatusBoth,
      showToast,
    ],
  );

  // Thao tác đợt 1 mục 2: chạm 1 lần bật/tắt X (áp dụng ngay khi chạm đầu),
  // chạm đúp trong ~0,35s hoặc chạm giữ lâu đặt chó, vuốt sơn X hàng loạt
  // theo trạng thái ô bắt đầu, khóa trục vuốt + chống vuốt chéo nhầm.
  // Responder phải ỔN ĐỊNH qua các lần render (tạo lại giữa chừng sẽ đứt
  // gesture vuốt), nên mọi dependency đi qua refs.
  const gestureDeps = useRef({ cellSize, n, adBusy, buzz, showToast, placeDog, pushHistory });
  gestureDeps.current = { cellSize, n, adBusy, buzz, showToast, placeDog, pushHistory };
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
      gestureDeps.current.buzz('light'); // phản hồi rung tức thì khi chạm đầu
      const now = Date.now();
      const doubleTap =
        lastTapRef.current?.cell === k && now - lastTapRef.current.time <= 350;
      const startState = cellsRef.current[r][c];
      const gesture = {
        startR: r,
        startC: c,
        mode: 'pending' as const,
        axis: null,
        paintTo: startState === 0 ? (1 as const) : startState === 1 ? (0 as const) : null,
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
      if (!doubleTap) {
        // Chạm đầu: bật/tắt X ngay (chạm đúp sẽ ghi đè bằng chó khi thả tay).
        gestureDeps.current.pushHistory();
        gesture.historyPushed = true;
        const draft = cellsRef.current.map((row) => [...row]);
        draft[r][c] = startState === 0 ? 1 : 0;
        setCellsBoth(draft);
      }
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      longPressTimer.current = setTimeout(() => {
        const g = gestureRef.current;
        if (!g || g.mode !== 'pending' || g.longPressed) return;
        g.longPressed = true;
        lastTapRef.current = null;
        if (!g.historyPushed) {
          gestureDeps.current.pushHistory();
          g.historyPushed = true;
        }
        gestureDeps.current.placeDog(g.startR, g.startC);
      }, 480);
    },
    onPanResponderMove: (_e, gs) => {
      const g = gestureRef.current;
      if (!g || g.longPressed) return;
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
      const draft = cellsRef.current.map((row) => [...row]);
      let changed = false;
      for (let i = g.lastIndex + step; ; i += step) {
        const r = g.axis === 'h' ? g.startR : i;
        const c = g.axis === 'h' ? i : g.startC;
        setLastTouched(key(r, c));
        setPressedCell(key(r, c));
        if (draft[r][c] === 0 && g.paintTo === 1) {
          draft[r][c] = 1;
          changed = true;
        } else if (draft[r][c] === 1 && g.paintTo === 0) {
          draft[r][c] = 0;
          changed = true;
        }
        if (i === index) break;
      }
      g.lastIndex = index;
      if (changed) {
        if (!g.historyPushed) {
          gestureDeps.current.pushHistory();
          g.historyPushed = true;
        }
        setCellsBoth(draft);
        gestureDeps.current.buzz('light');
      }
    },
    onPanResponderRelease: () => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      setPressedCell(null);
      setBoardActive(false);
      if (!g || g.longPressed || g.mode === 'painting') {
        lastTapRef.current = null;
        return;
      }
      if (g.doubleTap) {
        lastTapRef.current = null;
        if (!g.historyPushed) gestureDeps.current.pushHistory();
        gestureDeps.current.placeDog(g.startR, g.startC);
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

  const onUndo = () => {
    const snap = history.current.pop();
    if (!snap || status !== 'playing') return;
    // X đỏ là thông tin đã trả bằng tim: hoàn tác không xóa được, tim không hoàn.
    const restored = snap.cells.map((row, r) =>
      row.map((cell, c) => (cellsRef.current[r][c] === 3 ? (3 as CellState) : cell)),
    );
    setCellsBoth(restored);
    setLockedBoth(new Set(snap.locked));
    setScoreBoth(snap.score);
    setBonesBoth(new Set(snap.bones));
    buzz('light');
  };

  const placeHintDog = useCallback(() => {
    const row = puzzle.solution.findIndex((c, r) => !locked.has(key(r, c)));
    if (row === -1) return;
    const c = puzzle.solution[row];
    setLastTouched(key(row, c));
    pushHistory();
    const draft = cells.map((rowArr) => [...rowArr]);
    const bonesDraft = new Set(bonesGot);
    const gained = applyCorrectDog(draft, row, c, bonesDraft);
    const newLocked = new Set(locked);
    newLocked.add(key(row, c));
    const newScore = score + gained;
    setCellsBoth(draft);
    setLockedBoth(newLocked);
    setBonesBoth(bonesDraft);
    setScoreBoth(newScore);
    showToast('Gợi ý: một chú chó đã về đúng nhà!');
    finishIfWon(newLocked.size, newScore, bonesDraft.size, hearts);
  }, [puzzle.solution, locked, cells, bonesGot, score, hearts, pushHistory, applyCorrectDog, finishIfWon, showToast]);

  const onHint = async () => {
    if (status !== 'playing' || adBusy) return;
    if (props.premium || props.hints > 0) {
      if (!props.premium) props.onConsumeHint();
      placeHintDog();
    } else {
      setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
      const ok = await showRewardedAdStub('hint');
      setAdBusy(null);
      if (ok) placeHintDog();
    }
  };

  const restart = () => {
    setCellsBoth(emptyBoard());
    setLockedBoth(new Set());
    setHeartsBoth(3);
    setScoreBoth(0);
    setBonesBoth(new Set());
    setElapsed(0);
    setStatusBoth('playing');
    setDoubled(false);
    setLastTouched(null);
    setPressedCell(null);
    lastTapRef.current = null;
    boneWarnedRef.current = new Set();
    setFlyingBones([]);
    setBoardNonce((x) => x + 1);
    history.current = [];
    winReported.current = false;
  };

  const revive = async () => {
    if (props.premium) {
      setHeartsBoth(AD_CONFIG.reviveHearts);
      setStatusBoth('playing');
      showToast('Premium: cứu hộ miễn phí!');
      return;
    }
    setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
    const ok = await showRewardedAdStub('revive');
    setAdBusy(null);
    if (ok) {
      setHeartsBoth(AD_CONFIG.reviveHearts);
      setStatusBoth('playing');
      showToast(`Đã nhận thêm ${AD_CONFIG.reviveHearts} tim!`);
    }
  };

  const doubleScore = async () => {
    if (doubled || adBusy) return;
    setAdBusy('Đang tải quảng cáo thưởng (bản demo)…');
    const ok = await showRewardedAdStub('double-score');
    setAdBusy(null);
    if (ok) {
      setScoreBoth(scoreRef.current * 2);
      setDoubled(true);
    }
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
  const stars = hearts >= 3 ? 3 : hearts === 2 ? 2 : 1;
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
              {[0, 1, 2].map((i) => {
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
          </View>
        </Entrance>

        <Entrance delay={110} style={styles.fullWidth}>
          <View style={styles.rulesCard}>
            <View style={styles.rulesRow}>
              <RuleCard kind="color" text="1 chó mỗi màu" />
              <RuleCard kind="rowcol" text="1 chó mỗi cột và hàng" />
              <RuleCard kind="touch" text="Chó không được chạm nhau" />
            </View>
            <View style={styles.boneRule}>
              <GoldenBone size={21} />
              <Text style={styles.boneRuleText}>Chó cạnh xương vàng: +50 điểm</Text>
            </View>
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
              style={[styles.board, { width: boardSize, height: boardSize }]}
              {...panResponder.panHandlers}
            >
              {cells.map((rowArr, r) => (
                <View key={r} style={styles.boardRow}>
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
                        celebrate={status === 'won'}
                        entranceDelay={(r + c) * 24}
                      />
                    );
                  })}
                </View>
              ))}

              {flyingBones.map((flight) => (
                <FlyingBoneView
                  key={flight.id}
                  flight={flight}
                  cellSize={cellSize}
                  boardSize={boardSize}
                  onDone={() => setFlyingBones((prev) => prev.filter((f) => f.id !== flight.id))}
                />
              ))}
            </View>
          </View>
        </Entrance>

        {toast && <Toast key={toast} message={toast} />}

        <Entrance delay={210} style={styles.fullWidth}>
          <View style={styles.toolbar}>
            <ToolButton
              label="Gợi ý"
              badge={props.premium ? '∞' : String(props.hints)}
              onPress={onHint}
              icon={<HintIcon />}
            />
            <ToolButton label="Hoàn tác" onPress={onUndo} icon={<UndoIcon />} />
            <ToolButton label="Chơi lại" onPress={restart} icon={<RestartIcon />} />
            <ToolButton
              label={
                !props.autoXUnlocked
                  ? `Tự X • Màn ${props.autoXUnlockLevel}`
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
              <Text style={styles.settingsHint}>
                Âm thanh: {props.settings.sound ? 'Bật' : 'Tắt'} • Rung:{' '}
                {props.settings.haptics ? 'Bật' : 'Tắt'} (đổi ở màn hình chính)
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
            <Text style={styles.modalTitle}>Hết tim rồi!</Text>
            <Text style={styles.modalText}>
              Còn {n - locked.size} chú chó chưa về nhà. Xem quảng cáo để nhận thêm{' '}
              {AD_CONFIG.reviveHearts} tim và chơi tiếp bàn này?
            </Text>
            <ChunkyButton
              label={props.premium ? 'Cứu hộ miễn phí (Premium)' : `Xem quảng cáo, +${AD_CONFIG.reviveHearts} tim`}
              onPress={revive}
              style={styles.modalPrimary}
            />
            <GhostButton label="Chơi lại từ đầu" onPress={restart} wide />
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
            <View style={styles.starsRow}>
              {[0, 1, 2].map((i) => (
                <AnimatedStar key={i} filled={i < stars} delay={260 + i * 260} size={i === 1 ? 54 : 44} />
              ))}
            </View>
            <Text style={styles.modalText}>
              Điểm: {score} • Thời gian: {mm}:{ss} • Tim còn: {hearts}
              {'\n'}Xương vàng: {bonesGot.size}/{puzzle.bones.length}
            </Text>
            {!doubled && (
              <GhostButton label="Xem quảng cáo, nhân đôi điểm" onPress={doubleScore} wide />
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
  const patterns: Record<typeof kind, string[]> = {
    color: ['x', 'x', 'x', 'x', 'dog', '', 'x', '', ''],
    rowcol: ['x', 'dog', 'x', '', 'x', '', '', '', 'x'],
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
              cell === 'dog' && styles.ruleCellDog,
            ]}
          >
            {cell === 'x' && <Text style={styles.ruleX}>×</Text>}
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
        {highlighted && <View style={[styles.tileSelection, { borderRadius: radius }]} />}
        {wrong && <View style={[styles.tileWrong, { borderRadius: radius }]} />}

        {props.cell === 1 && (
          <XMark size={props.size * 0.5} faint={props.isBone} />
        )}
        {wrong && <XMark size={props.size * 0.58} red />}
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
}: {
  size: number;
  faint?: boolean;
  red?: boolean;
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
          outputRange: [0, faint ? 0.45 : 1],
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
          stroke={red ? COLORS.red : '#FFFFFF'}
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
  cellSize,
  boardSize,
  onDone,
}: {
  flight: FlyingBone;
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
          <Text style={styles.flyingScore}>+50</Text>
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
    gap: 10,
    marginTop: 18,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  toolWrap: { alignItems: 'center', gap: 7, minWidth: 76 },
  toolBtn: {
    width: 68,
    height: 68,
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
  toolLabel: { fontSize: 13, fontWeight: '700', color: COLORS.ink, textAlign: 'center' },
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
