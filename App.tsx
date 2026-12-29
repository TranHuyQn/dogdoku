import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import HomeScreen, { TOTAL_LEVELS } from './src/screens/HomeScreen';
import GameScreen, { WinResult } from './src/screens/GameScreen';
import PaywallScreen from './src/screens/PaywallScreen';
import { dailyPuzzle, dateKey, prefetchLevel, puzzleForLevel } from './src/game/puzzle';
import {
  AUTO_X_UNLOCK_LEVEL,
  DEFAULT_PROGRESS,
  isAutoXUnlocked,
  loadProgress,
  saveProgress,
  streakGift,
  Progress,
} from './src/storage';
import { shouldShowInterstitialStub } from './src/monetization';
import { COLORS } from './src/theme';
import { Backdrop, Entrance, IdleBob } from './src/components/ui';
import { Dog } from './src/components/Dog';

type Screen =
  | { name: 'home' }
  | { name: 'paywall' }
  | { name: 'level'; level: number }
  | { name: 'daily' };

/** Web-only deep links for screenshots/QA: ?screen=game&level=5, ?screen=win, ?screen=paywall */
function initialScreenFromUrl(): { screen: Screen; demoPrefill: number; demoWin: boolean } {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search);
    const s = q.get('screen');
    if (s === 'paywall') return { screen: { name: 'paywall' }, demoPrefill: 0, demoWin: false };
    if (s === 'game') {
      const level = Math.max(1, Math.min(TOTAL_LEVELS, Number(q.get('level') ?? 5) || 5));
      return { screen: { name: 'level', level }, demoPrefill: 2, demoWin: false };
    }
    if (s === 'win') return { screen: { name: 'level', level: 4 }, demoPrefill: 0, demoWin: true };
    if (s === 'daily') return { screen: { name: 'daily' }, demoPrefill: 2, demoWin: false };
  }
  return { screen: { name: 'home' }, demoPrefill: 0, demoWin: false };
}

