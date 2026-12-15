"""Assemble a punchy 1080x1920 30fps viral Reel / TikTok video for Turno Noche (ヨルマート).

Combines:
- Animated neon Tokyo konbini hook intro (fachada-noche.webp + clock + kinetic text)
- Beat-synced real gameplay clips from promo/demos/ (including the new Anki module 19-anki.mp4!)
- High-contrast TikTok/Reels-safe kinetic captions & badges
- Fast-paced breakroom minigame montage (Hora pico, Kanji del día, Conexiones, Shiritori)
- Punchy stats slam (99 noches · 2.723 palabras · 629 kanji · 4.710 voces · Anki nativo)
- Mobile CTA end card with live URL (manuelm512.github.io/turno-noche)
- Custom 120 BPM city-pop soundtrack mixed cleanly with real Japanese voice & game SFX.

Usage: python promo/tools/build-viral-reel.py
"""
from pathlib import Path
import math
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
KONBINI = ROOT / "konbini"
PROMO = ROOT / "promo"
DEMOS = PROMO / "demos"
OUT_VIDEO = PROMO / "turno-noche-reel-viral.mp4"
OUT_MUSIC = PROMO / "out" / "reel-music.wav"

W, H, FPS = 1080, 1920, 30
LIVE_URL = "manuelm512.github.io/turno-noche"

# Palette — Turno Noche neon konbini
BG_DARK = (10, 16, 36)
BG_DEEP = (6, 10, 24)
AMBER = (255, 198, 72)
CYAN = (96, 224, 255)
MINT = (92, 232, 168)
PINK = (255, 108, 152)
WHITE = (248, 250, 255)
MUTED = (182, 194, 220)


def load_font(candidates, size):
    base = Path(r"C:\Windows\Fonts")
    for name in candidates:
        p = base / name
        if p.is_file():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


FONTS = {
    "hero": load_font(["segoeuib.ttf", "arialbd.ttf"], 76),
    "title": load_font(["segoeuib.ttf", "arialbd.ttf"], 60),
    "sub": load_font(["segoeui.ttf", "arial.ttf"], 38),
    "pill": load_font(["segoeuib.ttf", "arialbd.ttf"], 30),
    "stat_big": load_font(["segoeuib.ttf", "arialbd.ttf"], 108),
    "stat_sub": load_font(["segoeuib.ttf", "arialbd.ttf"], 42),
    "url": load_font(["consolab.ttf", "segoeuib.ttf"], 40),
    "jp": load_font(["YuGothB.ttc", "meiryob.ttc", "msgothic.ttc"], 52),
    "jp_lg": load_font(["YuGothB.ttc", "meiryob.ttc", "msgothic.ttc"], 82),
    "clock": load_font(["consolab.ttf", "segoeuib.ttf"], 54),
}


