import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import type { Season } from '../retention';

/**
 * Phụ kiện mùa vẽ gốc đơn giản (đợt 3 mục 14) phủ lên tranh chó ở màn hình
 * chính và bộ sưu tập. Chỉ trình bày — không sửa hình chó trong Dog.tsx.
 * Vẽ trong cùng khung 120×120 với Dog để đặt chồng khít theo `size`.
 */
export function SeasonalAccessory({
  season,
  size,
}: {
  season: Season;
  size: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, zIndex: 3 }}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {season.accessory === 'flower' && (
          <>
            {/* Hoa nhỏ cài bên tai phải */}
            <Circle cx="88" cy="30" r="7" fill="#F0A6BA" />
            <Circle cx="98" cy="38" r="7" fill="#F4B3C4" />
            <Circle cx="90" cy="44" r="7" fill="#F0A6BA" />
            <Circle cx="80" cy="38" r="7" fill="#F4B3C4" />
            <Circle cx="89" cy="37" r="5" fill="#E0B34A" />
            <Path d="M84 48 Q76 56 68 54 Q72 46 84 48 Z" fill="#8FBC7A" />
          </>
        )}
        {season.accessory === 'sunhat' && (
          <>
            {/* Mũ nắng vành rộng */}
            <Ellipse cx="60" cy="30" rx="42" ry="10" fill="#EBC27A" />
            <Path d="M38 30 C40 14 50 8 60 8 C70 8 80 14 82 30 Z" fill="#F4D59B" />
            <Rect x="38" y="24" width="44" height="6" rx="3" fill="#CE7E5F" />
          </>
        )}
        {season.accessory === 'leaf' && (
          <>
            {/* Lá thu cài bên tai trái */}
            <Path
              d="M30 14 C44 20 46 36 34 48 C22 40 20 26 30 14 Z"
              fill="#D98A5B"
            />
            <Path
              d="M30 16 Q34 32 34 46"
              stroke="#B06E38"
              strokeWidth="2.4"
              fill="none"
              strokeLinecap="round"
            />
            <Path d="M34 48 Q30 54 26 56" stroke="#8A6A55" strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}
        {season.accessory === 'scarf' && (
          <>
            {/* Khăn quàng ấm dưới cằm */}
            <Path
              d="M28 96 Q60 112 92 96 L92 108 Q60 122 28 108 Z"
              fill="#C27BA0"
            />
            <Rect x="74" y="102" width="13" height="16" rx="4" fill="#B56F93" />
            <Path d="M76 118 L76 112 M81 118 L81 112 M86 118 L86 112" stroke="#9C5A7E" strokeWidth="2" strokeLinecap="round" />
            <Circle cx="44" cy="104" r="2.6" fill="#FBE7ED" />
            <Circle cx="60" cy="108" r="2.6" fill="#FBE7ED" />
          </>
        )}
      </Svg>
    </View>
  );
}
