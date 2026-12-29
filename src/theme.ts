export const COLORS = {
  bg: '#FAF6F0',
  card: '#FFFFFF',
  ink: '#6F4B3E',
  muted: '#9A7B6E',
  accent: '#C47A55',
  accentDark: '#A85F3E',
  accentDeep: '#8C4F34',
  green: '#7FA98C',
  greenDark: '#5F8A6E',
  red: '#D66A6A',
  redDark: '#B85050',
  gold: '#D9A441',
  goldDark: '#B9822E',
  border: '#EFE3D8',
  board: '#FFFFFF',
  boardDark: '#FFFFFF',
  sky: '#DCEBF2',
  mint: '#DDEADF',
  cream: '#FFFDF9',
};

/**
 * Flat, muted region colours. The light/base/dark/edge fields are kept for
 * compatibility with existing components, but the values stay close together
 * so tiles read as one calm, solid colour rather than a glossy gradient.
 */
export const REGION_PALETTES = [
  { light: '#6E7E9B', base: '#64748F', dark: '#5D6C86', edge: '#64748F', glow: '#E4E8F0' },
  { light: '#6BAFA6', base: '#5FA8A0', dark: '#579C94', edge: '#5FA8A0', glow: '#DDEEEC' },
  { light: '#E8BE5C', base: '#E0B34A', dark: '#D3A63F', edge: '#E0B34A', glow: '#F7EBC8' },
  { light: '#F4B3C4', base: '#F0A6BA', dark: '#E69AB0', edge: '#F0A6BA', glow: '#FBE7ED' },
  { light: '#9787C2', base: '#8B7BB8', dark: '#806FAC', edge: '#8B7BB8', glow: '#E9E4F4' },
  { light: '#B38268', base: '#A9745B', dark: '#9C6851', edge: '#A9745B', glow: '#EFE2DA' },
  { light: '#9CC489', base: '#8FBC7A', dark: '#83AE6E', edge: '#8FBC7A', glow: '#E7F1DF' },
  { light: '#8ABEDD', base: '#7FB6D9', dark: '#72A9CC', edge: '#7FB6D9', glow: '#E1EFF7' },
  { light: '#CB8AAD', base: '#C27BA0', dark: '#B56F93', edge: '#C27BA0', glow: '#F4E3EC' },
  // Màu vùng thứ 10 cho bàn 10×10 (đợt 3): san hô trầm, cùng họ màu trầm dịu.
  { light: '#D9906F', base: '#CE7E5F', dark: '#BE7052', edge: '#CE7E5F', glow: '#F7E3D8' },
] as const;

/** Backwards-compatible flat fills (level select, small accents). */
export const REGION_COLORS = REGION_PALETTES.map((p) => p.base);

/** Soft dog palettes per region: fur / ear / muzzle / spot. Original colourways. */
export const DOG_PALETTES = [
  { fur: '#D8A56F', furLight: '#E4BC8C', furDark: '#BE8A55', ear: '#A97648', muzzle: '#FFF3E2', spot: '#A97648', breed: 'Corgi' },
  { fur: '#F4EBDD', furLight: '#FBF6EC', furDark: '#DCC9AF', ear: '#CBB69A', muzzle: '#FFFDF8', spot: '#C4AB8D', breed: 'Poodle' },
  { fur: '#7B6656', furLight: '#937D6B', furDark: '#5E4B3E', ear: '#554236', muzzle: '#EBD9C4', spot: '#554236', breed: 'Dachshund' },
  { fur: '#EBC27A', furLight: '#F4D59B', furDark: '#D3A75A', ear: '#C79A52', muzzle: '#FFF6E0', spot: '#C79A52', breed: 'Golden' },
  { fur: '#B7C1CB', furLight: '#D3DCE4', furDark: '#93A2B0', ear: '#7E8FA0', muzzle: '#F4F8FA', spot: '#7E8FA0', breed: 'Husky' },
  { fur: '#FAF3E8', furLight: '#FFFDF8', furDark: '#E0D0BA', ear: '#6B5546', muzzle: '#FFFDF8', spot: '#6B5546', breed: 'Đốm' },
  { fur: '#D08A4E', furLight: '#DFA66E', furDark: '#B06E38', ear: '#9A5E30', muzzle: '#F8E5CC', spot: '#9A5E30', breed: 'Shiba' },
  { fur: '#EFDDC2', furLight: '#F7EAD4', furDark: '#D6B98F', ear: '#C2A076', muzzle: '#FFF9EE', spot: '#C2A076', breed: 'Pug' },
  { fur: '#9A7B64', furLight: '#B1937B', furDark: '#7A5E4B', ear: '#6E5443', muzzle: '#F0DEC9', spot: '#6E5443', breed: 'Beagle' },
];
