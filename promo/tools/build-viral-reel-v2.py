"""Render the vertical cut from silent gameplay and the game's effect plans."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
PROMO = ROOT / "promo"
OUTPUT = PROMO / "turno-noche-reel-viral-v2.mp4"
CLIPS = ("04-intercomunicador", "06-etiqueta-trucha", "05-que-te-dijo")
SR, FPS = 48000, 30
# Source, first frame, count, width, top inside the recorded game.
# The intercom continues across the loop. Skip Ken's first transitional frames.
SHOTS = [
    (0, 30, 186, 740, 188),
    (1, 0, 189, 740, 142),
    (2, 3, 252, 740, 248),
    (0, 0, 30, 740, 188),
]
FRAMES = sum(s[2] for s in SHOTS)
DURATION = FRAMES / FPS

LINES = [
    (0, 1.30, "¿Vino o leche?"),
    (1.34, 3.42, "Dijo «miruku»."),
    (3.72, 5.94, "Menos mal. Era leche."),
    (6.22, 8.65, "¿Cuál dice cien?"),
    (9.98, 12.28, "Por una rayita."),
    (13.55, 16.31, "Pará. Esta la sé."),
    (17.85, 19.62, "Gratis, sin descargar."),
    (19.63, 20.90, "Turno Noche"),
]


def subtitles(path, font, lines):
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: POV,{font},69,&H00E9F6FF,&H00FFFFFF,&H00101923,&H70101923,-1,0,0,0,100,100,0,0,1,4,2,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    for start, end, line in lines:
        header += (f"Dialogue: 0,0:00:{start:05.2f},0:00:{end:05.2f},POV,,0,0,0,,"
                   rf"{{\pos(540,410)}}{line}" + "\n")
    path.write_text(header, encoding="utf-8")


def check_type(tmp):
    # Measure the actual libass raster on this host, including font substitution.
    samples = []
    previous = 0
    for i, (start, end, line) in enumerate(LINES):
        if not previous <= start < end <= DURATION or end - start < 1:
            raise ValueError(f"Tiempo de lectura inválido: {line}")
        previous = end
        samples.append((i, i + 1, line))
    for font in ("Trebuchet MS", "Liberation Sans", "DejaVu Sans"):
        subtitles(tmp / "lines.ass", font, samples)
        result = subprocess.run([
            "ffmpeg", "-f", "lavfi", "-i", f"color=black:s=1080x1920:r=1:d={len(samples)}",
            "-vf", "ass=lines.ass,format=gray", "-f", "rawvideo", "-"
        ], cwd=tmp, capture_output=True, check=True)
        frames = np.frombuffer(result.stdout, np.uint8).reshape(-1, 1920, 1080)
        if b"Glyph " in result.stderr:
            continue
        for frame in frames:
            y, x = np.where(frame > 80)
            if not x.size or x.min() < 180 or x.max() >= 900 or y.min() < 360 or y.max() > 460:
                break
        else:
            subtitles(tmp / "lines.ass", font, LINES)
            print(next((s for s in result.stderr.decode(errors="replace").splitlines()
                       if "fontselect:" in s), font))
            return
    raise ValueError("Los subtítulos exceden los márgenes. Revisá las fuentes instaladas.")


def effect(bed, start, tone):
    i = round((start + tone["t"]) * SR)
    n = round(tone["d"] * SR)
    if i < 0 or n <= 0 or i + n > len(bed) - SR // 20:
        raise ValueError("Efecto fuera del montaje o demasiado cerca del loop")
    t = np.arange(n) / SR
    signal = np.sin(2 * np.pi * tone["f"] * t)
    if tone["wave"] == "triangle":
        signal = np.arcsin(signal) * (2 / np.pi)
    envelope = np.minimum(1, t / .004) * np.exp(-4 * t / tone["d"])
    envelope *= np.minimum(1, (tone["d"] - t) / .015)
    bed[i:i+n] += .32 * tone["g"] * envelope * signal


def soundtrack(tmp, clip_paths):
    script = """import {sfxPlan} from './konbini/js/core/audio.js';
