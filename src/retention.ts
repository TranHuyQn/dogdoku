// Giữ chân dài hạn + độ khó động (đợt 3 mục 9, 10, 14) — logic thuần,
// không phụ thuộc React Native để kiểm chứng độc lập bằng script.
// Không bot xếp hạng, không percent giả, không bình luận giả: mọi con số
// hiển thị đều từ tiến trình thật của người chơi.

import { bandForLevel, type ReliefMode } from './game/puzzle';
import { DOG_PALETTES } from './theme';
import type { Progress, ToolKind } from './storage';

// ---------------------------------------------------------------------------
// Ngày tháng (yyyy-mm-dd, giờ địa phương)
// ---------------------------------------------------------------------------

export function addDaysKey(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + delta);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Số ngày từ `fromKey` tới `toKey` (âm nếu toKey sớm hơn). */
export function diffDaysKey(fromKey: string, toKey: string): number {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  const a = new Date(y1, m1 - 1, d1).getTime();
  const b = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((b - a) / 86400000);
}

export function monthKeyOf(key: string): string {
  return key.slice(0, 7);
}

// ---------------------------------------------------------------------------
// Đóng băng streak daily: 1 lần/tháng, tự động dùng khi lỡ đúng 1 ngày
// ---------------------------------------------------------------------------

export interface FreezeOutcome {
  /** Ngày vừa được đóng băng (hôm qua), nếu có. */
  frozenKey: string | null;
  /** Chuỗi đã đứt hẳn (lỡ quá 1 ngày hoặc hết lượt đóng băng tháng này). */
  streakReset: boolean;
  changed: boolean;
}

/**
 * Áp dụng khi mở app: nếu hôm qua lỡ daily nhưng hôm kia đã thắng và lượt
 * đóng băng của tháng chứa ngày lỡ còn nguyên, chuỗi được giữ (không tăng).
 * Lỡ từ 2 ngày trở lên thì không tốn lượt đóng băng vô ích — chuỗi về 0,
 * kỷ lục giữ nguyên.
 */
export function applyDailyFreeze(p: Progress, todayKey: string): FreezeOutcome {
  const last = p.daily.lastCompletedKey;
  if (!last || p.daily.streak <= 0) return { frozenKey: null, streakReset: false, changed: false };
  const gap = diffDaysKey(last, todayKey);
  if (gap <= 1) return { frozenKey: null, streakReset: false, changed: false };
  const yesterday = addDaysKey(todayKey, -1);
  if (gap === 2 && p.daily.freeze.usedMonthKey !== monthKeyOf(yesterday)) {
    p.daily.freeze.usedMonthKey = monthKeyOf(yesterday);
    if (!p.daily.freeze.frozenKeys.includes(yesterday)) {
      p.daily.freeze.frozenKeys.push(yesterday);
    }
    return { frozenKey: yesterday, streakReset: false, changed: true };
  }
  p.daily.streak = 0;
  return { frozenKey: null, streakReset: true, changed: true };
}

/** Lượt đóng băng của tháng hiện tại còn không (để hiển thị trạng thái). */
export function freezeAvailableThisMonth(p: Progress, todayKey: string): boolean {
  return p.daily.freeze.usedMonthKey !== monthKeyOf(todayKey);
}

/**
 * Chuỗi daily sau khi thắng hôm nay: nối tiếp nếu hôm qua đã thắng, hoặc
 * hôm qua được đóng băng và hôm kia đã thắng; còn lại bắt đầu lại từ 1.
 */
export function dailyStreakAfterWin(p: Progress, todayKey: string): number {
  const yesterday = addDaysKey(todayKey, -1);
  if (p.daily.lastCompletedKey === yesterday) return p.daily.streak + 1;
  if (
    p.daily.freeze.frozenKeys.includes(yesterday) &&
    p.daily.lastCompletedKey === addDaysKey(todayKey, -2)
  ) {
    return p.daily.streak + 1;
  }
  return 1;
}

// ---------------------------------------------------------------------------
// Độ khó động minh bạch (mục 9)
// ---------------------------------------------------------------------------

export interface ReliefDecision {
  mode: ReliefMode;
  reason: string;
}

/**
 * Relief cho màn biên (frontier, chưa qua): thua 2 lần liên tiếp hoặc quay
 * lại sau >= 3 ngày. Màn thường được sinh lại dễ hơn một bậc; màn
 * Khó/Siêu khó/Xương Vàng giữ nguyên bàn nhưng cho sẵn 1 chó đúng — nhãn
 * độ khó của màn không bị nói dối. Lý do luôn hiển thị cho người chơi.
 */
