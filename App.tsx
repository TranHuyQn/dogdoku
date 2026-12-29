import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import HomeScreen from './src/screens/HomeScreen';
import GameScreen, { WinResult } from './src/screens/GameScreen';
import PaywallScreen from './src/screens/PaywallScreen';
import {
  bandForLevel,
  dailyPuzzle,
  dateKey,
  prefetchLevel,
  puzzleForLevel,
  type ReliefMode,
} from './src/game/puzzle';
import { SPECIAL_BONE_POINTS, SPECIAL_WIN_BONUS } from './src/game/scoring';
import {
  addDaysKey,
  applyDailyFreeze,
  dailyStreakAfterWin,
  eventPieceAvailable,
  grantPieces,
  monthKeyOf,
  noteAppOpen,
  pieceRewardText,
  reliefForLevel,
  specialReward,
  toolRewardText,
} from './src/retention';
import {
  AUTO_X_UNLOCK_LEVEL,
  claimPremiumDailyGift,
  consumeTool,
  DEFAULT_PROGRESS,
  DRAFT_UNLOCK_LEVEL,
  grantTool,
  HEAL_UNLOCK_LEVEL,
  isAutoXUnlocked,
  isDraftUnlocked,
  isHealUnlocked,
  isMouseUnlocked,
  loadProgress,
  MOUSE_UNLOCK_LEVEL,
  saveProgress,
  streakGift,
  Progress,
  ToolKind,
} from './src/storage';
import { configureAudio } from './src/audio';
import { shouldShowInterstitialStub } from './src/monetization';
import { COLORS } from './src/theme';
import { Backdrop, Entrance, IdleBob } from './src/components/ui';
import { Dog } from './src/components/Dog';

type Screen =
  | { name: 'home' }
  | { name: 'paywall' }
  | {
      name: 'level';
      level: number;
      /** Relief chốt tại thời điểm vào màn — không đổi giữa chừng khi thua. */
      reliefMode: ReliefMode | null;
      reliefReason: string | null;
    }
  | { name: 'daily'; unlockedLevel: number };

type DemoMode = 'none' | 'legacy' | 'rich' | 'relief' | 'freeze';

/**
 * Web-only deep links for screenshots/QA:
 * ?screen=game&level=33&demo=rich, ?screen=win, ?screen=paywall,
 * ?screen=daily&demo=rich, ?screen=home&demo=rich|freeze,
 * ?screen=game&level=36&demo=relief
 */
function initialScreenFromUrl(): {
  screen: Screen;
  demoPrefill: number;
  demoWin: boolean;
  demoMode: DemoMode;
} {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    const s = q.get('screen');
    const demoParam = q.get('demo');
    const demoMode: DemoMode =
      demoParam === 'rich' || demoParam === 'relief' || demoParam === 'freeze'
        ? demoParam
        : 'legacy';
    if (s === 'paywall')
      return { screen: { name: 'paywall' }, demoPrefill: 0, demoWin: false, demoMode };
    if (s === 'game') {
      const level = Math.max(1, Number(q.get('level') ?? 5) || 5);
      return {
        screen: { name: 'level', level, reliefMode: null, reliefReason: null },
        demoPrefill: demoMode === 'relief' ? 0 : 2,
        demoWin: false,
        demoMode,
      };
    }
    if (s === 'win')
      return {
        screen: { name: 'level', level: 4, reliefMode: null, reliefReason: null },
        demoPrefill: 0,
        demoWin: true,
        demoMode,
      };
    if (s === 'daily')
      return {
        screen: { name: 'daily', unlockedLevel: 1 },
        demoPrefill: 2,
        demoWin: false,
        demoMode,
      };
    if (s === 'home' && demoParam)
      return { screen: { name: 'home' }, demoPrefill: 0, demoWin: false, demoMode };
  }
  return { screen: { name: 'home' }, demoPrefill: 0, demoWin: false, demoMode: 'none' };
}