console.log(JSON.stringify(Object.fromEntries(['tap','correct','chime'].map(k=>[k,sfxPlan(k)]))))"""
    plans = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT))
    t = np.arange(round(SR * DURATION)) / SR
    # Filtered air and a slowly cycling refrigerator compressor (cozy konbini 3 AM bed).
    air = np.random.default_rng(43).normal(size=len(t))
    bed = .042 * np.convolve(air, np.hanning(49) / 24, mode="same")
    bed += (.010 + .004 * np.cos(.7*t)) * np.sin(2*np.pi*100*t + .5*np.sin(2*t))
    # Konbini door chime right on the seamless loop bridge (20.90s).
    for tone in plans["chime"]:
        effect(bed, 20.90, tone)
    bed *= np.minimum(1, t/.015) * np.minimum(1, (DURATION-t)/.04)
    with wave.open(str(tmp / "room.wav"), "wb") as out:
        out.setparams((1, 2, SR, 0, "NONE", "NONE"))
        out.writeframes((np.clip(bed, -1, 1) * 32767).astype("<i2").tobytes())

    # Mix real Japanese voices & game SFX from the exact trimmed clips with the cozy konbini bed.
    a_inputs = []
    a_chains = []
    for p in clip_paths:
        a_inputs.extend(["-i", str(p)])
    for i, (src, start, count, _, _) in enumerate(SHOTS):
        s0, s1 = start / FPS, (start + count) / FPS
        if i == len(SHOTS) - 1:
            # Final 1.0s loop bridge stays quiet so the konbini door chime rings cleanly into frame 0.
            a_chains.append(f"anullsrc=r={SR}:cl=mono,atrim=0:{count/FPS:.4f},asetpts=PTS-STARTPTS[a{i}]")
        else:
            a_chains.append(
                f"[{src}:a:0]aresample={SR},aformat=channel_layouts=mono,"
                f"atrim=start={s0:.4f}:end={s1:.4f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:st=0:d=0.015,afade=t=out:st={max(0, count/FPS - 0.02):.4f}:d=0.02[a{i}]"
            )
    cat = "".join(f"[a{i}]" for i in range(len(SHOTS)))
    a_chains.append(f"{cat}concat=n={len(SHOTS)}:v=0:a=1[voices]")
    a_chains.append(f"[voices]volume=1.45[vboost];[{len(clip_paths)}:a:0]volume=0.85[bed];"
                    f"[vboost][bed]amix=inputs=2:duration=first:normalize=0[mix]")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *a_inputs, "-i", "room.wav",
         "-filter_complex", ";".join(a_chains), "-map", "[mix]",
         "-ar", str(SR), "-ac", "1", "mixed.wav"],
        cwd=tmp, check=True,
    )

    norm = "alimiter=limit=0.92:latency=1:level=0,loudnorm=I=-15:TP=-1.5:LRA=9"
    report = subprocess.run(["ffmpeg", "-i", "mixed.wav", "-af", norm+":print_format=json",
                             "-f", "null", "-"], cwd=tmp, stderr=subprocess.PIPE, check=True).stderr
    stats = json.loads(report[report.rindex(b"{"):report.rindex(b"}")+1])
    return (norm + f":measured_I={stats['input_i']}:measured_TP={stats['input_tp']}"
            f":measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}"
            f":offset={stats['target_offset']}:linear=true,aresample={SR}")


def probe(path):
    streams = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-of", "json", path]))["streams"]
    return {s["codec_type"]: s for s in reversed(streams)}


def filters(videos):
    graph = []
    for i, (src, start, count, width, top) in enumerate(SHOTS):
        v = videos[src]
        height = round(width * 8 / 9) * 2
        if (count < 2 or start < 0 or top < 0 or not 0 < width <= 740 or top + height > 1600
                or v["width"] < 910 or v["height"] < 1862 or v["r_frame_rate"] != "30/1"
                or int(v["nb_frames"]) < start + count):
            raise ValueError(f"Plano {i} incompatible con {CLIPS[src]}")
        graph.append(f"[{src}:v:0]trim=start_frame={start}:end_frame={start+count},"
                     f"setpts=PTS-STARTPTS,crop={width}:{height}:170:{262+top},"
                     f"scale=1080:1920:flags=lanczos:out_range=tv,setsar=1[v{i}]")
    video = "".join(f"[v{i}]" for i in range(len(SHOTS)))
    graph.append(f"{video}concat=n={len(SHOTS)}:v=1:a=0,ass=lines.ass[v]")
    return ";".join(graph)


def main():
    for tool in ("node", "ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            raise SystemExit(f"Falta {tool} en PATH")
    available = subprocess.check_output(["ffmpeg", "-hide_banner", "-filters"])
    for name in ("ass", "alimiter", "loudnorm"):
        if f" {name} ".encode() not in available:
            raise SystemExit(f"Falta el filtro de FFmpeg {name} (ass requiere libass)")
    if b" libx264 " not in subprocess.check_output(["ffmpeg", "-hide_banner", "-encoders"]):
        raise SystemExit("Se necesita FFmpeg con libx264")
    inputs, videos, clip_paths = [], [], []
    for name in CLIPS:
        clip = PROMO / "demos" / (name + ".mp4")
        if not clip.is_file():
            raise SystemExit(f"Falta la captura original {clip}")
        video = probe(clip).get("video")
        if not video:
            raise SystemExit(f"Sin pista de video en {clip}")
        videos.append(video)
        clip_paths.append(clip)
        inputs.extend(["-i", str(clip)])
    graph = filters(videos)
    with tempfile.TemporaryDirectory(dir=PROMO) as folder:
        tmp = Path(folder)
        check_type(tmp)
        audio = soundtrack(tmp, clip_paths)
        subprocess.run(["ffmpeg", "-v", "error", *inputs, "-i", "mixed.wav",
                        "-filter_complex", graph, "-map", "[v]", "-map", f"{len(CLIPS)}:a:0", "-af", audio,
                        "-c:v", "libx264", "-crf", "17", "-preset", "veryfast",
                        "-color_range", "tv", "-pix_fmt", "yuv420p", "-r", str(FPS),
                        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "master.mp4"],
                       cwd=tmp, check=True)
        master = tmp / "master.mp4"
        info = probe(master)
        v, a = info["video"], info["audio"]
        if ((v["width"], v["height"], v["codec_name"], v["pix_fmt"], v["avg_frame_rate"],
             int(v["nb_frames"])) != (1080, 1920, "h264", "yuv420p", "30/1", FRAMES)
                or a["codec_name"] != "aac" or int(a["sample_rate"]) != SR
                or abs(float(a["duration"]) - DURATION) > .04):
            raise RuntimeError("Duración o formato inesperado")
        try:
            master.replace(OUTPUT)
        except PermissionError:
            raise SystemExit(f"Cerrá {OUTPUT} y volvé a ejecutar el render.") from None
    print(OUTPUT, FRAMES, DURATION)


if __name__ == "__main__":
    main()


