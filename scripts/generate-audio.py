#!/usr/bin/env python3
"""Sinh toàn bộ asset âm thanh gốc của Dogdoku bằng tổng hợp sóng.

Không tải nhạc/hiệu ứng từ mạng, không dùng asset của game khác: giai điệu
piano và mọi hiệu ứng đều được viết/sinh tại đây (sóng hài piano đơn giản +
bao hình decay). Chạy lại bất cứ lúc nào để tái tạo asset giống hệt:

    python3 scripts/generate-audio.py

Đầu ra: assets/audio/*.wav (hiệu ứng) và assets/audio/music.mp3 (vòng nhạc,
nén bằng ffmpeg nếu có; không có ffmpeg thì để music.wav).
"""
import math
import os
import shutil
import struct
import subprocess
import wave

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "audio")


def freq(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


class Track:
    """Bộ đệm mono float, cộng nốt vào theo thời gian."""

    def __init__(self, seconds: float):
        self.buf = [0.0] * int(seconds * SR)

    def add(self, start: float, samples):
        i0 = int(start * SR)
        for i, s in enumerate(samples):
            j = i0 + i
            if 0 <= j < len(self.buf):
                self.buf[j] += s

    def note(self, start, midi, dur, vel=0.5, kind="piano"):
        n = int(dur * SR)
        f = freq(midi)
        out = []
        for i in range(n):
            t = i / SR
            if kind == "piano":
                # Hài piano: cơ bản + hài giảm dần, decay mũ hai giai đoạn.
                env = math.exp(-3.2 * t) * 0.75 + math.exp(-9.0 * t) * 0.25
                attack = min(1.0, t / 0.004)
                v = (
                    math.sin(2 * math.pi * f * t)
                    + 0.45 * math.sin(2 * math.pi * f * 2 * t + 0.4)
                    + 0.18 * math.sin(2 * math.pi * f * 3 * t + 0.9)
                    + 0.06 * math.sin(2 * math.pi * f * 4.01 * t)
                )
                out.append(vel * attack * env * v / 1.7)
            elif kind == "sine":
                env = math.exp(-4.5 * t)
                attack = min(1.0, t / 0.006)
                out.append(vel * attack * env * math.sin(2 * math.pi * f * t))
            elif kind == "soft":
                env = (1 - math.exp(-18 * t)) * math.exp(-2.2 * t)
                v = math.sin(2 * math.pi * f * t) + 0.25 * math.sin(2 * math.pi * f * 2 * t)
                out.append(vel * env * v / 1.25)
        self.add(start, out)

    def sweep(self, start, f0, f1, dur, vel=0.4, kind="sine"):
        n = int(dur * SR)
        out = []
        phase = 0.0
        for i in range(n):
            t = i / SR
            f = f0 + (f1 - f0) * (t / dur)
            phase += 2 * math.pi * f / SR
            env = math.sin(math.pi * min(1.0, t / dur)) ** 1.5
            v = math.sin(phase)
            if kind == "buzz":
                v = math.tanh(2.2 * math.sin(phase)) * 0.7 + 0.3 * math.sin(2 * phase)
            out.append(vel * env * v)
        self.add(start, out)

    def noise_tap(self, start, dur, vel=0.35, seed=7):
        # Nhiễu giả ngẫu nhiên có seed cố định, lọc thông thấp một cực.
        n = int(dur * SR)
        out = []
        state = seed
        lp = 0.0
        for i in range(n):
            state = (state * 1103515245 + 12345) % (2**31)
            white = state / 2**30 - 1.0
            lp += 0.35 * (white - lp)
            t = i / SR
            env = math.exp(-55 * t)
            out.append(vel * env * lp * 2.2)
        self.add(start, out)

    def reverb(self, wet=0.16):
        # Vài tap delay ngắn kiểu phòng nhỏ, đủ ấm mà không đục.
        src = self.buf[:]
        for delay_ms, gain in ((71, 0.5), (113, 0.36), (167, 0.24), (239, 0.15)):
            d = int(delay_ms * SR / 1000)
            for i in range(d, len(self.buf)):
                self.buf[i] += wet * gain * src[i - d]

    def save(self, name, peak=0.82, fade_out=0.0):
        buf = self.buf[:]
        if fade_out > 0:
            n = int(fade_out * SR)
            for i in range(n):
                buf[len(buf) - 1 - i] *= i / n
        m = max(1e-9, max(abs(x) for x in buf))
        scale = peak / m
        path = os.path.join(OUT, name)
        with wave.open(path, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            frames = b"".join(
                struct.pack("<h", max(-32767, min(32767, int(x * scale * 32767))))
                for x in buf
            )
            w.writeframes(frames)
        print(f"{name}: {len(buf)/SR:.2f}s, {os.path.getsize(path)/1024:.0f} KB")
        return path


# ---------------------------------------------------------------------------
# Nhạc nền: vòng piano nhẹ 16 nhịp 4/4, 75 BPM (~51 giây), giai điệu gốc
# trên vòng hòa âm Am–F–C–G (vòng hợp âm phổ thông), âm lượng thấp.
# ---------------------------------------------------------------------------
def make_music():
    beat = 60 / 75
    bar = beat * 4
    bars = 16
    tr = Track(bar * bars + 1.5)
    # (bass midi, hợp âm arpeggio) cho mỗi nhịp của vòng 4 nhịp.
    prog = [
        (45, [57, 60, 64, 69]),  # Am
        (41, [53, 57, 60, 65]),  # F
        (48, [55, 60, 64, 67]),  # C
        (43, [55, 59, 62, 67]),  # G
    ]
    # Giai điệu gốc: (nhịp bắt đầu trong vòng 16 nhịp, midi, độ dài nhịp).
    # Nghỉ nhiều, nốt dài — nhạc nền không tranh sự chú ý với puzzle.
    melody = [
        (0.0, 76, 1.5), (2.0, 72, 1.0), (3.0, 69, 1.0),
        (4.0, 72, 2.0), (6.5, 74, 0.5), (7.0, 72, 1.0),
        (8.0, 76, 1.5), (10.0, 79, 1.0), (11.0, 76, 1.0),
        (12.0, 74, 2.0), (14.0, 71, 1.0), (15.0, 74, 1.0),
        (16.0, 76, 1.5), (18.0, 72, 1.0), (19.0, 69, 1.0),
        (20.0, 69, 2.0), (22.0, 72, 1.0), (23.0, 74, 1.0),
        (24.0, 76, 1.5), (26.0, 74, 0.5), (26.5, 72, 0.5), (27.0, 74, 1.0),
        (28.0, 71, 2.0), (30.0, 74, 1.0), (31.0, 76, 1.0),
        (32.0, 81, 1.5), (34.0, 76, 1.0), (35.0, 72, 1.0),
        (36.0, 77, 2.0), (38.0, 76, 1.0), (39.0, 74, 1.0),
        (40.0, 76, 1.5), (42.0, 79, 1.0), (43.0, 81, 1.0),
        (44.0, 79, 2.0), (46.0, 74, 1.0), (47.0, 71, 1.0),
        (48.0, 76, 1.5), (50.0, 72, 1.0), (51.0, 69, 1.0),
        (52.0, 72, 2.0), (54.5, 74, 0.5), (55.0, 72, 1.0),
        (56.0, 74, 1.5), (58.0, 76, 1.0), (59.0, 74, 1.0),
        (60.0, 71, 2.0), (62.0, 74, 2.0),
    ]
    for b in range(bars):
        bass, chord = prog[b % 4]
        t0 = b * bar
        tr.note(t0, bass, bar * 0.95, vel=0.30)
        tr.note(t0 + beat * 2, bass + 7, beat * 1.6, vel=0.16)
        # Arpeggio móc đơn nhẹ, xen kẽ hướng lên/xuống theo nhịp.
        pattern = [0, 1, 2, 3, 2, 1, 2, 3] if b % 2 == 0 else [0, 2, 1, 3, 2, 3, 1, 2]
        for i, idx in enumerate(pattern):
            tr.note(t0 + i * beat / 2, chord[idx], beat * 0.9, vel=0.13)
    for start_beat, midi, length in melody:
        tr.note(start_beat * beat, midi, length * beat + 0.55, vel=0.34)
    tr.reverb(wet=0.20)
    # Cắt đúng 16 nhịp để lặp vòng không hở; đuôi reverb của nhịp cuối
    # được cộng vòng về đầu (crossfade vòng lặp).
    total = int(bar * bars * SR)
    tail = tr.buf[total:]
    tr.buf = tr.buf[:total]
    for i, s in enumerate(tail[:total]):
        tr.buf[i] += s
    path = tr.save("music.wav", peak=0.55)
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        mp3 = os.path.join(OUT, "music.mp3")
        subprocess.run(
            [ffmpeg, "-y", "-v", "error", "-i", path, "-codec:a", "libmp3lame",
             "-b:a", "64k", "-ac", "1", mp3],
            check=True,
        )
        os.remove(path)
        print(f"music.mp3: {os.path.getsize(mp3)/1024:.0f} KB (từ music.wav)")


# ---------------------------------------------------------------------------
# Hiệu ứng
# ---------------------------------------------------------------------------
def make_sfx():
    # Đánh X: tiếng gõ giấy ngắn.
    tr = Track(0.16)
    tr.noise_tap(0, 0.12, vel=0.5)
    tr.sweep(0, 950, 620, 0.07, vel=0.16)
    tr.save("x.wav")

    # Xóa X: quét xuống mềm.
    tr = Track(0.2)
    tr.noise_tap(0, 0.1, vel=0.28, seed=13)
    tr.sweep(0, 560, 320, 0.13, vel=0.18)
    tr.save("erase.wav")

    # Đặt chó đúng: hai tiếng "gâu" tổng hợp ngắn + chuông vui.
    tr = Track(0.55)
    for t0 in (0.0, 0.16):
        tr.sweep(t0, 430, 190, 0.11, vel=0.5, kind="buzz")
    tr.note(0.30, 88, 0.22, vel=0.22, kind="sine")  # E6
    tr.reverb(wet=0.10)
    tr.save("dog.wav")

    # Đặt sai: buzz thấp, không gắt.
    tr = Track(0.42)
    tr.sweep(0, 175, 118, 0.34, vel=0.42, kind="buzz")
    tr.save("wrong.wav", fade_out=0.05)

    # Gợi ý / chỉ chỗ: tia sáng leo thang.
    tr = Track(0.6)
    for i, m in enumerate((84, 88, 91, 96)):
        tr.note(i * 0.07, m, 0.34, vel=0.26, kind="sine")
    tr.reverb(wet=0.14)
    tr.save("hint.wav")

    # Nhặt xương: leng keng hai nốt.
    tr = Track(0.45)
    tr.note(0, 95, 0.16, vel=0.30, kind="sine")       # B6
    tr.note(0.09, 100, 0.30, vel=0.30, kind="sine")   # E7
    tr.reverb(wet=0.12)
    tr.save("bone.wav")

    # Thắng màn: fanfare arpeggio + hợp âm chốt.
    tr = Track(1.6)
    for i, m in enumerate((72, 76, 79, 84, 79, 84)):
        tr.note(i * 0.11, m, 0.55, vel=0.36)
    for m in (72, 76, 79, 84):
        tr.note(0.68, m, 0.85, vel=0.24)
    tr.reverb(wet=0.18)
    tr.save("win.wav", fade_out=0.12)

    # Chuột kiểm tra: hai tiếng chít.
    tr = Track(0.4)
    tr.sweep(0, 1750, 2450, 0.09, vel=0.22)
    tr.sweep(0.14, 1900, 2600, 0.10, vel=0.22)
    tr.save("mouse.wav")

    # Hồi tim: hợp âm ấm dâng lên.
    tr = Track(0.9)
    for i, m in enumerate((60, 64, 67, 72)):
        tr.note(i * 0.09, m, 0.62, vel=0.26, kind="soft")
    tr.reverb(wet=0.16)
    tr.save("heal.wav", fade_out=0.08)

    # Bấm nút công cụ.
    tr = Track(0.12)
    tr.noise_tap(0, 0.08, vel=0.32, seed=29)
    tr.sweep(0, 720, 540, 0.05, vel=0.12)
    tr.save("click.wav")

    # Khen combo leo thang 5 bậc: arpeggio dài/cao dần (không giọng nói).
    praise_runs = [
        [76, 79],
        [76, 79, 84],
        [79, 84, 88],
        [79, 84, 88, 91],
        [84, 88, 91, 96, 100],
    ]
    for tier, run in enumerate(praise_runs, start=1):
        tr = Track(0.28 + len(run) * 0.075)
        for i, m in enumerate(run):
            tr.note(i * 0.065, m, 0.34, vel=0.28 + tier * 0.02, kind="sine")
        tr.reverb(wet=0.12)
        tr.save(f"praise{tier}.wav")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    make_music()
    make_sfx()
    total = sum(
        os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)
    )
    print(f"Tổng asset âm thanh: {total/1024:.0f} KB trong {OUT}")
