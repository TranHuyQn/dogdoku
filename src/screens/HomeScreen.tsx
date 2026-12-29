import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { COLORS, REGION_PALETTES } from '../theme';
import { Dog, DogSilhouette, GoldenBone } from '../components/Dog';
import { SeasonalAccessory } from '../components/Seasonal';
import {
  AnimatedPressable,
  Backdrop,
  ChunkyButton,
  Entrance,
  FlameIcon,
  IdleBob,
  LockIcon,
  SparkleIcon,
} from '../components/ui';
import {
  bandForLevel,
  bandLabel,
  dailySizeForProgress,
  dateKey,
  difficultyForLevel,
  sizeForLevel,
} from '../game/puzzle';
import {
  COLLECTION_PICTURES,
  collectionState,
  eventPieceAvailable,
  freezeAvailableThisMonth,
  GIFT_CALENDAR,
  giftCycleDay,
  PIECES_PER_PICTURE,
  seasonForDate,
  TOTAL_PIECES,
} from '../retention';
import {
  AUTO_X_UNLOCK_LEVEL,
  DRAFT_UNLOCK_LEVEL,
  HEAL_UNLOCK_LEVEL,
  isAutoXUnlocked,
  MOUSE_UNLOCK_LEVEL,
  type Progress,
} from '../storage';

interface Props {
  progress: Progress;
  dailyDoneToday: boolean;
  premiumGiftNotice?: string | null;
  /** Độ khó động ở màn biên (thua 2 lần / quay lại sau >= 3 ngày). */
  reliefNotice?: string | null;
  /** Thông báo đóng băng streak / chào mừng quay lại khi mở app. */
  retentionNotice?: string | null;
  onPlayLevel: (level: number) => void;
  onPlayDaily: () => void;
  onOpenPaywall: () => void;
  onToggleSetting: (key: 'music' | 'sfx' | 'haptics' | 'autoX') => void;
}

/** Campaign gốc 60 màn; từ màn 61 campaign vô hạn theo seed + băng độ khó. */
export const TOTAL_LEVELS = 60;