export function reliefForLevel(p: Progress, level: number): ReliefDecision | null {
  const isFrontier = level === p.unlockedLevel && !p.completed[String(level)];
  if (!isFrontier) return null;
  const band = bandForLevel(level);
  const mode: ReliefMode = band === 'normal' ? 'easier' : 'givenDog';
  if (p.dynamic.consecutiveLosses >= 2) {
    return {
      mode,
      reason:
        mode === 'easier'
          ? `Bạn đã thua ${p.dynamic.consecutiveLosses} lần liên tiếp — màn này đã được giảm độ khó một bậc.`
          : `Bạn đã thua ${p.dynamic.consecutiveLosses} lần liên tiếp — một chú chó đã được đặt sẵn giúp bạn.`,
    };
  }
  if (p.dynamic.warmupPending) {
    return {
      mode,
      reason:
        mode === 'easier'
          ? `Chào mừng quay lại sau ${p.dynamic.warmupDays} ngày — màn khởi động này dễ hơn một bậc.`
          : `Chào mừng quay lại sau ${p.dynamic.warmupDays} ngày — một chú chó đã được đặt sẵn giúp bạn khởi động.`,
    };
  }
  return null;
}

/**
 * Khi mở app: ghi nhận ngày hoạt động, bật bàn khởi động nếu vắng >= 3 ngày.
 * Trả về số ngày vắng (0 nếu không phải quay lại sau thời gian dài).
 */
export function noteAppOpen(p: Progress, todayKey: string): number {
  const last = p.dynamic.lastActiveKey;
  let awayDays = 0;
  if (last && last !== todayKey) {
    awayDays = diffDaysKey(last, todayKey);
    if (awayDays >= 3 && !p.completed[String(p.unlockedLevel)]) {
      p.dynamic.warmupPending = true;
      p.dynamic.warmupDays = awayDays;
    } else {
      awayDays = 0;
    }
  }
  p.dynamic.lastActiveKey = todayKey;
  return awayDays;
}

// ---------------------------------------------------------------------------
// Bàn Xương Vàng đặc biệt: thưởng theo số xương nhặt được (mục 9 + 11)
// ---------------------------------------------------------------------------

/**
 * Quà công cụ khi thắng bàn đặc biệt lần đầu: nền +2 gợi ý, +1 chuột,
 * +1 hồi tim; nhặt từ nửa số xương thêm +1 gợi ý, nhặt đủ xương thêm
 * +1 chuột và +1 mảnh tranh (mảnh tính ở grantPieces).
 */
export function specialReward(
  bonesCollected: number,
  bonesTotal: number,
): Partial<Record<ToolKind, number>> {
  const reward: Partial<Record<ToolKind, number>> = { hint: 2, mouse: 1, heal: 1 };
  if (bonesTotal > 0 && bonesCollected * 2 >= bonesTotal) reward.hint = 3;
  if (bonesTotal > 0 && bonesCollected >= bonesTotal) reward.mouse = 2;
  return reward;
}

export function toolRewardText(reward: Partial<Record<ToolKind, number>>): string {
  const parts = [
    reward.hint ? `+${reward.hint} gợi ý` : null,
    reward.mouse ? `+${reward.mouse} chuột` : null,
    reward.heal ? `+${reward.heal} hồi tim` : null,
  ].filter(Boolean);
  return parts.join(', ');
}

// ---------------------------------------------------------------------------
// Bộ sưu tập tranh chó theo mảnh (mục 14): 9 tranh gốc × 4 mảnh
// ---------------------------------------------------------------------------

export const PIECES_PER_PICTURE = 4;

export interface CollectionPicture {
  variant: number;
  breed: string;
  title: string;
}

const PICTURE_TITLES = [
  'Nắng sớm ngoài sân',
  'Mây bông buổi chiều',
  'Tai dài nghe gió',
  'Bạn vàng trung thành',
  'Mắt xanh ngày lạnh',
  'Đốm nhỏ tinh nghịch',
  'Đuôi cong đón khách',
  'Mặt nhăn dễ thương',
  'Mũi thính tìm xương',
];

export const COLLECTION_PICTURES: CollectionPicture[] = PICTURE_TITLES.map(
  (title, variant) => ({
    variant,
    breed: DOG_PALETTES[variant].breed,
    title,
  }),
);

export const TOTAL_PIECES = COLLECTION_PICTURES.length * PIECES_PER_PICTURE;

export interface CollectionState {
  /** Số tranh đã mở trọn. */
  unlockedPictures: number;
  /** Mảnh của tranh đang ghép dở (0..3), -1 nếu đã đủ bộ. */
  currentPieces: number;
  complete: boolean;
}