export default function App() {
  const initial = useMemo(initialScreenFromUrl, []);
  const [progress, setProgress] = useState<Progress>(DEFAULT_PROGRESS);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>(initial.screen);
  const [gameNonce, setGameNonce] = useState(0);
  const levelsSinceAd = useRef(0);
  const lastAdAt = useRef(0);

  useEffect(() => {
    loadProgress().then((p) => {
      // On web QA/screenshot routes, present a representative mid-game profile.
      if (initial.demoPrefill || initial.demoWin) {
        p.unlockedLevel = Math.max(p.unlockedLevel, 13);
        for (let l = 1; l <= 12; l++) {
          p.completed[String(l)] ??= { stars: 3, timeSec: 60 + l * 7, score: 400 + l * 35, bones: 1 };
        }
        p.daily.streak = Math.max(p.daily.streak, 3);
        p.daily.bestStreak = Math.max(p.daily.bestStreak, 5);
      }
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

  // Memo/cache puzzle theo màn+seed: không sinh lại mỗi re-render (mục 13).
  const currentLevel = screen.name === 'level' ? screen.level : null;
  const levelPuzzle = useMemo(
    () => (currentLevel !== null ? puzzleForLevel(currentLevel) : null),
    [currentLevel],
  );
  const daily = useMemo(
    () => (screen.name === 'daily' ? dailyPuzzle(new Date()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen.name, todayKey],
  );

  // Sinh trước màn kế ở nền để bấm "Màn tiếp theo" là vào ngay.
  useEffect(() => {
    if (!loaded) return;
    prefetchLevel(currentLevel !== null ? currentLevel + 1 : progress.unlockedLevel);
  }, [loaded, currentLevel, progress.unlockedLevel]);

  const handleWinLevel = useCallback(
    (level: number, r: WinResult) => {
      levelsSinceAd.current += 1;
      update((p) => {
        const prev = p.completed[String(level)];
        p.completed[String(level)] = {
          stars: Math.max(prev?.stars ?? 0, r.stars),
          timeSec: prev ? Math.min(prev.timeSec, r.timeSec) : r.timeSec,
          score: Math.max(prev?.score ?? 0, r.score),
          bones: Math.max(prev?.bones ?? 0, r.bonesCollected),
        };
        p.unlockedLevel = Math.max(p.unlockedLevel, Math.min(level + 1, TOTAL_LEVELS));
        p.stats.played += 1;
        p.stats.won += 1;
        p.stats.totalTimeSec += r.timeSec;
        p.stats.bonesCollected += r.bonesCollected;
        p.stats.bestScore = Math.max(p.stats.bestScore, r.score);
        return p;
      });
    },
    [update],
  );

  const handleWinDaily = useCallback(
    (r: WinResult) => {
      update((p) => {
        if (!p.daily.completedKeys.includes(todayKey)) {
          const yesterday = dateKey(new Date(Date.now() - 86400000));
          p.daily.streak = p.daily.lastCompletedKey === yesterday ? p.daily.streak + 1 : 1;
          p.daily.bestStreak = Math.max(p.daily.bestStreak, p.daily.streak);
          p.daily.lastCompletedKey = todayKey;
          p.daily.completedKeys.push(todayKey);
          const gift = streakGift(p.daily.streak);
          if (gift) p.hints += gift;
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
    premium: progress.monetization.premium,
    // Tự X chỉ có hiệu lực sau mốc mở khóa; cài đặt đã lưu của người chơi cũ
    // giữ nguyên và tự bật lại khi qua mốc (mục 6).
    settings: { ...progress.settings, autoX: progress.settings.autoX && autoXUnlocked },
    autoXUnlocked,
    autoXUnlockLevel: AUTO_X_UNLOCK_LEVEL,
    onConsumeHint: () => update((p) => ({ ...p, hints: Math.max(0, p.hints - 1) })),
    onToggleAutoX: () => {
      if (!autoXUnlocked) return;
      update((p) => ({ ...p, settings: { ...p.settings, autoX: !p.settings.autoX } }));
    },
    onExit: () => setScreen({ name: 'home' }),
  };

  const screenKey = screen.name === 'level' ? `level-${screen.level}-${gameNonce}` : screen.name === 'daily' ? `daily-${todayKey}-${gameNonce}` : screen.name;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Entrance key={screenKey} distance={26} style={styles.screenTransition}>
      {screen.name === 'home' && (
        <HomeScreen
          progress={progress}
          dailyDoneToday={dailyDoneToday}
          onPlayLevel={(level) => {
            setGameNonce((x) => x + 1);
            setScreen({ name: 'level', level });
          }}
          onPlayDaily={() => {
            setGameNonce((x) => x + 1);
            setScreen({ name: 'daily' });
          }}
          onOpenPaywall={() => setScreen({ name: 'paywall' })}
          onToggleSetting={(k) => {
            if (k === 'autoX' && !autoXUnlocked) return;
            update((p) => ({ ...p, settings: { ...p.settings, [k]: !p.settings[k] } }));
          }}
        />
      )}
      {screen.name === 'paywall' && (
        <PaywallScreen
          premium={progress.monetization.premium}
          removeAds={progress.monetization.removeAds}
          onPurchased={(kind) =>
            update((p) => ({
              ...p,
              monetization: {
                premium: p.monetization.premium || kind === 'premium',
                removeAds: p.monetization.removeAds || kind === 'removeAds',
              },
            }))
          }
          onExit={() => setScreen({ name: 'home' })}
        />
      )}
      {screen.name === 'level' && levelPuzzle && (
        <GameScreen
          key={`level-${screen.level}-${gameNonce}`}
          puzzle={levelPuzzle}
          title={`Màn ${screen.level}`}
          subtitle={`${levelPuzzle.size}×${levelPuzzle.size} • ${levelPuzzle.difficulty.label} • 3 tim`}
          isTutorial={screen.level === 1}
          demoPrefillDogs={initial.demoPrefill}
          demoWin={initial.demoWin}
          interstitialDue={shouldShowInterstitialStub({
            level: screen.level,
            levelsSinceLastAd: levelsSinceAd.current,
            secondsSinceLastAd: (Date.now() - lastAdAt.current) / 1000,
            removeAds: progress.monetization.removeAds,
            premium: progress.monetization.premium,
          })}
          onWin={(r) => handleWinLevel(screen.level, r)}
          onNext={
            screen.level < TOTAL_LEVELS
              ? () => {
                  if (levelsSinceAd.current >= 3) {
                    levelsSinceAd.current = 0;
                    lastAdAt.current = Date.now();
                  }
                  setGameNonce((x) => x + 1);
                  setScreen({ name: 'level', level: screen.level + 1 });
                }
              : undefined
          }
          {...commonGameProps}
        />
      )}
      {screen.name === 'daily' && daily && (
        <GameScreen
          key={`daily-${todayKey}-${gameNonce}`}
          puzzle={daily}
          title="Thử thách hôm nay"
          subtitle={`${todayKey} • Chuỗi ${progress.daily.streak} ngày • Quà mốc ngày 4 & 7`}
          demoPrefillDogs={initial.demoPrefill}
          onWin={handleWinDaily}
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
