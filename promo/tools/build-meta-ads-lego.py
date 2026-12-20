"""python promo/tools/build-meta-ads-lego.py [directorio de demos]

Requires FFmpeg with libass, Japanese fonts, Node, NumPy and Pillow.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageDraw

spec = importlib.util.spec_from_file_location("reel", Path(__file__).with_name("build-viral-reel-v2.py"))
reel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reel)
PROMO, SR, FPS = reel.PROMO, reel.SR, reel.FPS
FRAMES = 840
SAFE = (80, 260, 900, 1480)
CLIPS = (*reel.CLIPS, "19-anki")
# Source index, first frame, frame count, crop top. Cut down to the choices.
ANKI = ((3, 24, 45, 398), (3, 156, 45, 398))
HOOKS = {
    "A-anki": (ANKI, r"Jugá en japonés\Ncon tu Anki"),
    "B-control": (((0, 15, 45, 420), (0, 60, 45, 544)), r"Juego de japonés ·\N¿Vino o leche?"),
    "C-gratis": (((2, 4, 45, 420), (2, 49, 45, 510)), r"Jugá en japonés gratis ·\NSin descargar"),
}
BODY = ((0, 0, 90, 420), (0, 90, 90, 544), (1, 0, 180, 420),
        *ANKI, (2, 4, 90, 420), (2, 94, 90, 510), (2, 10, 120, None))
LINES = [
    (0, 1, "Tu turno en Tokio"), (1, 2, "Escuchá el pedido"),
    (2, 3, "ミルク · miruku"), (3, 5, "¿Vino o leche?"), (5, 6, "¡Era leche!"),
    (6, 7, "¿Cuál dice cien?"), (7, 9, "日・白・百"), (9, 10, "Elegiste C"),
    (10, 11, "百 = cien"), (11, 12, "Por una rayita."),
    (12, 13, "¿Ya usás Anki?"), (13, 15, "Importá tu mazo"),
    (15, 16, "Ken pregunta…"), (16, 18, "このゲーム、いくら？"),
    (18, 19, "¿Cuánto sale este juego?"), (19, 20, "Gratis."),
    (20, 21, "Gratis · Sin descargar"),
    (21, 25, r"{\fs118}Turno Noche\N{\fs61}Jugar ahora · Gratis en la web"),
]


def ff(tmp, *args):
    return subprocess.check_output(["ffmpeg", "-v", "error", "-y", *args], cwd=tmp)


def subtitles(tmp, lines):
    path = tmp / "lines.ass"
    reel.subtitles(path, "Arial", lines)
    data = path.read_text(encoding="utf8").replace("540,410", "490,367")
    data = data.replace(r"490,367)}{\fs118", r"490,1050)}{\fs118")
    path.write_text(data, encoding="utf8")


def check_type(tmp):
    cursor = 0
    for start, end, line in LINES:
        if start != cursor or end - start < 1 or line.count(r"\N") > 1:
            raise ValueError(f"Tiempo o texto inválido: {line}")
        cursor = end
    if cursor * FPS != sum(shot[2] for shot in BODY):
        raise ValueError("Los subtítulos no cubren todo el cuerpo")
    samples = [line for _, line in HOOKS.values()] + [line for _, _, line in LINES]
    subtitles(tmp, [(i, i+1, line) for i, line in enumerate(samples)])
    # Green background distinguishes both the dark outline and ivory fill.
    result = subprocess.run(["ffmpeg", "-f", "lavfi", "-i",
                             f"color=lime:s=1080x1920:r=1:d={len(samples)}",
                             "-vf", "ass=lines.ass,format=gray", "-f", "rawvideo", "-"],
                            cwd=tmp, capture_output=True, check=True)
    if b"failed to find" in result.stderr.lower():
        raise ValueError("Faltan glifos. Instalá una fuente japonesa.")
    bounds = []
    for frame, line in zip(np.frombuffer(result.stdout, np.uint8).reshape(len(samples), 1920, 1080), samples):
        y, x = np.where(frame != frame[0, 0])
        left, top, right, bottom = SAFE
        if not x.size or x.min() < left or x.max() >= right or y.min() < top or y.max() > bottom:
            raise ValueError(f"Fuera de zona segura: {line}")
        bounds.append((x.min(), y.min(), x.max(), y.max()))
    return bounds


def sources(folder):
    clips = [folder.resolve() / (name + ".mp4") for name in CLIPS]
    streams = [reel.probe(p) for p in clips]
    for shots in [BODY, *(h[0] for h in HOOKS.values())]:
        for src, start, count, _ in shots:
            v = streams[src]["video"]
            if ((v["width"], v["height"], v["avg_frame_rate"]) != (1080, 1920, "30/1")
                    or int(v["nb_frames"]) < start + count):
                raise ValueError(f"Captura incompatible: {clips[src]}")
    return clips, streams


def video(tmp, inputs, name, shots, lines):
    subtitles(tmp, lines)
    graph = []
    for i, (src, start, count, top) in enumerate(shots):
        chain = f"[{src}:v]trim=start_frame={start}:end_frame={start+count},setpts=PTS-STARTPTS,"
        if top is None:
            # Only the store and Ken, without the dialogue or answer panel.
            chain += "crop=740:356:170:450,scale=1080:520,pad=1080:1920:0:380:0x10162a"
        else:
            # Show the intercom alone before the choices. Fit the whole
            # active panel between the subtitle and the Reels controls.
            shift, height = 0, 1028
            if src == 0:
                shift, height = (244, 1072) if top == 544 else (0, 860)
            elif src == 1:
                # Follow the answer panel when it opens under the labels.
                shift = "'288*gte(t,3.8)'"
            elif src == 2:
                height = 1180
            fit = ",scale=-2:1028" if height > 1028 else ""
            chain += (f"crop=740:1316:170:{top},split[full{i}][bg{i}];"
                      f"[full{i}]crop=740:{height}:0:{shift}{fit}[game{i}];"
                      f"[bg{i}]scale=108:192,gblur=sigma=6,eq=brightness=-0.22,"
                      f"scale=1080:1920[room{i}];[room{i}][game{i}]overlay=490-w/2:448")
        graph.append(chain + f",scale=out_range=tv,format=yuv420p,setsar=1[v{i}]")
    graph.append("".join(f"[v{i}]" for i in range(len(shots))) +
                 f"concat=n={len(shots)}:v=1:a=0,ass=lines.ass[out]")
    ff(tmp, *inputs, "-filter_complex", ";".join(graph), "-map", "[out]", "-r", "30",
       "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p",
       "-color_range", "tv", "-bf", "0", name + ".mp4")


def audio_source(index, stream, seconds):
    if "audio" in stream:
        return f"[{index}:a:0]aresample=48000,aformat=channel_layouts=mono"
    if index != 3:
        raise ValueError(f"Falta el audio de {CLIPS[index]}")
    return f"anullsrc=r=48000:cl=mono,atrim=duration={seconds}"


def mix(tmp, inputs, streams, key):
    # Keep the initial consonant and the complete reply in Ken's recording.
    parts = {"A-anki": [(3, .8, 1.5), (3, 5.2, 1.5)],
             "B-control": [(0, .8, 3)], "C-gratis": [(2, 0, 3)],
             "body": [(0, 0, 6), (1, 0, 6), (3, .8, 1.5), (3, 5.2, 1.5), (2, 0, 6.5)]}[key]
    duration = 25 if key == "body" else 3
    graph = []
    for i, (src, start, length) in enumerate(parts):
        chain = audio_source(src, streams[src], start + length)
        graph.append(f"{chain},atrim={start}:{start+length},asetpts=PTS-STARTPTS[a{i}]")
    graph.append("".join(f"[a{i}]" for i in range(len(parts))) +
                 f"concat=n={len(parts)}:v=0:a=1,apad=whole_dur={duration}[a]")
    data = ff(tmp, *inputs, "-filter_complex", ";".join(graph), "-map", "[a]", "-f", "f32le", "-")
    voices = np.frombuffer(data, "<f4")
    t = np.arange(SR * duration) / SR
    air = np.random.default_rng(43).normal(size=t.size)
    room = .035 * np.convolve(air, np.hanning(49)/24, mode="same")
    room += (.009 + .004*np.cos(.7*t))*np.sin(2*np.pi*100*t + .5*np.sin(2*t))
    room *= np.where(np.repeat(np.max(abs(voices.reshape(-1, 960)), axis=1), 960) > .02, .35, 1)
    script = """import {sfxPlan} from './konbini/js/core/audio.js';