/** Hồ sơ demo cho screenshot/QA web — không ghi đè tiến trình thật khi chỉ xem. */
function applyDemoProfile(p: Progress, mode: DemoMode, todayKey: string) {
  if (mode === 'legacy') {
    p.unlockedLevel = Math.max(p.unlockedLevel, 13);
    for (let l = 1; l <= 12; l++) {
      p.completed[String(l)] ??= { stars: 3, timeSec: 60 + l * 7, score: 400 + l * 35, bones: 1 };
    }
    p.daily.streak = Math.max(p.daily.streak, 3);
    p.daily.bestStreak = Math.max(p.daily.bestStreak, 5);
    return;
  }
  if (mode === 'rich') {
    p.completed = {};
    p.unlockedLevel = 62;
    for (let l = 1; l <= 61; l++) {
      p.completed[String(l)] = {
        stars: l % 4 === 0 ? 2 : 3,
        timeSec: 55 + l * 3,
        score: 420 + l * 18,
        bones: l % 3,
      };
    }
    p.winStreak = { current: 8, best: 12 };
    p.stats = { played: 74, won: 61, totalTimeSec: 74 * 60, bonesCollected: 87, bestScore: 1240 };
    p.collection.pieces = 14;
    p.collection.eventPieceMonthKey = null;
    p.daily.streak = 5;
    p.daily.bestStreak = 9;
    p.daily.lastCompletedKey = addDaysKey(todayKey, -1);
    p.daily.completedKeys = [addDaysKey(todayKey, -1)];
    p.daily.history = {
      [addDaysKey(todayKey, -1)]: { result: 'won', size: 9, score: 812, timeSec: 214 },
      [addDaysKey(todayKey, -2)]: { result: 'won', size: 9, score: 764, timeSec: 238 },
      [addDaysKey(todayKey, -3)]: { result: 'lost', size: 9, score: 210, timeSec: 96 },
    };
    p.dynamic.lastActiveKey = todayKey;
    return;
  }
  if (mode === 'relief') {
    // Màn biên 36 (KHÓ), thua 2 lần liên tiếp → cho sẵn 1 chó.
    p.completed = {};
    p.unlockedLevel = 36;
    for (let l = 1; l <= 35; l++) {
      p.completed[String(l)] = { stars: 3, timeSec: 70 + l * 2, score: 500 + l * 10, bones: 1 };
    }
    p.dynamic.consecutiveLosses = 2;
    p.dynamic.lastActiveKey = todayKey;
    return;
  }
  if (mode === 'freeze') {
    // Thắng daily hôm kia, lỡ hôm qua → đóng băng streak tự giữ chuỗi.
    p.completed = {};
    p.unlockedLevel = 20;
    p.daily.streak = 5;
    p.daily.bestStreak = 5;
    p.daily.lastCompletedKey = addDaysKey(todayKey, -2);
    p.daily.completedKeys = [addDaysKey(todayKey, -2)];
    p.daily.freeze = { usedMonthKey: null, frozenKeys: [] };
    p.dynamic.lastActiveKey = todayKey;
  }
}

