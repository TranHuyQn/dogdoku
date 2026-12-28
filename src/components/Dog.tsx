import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { DOG_PALETTES, REGION_COLORS } from '../theme';

type Palette = (typeof DOG_PALETTES)[number];

const INK = '#3B2A22';
const OUTLINE = 'rgba(111,75,62,0.30)';
const INNER_EAR = '#F2B8C1';
const BLUSH = '#F0A6B2';

/**
 * Original cute flat dog faces drawn with SVG primitives.
 * Nine recognisable breeds (one per region): corgi, poodle, dachshund,
 * golden, husky, dalmatian, shiba, pug and beagle. Round chubby cheeks,
 * big sparkly eyes, short muzzles and one small accessory on a few breeds.
 * No external artwork and no competitor assets.
 */
export function Dog({
  variant,
  size,
  blink = false,
}: {
  variant: number;
  size: number;
  blink?: boolean;
}) {
  const v = ((variant % 9) + 9) % 9;
  const p = DOG_PALETTES[v];

  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {/* Soft sticker halo so pale dogs stay readable on every tile colour. */}
        <Ellipse cx="60" cy="64" rx="47" ry="44" fill="#FFFDF9" opacity="0.55" />

        <Ears variant={v} p={p} />

        {/* Round, chubby-cheeked head. */}
        <Path
          d="M60 23 C85 23 101 40 101 64 C101 83 94 98 79 104 C68 108 52 108 41 104 C26 98 19 83 19 64 C19 40 35 23 60 23 Z"
          fill={p.fur}
          stroke={OUTLINE}
          strokeWidth="2"
        />
        {/* Gentle forehead light, kept flat and soft. */}
        <Ellipse cx="60" cy="38" rx="24" ry="12" fill={p.furLight} opacity="0.55" />

        <Markings variant={v} p={p} />

        {/* Blush first so the muzzle sits over its inner edge. */}
        <Ellipse cx="29" cy="79" rx="9.5" ry="5.6" fill={BLUSH} opacity="0.72" />
        <Ellipse cx="91" cy="79" rx="9.5" ry="5.6" fill={BLUSH} opacity="0.72" />
        <Circle cx="26" cy="77" r="1.5" fill="#FFFFFF" opacity="0.65" />
        <Circle cx="88" cy="77" r="1.5" fill="#FFFFFF" opacity="0.65" />

        {/* Short, plump muzzle. Pugs get their dark mask instead. */}
        {v === 7 ? (
          <Ellipse cx="60" cy="84" rx="25" ry="19" fill="#5B4638" />
        ) : (
          <Ellipse cx="60" cy="84" rx={v === 2 ? 27 : 24} ry="17.5" fill={p.muzzle} />
        )}

        {/* Nose with a tiny shine. */}
        <Path
          d="M50 74 C50 69.5 54.5 67 60 67 C65.5 67 70 69.5 70 74 C70 79.5 65.8 83 60 83 C54.2 83 50 79.5 50 74 Z"
          fill={INK}
        />
        <Ellipse cx="55.5" cy="71.5" rx="3.4" ry="2" fill="#FFFFFF" opacity="0.75" transform="rotate(-18 55.5 71.5)" />

        {/* Small smiling mouth; a few breeds stick their tongue out. */}
        <Path
          d="M60 82.5 Q60 89 51.5 89.5 M60 82.5 Q60 89 68.5 89.5"
          stroke={INK}
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
        {(v === 3 || v === 6 || v === 7) && (
          <>
            <Path d="M53 90 Q60 94 67 90 Q67.5 101 60 102.5 Q52.5 101 53 90 Z" fill="#F29CAF" />
            <Path d="M60 94.5 L60 100" stroke="#DE7E94" strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {/* Freckles on the muzzle. */}
        <Circle cx="44" cy="83" r="1.3" fill="rgba(111,75,62,0.35)" />
        <Circle cx="48" cy="87" r="1.3" fill="rgba(111,75,62,0.35)" />
        <Circle cx="76" cy="83" r="1.3" fill="rgba(111,75,62,0.35)" />
        <Circle cx="72" cy="87" r="1.3" fill="rgba(111,75,62,0.35)" />

        {/* Brows / forehead wrinkles. */}
        {v === 7 ? (
          <>
            <Path d="M42 44 Q60 39 78 44" stroke="rgba(91,70,56,0.45)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            <Path d="M46 51 Q60 47 74 51" stroke="rgba(91,70,56,0.35)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <Path d="M37 48 Q43 45.2 49 47.6" stroke="rgba(74,56,46,0.34)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            <Path d="M71 47.6 Q77 45.2 83 48" stroke="rgba(74,56,46,0.34)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          </>
        )}

        {/* Big sparkly eyes; they collapse around y=62 when blinking. */}
        <G transform={blink ? 'translate(0 54.6) scale(1 0.12)' : undefined}>
          <Ellipse cx="43" cy="62" rx="7" ry="8.6" fill={v === 4 ? '#4E6E8E' : INK} />
          <Ellipse cx="77" cy="62" rx="7" ry="8.6" fill={v === 4 ? '#4E6E8E' : INK} />
          <Circle cx="43" cy="63.5" r="4.4" fill={INK} />
          <Circle cx="77" cy="63.5" r="4.4" fill={INK} />
          <Circle cx="40.6" cy="58.6" r="2.5" fill="#FFFFFF" />
          <Circle cx="74.6" cy="58.6" r="2.5" fill="#FFFFFF" />
          <Circle cx="46" cy="66.4" r="1.4" fill="#FFFFFF" opacity="0.9" />
          <Circle cx="80" cy="66.4" r="1.4" fill="#FFFFFF" opacity="0.9" />
          {/* Tiny upper lashes. */}
          <Path d="M36.5 56.5 Q43 52.8 49.5 56.5" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <Path d="M70.5 56.5 Q77 52.8 83.5 56.5" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </G>

        <Accessory variant={v} p={p} />
      </Svg>
    </View>
  );
}

function Ears({ variant, p }: { variant: number; p: Palette }) {
  const stroke = { stroke: OUTLINE, strokeWidth: 2 } as const;
  switch (variant) {
    case 0: // Corgi — big upright rounded ears.
      return (
        <>
          <Path d="M31 46 C19 34 17 13 27 7 C39 4 49 22 47 42 C42 49 35 50 31 46 Z" fill={p.ear} {...stroke} />
          <Path d="M89 46 C101 34 103 13 93 7 C81 4 71 22 73 42 C78 49 85 50 89 46 Z" fill={p.ear} {...stroke} />
          <Path d="M32 40 C26 31 25 18 30 14 C37 14 42 27 41 39 C38 43 34 43 32 40 Z" fill={INNER_EAR} />
          <Path d="M88 40 C94 31 95 18 90 14 C83 14 78 27 79 39 C82 43 86 43 88 40 Z" fill={INNER_EAR} />
        </>
      );
    case 1: // Poodle — curly pom ears and a topknot.
      return (
        <>
          <Circle cx="20" cy="58" r="15" fill={p.ear} {...stroke} />
          <Circle cx="16" cy="74" r="12" fill={p.ear} {...stroke} />
          <Circle cx="100" cy="58" r="15" fill={p.ear} {...stroke} />
          <Circle cx="104" cy="74" r="12" fill={p.ear} {...stroke} />
          <Circle cx="20" cy="62" r="7" fill={INNER_EAR} opacity="0.8" />
          <Circle cx="100" cy="62" r="7" fill={INNER_EAR} opacity="0.8" />
          <Circle cx="42" cy="24" r="13" fill={p.fur} {...stroke} />
          <Circle cx="60" cy="17" r="15" fill={p.fur} {...stroke} />
          <Circle cx="78" cy="24" r="13" fill={p.fur} {...stroke} />
        </>
      );
    case 2: // Dachshund — very long floppy ears.
      return (
        <>
          <Ellipse cx="20" cy="68" rx="14" ry="36" fill={p.ear} transform="rotate(10 20 68)" {...stroke} />
          <Ellipse cx="100" cy="68" rx="14" ry="36" fill={p.ear} transform="rotate(-10 100 68)" {...stroke} />
          <Ellipse cx="22" cy="72" rx="6.5" ry="25" fill={INNER_EAR} opacity="0.75" transform="rotate(10 22 72)" />
          <Ellipse cx="98" cy="72" rx="6.5" ry="25" fill={INNER_EAR} opacity="0.75" transform="rotate(-10 98 72)" />
        </>
      );
    case 3: // Golden — soft medium floppy ears, darker so they read clearly.
      return (
        <>
          <Path d="M32 34 C15 40 9 66 17 85 C25 95 40 88 42 72 C44 54 41 39 32 34 Z" fill="#B9822E" {...stroke} />
          <Path d="M88 34 C105 40 111 66 103 85 C95 95 80 88 78 72 C76 54 79 39 88 34 Z" fill="#B9822E" {...stroke} />
          <Path d="M28 48 C21 57 20 72 26 80 C33 76 35 60 31 49 Z" fill={INNER_EAR} opacity="0.85" />
          <Path d="M92 48 C99 57 100 72 94 80 C87 76 85 60 89 49 Z" fill={INNER_EAR} opacity="0.85" />
        </>
      );
    case 4: // Husky — pointy ears.
      return (
        <>
          <Path d="M28 44 L34 10 L56 32 C47 44 35 49 28 44 Z" fill={p.ear} strokeLinejoin="round" {...stroke} />
          <Path d="M92 44 L86 10 L64 32 C73 44 85 49 92 44 Z" fill={p.ear} strokeLinejoin="round" {...stroke} />
          <Path d="M35 38 L38 20 L49 32 C45 39 38 41 35 38 Z" fill={INNER_EAR} />
          <Path d="M85 38 L82 20 L71 32 C75 39 82 41 85 38 Z" fill={INNER_EAR} />
        </>
      );
    case 5: // Dalmatian — one dark ear, one spotted ear.
      return (
        <>
          <Path d="M30 38 C16 45 14 69 23 84 C31 91 42 84 42 70 C42 55 39 42 30 38 Z" fill={p.ear} {...stroke} />
          <Path d="M90 38 C104 45 106 69 97 84 C89 91 78 84 78 70 C78 55 81 42 90 38 Z" fill={p.fur} {...stroke} />
          <Circle cx="94" cy="56" r="5" fill={p.spot} />
          <Circle cx="88" cy="72" r="4" fill={p.spot} />
          <Path d="M29 51 C24 59 24 72 29 78 C34 74 35 61 32 52 Z" fill={INNER_EAR} opacity="0.85" />
        </>
      );
    case 6: // Shiba — neat upright ears.
      return (
        <>
          <Path d="M30 45 C24 28 27 12 36 9 C46 12 50 29 46 43 C41 49 33 50 30 45 Z" fill={p.ear} {...stroke} />
          <Path d="M90 45 C96 28 93 12 84 9 C74 12 70 29 74 43 C79 49 87 50 90 45 Z" fill={p.ear} {...stroke} />
          <Path d="M33 39 C30 29 32 19 37 17 C42 20 44 31 42 39 C39 42 34 42 33 39 Z" fill="#F6D9C8" />
          <Path d="M87 39 C90 29 88 19 83 17 C78 20 76 31 78 39 C81 42 86 42 87 39 Z" fill="#F6D9C8" />
        </>
      );
    case 7: // Pug — small folded dark ears.
      return (
        <>
          <Path d="M28 40 C17 38 12 52 18 64 C25 70 35 64 36 52 C36 44 33 41 28 40 Z" fill={p.ear} {...stroke} />
          <Path d="M92 40 C103 38 108 52 102 64 C95 70 85 64 84 52 C84 44 87 41 92 40 Z" fill={p.ear} {...stroke} />
          <Path d="M26 47 C21 48 20 56 24 60 C29 58 30 50 26 47 Z" fill={INNER_EAR} opacity="0.8" />
          <Path d="M94 47 C99 48 100 56 96 60 C91 58 90 50 94 47 Z" fill={INNER_EAR} opacity="0.8" />
        </>
      );
    default: // Beagle — long floppy ears.
      return (
        <>
          <Ellipse cx="21" cy="66" rx="15" ry="33" fill={p.ear} transform="rotate(12 21 66)" {...stroke} />
          <Ellipse cx="99" cy="66" rx="15" ry="33" fill={p.ear} transform="rotate(-12 99 66)" {...stroke} />
          <Ellipse cx="23" cy="70" rx="7" ry="22" fill={INNER_EAR} opacity="0.75" transform="rotate(12 23 70)" />
          <Ellipse cx="97" cy="70" rx="7" ry="22" fill={INNER_EAR} opacity="0.75" transform="rotate(-12 97 70)" />
        </>
      );
  }
}

function Markings({ variant, p }: { variant: number; p: Palette }) {
  switch (variant) {
    case 0: // Corgi white blaze.
      return <Path d="M52 25 C56 38 57 52 55 68 L65 68 C63 52 64 38 68 25 C63 23 57 23 52 25 Z" fill="#FFF7EA" />;
    case 1: // Poodle soft curly cheek puffs.
      return (
        <>
          <Circle cx="27" cy="70" r="11" fill={p.furLight} opacity="0.9" />
          <Circle cx="93" cy="70" r="11" fill={p.furLight} opacity="0.9" />
        </>
      );
    case 2: // Dachshund tan brow dots.
      return (
        <>
          <Ellipse cx="43" cy="50" rx="6" ry="4" fill="#D8A56F" />
          <Ellipse cx="77" cy="50" rx="6" ry="4" fill="#D8A56F" />
        </>
      );
    case 3: // Golden forehead tuft.
      return <Path d="M48 27 Q54 18 60 26 Q66 18 72 27 Q66 31 60 29 Q54 31 48 27 Z" fill={p.furLight} />;
    case 4: // Husky white face mask with a widow's peak.
      return (
        <Path
          d="M60 40 L50 56 C38 52 29 60 28 74 C27 92 40 105 60 105 C80 105 93 92 92 74 C91 60 82 52 70 56 Z"
          fill="#F7FAFC"
        />
      );
    case 5: // Dalmatian spots, including one over the eye.
      return (
        <>
          <Ellipse cx="78" cy="58" rx="14" ry="15" fill={p.spot} />
          <Circle cx="34" cy="42" r="6" fill={p.spot} />
          <Circle cx="48" cy="32" r="4.5" fill={p.spot} />
          <Circle cx="29" cy="66" r="5" fill={p.spot} />
          <Circle cx="91" cy="84" r="5.5" fill={p.spot} />
        </>
      );
    case 6: // Shiba white cheeks.
      return (
        <>
          <Ellipse cx="34" cy="82" rx="15" ry="17" fill="#FFF3E2" />
          <Ellipse cx="86" cy="82" rx="15" ry="17" fill="#FFF3E2" />
          <Path d="M50 27 Q60 21 70 27 Q64 33 60 31 Q56 33 50 27 Z" fill="#FFF3E2" opacity="0.9" />
        </>
      );
    case 7: // Pug darker forehead cap.
      return <Path d="M35 36 C45 27 75 27 85 36 C76 31 44 31 35 36 Z" fill={p.furDark} opacity="0.55" />;
    default: // Beagle white blaze + one eye patch.
      return (
        <>
          <Path d="M53 25 C56 40 57 54 55 70 L65 70 C63 54 64 40 67 25 C62 23 58 23 53 25 Z" fill="#FFF7EA" />
          <Ellipse cx="79" cy="59" rx="14" ry="16" fill={p.spot} opacity="0.92" />
        </>
      );
  }
}

function Accessory({ variant, p }: { variant: number; p: Palette }) {
  switch (variant) {
    case 1: // Poodle pink bow.
      return (
        <G transform="rotate(14 88 28)">
          <Path d="M88 28 L72 18 C68 25 68 31 72 38 Z" fill="#F2A7B8" />
          <Path d="M88 28 L104 18 C108 25 108 31 104 38 Z" fill="#F2A7B8" />
          <Circle cx="88" cy="28" r="6" fill="#E58CA1" />
        </G>
      );
    case 2: // Dachshund teal bandana.
      return (
        <>
          <Path d="M38 101 Q60 112 82 101 L74 114 Q60 119 46 114 Z" fill="#6FA8A0" />
          <Circle cx="60" cy="110" r="3" fill="#FFF3E2" />
        </>
      );
    case 3: // Golden red collar with a heart tag.
      return (
        <>
          <Path d="M36 100 Q60 112 84 100 L84 107 Q60 118 36 107 Z" fill="#C96A5E" />
          <Path d="M60 116 C52 110 50 105 54 102 C57 100 60 102 60 105 C60 102 63 100 66 102 C70 105 68 110 60 116 Z" fill="#E8BE5C" />
        </>
      );
    case 5: // Dalmatian red collar.
      return <Path d="M36 100 Q60 112 84 100 L84 107 Q60 118 36 107 Z" fill="#C96A5E" />;
    case 7: // Pug little bow tie.
      return (
        <G>
          <Path d="M60 108 L44 100 C41 107 41 112 44 118 Z" fill="#8B7BB8" />
          <Path d="M60 108 L76 100 C79 107 79 112 76 118 Z" fill="#8B7BB8" />
          <Circle cx="60" cy="108" r="5" fill="#7766A6" />
        </G>
      );
    case 8: // Beagle slate collar with a round tag.
      return (
        <>
          <Path d="M36 100 Q60 112 84 100 L84 107 Q60 118 36 107 Z" fill="#64748F" />
          <Circle cx="60" cy="112" r="5.5" fill="#E8BE5C" />
          <Circle cx="60" cy="112" r="2" fill="#FFF3E2" />
        </>
      );
    default:
      return null;
  }
}

/**
 * Small dog-head silhouette for region progress above the board.
 * Ear shape follows the breed so the row reads as dogs, not bears.
 */
export function DogSilhouette({
  variant,
  size,
  placed = true,
}: {
  variant: number;
  size: number;
  placed?: boolean;
}) {
  const v = ((variant % 9) + 9) % 9;
  const color = REGION_COLORS[v];
  const pointy = v === 0 || v === 4 || v === 6;
  const long = v === 2 || v === 8;
  return (
    <View style={{ opacity: placed ? 1 : 0.32, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {pointy ? (
          <>
            <Path d="M30 50 C22 34 24 14 34 10 C45 14 50 32 46 47 Z" fill={color} />
            <Path d="M90 50 C98 34 96 14 86 10 C75 14 70 32 74 47 Z" fill={color} />
          </>
        ) : long ? (
          <>
            <Ellipse cx="22" cy="70" rx="15" ry="36" fill={color} transform="rotate(10 22 70)" />
            <Ellipse cx="98" cy="70" rx="15" ry="36" fill={color} transform="rotate(-10 98 70)" />
          </>
        ) : (
          <>
            <Ellipse cx="24" cy="62" rx="16" ry="27" fill={color} transform="rotate(14 24 62)" />
            <Ellipse cx="96" cy="62" rx="16" ry="27" fill={color} transform="rotate(-14 96 62)" />
          </>
        )}
        <Path
          d="M60 27 C84 27 99 43 99 66 C99 88 84 104 60 104 C36 104 21 88 21 66 C21 43 36 27 60 27 Z"
          fill={color}
        />
        <Ellipse cx="60" cy="85" rx="22" ry="15" fill="#FFFFFF" opacity="0.28" />
        <Circle cx="44" cy="64" r="4.6" fill="#FFFFFF" opacity="0.95" />
        <Circle cx="76" cy="64" r="4.6" fill="#FFFFFF" opacity="0.95" />
        <Ellipse cx="60" cy="78" rx="7" ry="5" fill="#FFFFFF" opacity="0.95" />
        <Path d="M54 90 Q60 95 66 90 Q65 99 60 100 Q55 99 54 90 Z" fill="#FFFFFF" opacity="0.75" />
      </Svg>
    </View>
  );
}

/** Golden bone — the Dogdoku twist marker. Original flat SVG. */
export function GoldenBone({ size, collected }: { size: number; collected?: boolean }) {
  const fill = collected ? '#D8C7A8' : '#E0B34A';
  const stroke = collected ? '#B8A67F' : '#B9822E';
  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center', opacity: collected ? 0.55 : 1 }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <G transform="rotate(-35 50 50)">
          <Rect x="27" y="40" width="46" height="20" rx="10" fill={fill} stroke={stroke} strokeWidth="3" />
          <Circle cx="27" cy="39" r="12" fill={fill} stroke={stroke} strokeWidth="3" />
          <Circle cx="27" cy="61" r="12" fill={fill} stroke={stroke} strokeWidth="3" />
          <Circle cx="73" cy="39" r="12" fill={fill} stroke={stroke} strokeWidth="3" />
          <Circle cx="73" cy="61" r="12" fill={fill} stroke={stroke} strokeWidth="3" />
          <Rect x="27" y="42" width="46" height="16" fill={fill} />
        </G>
        {!collected && (
          <>
            <Path d="M18 17 L21 26 L30 29 L21 32 L18 41 L15 32 L6 29 L15 26 Z" fill="#EBC27A" />
            <Path d="M82 12 L84 18 L90 20 L84 22 L82 28 L80 22 L74 20 L80 18 Z" fill="#F0D59A" />
          </>
        )}
      </Svg>
    </View>
  );
}

export function HeartIcon({ size, filled }: { size: number; filled: boolean }) {
  return (
    <View style={{ position: 'relative', zIndex: 2, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d="M50 86 C19 63 10 45 10 31 C10 17 21 8 33 8 C42 8 48 14 50 21 C52 14 58 8 67 8 C79 8 90 17 90 31 C90 45 81 63 50 86 Z"
          fill={filled ? '#D66A6A' : '#E9DED2'}
          stroke={filled ? '#B85050' : '#D8C8B8'}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {!filled && (
          <Path
            d="M50 22 L44 38 L55 47 L45 60 L52 78"
            fill="none"
            stroke="rgba(111,78,48,0.45)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </Svg>
    </View>
  );
}