export default function HomeScreen(props: Props) {
  const p = props.progress;
  const completedCount = Object.keys(p.completed).length;
  const totalStars = Object.values(p.completed).reduce((a, r) => a + r.stars, 0);
  const playLevel = Math.max(1, p.unlockedLevel);
  const playBand = bandForLevel(playLevel);
  const playBandText =
    playBand === 'special'
      ? 'Bàn XƯƠNG VÀNG • 1 tim • được bỏ qua'
      : playBand === 'super'
        ? 'Màn SIÊU KHÓ'
        : playBand === 'hard'
          ? 'Màn KHÓ'
          : // Màn thường từ 28 luôn ở băng "Vừa" (trần điểm 94, sàn thực tế
            // >= 78) — không sinh bàn nặng chỉ để lấy nhãn ở màn hình chính.
            playLevel <= 27
            ? difficultyForLevel(playLevel)
            : 'Vừa';
  const visibleMaxLevel = Math.max(TOTAL_LEVELS, p.unlockedLevel + 11);
  // Lưới chọn màn không nặng vô hạn: quá 180 ô thì hiện 1–60 + quanh màn biên.
  const levelList =
    visibleMaxLevel <= 180
      ? Array.from({ length: visibleMaxLevel }, (_, i) => i + 1)
      : [
          ...Array.from({ length: TOTAL_LEVELS }, (_, i) => i + 1),
          ...Array.from(
            { length: 120 },
            (_, i) => p.unlockedLevel - 108 + i,
          ),
        ];
  const today = new Date();
  const todayKey = dateKey(today);
  const season = seasonForDate(today);
  const collection = collectionState(p.collection.pieces);
  const dailySize = dailySizeForProgress(p.unlockedLevel, today);
  const giftDay = giftCycleDay(p.daily.streak);
  const historyEntries = Object.entries(p.daily.history)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 7);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          if (!alive) return;
          setBlink(true);
          setTimeout(() => alive && setBlink(false), 150);
          schedule();
        },
        2400 + Math.random() * 1800,
      );
    };
    schedule();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <View style={styles.root}>
      <Backdrop variant="home" />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Entrance style={styles.heroWrap}>
          <View style={styles.hero}>
            <View style={styles.heroDogs}>
              <IdleBob delay={260} distance={6} rotate={2.4} style={styles.heroDogSide}>
                <Dog variant={0} size={82} blink={blink} />
              </IdleBob>
              <IdleBob delay={0} distance={9} rotate={1.6} style={styles.heroDogCenter}>
                <View style={styles.heroDogWrap}>
                  <Dog variant={3} size={104} blink={blink} />
                  <SeasonalAccessory season={season} size={104} />
                </View>
              </IdleBob>
              <IdleBob delay={520} distance={6} rotate={2.4} style={styles.heroDogSide}>
                <Dog variant={6} size={82} blink={blink} />
              </IdleBob>
            </View>
            <Text style={styles.logo}>
              <Text style={styles.logoDog}>Dog</Text>
              <Text style={styles.logoDoku}>doku</Text>
            </Text>
            <Text style={styles.tagline}>
              Đưa mỗi chú chó về đúng vùng màu của mình — không chạm nhau, kể cả chéo!
            </Text>
            <View style={styles.bonePill}>
              <IdleBob distance={3} rotate={5}>
                <GoldenBone size={30} />
              </IdleBob>
              <Text style={styles.boneText}>Đặt chó cạnh xương vàng để nhặt +500 điểm</Text>
              <SparkleIcon size={18} />
            </View>
            <View style={[styles.seasonPill, { backgroundColor: season.soft }]}>
              <Text style={[styles.seasonText, { color: season.accent }]}>
                {season.name} • {eventPieceAvailable(p, todayKey)
                  ? 'thắng màn mới/daily tháng này: +1 mảnh sự kiện'
                  : 'đã nhận mảnh sự kiện tháng này'}
              </Text>
            </View>
          </View>
        </Entrance>

        <Entrance delay={70} style={styles.fullWidth}>
          <ChunkyButton
            label={`Chơi màn ${playLevel} • ${sizeForLevel(playLevel)}×${sizeForLevel(playLevel)} • ${playBandText}`}
            onPress={() => props.onPlayLevel(playLevel)}
            style={styles.playBtn}
            textStyle={styles.playBtnText}
          />
          {props.reliefNotice && <Text style={styles.reliefNotice}>{props.reliefNotice}</Text>}
          {props.retentionNotice && (
            <Text style={styles.reliefNotice}>{props.retentionNotice}</Text>
          )}
        </Entrance>

        <Entrance delay={130} style={styles.fullWidth}>
          <View style={styles.rowCards}>
            <AnimatedPressable style={[styles.cardOuter, styles.dailyCard]} innerStyle={styles.cardInner} onPress={props.onPlayDaily}>
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTitle}>Thử thách hôm nay</Text>
                <FlameIcon size={25} />
              </View>
              <Text style={styles.cardText}>
                {props.dailyDoneToday
                  ? 'Đã hoàn thành hôm nay. Mai quay lại nhé!'
                  : `Bàn ${dailySize}×${dailySize} theo tiến trình của bạn, chơi offline.`}
              </Text>
              <Text style={styles.streak}>
                Chuỗi ngày: {p.daily.streak} (kỷ lục {p.daily.bestStreak}) • Quà mốc ngày 4 & 7
                {'\n'}Đóng băng streak:{' '}
                {freezeAvailableThisMonth(p, todayKey)
                  ? 'còn 1 lượt tháng này (tự dùng khi lỡ 1 ngày)'
                  : 'đã dùng tháng này'}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable style={[styles.cardOuter, styles.premiumCard]} innerStyle={styles.cardInner} onPress={props.onOpenPaywall}>
              <View style={styles.cardTitleRow}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  {p.monetization.premium
                    ? 'Premium đang bật'
                    : p.monetization.removeAds
                      ? 'Đã xóa quảng cáo'
                      : 'Premium / Xóa quảng cáo'}
                </Text>
                <SparkleIcon size={22} />
              </View>
              <Text style={styles.cardText}>
                {p.monetization.premium
                  ? 'Không quảng cáo xen kẽ, quà công cụ mỗi ngày, nhân đôi điểm miễn phí.'
                  : 'Premium: bỏ quảng cáo xen kẽ, quà công cụ hằng ngày, nhân đôi điểm miễn phí. Quảng cáo xen kẽ có trần rõ ràng: tối đa 1 lần mỗi 3 màn, chỉ từ màn 10.'}
              </Text>
              {props.premiumGiftNotice && (
                <Text style={styles.streak}>{props.premiumGiftNotice}</Text>
              )}
            </AnimatedPressable>
          </View>
        </Entrance>

        <Entrance delay={190} style={styles.fullWidth}>
          <View style={styles.statsCard}>
            <Stat label="Màn đã qua" value={`${completedCount}`} />
            <Stat label="Sao" value={`${totalStars}`} />
            <Stat
              label={`Chuỗi thắng • kỷ lục ${p.winStreak.best}`}
              value={`${p.winStreak.current}`}
            />
            <Stat label="Gợi ý" value={`${p.hints}`} />
            <Stat label="Xương vàng" value={`${p.stats.bonesCollected}`} />
            <Stat
              label={`Mảnh tranh • ${collection.unlockedPictures}/9 tranh`}
              value={`${p.collection.pieces}/${TOTAL_PIECES}`}
            />
            <Stat label="Điểm cao nhất" value={`${p.stats.bestScore}`} />
            <Stat label="Thời gian chơi" value={`${Math.floor(p.stats.totalTimeSec / 60)} phút`} />
            <Text style={styles.toolsLine}>
              Công cụ: gợi ý/chỉ chỗ {p.hints} lượt • chuột {p.tools.mouse} • hồi tim{' '}
              {p.tools.heal}
              {'\n'}Mở khóa: nháp màn {DRAFT_UNLOCK_LEVEL} • tự X màn {AUTO_X_UNLOCK_LEVEL} •
              chuột màn {MOUSE_UNLOCK_LEVEL} • hồi tim màn {HEAL_UNLOCK_LEVEL}
            </Text>
          </View>
        </Entrance>

        <Text style={styles.sectionTitle}>Chọn màn</Text>
        <View style={styles.grid}>
          {levelList.map((level) => {
            const rec = p.completed[String(level)];
            const lockedLevel = level > p.unlockedLevel;
            const palette = REGION_PALETTES[(level - 1) % REGION_PALETTES.length];
            const band = bandForLevel(level);
            return (
              <LevelCell
                key={level}
                level={level}
                locked={lockedLevel}
                current={level === playLevel && !rec}
                stars={rec?.stars ?? 0}
                badge={bandLabel(band)}
                badgeColor={
                  band === 'super' ? '#B85050' : band === 'special' ? '#B9822E' : '#A85F3E'
                }
                skipped={!!p.special.skipped[String(level)] && !rec}
                colors={lockedLevel ? (['#F7F0E6', '#F1E7DA', '#E7DAC8'] as const) : ([palette.light, palette.base, palette.dark] as const)}
                edge={lockedLevel ? '#BFA98D' : palette.edge}
                onPress={() => props.onPlayLevel(level)}
              />
            );
          })}
        </View>
        <Text style={styles.note}>
          Màn mở khóa tuần tự, từ màn 61 là campaign vô hạn trộn bàn 8/9/10×10. Nhãn KHÓ từ màn
          21 mỗi 5 màn, SIÊU KHÓ từ màn 35 mỗi 10 màn, bàn XƯƠNG VÀNG (1 tim, được bỏ qua) từ
          màn 33 mỗi 5 màn — màn thường không bao giờ là màn khó không nhãn. Mỗi bàn đều có đúng
          một đáp án, giải được bằng logic không cần đoán.
          {visibleMaxLevel > 180
            ? ` Đang hiển thị màn 1–60 và quanh màn biên ${p.unlockedLevel - 108}–${visibleMaxLevel}.`
            : ''}
        </Text>

        <Text style={styles.sectionTitle}>Bộ sưu tập tranh chó</Text>
        <View style={styles.collectionCard}>
          <Text style={styles.cardText}>
            Thắng daily, bàn Xương Vàng hoặc nhận mảnh sự kiện mùa để ghép tranh. Mỗi tranh cần{' '}
            {PIECES_PER_PICTURE} mảnh — đã có {p.collection.pieces}/{TOTAL_PIECES} mảnh, mở{' '}
            {collection.unlockedPictures}/9 tranh.
          </Text>
          <View style={styles.collectionGrid}>
            {COLLECTION_PICTURES.map((pic, i) => {
              const unlockedPic = i < collection.unlockedPictures;
              const isCurrent = i === collection.unlockedPictures && !collection.complete;
              return (
                <View key={pic.variant} style={styles.collectionCell}>
                  <View style={styles.collectionDogWrap}>
                    {unlockedPic || isCurrent ? (
                      <>
                        <View style={{ opacity: unlockedPic ? 1 : 0.45 }}>
                          <Dog variant={pic.variant} size={62} />
                        </View>
                        {unlockedPic && <SeasonalAccessory season={season} size={62} />}
                      </>
                    ) : (
                      <View style={{ opacity: 0.35 }}>
                        <DogSilhouette variant={pic.variant} size={62} placed={false} />
                      </View>
                    )}
                  </View>
                  <Text style={styles.collectionBreed}>{pic.breed}</Text>
                  <Text style={styles.collectionTitle}>
                    {unlockedPic
                      ? pic.title
                      : isCurrent
                        ? `${collection.currentPieces}/${PIECES_PER_PICTURE} mảnh`
                        : 'Chưa mở'}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={[styles.cardText, { marginTop: 8 }]}>{season.description}</Text>
        </View>

        <Text style={styles.sectionTitle}>Lịch quà chuỗi 7 ngày</Text>
        <View style={styles.collectionCard}>
          <View style={styles.giftRow}>
            {GIFT_CALENDAR.map((gift) => (
              <View
                key={gift.day}
                style={[
                  styles.giftCell,
                  gift.hasGift && styles.giftCellHasGift,
                  gift.day === giftDay && styles.giftCellCurrent,
                ]}
              >
                <Text style={styles.giftDay}>Ngày {gift.day}</Text>
                <Text style={styles.giftText}>{gift.text}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.cardText, { marginTop: 8 }]}>
            Chuỗi daily hiện tại: {p.daily.streak} ngày (kỷ lục {p.daily.bestStreak}). Quà ngày 4
            và ngày 7 lặp lại mỗi chu kỳ 7 ngày; đóng băng streak 1 lần/tháng tự giữ chuỗi khi
            lỡ đúng 1 ngày.
          </Text>
          <Text style={[styles.cardTitle, { marginTop: 14 }]}>Lịch sử daily gần đây</Text>
          {historyEntries.length === 0 ? (
            <Text style={styles.cardText}>Chưa có ngày daily nào được ghi lại.</Text>
          ) : (
            historyEntries.map(([key, rec]) => (
              <Text key={key} style={styles.historyLine}>
                {key} • {rec.result === 'won' ? 'Thắng' : 'Thua'} • {rec.size}×{rec.size}
                {rec.result === 'won' ? ` • ${rec.score} điểm • ${rec.timeSec} giây` : ''}
                {p.daily.freeze.frozenKeys.includes(key) ? ' • đã đóng băng' : ''}
              </Text>
            ))
          )}
          {p.daily.freeze.frozenKeys
            .filter((key) => !historyEntries.some(([k]) => k === key))
            .slice(-2)
            .map((key) => (
              <Text key={key} style={styles.historyLine}>
                {key} • Đóng băng streak (giữ chuỗi)
              </Text>
            ))}
        </View>

        <Text style={styles.sectionTitle}>Cài đặt</Text>
        <View style={styles.settingsCard}>
          <SettingRow
            label="Nhạc nền"
            hint="Vòng piano nhẹ gốc của Dogdoku, tạm dừng khi quảng cáo hiện"
            value={p.settings.music}
            onToggle={() => props.onToggleSetting('music')}
          />
          <SettingRow
            label="Hiệu ứng âm thanh"
            hint="Đánh X, đặt chó, khen combo, thắng màn…"
            value={p.settings.sfx}
            onToggle={() => props.onToggleSetting('sfx')}
          />
          <SettingRow
            label="Rung"
            hint="Rung nhẹ khi đặt chó đúng/sai"
            value={p.settings.haptics}
            onToggle={() => props.onToggleSetting('haptics')}
          />
          <SettingRow
            label="Tự đánh dấu X"
            hint={
              isAutoXUnlocked(p)
                ? 'Tiện ích đã mở khóa: tự gạch các ô bị loại trừ quanh chú chó đúng'
                : `Tiện ích mở khóa khi tới màn ${AUTO_X_UNLOCK_LEVEL} — trước đó chạm để gạch X, vuốt để gạch hàng loạt`
            }
            value={isAutoXUnlocked(p) && p.settings.autoX}
            disabled={!isAutoXUnlocked(p)}
            onToggle={() => props.onToggleSetting('autoX')}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function LevelCell(props: {
  level: number;
  locked: boolean;
  current: boolean;
  stars: number;
  badge: string | null;
  badgeColor: string;
  skipped: boolean;
  colors: readonly [string, string, string];
  edge: string;
  onPress: () => void;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!props.current) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [props.current, pulse]);

  return (
    <AnimatedPressable
      disabled={props.locked}
      onPress={props.onPress}
      style={[
        styles.levelCell,
        {
          backgroundColor: props.colors[1],
          opacity: props.locked ? 0.72 : 1,
          shadowColor: props.edge,
        },
      ]}
      innerStyle={styles.levelInner}
    >
      {props.current && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.currentRing,
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] }) }],
            },
          ]}
        />
      )}
      {props.locked ? <LockIcon size={22} /> : <Text style={styles.levelNum}>{props.level}</Text>}
      <Text style={[styles.levelMeta, props.locked && styles.levelMetaLocked]}>
        {props.skipped
          ? 'Đã bỏ qua'
          : `${sizeForLevel(props.level)}×${sizeForLevel(props.level)}`}
      </Text>
      {props.badge && (
        <View style={styles.levelBadge}>
          <Text style={[styles.levelBadgeText, { color: props.badgeColor }]}>{props.badge}</Text>
        </View>
      )}
      {props.stars > 0 && <Text style={styles.levelStars}>{'★'.repeat(props.stars)}</Text>}
    </AnimatedPressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function SettingRow(props: {
  label: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.settingLabel}>{props.label}</Text>
        <Text style={styles.settingHint}>{props.hint}</Text>
      </View>
      <Switch
        value={props.value}
        disabled={props.disabled}
        onValueChange={props.onToggle}
        trackColor={{ true: COLORS.accent, false: '#E3D6C8' }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 16, paddingBottom: 52, alignItems: 'center', width: '100%', maxWidth: 552, alignSelf: 'center' },
  fullWidth: { width: '100%', maxWidth: 520 },
  heroWrap: { width: '100%', maxWidth: 520 },
  hero: { alignItems: 'center', marginTop: 16, paddingTop: 8, position: 'relative' },
  heroDogs: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', minHeight: 104 },
  heroDogSide: { marginHorizontal: -8, marginBottom: 2 },
  heroDogCenter: { zIndex: 2, marginHorizontal: -4 },
  logo: {
    fontSize: 54,
    lineHeight: 62,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  logoDog: { color: '#C47A55' },
  logoDoku: { color: '#64748F' },
  tagline: {
    fontSize: 15.5,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
    maxWidth: 440,
    lineHeight: 22,
  },
  bonePill: {
    backgroundColor: '#FFF7E8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EFE0C8',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    shadowColor: '#9E5B00',
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  boneText: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  playBtn: { marginTop: 20, width: '100%', minHeight: 62 },
  playBtnText: { fontSize: 19 },
  rowCards: { flexDirection: 'row', gap: 10, marginTop: 14, width: '100%' },
  cardOuter: {
    backgroundColor: COLORS.card,
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomWidth: 1,
    shadowColor: '#7A4A22',
    shadowOpacity: 0.04,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 5 },
    elevation: 0,
  },
  dailyCard: { borderBottomColor: COLORS.border },
  premiumCard: { borderBottomColor: COLORS.border },
  cardInner: { padding: 15, minHeight: 142 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  cardTitle: { fontSize: 16.5, fontWeight: '800', color: COLORS.ink },
  cardText: { fontSize: 13, color: COLORS.muted, lineHeight: 18, marginTop: 5 },
  streak: { fontSize: 13, fontWeight: '800', color: COLORS.greenDark, marginTop: 9, lineHeight: 18 },
  statsCard: {
    backgroundColor: COLORS.card,
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    borderRadius: 24,
    padding: 13,
    marginTop: 14,
    width: '100%',
    overflow: 'hidden',
    shadowColor: '#7A4A22',
    shadowOpacity: 0.04,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 5 },
    elevation: 0,
  },
  stat: { width: '33.33%', alignItems: 'center', paddingVertical: 7 },
  statValue: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
  statLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  toolsLine: {
    width: '100%',
    textAlign: 'center',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '700',
    color: COLORS.muted,
    paddingTop: 6,
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.ink,
    alignSelf: 'flex-start',
    marginTop: 24,
    marginBottom: 11,
    width: '100%',
    maxWidth: 520,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', maxWidth: 520 },
  levelCell: {
    width: 58,
    height: 76,
    borderRadius: 17,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    borderBottomWidth: 1,
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 0,
  },
  levelInner: { alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  currentRing: {
    position: 'absolute',
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  levelNum: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  levelMeta: { fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.92)' },
  levelMetaLocked: { color: COLORS.muted },
  levelStars: { fontSize: 11, fontWeight: '800', color: '#FFF7E8' },
  levelBadge: {
    backgroundColor: 'rgba(255,253,249,0.92)',
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginTop: 2,
  },
  levelBadgeText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.2 },
  heroDogWrap: { position: 'relative', width: 104, height: 104 },
  seasonPill: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  seasonText: { fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  reliefNotice: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: COLORS.greenDark,
    textAlign: 'center',
  },
  collectionCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 24,
    padding: 15,
    width: '100%',
    maxWidth: 520,
  },
  collectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  collectionCell: {
    width: '31.5%',
    alignItems: 'center',
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  collectionDogWrap: { position: 'relative', width: 62, height: 62 },
  collectionBreed: { fontSize: 13, fontWeight: '800', color: COLORS.ink, marginTop: 2 },
  collectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 14,
  },
  giftRow: { flexDirection: 'row', gap: 5 },
  giftCell: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 2,
    minHeight: 64,
  },
  giftCellHasGift: { backgroundColor: '#FFF3D6', borderColor: '#EFE0C8' },
  giftCellCurrent: { borderColor: COLORS.accent, borderWidth: 2 },
  giftDay: { fontSize: 11, fontWeight: '900', color: COLORS.ink },
  giftText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 12,
    marginTop: 3,
  },
  historyLine: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.muted,
    lineHeight: 19,
    marginTop: 3,
  },
  note: { fontSize: 13, color: COLORS.muted, marginTop: 11, maxWidth: 520, lineHeight: 18, fontWeight: '600' },
  settingsCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    borderRadius: 24,
    padding: 16,
    width: '100%',
    maxWidth: 520,
    gap: 15,
    overflow: 'hidden',
    shadowColor: '#7A4A22',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingLabel: { fontSize: 15.5, fontWeight: '800', color: COLORS.ink },
  settingHint: { fontSize: 12.5, color: COLORS.muted, lineHeight: 17 },
});