export default function App() {
  const initial = useMemo(initialScreenFromUrl, []);
  const [progress, setProgress] = useState<Progress>(DEFAULT_PROGRESS);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>(initial.screen);
  const [gameNonce, setGameNonce] = useState(0);
  const [premiumGiftNotice, setPremiumGiftNotice] = useState<string | null>(null);
  const [retentionNotice, setRetentionNotice] = useState<string | null>(null);
  const levelsSinceAd = useRef(0);
  const lastAdAt = useRef(0);

  useEffect(() => {
    loadProgress().then((p) => {
      const todayKey = dateKey(new Date());
      const notices: string[] = [];
      let dirty = false;

      if (initial.demoMode !== 'none') {
        // QA/screenshot: hồ sơ demo thay tiến trình thật trong phiên này.
        applyDemoProfile(p, initial.demoMode, todayKey);
        if (initial.demoMode === 'freeze') {
          const outcome = applyDailyFreeze(p, todayKey);
          if (outcome.frozenKey) {
            notices.push(
              `Đóng băng streak đã tự dùng cho ngày ${outcome.frozenKey} — chuỗi ${p.daily.streak} ngày được giữ nguyên.`,
            );
          }
        }
        if (initial.demoMode === 'relief' && initial.screen.name === 'level') {
          const relief = reliefForLevel(p, initial.screen.level);
          if (relief) {
            setScreen({
              name: 'level',
              level: initial.screen.level,
              reliefMode: relief.mode,
              reliefReason: relief.reason,
            });
          }
        }
        if (initial.screen.name === 'daily') {
          setScreen({ name: 'daily', unlockedLevel: p.unlockedLevel });
        }
      } else {
        // Đóng băng streak + bàn khởi động khi quay lại (mục 9 + 10).
        const freeze = applyDailyFreeze(p, todayKey);
        if (freeze.frozenKey) {
          notices.push(
            `Đóng băng streak đã tự dùng cho ngày ${freeze.frozenKey} — chuỗi ${p.daily.streak} ngày được giữ nguyên.`,
          );
          dirty = true;
        } else if (freeze.streakReset) {
          notices.push('Chuỗi daily đã đứt vì lỡ quá 1 ngày — kỷ lục vẫn được giữ.');
          dirty = true;
        }
        const awayDays = noteAppOpen(p, todayKey);
        if (awayDays >= 3) {
          notices.push(
            `Chào mừng quay lại sau ${awayDays} ngày — màn biên kế tiếp sẽ dễ hơn để khởi động.`,
          );
        }
        dirty = true; // lastActiveKey luôn cập nhật
      }

      // Quà công cụ hằng ngày của Premium (mục 12): cấp khi mở app, có trần kho.
      const gift = claimPremiumDailyGift(p, todayKey);
      const giftParts = [
        gift.hint ? `+${gift.hint} gợi ý` : null,
        gift.mouse ? `+${gift.mouse} chuột` : null,
        gift.heal ? `+${gift.heal} hồi tim` : null,
      ].filter(Boolean);
      if (giftParts.length > 0) {
        setPremiumGiftNotice(`Quà Premium hôm nay: ${giftParts.join(', ')}`);
        dirty = true;
      }
      if (notices.length > 0) setRetentionNotice(notices.join(' '));
      if (dirty && initial.demoMode === 'none') saveProgress(p);
      setProgress(p);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = useCallback((fn: (p: Progress) => Progress) => {
    setProgress((prev) => {
      const next = fn(JSON.parse(JSON.stringify(prev)) as Progress);
      saveProgress(next);
      return next;
    });
  }, []);

  const todayKey = dateKey(new Date());
  const dailyDoneToday = progress.daily.completedKeys.includes(todayKey);
  const autoXUnlocked = isAutoXUnlocked(progress);

  // Memo/cache puzzle theo màn+seed+relief: không sinh lại mỗi re-render.
  const currentLevel = screen.name === 'level' ? screen.level : null;
  const currentRelief = screen.name === 'level' ? screen.reliefMode : null;
  const levelPuzzle = useMemo(
    () =>
      currentLevel !== null
        ? puzzleForLevel(currentLevel, { relief: currentRelief })
        : null,
    [currentLevel, currentRelief],
  );
  const dailyUnlocked = screen.name === 'daily' ? screen.unlockedLevel : 1;
  const daily = useMemo(
    () => (screen.name === 'daily' ? dailyPuzzle(new Date(), dailyUnlocked) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen.name, todayKey, dailyUnlocked],
  );

  // Nhạc/hiệu ứng theo cài đặt (mục 4); web chờ tương tác đầu tiên.
  useEffect(() => {
    if (!loaded) return;
    configureAudio({ music: progress.settings.music, sfx: progress.settings.sfx });
  }, [loaded, progress.settings.music, progress.settings.sfx]);

  // Sinh trước màn kế ở nền để bấm "Màn tiếp theo" là vào ngay.
  useEffect(() => {
    if (!loaded) return;
    const nextLevel = currentLevel !== null ? currentLevel + 1 : progress.unlockedLevel;
    const relief =
      currentLevel === null ? reliefForLevel(progress, nextLevel)?.mode : null;
    prefetchLevel(nextLevel, relief);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, currentLevel, progress.unlockedLevel]);

  /** Vào một màn campaign, chốt relief tại thời điểm vào. */
  const openLevel = useCallback(
    (level: number, fromProgress: Progress) => {
      const relief = reliefForLevel(fromProgress, level);
      setGameNonce((x) => x + 1);
      setScreen({
        name: 'level',
        level,
        reliefMode: relief?.mode ?? null,
        reliefReason: relief?.reason ?? null,
      });
    },
    [],
  );

  const handleWinLevel = useCallback(
    (level: number, r: WinResult) => {
      levelsSinceAd.current += 1;
      update((p) => {
        const prev = p.completed[String(level)];
        const firstWin = !prev;
        const band = bandForLevel(level);
        p.completed[String(level)] = {
          stars: Math.max(prev?.stars ?? 0, r.stars),
          timeSec: prev ? Math.min(prev.timeSec, r.timeSec) : r.timeSec,
          score: Math.max(prev?.score ?? 0, r.score),
          bones: Math.max(prev?.bones ?? 0, r.bonesCollected),
        };
        // Campaign vô hạn: không trần màn 60 nữa.
        p.unlockedLevel = Math.max(p.unlockedLevel, level + 1);
        delete p.special.skipped[String(level)];
        if (firstWin) {
          p.winStreak.current += 1;
          p.winStreak.best = Math.max(p.winStreak.best, p.winStreak.current);
          // Mảnh sự kiện mùa: 1 lần/tháng cho lần thắng màn mới đầu tiên.
          let pieces = 0;
          if (eventPieceAvailable(p, todayKey)) {
            p.collection.eventPieceMonthKey = monthKeyOf(todayKey);
            pieces += 1;
          }
          if (band === 'special') {
            // Thưởng bàn đặc biệt theo số xương (mục 9 + 11), chỉ lần đầu.
            const bonesTotal = puzzleForLevel(level).bones.length;
            const reward = specialReward(r.bonesCollected, bonesTotal);
            (Object.keys(reward) as ToolKind[]).forEach((kind) => {
              grantTool(p, kind, reward[kind] ?? 0);
            });
            pieces += 1;
            if (r.bonesCollected >= bonesTotal) pieces += 1;
          }
          if (pieces > 0) {
            const overflowHints = grantPieces(p, pieces);
            if (overflowHints > 0) grantTool(p, 'hint', overflowHints);
          }
        }
        // Thắng màn biên: hết nhu cầu giảm độ khó.
        if (level >= p.unlockedLevel - 1) {
          p.dynamic.consecutiveLosses = 0;
          p.dynamic.warmupPending = false;
        }
        p.stats.played += 1;
        p.stats.won += 1;
        p.stats.totalTimeSec += r.timeSec;
        p.stats.bonesCollected += r.bonesCollected;
        p.stats.bestScore = Math.max(p.stats.bestScore, r.score);
        return p;
      });
    },
    [todayKey, update],
  );

  const handleLoseLevel = useCallback(
    (level: number) => {
      update((p) => {
        // Thua bàn đặc biệt: không mất chuỗi thắng, không tính thua liên
        // tiếp, không chặn campaign (mục 9).
        if (bandForLevel(level) === 'special') return p;
        const isFrontier = level === p.unlockedLevel && !p.completed[String(level)];
        if (isFrontier) {
          p.dynamic.consecutiveLosses += 1;
          p.dynamic.warmupPending = false;
          p.winStreak.current = 0;
        }
        return p;
      });
    },
    [update],
  );

  const handleSkipSpecial = useCallback(
    (level: number) => {
      const nextProgress: Progress = JSON.parse(JSON.stringify(progress));
      nextProgress.special.skipped[String(level)] = true;
      nextProgress.unlockedLevel = Math.max(nextProgress.unlockedLevel, level + 1);
      nextProgress.dynamic.warmupPending = false;
      update((p) => {
        p.special.skipped[String(level)] = true;
        p.unlockedLevel = Math.max(p.unlockedLevel, level + 1);
        p.dynamic.warmupPending = false;
        return p;
      });
      openLevel(level + 1, nextProgress);
    },
    [openLevel, progress, update],
  );

  const handleWinDaily = useCallback(
    (r: WinResult) => {
      update((p) => {
        const firstWinToday = !p.daily.completedKeys.includes(todayKey);
        if (firstWinToday) {
          p.daily.streak = dailyStreakAfterWin(p, todayKey);
          p.daily.bestStreak = Math.max(p.daily.bestStreak, p.daily.streak);
          p.daily.lastCompletedKey = todayKey;
          p.daily.completedKeys.push(todayKey);
          const gift = streakGift(p.daily.streak);
          (Object.keys(gift) as ToolKind[]).forEach((kind) => {
            grantTool(p, kind, gift[kind] ?? 0);
          });
          // Mảnh tranh: daily thắng +1, mảnh sự kiện tháng nếu chưa nhận.
          let pieces = 1;
          if (eventPieceAvailable(p, todayKey)) {
            p.collection.eventPieceMonthKey = monthKeyOf(todayKey);
            pieces += 1;
          }
          const overflowHints = grantPieces(p, pieces);
          if (overflowHints > 0) grantTool(p, 'hint', overflowHints);
          p.winStreak.current += 1;
          p.winStreak.best = Math.max(p.winStreak.best, p.winStreak.current);
        }
        const prevHistory = p.daily.history[todayKey];
        p.daily.history[todayKey] = {
          result: 'won',
          size: daily?.size ?? prevHistory?.size ?? 7,
          score: Math.max(prevHistory?.score ?? 0, r.score),
          timeSec: prevHistory?.result === 'won' ? Math.min(prevHistory.timeSec, r.timeSec) : r.timeSec,
        };
        p.stats.played += 1;
        p.stats.won += 1;
        p.stats.totalTimeSec += r.timeSec;
        p.stats.bonesCollected += r.bonesCollected;
        p.stats.bestScore = Math.max(p.stats.bestScore, r.score);
        return p;
      });
    },
    [daily, todayKey, update],
  );

  const handleLoseDaily = useCallback(
    (info: { score: number; timeSec: number }) => {
      update((p) => {
        if (!p.daily.completedKeys.includes(todayKey)) {
          p.daily.history[todayKey] = {
            result: 'lost',
            size: daily?.size ?? 7,
            score: info.score,
            timeSec: info.timeSec,
          };
          p.winStreak.current = 0;
        }
        return p;
      });
    },
    [daily, todayKey, update],
  );

  // Nhân đôi điểm lưu thật vào kỷ lục màn + điểm cao nhất (sửa bug mục 8).
  const handleScoreDoubled = useCallback(
    (level: number | null, doubledScore: number) => {
      update((p) => {
        if (level !== null) {
          const prev = p.completed[String(level)];
          if (prev) {
            p.completed[String(level)] = {
              ...prev,
              score: Math.max(prev.score, doubledScore),
            };
          }
        } else if (p.daily.history[todayKey]) {
          p.daily.history[todayKey] = {
            ...p.daily.history[todayKey],
            score: Math.max(p.daily.history[todayKey].score, doubledScore),
          };
        }
        p.stats.bestScore = Math.max(p.stats.bestScore, doubledScore);
        return p;
      });
    },
    [todayKey, update],
  );

  const toggleSetting = useCallback(
    (k: 'music' | 'sfx' | 'haptics' | 'autoX') => {
      update((p) => {
        const settings = { ...p.settings, [k]: !p.settings[k] };
        settings.sound = settings.music || settings.sfx;
        return { ...p, settings };
      });
    },
    [update],
  );

  if (!loaded) {
    return (
      <View style={styles.loading}>
        <Backdrop variant="home" />
        <IdleBob distance={10} rotate={2}>
          <Dog variant={3} size={112} />
        </IdleBob>
        <Text style={styles.loadingText}>Dogdoku đang tải…</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  const commonGameProps = {
    hints: progress.hints,
    mouseTools: progress.tools.mouse,
    healTools: progress.tools.heal,
    premium: progress.monetization.premium,
    settings: {
      music: progress.settings.music,
      sfx: progress.settings.sfx,
      haptics: progress.settings.haptics,
      autoX: progress.settings.autoX && autoXUnlocked,
    },
    autoXUnlocked,
    autoXUnlockLevel: AUTO_X_UNLOCK_LEVEL,
    draftUnlocked: isDraftUnlocked(progress),
    draftUnlockLevel: DRAFT_UNLOCK_LEVEL,
    mouseUnlocked: isMouseUnlocked(progress),
    mouseUnlockLevel: MOUSE_UNLOCK_LEVEL,
    healUnlocked: isHealUnlocked(progress),
    healUnlockLevel: HEAL_UNLOCK_LEVEL,
    onConsumeTool: (kind: ToolKind) =>
      update((p) => {
        consumeTool(p, kind);
        return p;
      }),
    onRefundTool: (kind: ToolKind) =>
      update((p) => {
        grantTool(p, kind, 1);
        return p;
      }),
    onEarnTool: (kind: ToolKind) =>
      update((p) => {
        grantTool(p, kind, 1);
        return p;
      }),
    onToggleAutoX: () => {
      if (!autoXUnlocked) return;
      toggleSetting('autoX');
    },
    onToggleSetting: (k: 'music' | 'sfx') => toggleSetting(k),
    onExit: () => setScreen({ name: 'home' }),
  };

  const screenKey =
    screen.name === 'level'
      ? `level-${screen.level}-${gameNonce}`
      : screen.name === 'daily'
        ? `daily-${todayKey}-${gameNonce}`
        : screen.name;

  const frontierRelief = reliefForLevel(progress, progress.unlockedLevel);

  // Phần thưởng dự kiến hiện ở modal thắng (khớp logic cấp thật ở trên).
  const levelWinRewardText = (level: number): string | null => {
    if (progress.completed[String(level)]) return null;
    const parts: string[] = [];
    let pieces = 0;
    if (eventPieceAvailable(progress, todayKey)) pieces += 1;
    if (bandForLevel(level) === 'special') {
      const bonesTotal = puzzleForLevel(level).bones.length;
      parts.push(
        `quà công cụ theo xương nhặt được (tối đa ${toolRewardText(specialReward(bonesTotal, bonesTotal))}, nhặt đủ xương +1 mảnh nữa)`,
      );
      pieces += 1;
    }
    if (pieces > 0) parts.push(pieceRewardText(progress.collection.pieces, pieces));
    return parts.length > 0 ? parts.join(' • ') : null;
  };
  const dailyWinRewardText = (): string | null => {
    if (dailyDoneToday) return null;
    const pieces = 1 + (eventPieceAvailable(progress, todayKey) ? 1 : 0);
    const gift = streakGift(dailyStreakAfterWin(progress, todayKey));
    const parts = [pieceRewardText(progress.collection.pieces, pieces)];
    const giftText = toolRewardText(gift);
    if (giftText) parts.push(`quà chuỗi ${giftText}`);
    return parts.join(' • ');
  };

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Entrance key={screenKey} distance={26} style={styles.screenTransition}>
        {screen.name === 'home' && (
          <HomeScreen
            progress={progress}
            dailyDoneToday={dailyDoneToday}
            premiumGiftNotice={premiumGiftNotice}
            reliefNotice={frontierRelief?.reason ?? null}
            retentionNotice={retentionNotice}
            onPlayLevel={(level) => openLevel(level, progress)}
            onPlayDaily={() => {
              setGameNonce((x) => x + 1);
              setScreen({ name: 'daily', unlockedLevel: progress.unlockedLevel });
            }}
            onOpenPaywall={() => setScreen({ name: 'paywall' })}
            onToggleSetting={(k) => {
              if (k === 'autoX' && !autoXUnlocked) return;
              toggleSetting(k);
            }}
          />
        )}
        {screen.name === 'paywall' && (
          <PaywallScreen
            premium={progress.monetization.premium}
            removeAds={progress.monetization.removeAds}
            onPurchased={(kind) =>
              update((p) => {
                p.monetization = {
                  ...p.monetization,
                  premium: p.monetization.premium || kind === 'premium',
                  removeAds: p.monetization.removeAds || kind === 'removeAds',
                };
                if (kind === 'premium') claimPremiumDailyGift(p, dateKey(new Date()));
                return p;
              })
            }
            onExit={() => setScreen({ name: 'home' })}
          />
        )}
        {screen.name === 'level' &&
          levelPuzzle &&
          (() => {
            const level = screen.level;
            const band = bandForLevel(level);
            const special = band === 'special';
            const subtitle = special
              ? `${levelPuzzle.size}×${levelPuzzle.size} • Bàn XƯƠNG VÀNG • 1 tim • xương +${SPECIAL_BONE_POINTS} • được bỏ qua`
              : band === 'super'
                ? `${levelPuzzle.size}×${levelPuzzle.size} • Màn SIÊU KHÓ • 3 tim`
                : band === 'hard'
                  ? `${levelPuzzle.size}×${levelPuzzle.size} • Màn KHÓ • 3 tim`
                  : `${levelPuzzle.size}×${levelPuzzle.size} • ${levelPuzzle.difficulty.label} • 3 tim`;
            const reliefRestartAvailable =
              !screen.reliefMode &&
              progress.dynamic.consecutiveLosses >= 2 &&
              level === progress.unlockedLevel &&
              !progress.completed[String(level)];
            return (
              <GameScreen
                key={`level-${level}-${gameNonce}`}
                puzzle={levelPuzzle}
                title={`Màn ${level}`}
                subtitle={subtitle}
                isTutorial={level === 1}
                special={special}
                initialHearts={special ? 1 : 3}
                bonePoints={special ? SPECIAL_BONE_POINTS : undefined}
                winBonusPoints={special ? SPECIAL_WIN_BONUS : undefined}
                givenDog={screen.reliefMode === 'givenDog'}
                reliefNotice={screen.reliefReason}
                winRewardText={levelWinRewardText(level)}
                demoPrefillDogs={initial.demoPrefill}
                demoWin={initial.demoWin}
                interstitialDue={shouldShowInterstitialStub({
                  level,
                  levelsSinceLastAd: levelsSinceAd.current,
                  secondsSinceLastAd: (Date.now() - lastAdAt.current) / 1000,
                  removeAds: progress.monetization.removeAds,
                  premium: progress.monetization.premium,
                })}
                onWin={(r) => handleWinLevel(level, r)}
                onLose={() => handleLoseLevel(level)}
                onSkip={special ? () => handleSkipSpecial(level) : undefined}
                onRestartWithRelief={
                  reliefRestartAvailable
                    ? () => {
                        const relief = reliefForLevel(progress, level);
                        setGameNonce((x) => x + 1);
                        setScreen({
                          name: 'level',
                          level,
                          reliefMode: relief?.mode ?? 'givenDog',
                          reliefReason: relief?.reason ?? null,
                        });
                      }
                    : undefined
                }
                onScoreDoubled={(score) => handleScoreDoubled(level, score)}
                onNext={() => {
                  if (levelsSinceAd.current >= 3) {
                    levelsSinceAd.current = 0;
                    lastAdAt.current = Date.now();
                  }
                  openLevel(level + 1, progress);
                }}
                {...commonGameProps}
              />
            );
          })()}
        {screen.name === 'daily' && daily && (
          <GameScreen
            key={`daily-${todayKey}-${gameNonce}`}
            puzzle={daily}
            title="Thử thách hôm nay"
            subtitle={`${todayKey} • ${daily.size}×${daily.size} • ${daily.difficulty.label} • Chuỗi ${progress.daily.streak} ngày`}
            demoPrefillDogs={initial.demoPrefill}
            winRewardText={dailyWinRewardText()}
            dailyStreak={(() => {
              const current = dailyStreakAfterWin(progress, todayKey);
              return { current, best: Math.max(progress.daily.bestStreak, current) };
            })()}
            onWin={handleWinDaily}
            onLose={(info) => handleLoseDaily(info)}
            onScoreDoubled={(score) => handleScoreDoubled(null, score)}
            {...commonGameProps}
          />
        )}
      </Entrance>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  screenTransition: { flex: 1 },
  loading: { flex: 1, backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
});
