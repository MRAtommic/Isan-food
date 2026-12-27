"""
Generates 3 authentic Thai/Isan Radio Station MP3 tracks for Krua Isan 3D:
  1) station_1_morlam.mp3    — Upbeat Mor Lam Phin & Klong Yao (124 BPM)
  2) station_2_acoustic.mp3  — Warm Evening Acoustic Guitar + Khaen Drone (86 BPM)
  3) station_3_community.mp3 — Breezy Town Folk + DJ Shop Tips (104 BPM)
Uses Karplus-Strong plucked synthesis for Phin/Acoustic Guitar, multi-reed Khaen
harmonics, wooden percussion, Edge-TTS Thai DJ intro, and Blender 5.3 MP3 mixdown.
"""
import asyncio
import os
import subprocess
import tempfile
import wave
import numpy as np
import edge_tts

SR = 22050
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT, "public", "audio", "radio")
os.makedirs(OUT_DIR, exist_ok=True)
BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"


def ks_pluck(freq: float, dur: float, bright: float = 0.52, damp: float = 0.994) -> np.ndarray:
    """Karplus-Strong plucked string synthesis for Isan Phin & Acoustic Guitar."""
    n_samples = int(SR * dur)
    N = max(2, int(round(SR / freq)))
    rng = np.random.default_rng(int(freq * 100) % 99991)
    # Bright picked excitation filtered gently
    exc = rng.uniform(-1.0, 1.0, N)
    for _ in range(2):
        exc = 0.5 * exc + 0.5 * np.roll(exc, 1)
    buf = exc.copy()
    out = np.zeros(n_samples, dtype=np.float32)
    b1 = 0.5 * (1.0 - bright)
    b0 = 1.0 - b1
    for i in range(n_samples):
        idx = i % N
        nxt = (idx + 1) % N
        out[i] = buf[idx]
        buf[idx] = damp * (b0 * buf[idx] + b1 * buf[nxt])
    # Smooth tail fade to avoid clicks
    fade = min(int(SR * 0.04), n_samples // 4)
    if fade > 0:
        out[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return out


def khaen_chord(freqs: list[float], dur: float, vibrato_hz: float = 4.2) -> np.ndarray:
    """Warm Isan bamboo free-reed Khaen drone/chord with gentle breath modulation."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)
    sig = np.zeros(n, dtype=np.float32)
    vib = 1.0 + 0.0025 * np.sin(2.0 * np.pi * vibrato_hz * t)
    for f in freqs:
        phase = 2.0 * np.pi * f * np.cumsum(vib) / SR
        # Odd + warm even reed harmonics
        sig += 0.55 * np.sin(phase) + 0.24 * np.sin(2 * phase) + 0.14 * np.sin(3 * phase) + 0.07 * np.sin(5 * phase)
    sig /= max(1.0, len(freqs) * 0.7)
    att = min(int(SR * 0.18), n // 3)
    rel = min(int(SR * 0.25), n // 3)
    env = np.ones(n, dtype=np.float32)
    if att > 0:
        env[:att] = np.linspace(0.0, 1.0, att, dtype=np.float32)
    if rel > 0:
        env[-rel:] = np.linspace(1.0, 0.0, rel, dtype=np.float32)
    return sig * env


def klong_kick(dur: float = 0.22, f0: float = 128.0, f1: float = 52.0) -> np.ndarray:
    """Warm hand-drum Klong Yao low thump."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)
    freq = f1 + (f0 - f1) * np.exp(-t * 28.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 14.0)
    return np.sin(phase) * env


def ching_bell(open_ring: bool = True) -> np.ndarray:
    """Isan Ching (small brass finger cymbals): open shimmer or closed chik."""
    dur = 0.28 if open_ring else 0.055
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)
    decay = 11.0 if open_ring else 55.0
    sig = (
        0.55 * np.sin(2 * np.pi * 2420 * t)
        + 0.30 * np.sin(2 * np.pi * 3840 * t)
        + 0.15 * np.sin(2 * np.pi * 5420 * t)
    ) * np.exp(-t * decay)
    return sig.astype(np.float32)


def add_stereo(mix: np.ndarray, sig: np.ndarray, start_s: float, gain: float = 1.0, pan: float = 0.0):
    i0 = int(start_s * SR)
    if i0 < 0 or i0 >= mix.shape[0]:
        return
    i1 = min(mix.shape[0], i0 + len(sig))
    chunk = sig[: i1 - i0] * gain
    lg = np.cos((pan + 1.0) * 0.25 * np.pi)
    rg = np.sin((pan + 1.0) * 0.25 * np.pi)
    mix[i0:i1, 0] += chunk * lg
    mix[i0:i1, 1] += chunk * rg


def bass_note(freq: float, dur: float) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)
    env = np.minimum(1.0, t / 0.015) * np.exp(-t * 4.5)
    return (0.75 * np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(4 * np.pi * freq * t)) * env


