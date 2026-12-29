// Monetization STUBS for v1 — no real ad/IAP SDK is integrated yet.
// Placements follow the phase-1 lessons: rewarded ads are the primary,
// player-chosen format (revive hearts / earn tool charges / double score), and
// Premium (đợt 2 mục 12) = no interstitials + daily tool gift + free double
// score — NOT unlimited hints/revives, so the game keeps its pressure.
// interstitials have an honest, hard cap instead of "after almost every
// level from level ~20". A yearly subscription AND a one-time Remove Ads
// purchase are offered (the competitor has no one-time option).
// Pricing (researched 28/12/2026, see nghien-cuu-gia.md): US base prices
// Premium $9.99/year + $1.99/month, Remove Ads $14.99 one-time (= 1.5x the
// yearly price). No weekly plan on purpose. Vietnam prices below are set at
// ~38% of US (purchasing-power pricing, NOT store FX conversion) and must be
// overridden per-country in App Store Connect / Play Console at launch.
// To go live: create the products in App Store Connect / Play Console, then
// wire RevenueCat (subs + remove-ads) and AdMob (rewarded + interstitial)
// behind these functions. See README "Việc còn thiếu trước khi lên store".

export const AD_CONFIG = {
  /** Interstitials never show before this level. */
  interstitialMinLevel: 10,
  /** At most one interstitial per this many completed levels. */
  interstitialEveryLevels: 3,
  /** At least this many seconds between interstitials. */
  interstitialMinIntervalSec: 180,
  /** Rewarded revive grants this many hearts. */
  reviveHearts: 2,
  /** Rescue cap per level (đợt 2 mục 12): at most 2 rewarded revives. */
  reviveMaxPerLevel: 2,
} as const;

export const PRODUCTS = {
  premiumYearly: {
    id: 'dogdoku.premium.yearly',
    title: 'Dogdoku Premium (1 năm)',
    priceLabel: '99.000đ/năm',
    perks: [
      'Không quảng cáo xen kẽ',
      'Quà công cụ hằng ngày: +1 gợi ý, +1 chuột, +1 hồi tim',
      'Nhân đôi điểm miễn phí, không xem quảng cáo',
      'Huy hiệu Premium',
    ],
  },
  premiumMonthly: {
    id: 'dogdoku.premium.monthly',
    title: 'Dogdoku Premium (1 tháng)',
    priceLabel: '19.000đ/tháng',
    perks: [
      'Không quảng cáo xen kẽ',
      'Quà công cụ hằng ngày: +1 gợi ý, +1 chuột, +1 hồi tim',
      'Nhân đôi điểm miễn phí, không xem quảng cáo',
    ],
  },
  removeAds: {
    id: 'dogdoku.removeads',
    title: 'Xóa quảng cáo (mua đứt)',
    priceLabel: '149.000đ một lần',
    perks: ['Xóa vĩnh viễn quảng cáo xen kẽ', 'Vẫn xem quảng cáo thưởng khi bạn muốn'],
  },
} as const;

export type RewardPlacement = 'revive' | 'hint' | 'mouse' | 'heal' | 'double-score';

/**
 * STUB: simulates a rewarded ad. Resolves true after a short delay as if the
 * player watched it. Replace with AdMob rewarded when ad unit IDs exist.
 */
export function showRewardedAdStub(_placement: RewardPlacement): Promise<boolean> {
  return new Promise((resolve) => setTimeout(() => resolve(true), 900));
}

/**
 * STUB: decides whether an interstitial may show under the honest cap.
 * Returns true only if every cap condition passes and the player has not
 * bought Remove Ads / Premium.
 */
export function shouldShowInterstitialStub(args: {
  level: number;
  levelsSinceLastAd: number;
  secondsSinceLastAd: number;
  removeAds: boolean;
  premium: boolean;
}): boolean {
  if (args.removeAds || args.premium) return false;
  if (args.level < AD_CONFIG.interstitialMinLevel) return false;
  if (args.levelsSinceLastAd < AD_CONFIG.interstitialEveryLevels) return false;
  if (args.secondsSinceLastAd < AD_CONFIG.interstitialMinIntervalSec) return false;
  return true;
}

/** STUB purchase: flips the local entitlement flag. Replace with RevenueCat. */
export function purchaseStub(_productId: string): Promise<boolean> {
  return new Promise((resolve) => setTimeout(() => resolve(true), 700));
}

export function restorePurchasesStub(): Promise<boolean> {
  return new Promise((resolve) => setTimeout(() => resolve(true), 500));
}