export function collectionState(pieces: number): CollectionState {
  const clamped = Math.max(0, Math.min(TOTAL_PIECES, pieces));
  return {
    unlockedPictures: Math.floor(clamped / PIECES_PER_PICTURE),
    currentPieces:
      clamped >= TOTAL_PIECES ? -1 : clamped % PIECES_PER_PICTURE,
    complete: clamped >= TOTAL_PIECES,
  };
}

/**
 * Cộng mảnh tranh; mảnh thừa khi đã đủ bộ đổi thành +1 gợi ý mỗi mảnh để
 * phần thưởng không bao giờ vô nghĩa. Trả về số gợi ý quy đổi.
 */
export function grantPieces(p: Progress, count: number): number {
  const before = p.collection.pieces;
  p.collection.pieces = Math.min(TOTAL_PIECES, before + count);
  return Math.max(0, before + count - TOTAL_PIECES);
}

export function pieceRewardText(piecesBefore: number, count: number): string {
  if (count <= 0) return '';
  if (piecesBefore >= TOTAL_PIECES) return `+${count} gợi ý (bộ sưu tập đã đủ)`;
  return `+${count} mảnh tranh chó`;
}

// ---------------------------------------------------------------------------
// Sự kiện mùa đơn giản (mục 14): trang trí nhẹ theo tháng, mảnh sự kiện/tháng
// ---------------------------------------------------------------------------

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

export interface Season {
  key: SeasonKey;
  name: string;
  description: string;
  accessory: 'flower' | 'sunhat' | 'leaf' | 'scarf';
  soft: string;
  accent: string;
}

export function seasonForDate(date: Date): Season {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) {
    return {
      key: 'spring',
      name: 'Mùa xuân hoa nở',
      description: 'Chó đội hoa nhỏ — thắng màn mới hoặc daily tháng này nhận +1 mảnh sự kiện.',
      accessory: 'flower',
      soft: '#FBE7ED',
      accent: '#C27BA0',
    };
  }
  if (month >= 6 && month <= 8) {
    return {
      key: 'summer',
      name: 'Mùa hè nắng vàng',
      description: 'Chó đội mũ nắng — thắng màn mới hoặc daily tháng này nhận +1 mảnh sự kiện.',
      accessory: 'sunhat',
      soft: '#F7EBC8',
      accent: '#B9822E',
    };
  }
  if (month >= 9 && month <= 11) {
    return {
      key: 'autumn',
      name: 'Mùa thu lá rơi',
      description: 'Chó cài lá thu — thắng màn mới hoặc daily tháng này nhận +1 mảnh sự kiện.',
      accessory: 'leaf',
      soft: '#F7E3D8',
      accent: '#CE7E5F',
    };
  }
  return {
    key: 'winter',
    name: 'Mùa đông ấm áp',
    description: 'Chó quàng khăn ấm — thắng màn mới hoặc daily tháng này nhận +1 mảnh sự kiện.',
    accessory: 'scarf',
    soft: '#DCEBF2',
    accent: '#64748F',
  };
}

/** Mảnh sự kiện tháng này còn chưa nhận không. */
export function eventPieceAvailable(p: Progress, todayKey: string): boolean {
  return p.collection.eventPieceMonthKey !== monthKeyOf(todayKey);
}

// ---------------------------------------------------------------------------
// Lịch quà streak chu kỳ 7 ngày (mục 14) — khớp quà đợt 2 đã cấp:
// ngày 4: +2 gợi ý +1 chuột; ngày 7 (và mỗi 7 ngày): +5 gợi ý +1 chuột
// +1 hồi tim. Các ngày còn lại giữ chuỗi, không quà công cụ.
// ---------------------------------------------------------------------------

export interface GiftDay {
  day: number;
  text: string;
  hasGift: boolean;
}

export const GIFT_CALENDAR: GiftDay[] = [
  { day: 1, text: 'Giữ chuỗi', hasGift: false },
  { day: 2, text: 'Giữ chuỗi', hasGift: false },
  { day: 3, text: 'Giữ chuỗi', hasGift: false },
  { day: 4, text: '+2 gợi ý, +1 chuột', hasGift: true },
  { day: 5, text: 'Giữ chuỗi', hasGift: false },
  { day: 6, text: 'Giữ chuỗi', hasGift: false },
  { day: 7, text: '+5 gợi ý, +1 chuột, +1 hồi tim', hasGift: true },
];

/** Ô lịch của chuỗi hiện tại (1–7), 0 nếu chưa có chuỗi. */
export function giftCycleDay(streak: number): number {
  return streak <= 0 ? 0 : ((streak - 1) % 7) + 1;
}
