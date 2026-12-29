// Điểm / combo / khen (đợt 2 mục 8).
//
// Phiên bản điểm v2 (29/12/2026): điểm chó đúng theo bậc suy luận của nước
// đi thay cho +10 phẳng; combo chuỗi hành động đúng liên tiếp cộng thêm;
// thưởng thời gian hạ xuống mức phụ (trần 50). Kỷ lục điểm cũ (v1) giữ
// nguyên trong storage — xem README.

import type { LogicTier } from './puzzle';

/** Điểm cơ bản cho một chú chó đúng, theo bậc solver của nước đi. */
export const DOG_POINTS_BY_TIER: Record<LogicTier, number> = {
  1: 10, // nước hiển nhiên (single)
  2: 25, // vùng↔hàng/cột
  3: 45, // khóa tập / giao chạm
  4: 70, // chuỗi suy luận
};

export const BONE_POINTS = 50;

/** Bàn Xương Vàng đặc biệt (đợt 3 mục 9+11): xương đáng giá gấp đôi… */
export const SPECIAL_BONE_POINTS = 100;
/** …cộng thưởng thắng bàn đặc biệt, và quà công cụ theo số xương (retention.ts). */
export const SPECIAL_WIN_BONUS = 250;

/**
 * Điểm combo cộng thêm cho hành động đúng thứ `combo` liên tiếp
 * (combo tính sau khi đã cộng hành động hiện tại). Hành động đầu +0,
 * leo dần và trần +20 để combo không nuốt điểm suy luận.
 */
export function comboBonus(combo: number): number {
  if (combo < 2) return 0;
  return Math.min(20, (combo - 1) * 2);
}

export interface Praise {
  /** Bậc khen 1–5 (âm thanh praise1–5 leo thang tương ứng). */
  tier: 1 | 2 | 3 | 4 | 5;
  text: string;
}

const PRAISE_LADDER: { atCombo: number; tier: Praise['tier']; text: string }[] = [
  { atCombo: 3, tier: 1, text: 'Tốt lắm!' },
  { atCombo: 5, tier: 2, text: 'Giỏi quá!' },
  { atCombo: 7, tier: 3, text: 'Xuất sắc!' },
  { atCombo: 10, tier: 4, text: 'Đỉnh cao!' },
  { atCombo: 14, tier: 5, text: 'Huyền thoại!' },
];

/** Chữ khen khi combo chạm đúng mốc (không khen lặp ở mọi hành động). */
export function praiseForCombo(combo: number): Praise | null {
  const hit = PRAISE_LADDER.find((p) => p.atCombo === combo);
  return hit ? { tier: hit.tier, text: hit.text } : null;
}

/**
 * Thưởng thời gian mức phụ: tối đa 50 điểm, chỉ còn ý nghĩa phân hạng
 * giữa hai lần chơi sạch như nhau — không áp đảo điểm suy luận nữa.
 */
export function timeBonus(size: number, elapsedSec: number): number {
  return Math.min(50, Math.max(0, Math.floor((size * 40 - elapsedSec) / 4)));
}

export function heartsBonus(heartsLeft: number): number {
  return heartsLeft * 30;
}

/**
 * Sao theo tim còn; dùng gợi ý/chỉ chỗ/công cụ/cứu hộ trong màn thì trần
 * 2 sao (giữ giá trị 3 sao cho lần chơi tự lực).
 */
export function starsFor(
  heartsLeft: number,
  toolCapped: boolean,
  maxHearts = 3,
): number {
  // Theo số tim đã mất: bàn đặc biệt 1 tim thắng sạch vẫn được 3 sao.
  const lost = Math.max(0, maxHearts - heartsLeft);
  const byHearts = lost === 0 ? 3 : lost === 1 ? 2 : 1;
  return toolCapped ? Math.min(2, byHearts) : byHearts;
}