def wrap_text(draw, text, font, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if draw.textlength(test, font=font) <= max_w or not cur:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_centered_text(draw, y, text, font, fill, stroke_fill=(8, 12, 28), stroke_width=6, max_w=920, line_gap=12):
    lines = wrap_text(draw, text, font, max_w)
    cur_y = y
    for ln in lines:
        bb = draw.textbbox((0, 0), ln, font=font, stroke_width=stroke_width)
        tw = bb[2] - bb[0]
        th = bb[3] - bb[1]
        x = (W - tw) // 2
        draw.text((x, cur_y), ln, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)
        cur_y += th + line_gap
    return cur_y


def draw_pill(draw, cx, y, text, bg, fg, border=None, font=None, pad_x=30, pad_y=14):
    font = font or FONTS["pill"]
    bb = draw.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    bw, bh = tw + pad_x * 2, th + pad_y * 2
    x0 = cx - bw // 2
    draw.rounded_rectangle([x0, y, x0 + bw, y + bh], radius=bh // 2, fill=bg, outline=border, width=3 if border else 0)
    draw.text((x0 + pad_x - bb[0], y + pad_y - bb[1]), text, font=font, fill=fg)
    return y + bh


def make_caption_overlay(path, badge, headline, subline="", badge_color=AMBER, bottom_note=""):
    """Create a transparent 1080x1920 PNG overlay with zero UI overlap and crisp pills."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Top header area (y = 0..325): clean dark backdrop
    for y in range(0, 325):
        alpha = int(245 if y < 290 else 245 * (1 - (y - 290) / 35))
        draw.line([(0, y), (W, y)], fill=(8, 12, 28, alpha))

    # Crisp subtle neon phone bezel around the gameplay viewport (x=212..868, y=322..1738)
    draw.rounded_rectangle([206, 316, 874, 1744], radius=38, outline=(*badge_color, 180), width=4)

    # Badge + Headline cleanly inside y = 62..295 (zero overlap with phone!)
    y_next = draw_pill(draw, W // 2, 62, badge, bg=(18, 28, 58, 245), fg=badge_color, border=badge_color)
    draw_centered_text(draw, y_next + 20, headline, FONTS["title"], WHITE, stroke_width=7, max_w=960, line_gap=8)

    # Subline pill cleanly BELOW the phone frame (y = 1768), never blocking gameplay buttons!
    if subline:
        draw_pill(draw, W // 2, 1766, subline, bg=(16, 26, 56, 245), fg=WHITE, border=badge_color, font=FONTS["pill"], pad_x=32, pad_y=14)
    if bottom_note:
        draw_centered_text(draw, 1845, bottom_note, FONTS["pill"], MUTED, stroke_width=3)

    img.save(path)


def render_hook_intro(tmp_dir, dur=2.5):
    """Animated 2.5s scroll-stopping hook using fachada-noche.webp with neon glow & clock."""
    out = tmp_dir / "seg_00_hook.mp4"
    facade = Image.open(KONBINI / "img" / "fachada-noche.webp").convert("RGB")
    frames = int(dur * FPS)
    fdir = tmp_dir / "hook_frames"
    fdir.mkdir(exist_ok=True)

    for f in range(frames):
        t = f / FPS
        p = t / dur
        # Smooth Ken Burns zoom-in on the Tokyo konbini storefront
        zoom = 1.06 + 0.14 * p
        scale = max(W / facade.width, H / facade.height) * zoom
        nw, nh = int(facade.width * scale), int(facade.height * scale)
        bg = facade.resize((nw, nh), Image.Resampling.LANCZOS)
        left = (nw - W) // 2
        top = int((nh - H) * 0.42)
        frame = bg.crop((left, top, left + W, top + H)).convert("RGBA")

        # Moody night gradient overlay so typography pops massively
        scrim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(scrim)
        for y in range(H):
            # Darker top & bottom, clearer middle showing glowing konbini
            dist_mid = abs(y - H * 0.56) / (H * 0.56)
            alpha = int(min(225, 95 + 135 * (dist_mid ** 1.25)))
            sd.line([(0, y), (W, y)], fill=(8, 13, 30, alpha))
        frame = Image.alpha_composite(frame, scrim)
        draw = ImageDraw.Draw(frame)

        # Pulsing neon clock pill
        pulse = 0.75 + 0.25 * math.sin(t * 9.0)
        amb = tuple(int(c * pulse) for c in AMBER)
        draw.rounded_rectangle([320, 148, 760, 236], radius=24, fill=(14, 22, 46, 235), outline=amb, width=4)
        clock_txt = "22:00 · TOKIO" if int(t * 2) % 2 == 0 else "22 00 · TOKIO"
        bb = draw.textbbox((0, 0), clock_txt, font=FONTS["clock"])
        draw.text(((W - (bb[2] - bb[0])) // 2, 148 + (88 - (bb[3] - bb[1])) // 2 - bb[1]), clock_txt, font=FONTS["clock"], fill=AMBER)

        # Giant scroll-stopping hook question (pops in cleanly at 0.15s)
        if t >= 0.12:
            pop = min(1.0, (t - 0.12) / 0.22)
            y_off = int((1 - pop) * 45)
            draw_centered_text(
                draw, 300 + y_off,
                "¿Y si aprendieras JAPONÉS",
                FONTS["hero"], WHITE, stroke_width=10, max_w=960
            )
            draw_centered_text(
                draw, 495 + y_off,
                "atendiendo un KONBINI",
                FONTS["hero"], AMBER, stroke_width=10, max_w=960
            )
            draw_centered_text(
                draw, 600 + y_off,
                "en el turno noche?",
                FONTS["hero"], CYAN, stroke_width=10, max_w=960
            )

        # Bottom Japanese neon brand badge
        if t >= 0.7:
            draw.rounded_rectangle([210, 1395, 870, 1545], radius=28, fill=(12, 20, 44, 235), outline=CYAN, width=4)
            draw_centered_text(draw, 1412, "ヨルマート", FONTS["jp"], AMBER, stroke_width=4)
            draw_centered_text(draw, 1480, "TURNO NOCHE · DE CERO A JLPT N3", FONTS["pill"], WHITE, stroke_width=3)

        frame.convert("RGB").save(fdir / f"f{f:04d}.jpg", quality=92)

    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-framerate", str(FPS), "-i", str(fdir / "f%04d.jpg"),
        "-f", "lavfi", "-t", f"{dur:.2f}", "-i", "anullsrc=r=48000:cl=stereo",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-shortest", str(out)
    ], check=True)
    return out


def render_stats_cta(tmp_dir, dur=8.0):
    """Kinetic stats slam (0..3.2s) + glowing mobile CTA end card (3.2..8.0s)."""
    out = tmp_dir / "seg_99_cta.mp4"
    facade = Image.open(KONBINI / "img" / "fachada-amanecer.webp").convert("RGB")
    icon = Image.open(KONBINI / "img" / "icon-512.png").convert("RGBA").resize((190, 190), Image.Resampling.LANCZOS)
    frames = int(dur * FPS)
    fdir = tmp_dir / "cta_frames"
    fdir.mkdir(exist_ok=True)

    # Pre-scale dawn facade
    scale = max(W / facade.width, H / facade.height) * 1.12
    bg_full = facade.resize((int(facade.width * scale), int(facade.height * scale)), Image.Resampling.LANCZOS)

    stats = [
        (0.0, 1.05, "99 NOCHES", "DE KANA A JLPT N3", AMBER),
        (1.05, 2.1, "4.710 VOCES", "2.723 PALABRAS · 629 KANJI", CYAN),
        (2.1, 3.2, "ANKI + 4 JUEGOS", "100% GRATIS · SIN INSTALAR", MINT),
    ]

    for f in range(frames):
        t = f / FPS
        if t < 3.2:
            # High-impact kinetic stats slam on deep neon grid
            frame = Image.new("RGB", (W, H), BG_DARK)
            draw = ImageDraw.Draw(frame)
            # Subtle neon horizon lines
            for gy in range(200, H, 120):
                draw.line([(0, gy), (W, gy)], fill=(22, 34, 68), width=2)
            for s0, s1, big, sub, col in stats:
                if s0 <= t < s1:
                    loc = (t - s0) / (s1 - s0)
                    y_pop = int((1 - min(1.0, loc / 0.18)) * 50)
                    draw.rounded_rectangle([70, 620 + y_pop, W - 70, 1140 + y_pop], radius=40, fill=(16, 26, 56), outline=col, width=6)
                    draw_centered_text(draw, 725 + y_pop, big, FONTS["stat_big"], col, stroke_width=8, max_w=900)
                    draw_centered_text(draw, 910 + y_pop, sub, FONTS["stat_sub"], WHITE, stroke_width=5, max_w=880)
                    # Progress pills
                    for idx in range(3):
                        px = W // 2 - 90 + idx * 90
                        c = col if idx == stats.index((s0, s1, big, sub, col)) else (52, 68, 108)
                        draw.ellipse([px - 14, 1210, px + 14, 1238], fill=c)
                    break
        else:
            # Dawn storefront CTA card!
            lt = t - 3.2
            p = min(1.0, lt / 4.8)
            nw, nh = bg_full.size
            left = int((nw - W) * (0.45 + 0.08 * p))
            top = int((nh - H) * 0.45)
            frame = bg_full.crop((left, top, left + W, top + H)).convert("RGBA")
            scrim = Image.new("RGBA", (W, H), (10, 16, 36, 178))
            frame = Image.alpha_composite(frame, scrim)
            draw = ImageDraw.Draw(frame)

            # App icon centered
            frame.paste(icon, ((W - 190) // 2, 230), icon)

            draw_centered_text(draw, 455, "TURNO NOCHE", FONTS["hero"], WHITE, stroke_width=9)
            draw_centered_text(draw, 548, "ヨルマート", FONTS["jp_lg"], AMBER, stroke_width=6)

            # Glowing feature summary pills (100% crisp ASCII/Latin glyphs)
            draw_pill(draw, W // 2, 695, "•  99 NOCHES · 84 LECTURAS JLPT", bg=(18, 28, 58, 240), fg=WHITE, border=CYAN)
            draw_pill(draw, W // 2, 785, "•  IMPORTÁ TU PROGRESO DE ANKI", bg=(18, 28, 58, 240), fg=MINT, border=MINT)
            draw_pill(draw, W // 2, 875, "•  JUGÁ EN EL CELULAR · SIN DESCARGAS", bg=(18, 28, 58, 240), fg=AMBER, border=AMBER)

            # Main CTA box with live URL
            pulse = 0.8 + 0.2 * math.sin(lt * 7.0)
            glow_col = (int(AMBER[0] * pulse), int(AMBER[1] * pulse), int(AMBER[2] * pulse))
            draw.rounded_rectangle([72, 1035, W - 72, 1345], radius=34, fill=(14, 22, 46, 245), outline=glow_col, width=6)
            draw_centered_text(draw, 1072, "JUGÁ GRATIS AHORA:", FONTS["stat_sub"], AMBER, stroke_width=4)
            draw.rounded_rectangle([108, 1152, W - 108, 1252], radius=20, fill=(24, 38, 76, 255), outline=CYAN, width=3)
            draw_centered_text(draw, 1180, LIVE_URL, FONTS["url"], WHITE, stroke_width=3, max_w=840)
            draw_centered_text(draw, 1276, "Instalable como app (PWA) · Funciona offline", FONTS["pill"], MUTED, stroke_width=2)

            # Viral retention prompt (above bottom UI safe zone)
            draw_centered_text(draw, 1425, "Guardá este video para practicar hoy a la noche", FONTS["sub"], WHITE, stroke_width=6, max_w=920)
            frame = frame.convert("RGB")

        frame.save(fdir / f"f{f:04d}.jpg", quality=92)

    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-framerate", str(FPS), "-i", str(fdir / "f%04d.jpg"),
        "-f", "lavfi", "-t", f"{dur:.2f}", "-i", "anullsrc=r=48000:cl=stereo",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-shortest", str(out)
    ], check=True)
    return out


def prepare_demo_segment(tmp_dir, idx, clip_name, start_s, dur_s, badge, headline, subline="", badge_color=AMBER, keep_audio=True):
    """Trim a 1080x1920 vertical gameplay clip, zoom slightly to fill nicely, and stamp viral captions."""
    src = DEMOS / clip_name
    if not src.is_file():
        raise FileNotFoundError(f"Missing clip: {src}")
    overlay = tmp_dir / f"ov_{idx:02d}.png"
    make_caption_overlay(overlay, badge, headline, subline=subline, badge_color=badge_color)
    out = tmp_dir / f"seg_{idx:02d}.mp4"

    # Check if source has an audio stream
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(src)],
        capture_output=True, text=True
    )
    has_audio = bool(probe.stdout.strip()) and keep_audio

    # Fit phone cleanly inside the neon bezel (x=212..868, y=322..1738 -> 656x1416), zero clash with top/bottom captions!
    v_filter = (
        f"[0:v]crop=740:1600:170:262,scale=656:1416:flags=lanczos,"
        f"pad=1080:1920:212:322:color=0x0a1024,fps={FPS}[bg];"
        f"[bg][1:v]overlay=0:0,format=yuv420p[v]"
    )

    if has_audio:
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{start_s:.2f}", "-t", f"{dur_s:.2f}", "-i", str(src),
            "-i", str(overlay),
            "-filter_complex", v_filter + ";[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.35[a]",
            "-map", "[v]", "-map", "[a]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-shortest", str(out)
        ]
    else:
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{start_s:.2f}", "-t", f"{dur_s:.2f}", "-i", str(src),
            "-i", str(overlay),
            "-f", "lavfi", "-t", f"{dur_s:.2f}", "-i", "anullsrc=r=48000:cl=stereo",
            "-filter_complex", v_filter,
            "-map", "[v]", "-map", "2:a",
            "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-shortest", str(out)
        ]
    subprocess.run(cmd, check=True)
    return out


def main():
    # 1. Generate 120 BPM city-pop soundtrack
    print("1/4 Generating 120 BPM Tokyo konbini soundtrack...")
    subprocess.run(["node", str(PROMO / "tools" / "reel-music.mjs"), str(OUT_MUSIC)], check=True)

    with tempfile.TemporaryDirectory(prefix="tn-reel-") as td:
        tmp = Path(td)
        segments = []

        print("2/4 Rendering animated hook intro...")
        segments.append(render_hook_intro(tmp, dur=2.5))

        # Beat-synced gameplay sequence (total = 2.5 + 21.5 + 8.0 = 32.0s exact!)
        plan = [
            # (clip, start, dur, badge, headline, subline, color, keep_audio)
            ("04-intercomunicador.mp4", 0.6, 3.0, "TURNO DE 5 MINUTOS", "Atendé clientes en japonés real", "4.710 voces japonesas incluidas", CYAN, True),
            ("12-armar-el-kanji.mp4", 1.2, 2.5, "KANJI SIN SUFRIR", "Armá cada kanji pieza por pieza", "Sin memorizar listas infinitas", AMBER, True),
            ("06-etiqueta-trucha.mp4", 0.5, 2.0, "OJO AL DETALLE", "Cazá las etiquetas truchas", "シ vs ツ · 右 vs 石", PINK, True),
            ("11-armar-la-frase.mp4", 2.0, 2.5, "GRAMÁTICA EN CONTEXTO", "Respondé al cliente en japonés", "De cero (kana) hasta JLPT N3", MINT, True),
            # Rapid breakroom minigame montage!
            ("17-hora-pico.mp4", 1.5, 1.5, "SALA DE DESCANSO", "4 minijuegos diarios", "Hora pico · 60 s en la caja", AMBER, True),
            ("15-kanji-del-dia.mp4", 2.0, 1.5, "SALA DE DESCANSO", "Wordle + Conexiones + Shiritori", "Con el vocabulario que ya sabés", CYAN, True),
            ("18-shiritori.mp4", 2.5, 1.5, "SALA DE DESCANSO", "Shiritori contra el encargado", "Con audio y pistas en vivo", PINK, True),
            # Huge hook for Japanese learners: Anki import -> preview -> flashcard flip!
            ("19-anki.mp4", 3.3, 4.5, "NUEVO · COMPATIBLE CON ANKI", "Traé tus mazos y tu progreso", "Soporta .apkg / .txt + FSRS-6", MINT, False),
            # Long JLPT readings
            ("14-lectura-larga.mp4", 1.5, 2.5, "LECTURA REAL JLPT", "84 lecturas con glosa al toque", "Tocá cualquier palabra para espiar", AMBER, True),
        ]

        print(f"3/4 Rendering {len(plan)} gameplay scenes + CTA...")
        for i, (clip, st, du, badge, head, sub, col, ka) in enumerate(plan, 1):
            segments.append(prepare_demo_segment(tmp, i, clip, st, du, badge, head, sub, col, ka))

        segments.append(render_stats_cta(tmp, dur=8.0))

        # Concatenate video + clip audio
        concat_list = tmp / "concat.txt"
        concat_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in segments), encoding="utf-8")
        joined = tmp / "joined.mp4"
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "concat", "-safe", "0", "-i", str(concat_list),
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", str(joined)
        ], check=True)

        # Final master mix: music bed + game SFX/voices with clean loudness normalization
        print("4/4 Mastering final 1080x1920 viral MP4 with audio mix...")
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(joined),
            "-i", str(OUT_MUSIC),
            "-filter_complex",
            "[0:a]volume=1.35[game];"
            "[1:a]aresample=48000,volume=0.58[bgm];"
            "[game][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,"
            "alimiter=limit=0.95,loudnorm=I=-14:TP=-1.5:LRA=9[aout]",
            "-map", "0:v", "-map", "[aout]",
            "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest",
            str(OUT_VIDEO)
        ], check=True)

    size_mb = OUT_VIDEO.stat().st_size / 1048576
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=width,height,r_frame_rate",
         "-of", "default=noprint_wrappers=1", str(OUT_VIDEO)],
        capture_output=True, text=True
    )
    print(f"DONE -> {OUT_VIDEO} ({size_mb:.2f} MB)")
    print(probe.stdout.strip())


if __name__ == "__main__":
    main()