console.log(JSON.stringify({tap:sfxPlan('tap'),chime:sfxPlan('chime')}))"""
    plans = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=reel.ROOT))
    cues = {"A-anki": [(.1, "tap"), (1.5, "tap")], "B-control": [(.05, "chime")],
            "C-gratis": [(1.55, "chime")], "body": [(1.5, "tap"), (12, "tap"),
                                                  (13.5, "tap"), (21.55, "chime")]}
    for at, sound in cues[key]:
        for tone in plans[sound]:
            reel.effect(room, at, tone)
    fade = np.minimum(1, (duration-t)/.04)
    if key != "body":
        fade = np.minimum(fade, np.clip((2.86-t)/.08, 0, 1))
    return (voices + room) * fade


def limit(signal):
    return .79 * np.tanh(signal / .79)


def loudness(tmp, data):
    result = subprocess.run(["ffmpeg", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                             "-af", "loudnorm=I=-15:print_format=json", "-f", "null", "-"],
                            input=data.astype("<f4").tobytes(), stderr=subprocess.PIPE, check=True)
    report = result.stderr
    return float(json.loads(report[report.rindex(b"{"):report.rindex(b"}")+1])["input_i"])


def packets(data):
    # ADTS frame lengths include the header.
    pos = 0
    while pos < len(data):
        size = (int.from_bytes(data[pos+3:pos+6], "big") >> 5) & 8191
        if size < 7 or pos + size > len(data):
            raise ValueError("AAC inválido")
        yield data[pos:pos+size]
        pos += size


def encode(tmp, signal):
    (tmp / "mix.raw").write_bytes(signal.astype("<f4").tobytes())
    return list(packets(ff(tmp, "-f", "f32le", "-ar", "48000", "-ac", "1", "-i", "mix.raw",
                           "-c:a", "aac", "-aac_pns", "0", "-b:a", "160k", "-f", "adts", "-")))


def assemble(tmp, key, hook, body, shared):
    # Splice inside the quiet tail before 3 s. AAC overlaps adjacent windows,
    # and a fresh encoder can otherwise change samples long after the cut.
    gain = 10**((-15-loudness(tmp, hook))/20)
    for _ in range(6):
        signal = np.concatenate((limit(hook*gain), body))
        level = loudness(tmp, signal)
        if abs(level + 15) < .08:
            break
        gain *= 10**(np.clip((-15-level)*6, -6, 6)/20)
    prefix = encode(tmp, signal)[:137]
    (tmp / "audio.aac").write_bytes(b"".join(prefix + shared[137:]))
    (tmp / "list.txt").write_text(f"file '{key}.mp4'\nfile 'body.mp4'\n", encoding="ascii")
    out = tmp / f"meta-ad-{key}.mp4"
    # Remove one priming frame and trim the final half AAC frame.
    ff(tmp, "-f", "concat", "-i", "list.txt", "-i", "audio.aac", "-c", "copy",
       "-bsf:a", "aac_adtstoasc,setts=pts=(N-1)*1024/(48000*TB):dts=(N-1)*1024/(48000*TB)"
       r":duration=if(eq(N\,1313)\,512\,1024)/(48000*TB)",
       "-movflags", "+faststart", out)
    return out


def verify(path):
    info = reel.probe(path)
    v, a = info["video"], info["audio"]
    if ((v["width"], v["height"], v["codec_name"], v["pix_fmt"], v["avg_frame_rate"],
         int(v["nb_frames"])) != (1080, 1920, "h264", "yuv420p", "30/1", FRAMES)
            or a["codec_name"] != "aac" or int(a["sample_rate"]) != SR
            or any(float(s["duration"]) != 28 or float(s["start_time"]) != 0 for s in (a, v))):
        raise ValueError(f"Formato inesperado: {path}")
    with path.open("rb") as stream:
        header = stream.read(65536)
    if b"moov" not in header.split(b"mdat", 1)[0]:
        raise ValueError(f"Falta faststart: {path}")
    pcm = ff(path.parent, "-i", path, "-map", "0:a", "-f", "f32le", "-")
    level = loudness(path.parent, np.frombuffer(pcm, "<f4"))
    print(path.name, level, "LUFS")
    if abs(level + 15) > .25:
        raise ValueError(f"Nivel inesperado: {level}")


def body_hash(path, track):
    return ff(path.parent, "-i", path, "-ss", "3", "-map", "0:"+track, "-f", "hash", "-")


def storyboard(tmp, outputs):
    sheet = Image.new("RGB", (5*228+48, 3*396+44), "#FFFBF5")
    draw = ImageDraw.Draw(sheet)
    for row, path in enumerate(outputs):
        draw.text((14, 222+396*row), "ABC"[row], fill="#1A1816", font_size=22)
        for col, time in enumerate((.8, 5.5, 11.5, 16.5, 26.5)):
            x = 44+228*col
            draw.text((x, 10), f"{time:.1f} s", fill="#1A1816", font_size=16)
            raw = ff(tmp, "-ss", str(time), "-i", path, "-frames:v", "1", "-vf", "scale=216:384",
                     "-pix_fmt", "rgb24", "-f", "rawvideo", "-")
            sheet.paste(Image.frombytes("RGB", (216, 384), raw), (x, 40+396*row))
    sheet.save(tmp / "meta-ads-storyboard.png")


def default_demos():
    local = PROMO / "demos"
    if local.is_dir() or not (reel.ROOT / ".git").is_file():
        return local
    # Linked worktrees omit the ignored MP4 captures.
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=reel.ROOT, text=True).strip()
    return Path(common).parent / "promo" / "demos"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("demos", type=Path, nargs="?")
    clips, streams = sources(parser.parse_args().demos or default_demos())
    inputs = [item for clip in clips for item in ("-i", clip)]
    with tempfile.TemporaryDirectory(dir=PROMO) as folder:
        tmp = Path(folder)
        check_type(tmp)
        body = mix(tmp, inputs, streams, "body")
        gain = 1
        for _ in range(4):
            gain *= 10**((-15-loudness(tmp, limit(body*gain)))/20)
        body = limit(body*gain)
        shared = encode(tmp, np.concatenate((np.zeros(3*SR), body)))
        video(tmp, inputs, "body", BODY, LINES)
        outputs = []
        for key, (shots, line) in HOOKS.items():
            video(tmp, inputs, key, shots, [(0, 3, line)])
            out = assemble(tmp, key, mix(tmp, inputs, streams, key), body, shared)
            verify(out)
            outputs.append(out)
        storyboard(tmp, outputs)
        for path in [*outputs, tmp / "meta-ads-storyboard.png"]:
            path.replace(PROMO / path.name)


if __name__ == "__main__":
    main()

