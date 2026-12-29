// Âm thanh gốc Dogdoku (đợt 2 mục 4): vòng piano nhẹ + hiệu ứng tổng hợp
// bằng scripts/generate-audio.py, phát qua expo-audio (SDK 58).
// Nhạc và hiệu ứng tắt/bật riêng; nhạc tạm dừng khi quảng cáo stub hiện.
// Web: trình duyệt chặn autoplay — nhạc chỉ bắt đầu sau tương tác đầu tiên,
// mọi lỗi phát đều nuốt lặng để không vỡ giao diện.

import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

export type SfxName =
  | 'x'
  | 'erase'
  | 'dog'
  | 'wrong'
  | 'hint'
  | 'bone'
  | 'win'
  | 'mouse'
  | 'heal'
  | 'click'
  | 'praise1'
  | 'praise2'
  | 'praise3'
  | 'praise4'
  | 'praise5';

const SFX_SOURCES: Record<SfxName, number> = {
  x: require('../assets/audio/x.wav'),
  erase: require('../assets/audio/erase.wav'),
  dog: require('../assets/audio/dog.wav'),
  wrong: require('../assets/audio/wrong.wav'),
  hint: require('../assets/audio/hint.wav'),
  bone: require('../assets/audio/bone.wav'),
  win: require('../assets/audio/win.wav'),
  mouse: require('../assets/audio/mouse.wav'),
  heal: require('../assets/audio/heal.wav'),
  click: require('../assets/audio/click.wav'),
  praise1: require('../assets/audio/praise1.wav'),
  praise2: require('../assets/audio/praise2.wav'),
  praise3: require('../assets/audio/praise3.wav'),
  praise4: require('../assets/audio/praise4.wav'),
  praise5: require('../assets/audio/praise5.wav'),
};

const MUSIC_SOURCE: number = require('../assets/audio/music.mp3');
/** Nhạc nền để nhỏ: asset đã peak 0.55, player kéo thêm xuống. */
const MUSIC_VOLUME = 0.38;

let musicEnabled = true;
let sfxEnabled = true;
let adPaused = false;
let modeConfigured = false;
let musicPlayer: AudioPlayer | null = null;
const sfxPlayers = new Map<SfxName, AudioPlayer>();
let webUnlockArmed = false;

function ensureMode() {
  if (modeConfigured) return;
  modeConfigured = true;
  setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'mixWithOthers',
    shouldPlayInBackground: false,
  }).catch(() => {});
}

function getMusicPlayer(): AudioPlayer | null {
  try {
    if (!musicPlayer) {
      musicPlayer = createAudioPlayer(MUSIC_SOURCE);
      musicPlayer.loop = true;
      musicPlayer.volume = MUSIC_VOLUME;
    }
    return musicPlayer;
  } catch {
    return null;
  }
}

function syncMusic() {
  ensureMode();
  const player = getMusicPlayer();
  if (!player) return;
  try {
    if (musicEnabled && !adPaused) {
      player.play();
      armWebUnlock();
    } else {
      player.pause();
    }
  } catch {
    // Autoplay bị chặn (web) hoặc player chưa sẵn sàng: thử lại ở tương tác sau.
    armWebUnlock();
  }
}

/** Web: phát nhạc sau cử chỉ đầu tiên của người dùng nếu autoplay bị chặn. */
function armWebUnlock() {
  if (Platform.OS !== 'web' || webUnlockArmed || typeof window === 'undefined') return;
  webUnlockArmed = true;
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    webUnlockArmed = false;
    if (musicEnabled && !adPaused) {
      try {
        getMusicPlayer()?.play();
      } catch {
        // Vẫn bị chặn: bỏ qua, hiệu ứng vẫn hoạt động theo tương tác.
      }
    }
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

/** Áp cài đặt nhạc/hiệu ứng (gọi khi tải xong tiến trình và khi đổi toggle). */
export function configureAudio(settings: { music: boolean; sfx: boolean }) {
  musicEnabled = settings.music;
  sfxEnabled = settings.sfx;
  syncMusic();
}

/** Tạm dừng nhạc khi quảng cáo (stub) hiện; tiếp tục khi quảng cáo đóng. */
export function setMusicPausedForAd(paused: boolean) {
  if (adPaused === paused) return;
  adPaused = paused;
  syncMusic();
}

export function playSfx(name: SfxName) {
  if (!sfxEnabled) return;
  ensureMode();
  try {
    let player = sfxPlayers.get(name);
    if (!player) {
      player = createAudioPlayer(SFX_SOURCES[name]);
      player.volume = 0.9;
      sfxPlayers.set(name, player);
    }
    // Phát lại từ đầu kể cả khi tiếng trước chưa dứt (vuốt X nhanh).
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // Âm thanh không bao giờ được làm vỡ gameplay.
  }
}

/** Khen combo leo thang theo bậc 1–5 (không giọng nói). */
export function playPraise(tier: 1 | 2 | 3 | 4 | 5) {
  playSfx(`praise${tier}` as SfxName);
}