# A Minor Pentatonic / Isan Lai Yai frequencies (A3..E5)
NOTE = {
    "A2": 110.0, "C3": 130.81, "D3": 146.83, "E3": 164.81, "G3": 196.00,
    "A3": 220.00, "C4": 261.63, "D4": 293.66, "E4": 329.63, "G4": 392.00,
    "A4": 440.00, "C5": 523.25, "D5": 587.33, "E5": 659.25, "G5": 783.99,
}


def build_station_1(total_s: float) -> np.ndarray:
    """FM 94.5 Mor Lam Zing — energetic Phin riff & groovy bass."""
    bpm = 124.0
    beat = 60.0 / bpm
    step = beat / 2.0  # 8th notes
    mix = np.zeros((int(SR * total_s), 2), dtype=np.float32)

    # Classic bouncing Lai Yai 16-bar Phin hook
    melody = [
        "E4", "A4", "C5", "A4", "E4", "G4", "A4", "E4",
        "D4", "E4", "G4", "A4", "G4", "E4", "D4", "C4",
        "A3", "C4", "D4", "E4", "A4", "G4", "E4", "D4",
        "E4", "G4", "A4", "C5", "D5", "C5", "A4", "E4",
    ]
    bass_prog = ["A2", "A2", "G3", "D3", "C3", "D3", "E3", "A2"]
    n_steps = int(total_s / step)

    # Background Khaen pad per bar
    bar_dur = beat * 4
    n_bars = int(total_s / bar_dur) + 1
    for b in range(n_bars):
        t0 = b * bar_dur
        root = NOTE["A3"] if b % 2 == 0 else NOTE["E3"]
        fifth = NOTE["E4"] if b % 2 == 0 else NOTE["A3"]
        add_stereo(mix, khaen_chord([root, fifth], min(bar_dur, total_s - t0)), t0, gain=0.14, pan=-0.25)

    kick = klong_kick(0.22, 132, 50)
    ch_open = ching_bell(True)
    ch_shut = ching_bell(False)
    for i in range(n_steps):
        t0 = i * step
        nt = melody[i % len(melody)]
        pl = ks_pluck(NOTE[nt], step * 1.45, bright=0.65, damp=0.992)
        add_stereo(mix, pl, t0, gain=0.36 if i % 2 == 0 else 0.27, pan=0.18 * np.sin(i * 0.4))
        if i % 2 == 0:
            add_stereo(mix, kick, t0, gain=0.44 if i % 4 == 0 else 0.30, pan=0.0)
            bn = bass_prog[(i // 4) % len(bass_prog)]
            add_stereo(mix, bass_note(NOTE[bn], beat * 0.9), t0, gain=0.34, pan=-0.08)
        else:
            add_stereo(mix, ch_open if (i // 2) % 2 == 1 else ch_shut, t0, gain=0.11, pan=-0.3)
    return mix


def build_station_2(total_s: float) -> np.ndarray:
    """FM 98.0 Acoustic Isan & Khaen Evening Chill (86 BPM)."""
    bpm = 86.0
    beat = 60.0 / bpm
    step = beat / 2.0
    mix = np.zeros((int(SR * total_s), 2), dtype=np.float32)

    arp = [
        "A3", "E4", "A4", "C5", "E4", "A4", "G4", "E4",
        "D4", "A4", "D5", "A4", "C4", "G4", "C5", "G4",
        "E3", "E4", "G4", "D5", "C5", "A4", "G4", "E4",
        "A3", "E4", "G4", "A4", "E4", "D4", "C4", "E4",
    ]
    bar_dur = beat * 4
    for b in range(int(total_s / bar_dur) + 1):
        t0 = b * bar_dur
        chord = [NOTE["A3"], NOTE["E4"], NOTE["A4"]] if b % 4 in (0, 3) else [NOTE["D4"], NOTE["A4"], NOTE["C5"]]
        add_stereo(mix, khaen_chord(chord, min(bar_dur, total_s - t0), vibrato_hz=3.1), t0, gain=0.18, pan=-0.15)

    soft_kick = klong_kick(0.26, 98, 44)
    for i in range(int(total_s / step)):
        t0 = i * step
        nt = arp[i % len(arp)]
        pl = ks_pluck(NOTE[nt], step * 2.2, bright=0.38, damp=0.996)
        add_stereo(mix, pl, t0, gain=0.32, pan=0.22 * np.cos(i * 0.25))
        if i % 4 == 0:
            add_stereo(mix, soft_kick, t0, gain=0.26, pan=0.0)
            add_stereo(mix, bass_note(NOTE["A2"] if (i // 8) % 2 == 0 else NOTE["D3"], beat * 1.6), t0, gain=0.30, pan=0.0)
    return mix


def build_station_3(total_s: float) -> np.ndarray:
    """FM 102.5 Community Radio — upbeat Folk Groove + Town Tips."""
    bpm = 104.0
    beat = 60.0 / bpm
    step = beat / 2.0
    mix = np.zeros((int(SR * total_s), 2), dtype=np.float32)

    hook = [
        "C4", "E4", "G4", "A4", "C5", "A4", "G4", "E4",
        "D4", "G4", "A4", "G4", "E4", "D4", "C4", "D4",
        "E4", "A4", "G4", "E4", "D4", "C4", "D4", "E4",
        "A3", "C4", "E4", "G4", "A4", "E4", "D4", "C4",
    ]
    bar_dur = beat * 4
    for b in range(int(total_s / bar_dur) + 1):
        t0 = b * bar_dur
        add_stereo(mix, khaen_chord([NOTE["C4"], NOTE["G4"]], min(bar_dur, total_s - t0)), t0, gain=0.14, pan=0.22)

    kick = klong_kick(0.22, 118, 48)
    ch = ching_bell(False)
    for i in range(int(total_s / step)):
        t0 = i * step
        pl = ks_pluck(NOTE[hook[i % len(hook)]], step * 1.6, bright=0.55, damp=0.994)
        add_stereo(mix, pl, t0, gain=0.33, pan=-0.16)
        if i % 2 == 0:
            add_stereo(mix, kick, t0, gain=0.34 if i % 4 == 0 else 0.22, pan=0.0)
            add_stereo(mix, bass_note(NOTE["C3"] if (i // 8) % 2 == 0 else NOTE["G3"], beat * 0.9), t0, gain=0.28, pan=0.0)
        if i % 2 == 1:
            add_stereo(mix, ch, t0, gain=0.09, pan=0.28)
    return mix


async def synthesize_dj(text: str, voice: str, rate: str, pitch: str, tmp_dir: str, tag: str) -> np.ndarray | None:
    mp3_path = os.path.join(tmp_dir, f"{tag}.mp3")
    wav_path = os.path.join(tmp_dir, f"{tag}.wav")
    try:
        await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(mp3_path)
        # Decode DJ mp3 via Blender to 22050Hz mono WAV
        expr = (
            "import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); "
            f"sc=bpy.context.scene; se=sc.sequence_editor_create(); "
            f"st=se.strips.new_sound('D', r'{mp3_path}', 1, 1); "
            f"sc.frame_start=1; sc.frame_end=int(st.frame_final_duration)+2; "
            f"bpy.ops.sound.mixdown(filepath=r'{wav_path}', container='WAV', codec='PCM', mixrate={SR})"
        )
        subprocess.run([BLENDER_EXE, "--background", "--python-expr", expr], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with wave.open(wav_path, "rb") as wf:
            raw = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
            if wf.getnchannels() == 2:
                raw = raw.reshape(-1, 2).mean(axis=1)
        return raw
    except Exception as e:
        print("DJ fallback skipped:", e)
        return None


def encode_mp3(mix: np.ndarray, out_mp3: str, tmp_dir: str, tag: str):
    peak = np.max(np.abs(mix))
    if peak > 0:
        mix = (mix / peak) * 0.88
    pcm = np.clip(mix * 32767.0, -32767, 32767).astype(np.int16)
    wav_path = os.path.join(tmp_dir, f"{tag}_mix.wav")
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    n_frames = int((len(mix) / SR) * 24)
    expr = (
        "import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); "
        f"sc=bpy.context.scene; sc.render.fps=24; se=sc.sequence_editor_create(); "
        f"se.strips.new_sound('M', r'{wav_path}', 1, 1); "
        f"sc.frame_start=1; sc.frame_end={n_frames}; "
        f"bpy.ops.sound.mixdown(filepath=r'{out_mp3}', container='MP3', codec='MP3', bitrate=128, mixrate=44100)"
    )
    subprocess.run([BLENDER_EXE, "--background", "--python-expr", expr], check=True)
    print(f"EXPORTED {out_mp3}: {os.path.getsize(out_mp3)} bytes")


async def main():
    with tempfile.TemporaryDirectory() as tmp:
        tracks = [
            (
                "station_1_morlam",
                22.0,
                build_station_1,
                "en-US-EmmaMultilingualNeural",
                "+6%",
                "+8Hz",
                "คลื่นเก้าสี่จุดห้า ครัวอีสานเรดิโอ! ช่วงนี้จัดจังหวะพิณหมอลำซิ่งสนุกๆ ให้แม่ค้าตำส้มตำแบบไม่มียั้งจ้า",
            ),
            (
                "station_2_acoustic",
                24.0,
                build_station_2,
                "th-TH-NiwatNeural",
                "-4%",
                "-4Hz",
                "คลื่นเก้าแปด พิณแคนยามแลง ฟังเพลงอะคูสติกอบอุ่นคู่เตาถ่านริมทุ่งนา ให้ทุกจานออกมามีความสุขครับ",
            ),
            (
                "station_3_community",
                22.0,
                build_station_3,
                "en-US-AvaMultilingualNeural",
                "+0%",
                "+0Hz",
                "วิทยุชุมชนอีสานหนึ่งร้อยสองจุดห้า เสิร์ฟไวได้คอมโบแรง อย่าลืมแวะตลาดสดฝั่งตรงข้ามหาวัตถุดิบเด็ดๆ นะคะ",
            ),
        ]
        for tag, dur, fn, voice, rate, pitch, dj_txt in tracks:
            mix = fn(dur)
            dj = await synthesize_dj(dj_txt, voice, rate, pitch, tmp, tag)
            if dj is not None and len(dj) < len(mix) - int(SR * 2):
                # Duck music gently during DJ voice intro
                s0 = int(0.8 * SR)
                s1 = min(len(mix), s0 + len(dj))
                mix[s0:s1] *= 0.34
                mix[s0:s1, 0] += dj[: s1 - s0] * 0.85
                mix[s0:s1, 1] += dj[: s1 - s0] * 0.85
            encode_mp3(mix, os.path.join(OUT_DIR, f"{tag}.mp3"), tmp, tag)


if __name__ == "__main__":
    asyncio.run(main())
