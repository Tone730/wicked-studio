#!/usr/bin/env python3
"""Wicked Studio CLI — local ASCII/glyph art converter and animator.

Works with Python 3.10+ and Pillow (already installed on this machine).
No account, API key, cloud service or browser required.

Examples:
  python wicked_ascii.py convert art.png -o out --cols 120 --format png,txt,html
  python wicked_ascii.py convert "photos/*.jpg" -o out --batch --ramp dense --color duotone
  python wicked_ascii.py convert art.png -o out --animate --motion wave --frames 24 --format gif
  python wicked_ascii.py convert art.png -o out --animate --motion ripple --frames 24 --format webp
  python wicked_ascii.py convert art.png -o out --project project.json
  python wicked_ascii.py open project.json
  python wicked_ascii.py watch "inbox/*.png" -o out --cols 100 --format png
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import math
import os
import random
import sys
import time
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Iterable, Sequence

try:
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError:
    print("Pillow is required. Install it with: python -m pip install Pillow", file=sys.stderr)
    raise SystemExit(2)


RAMPS = {
    "classic": " .:-=+*#%@",
    "fine": " .,:;irsXA253hMHGS#9B&@",
    "dense": " .'`^\",:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    "minimal": " .:+#",
    "blocks": " ░▒▓█",
    "braille": " ⠀⠂⠆⠖⠶⠷⠿⣿",
    "code": " 01{}<>/;=+*#",
    "kana": " ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ",
}

MOTIONS = ("none", "drift", "wave", "ripple", "glitch", "pulse", "scanline", "swirl", "zoom", "shake", "kaleido", "flip")
FORMATS = ("txt", "html", "png", "jpg", "webp", "svg", "gif")


@dataclass
class Options:
    cols: int = 110
    aspect: float = 0.55
    ramp: str = "classic"
    dither: str = "floyd"
    contrast: float = 1.15
    saturate: float = 1.0
    invert: bool = False
    color: str = "source"
    bg: str = "#08060c"
    fg: str = "#e8dcff"
    color_a: str = "#b69aff"
    color_b: str = "#7c3aed"
    font_size: int = 12
    animate: bool = False
    motion: str = "wave"
    amount: float = 0.6
    frames: int = 24
    duration: int = 80


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    try:
        n = int(value, 16)
        return (n >> 16) & 255, (n >> 8) & 255, n & 255
    except ValueError:
        return (255, 255, 255)


def clamp(v: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if v < a else b if v > b else v


def load_font(size: int):
    candidates = [
        "C:/Windows/Fonts/consola.ttf",
        "C:/Windows/Fonts/cour.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
    return ImageFont.load_default()


def sample_image(img: Image.Image, opts: Options, phase: float, seed: int = 0) -> Image.Image:
    """Apply a motion transform and downsample to the glyph grid."""
    w, h = img.size
    cols = max(16, opts.cols)
    rows = max(8, int(cols * (h / max(1, w)) * opts.aspect))
    if opts.motion == "none" or not opts.animate:
        return img.convert("RGB").resize((cols, rows), Image.Resampling.LANCZOS)

    # Work in a normalized square so motions behave consistently.
    side = max(cols, rows)
    base = Image.new("RGB", (side, side), (0, 0, 0))
    src = img.convert("RGB")
    src.thumbnail((side, side), Image.Resampling.LANCZOS)
    base.paste(src, ((side - src.width) // 2, (side - src.height) // 2))
    px = base.load()
    out = Image.new("RGB", (cols, rows))
    opx = out.load()
    amp = opts.amount
    t = phase * math.tau
    rng = random.Random(seed + int(phase * 97))

    glitch = opts.motion == "glitch" and math.sin(t * 0.7) > 0.6
    for y in range(rows):
        v = (y + 0.5) / rows
        for x in range(cols):
            u = (x + 0.5) / cols
            dx, dy = u - 0.5, v - 0.5
            su, sv = u, v
            if opts.motion == "drift":
                su += math.sin(t + v * 5) * 0.035 * amp
                sv += math.cos(t * 0.7 + u * 4) * 0.02 * amp
            elif opts.motion == "wave":
                sv += math.sin(u * 11 + t * 2) * 0.05 * amp
            elif opts.motion == "ripple":
                d = math.hypot(dx, dy) + 0.0001
                su += dx / d * math.sin(d * 22 - t * 3) * 0.035 * amp
                sv += dy / d * math.sin(d * 22 - t * 3) * 0.035 * amp
            elif opts.motion == "pulse":
                k = 1 + math.sin(t * 2) * 0.09 * amp
                su, sv = 0.5 + dx * k, 0.5 + dy * k
            elif opts.motion == "scanline":
                su += math.sin(v * 60 + t * 6) * 0.015 * amp
            elif opts.motion == "swirl":
                a = math.sin(t * 0.8) * 0.5 * amp * (1 - clamp(math.hypot(dx, dy) * 2))
                c, s = math.cos(a), math.sin(a)
                su, sv = 0.5 + dx * c - dy * s, 0.5 + dx * s + dy * c
            elif opts.motion == "zoom":
                k = 1 + math.sin(t * 1.6) * 0.22 * amp
                su, sv = 0.5 + dx * k, 0.5 + dy * k
            elif opts.motion == "shake":
                su += rng.uniform(-0.02, 0.02) * amp
                sv += rng.uniform(-0.02, 0.02) * amp
            elif opts.motion == "kaleido":
                wedge = math.tau / 6
                a = math.atan2(dy, dx)
                folded = abs((a % wedge) - wedge / 2)
                r = clamp(math.hypot(dx, dy) * 2.4)
                su, sv = 0.5 + math.cos(folded) * r * amp, 0.5 + math.sin(folded) * r * amp
            elif opts.motion == "flip":
                if math.sin(t) > 0:
                    su = 1 - u
            if glitch and rng.random() > 0.6:
                su += rng.uniform(-0.12, 0.12) * amp
            sx = int(clamp(su, 0, 0.999) * (side - 1))
            sy = int(clamp(sv, 0, 0.999) * (side - 1))
            opx[x, y] = px[sx, sy]
    return out


def dither_luma(values: list[float], cols: int, rows: int, levels: int, mode: str) -> list[float]:
    if mode == "none" or levels < 2:
        return values
    out = list(values)
    if mode in ("floyd", "atkinson"):
        buf = list(values)
        max_i = levels - 1
        for y in range(rows):
            for x in range(cols):
                i = y * cols + x
                old = buf[i]
                new = round(clamp(old) * max_i) / max_i
                out[i] = new
                err = old - new
                if mode == "floyd":
                    if x + 1 < cols:
                        buf[i + 1] += err * 7 / 16
                    if y + 1 < rows:
                        if x > 0:
                            buf[i + cols - 1] += err * 3 / 16
                        buf[i + cols] += err * 5 / 16
                        if x + 1 < cols:
                            buf[i + cols + 1] += err / 16
                else:
                    e = err / 8
                    if x + 1 < cols:
                        buf[i + 1] += e
                    if x + 2 < cols:
                        buf[i + 2] += e
                    if y + 1 < rows:
                        if x > 0:
                            buf[i + cols - 1] += e
                        buf[i + cols] += e
                        if x + 1 < cols:
                            buf[i + cols + 1] += e
                    if y + 2 < rows:
                        buf[i + 2 * cols] += e
        return out
    bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
    for y in range(rows):
        for x in range(cols):
            i = y * cols + x
            out[i] = clamp(out[i] + (bayer[y % 4][x % 4] / 16 - 0.5) / max(1, levels - 1))
    return out


def build_cells(img: Image.Image, opts: Options, phase: float, seed: int = 0):
    small = sample_image(img, opts, phase, seed)
    cols, rows = small.size
    ramp = RAMPS.get(opts.ramp, opts.ramp) or RAMPS["classic"]
    bg = hex_rgb(opts.bg)
    fg = hex_rgb(opts.fg)
    ca = hex_rgb(opts.color_a)
    cb = hex_rgb(opts.color_b)
    pixels = list(small.get_flattened_data() if hasattr(small, "get_flattened_data") else small.getdata())
    lum: list[float] = []
    colors: list[tuple[int, int, int]] = []
    for r, g, b in pixels:
        if opts.saturate != 1:
            avg = (r + g + b) / 3
            r = int(clamp(avg + (r - avg) * opts.saturate, 0, 255))
            g = int(clamp(avg + (g - avg) * opts.saturate, 0, 255))
            b = int(clamp(avg + (b - avg) * opts.saturate, 0, 255))
        v = clamp(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 - 0.5) * opts.contrast + 0.5)
        if opts.invert:
            v = 1 - v
        lum.append(v)
        colors.append((r, g, b))
    quantized = dither_luma(lum, cols, rows, len(ramp), opts.dither)
    chars: list[str] = []
    for v in quantized:
        index = int(clamp(round(v * (len(ramp) - 1)), 0, len(ramp) - 1))
        chars.append(ramp[index])
    return cols, rows, chars, colors, quantized, (bg, fg, ca, cb)


def render_text(cols: int, rows: int, chars: Sequence[str]) -> str:
    return "\n".join("".join(chars[y * cols:(y + 1) * cols]) for y in range(rows))


def render_image(cols: int, rows: int, chars: Sequence[str], colors: Sequence[tuple[int, int, int]],
                 quantized: Sequence[float], palette: tuple, opts: Options) -> Image.Image:
    bg, fg, ca, cb = palette
    font = load_font(opts.font_size)
    cw = max(4, int(opts.font_size * 0.62))
    ch = max(6, int(opts.font_size * 1.12))
    img = Image.new("RGB", (cols * cw, rows * ch), bg)
    draw = ImageDraw.Draw(img)
    if opts.color == "source":
        def color_at(i: int):
            return colors[i]
    elif opts.color == "mono":
        def color_at(i: int):
            return tuple(int(c * (0.35 + 0.65 * quantized[i])) for c in fg)
    elif opts.color == "duotone":
        def color_at(i: int):
            v = quantized[i]
            return tuple(int(ca[k] + (cb[k] - ca[k]) * v) for k in range(3))
    else:
        stops = (ca, fg, cb, (255, 255, 255))
        def color_at(i: int):
            return stops[min(len(stops) - 1, int(quantized[i] * len(stops)))]
    for y in range(rows):
        for x in range(cols):
            i = y * cols + x
            ch_ = chars[i]
            if ch_ == " ":
                continue
            draw.text((x * cw, y * ch), ch_, font=font, fill=color_at(i))
    return img


def export_one(path: Path, fmt: str, cols: int, rows: int, chars, colors, quantized, palette, opts: Options,
               frames: list[Image.Image] | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if fmt == "txt":
        path.write_text(render_text(cols, rows, chars), encoding="utf-8")
    elif fmt == "html":
        text = render_text(cols, rows, chars).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        bg = opts.bg
        fg = opts.fg
        html = ("<!doctype html><html><head><meta charset='utf-8'><title>Wicked ASCII</title>"
                f"<style>body{{margin:0;background:{bg};color:{fg};font:{opts.font_size}px monospace;"
                "padding:20px;white-space:pre;line-height:1.05}</style></head>"
                f"<body><pre>{text}</pre></body></html>")
        path.write_text(html, encoding="utf-8")
    elif fmt == "svg":
        img = render_image(cols, rows, chars, colors, quantized, palette, opts)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        data = base64.b64encode(buf.getvalue()).decode("ascii")
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{img.width}" height="{img.height}" '
               f'viewBox="0 0 {img.width} {img.height}"><image href="data:image/png;base64,{data}" '
               'width="100%" height="100%"/></svg>')
        path.write_text(svg, encoding="utf-8")
    elif fmt in ("gif", "webp") and frames:
        duration = opts.duration
        if fmt == "gif":
            frames[0].save(path, save_all=True, append_images=frames[1:], duration=duration, loop=0,
                           optimize=False, disposal=2)
        else:
            frames[0].save(path, save_all=True, append_images=frames[1:], duration=duration, loop=0)
    else:
        img = render_image(cols, rows, chars, colors, quantized, palette, opts)
        if fmt == "jpg":
            img.save(path, "JPEG", quality=92)
        elif fmt == "webp":
            img.save(path, "WEBP", quality=92)
        else:
            img.save(path, "PNG")


def convert_file(src: Path, out_dir: Path, opts: Options, formats: Sequence[str]) -> list[Path]:
    img = Image.open(src)
    img.load()
    written: list[Path] = []
    frames: list[Image.Image] | None = None
    if opts.animate:
        frames = []
        for n in range(max(2, opts.frames)):
            phase = n / max(2, opts.frames)
            c, r, chars, colors, q, pal = build_cells(img, opts, phase, seed=n)
            frames.append(render_image(c, r, chars, colors, q, pal, opts))
    cols, rows, chars, colors, q, pal = build_cells(img, opts, 0.0)
    stem = src.stem
    for fmt in formats:
        name = f"{stem}.{('jpg' if fmt == 'jpg' else fmt)}"
        export_one(out_dir / name, fmt, cols, rows, chars, colors, q, pal, opts, frames)
        written.append(out_dir / name)
    return written


def write_project(path: Path, src: Path | None, opts: Options) -> None:
    data = {
        "format": "wicked-ascii-project",
        "version": 2,
        "tool": "wicked-cli",
        "settings": {
            "width": opts.cols,
            "charAspect": opts.aspect,
            "dither": opts.dither,
            "colorMode": "off" if opts.color == "source" else opts.color,
            "fg": opts.fg,
            "bg": opts.bg,
            "contrast": opts.contrast,
            "saturate": opts.saturate,
            "invert": opts.invert,
            "enabled": ["custom" if opts.ramp not in RAMPS else opts.ramp],
            "custom": RAMPS.get(opts.ramp, opts.ramp),
            "motion": opts.motion,
            "motionFrames": opts.frames,
            "motionAmount": opts.amount,
        },
        "source": {"name": src.name if src else None},
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def open_project(path: Path) -> None:
    data = json.loads(path.read_text(encoding="utf-8"))
    print(json.dumps(data, indent=2, ensure_ascii=False))


def iter_inputs(patterns: Sequence[str]) -> Iterable[Path]:
    seen: set[Path] = set()
    for pattern in patterns:
        p = Path(pattern)
        if p.is_file():
            candidates = [p]
        else:
            candidates = sorted(Path(".").glob(pattern))
        for candidate in candidates:
            rp = candidate.resolve()
            if rp not in seen and rp.is_file():
                seen.add(rp)
                yield candidate


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="wicked_ascii", description="Wicked Studio local ASCII/glyph art CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    def common(p: argparse.ArgumentParser) -> None:
        p.add_argument("inputs", nargs="+", help="Image files or glob patterns")
        p.add_argument("-o", "--out", default="wicked-out", help="Output folder")
        p.add_argument("--cols", type=int, default=110)
        p.add_argument("--aspect", type=float, default=0.55)
        p.add_argument("--ramp", default="classic", choices=sorted(RAMPS))
        p.add_argument("--dither", default="floyd", choices=("none", "floyd", "atkinson", "bayer"))
        p.add_argument("--contrast", type=float, default=1.15)
        p.add_argument("--saturate", type=float, default=1.0)
        p.add_argument("--invert", action="store_true")
        p.add_argument("--color", default="source", choices=("source", "mono", "duotone", "palette"))
        p.add_argument("--bg", default="#08060c")
        p.add_argument("--fg", default="#e8dcff")
        p.add_argument("--color-a", default="#b69aff")
        p.add_argument("--color-b", default="#7c3aed")
        p.add_argument("--font-size", type=int, default=12)
        p.add_argument("--format", default="png", help="Comma-separated formats: " + ",".join(FORMATS))
        p.add_argument("--animate", action="store_true")
        p.add_argument("--motion", default="wave", choices=MOTIONS)
        p.add_argument("--amount", type=float, default=0.6)
        p.add_argument("--frames", type=int, default=24)
        p.add_argument("--duration", type=int, default=80)
        p.add_argument("--project", help="Also write a project .json compatible with the web app")

    conv = sub.add_parser("convert", help="Convert images to ASCII/glyph art")
    common(conv)

    watch = sub.add_parser("watch", help="Watch a glob and convert new files")
    common(watch)
    watch.add_argument("--interval", type=float, default=2.0)

    sub.add_parser("open", help="Print a saved project JSON").add_argument("project")
    return parser


def options_from_args(args: argparse.Namespace) -> tuple[Options, list[str]]:
    opts = Options(
        cols=args.cols, aspect=args.aspect, ramp=args.ramp, dither=args.dither,
        contrast=args.contrast, saturate=args.saturate, invert=args.invert, color=args.color,
        bg=args.bg, fg=args.fg, color_a=args.color_a, color_b=args.color_b,
        font_size=args.font_size, animate=args.animate, motion=args.motion,
        amount=args.amount, frames=args.frames, duration=args.duration,
    )
    formats = [f.strip().lower() for f in args.format.split(",") if f.strip()]
    bad = [f for f in formats if f not in FORMATS]
    if bad:
        raise ValueError(f"Unknown formats: {', '.join(bad)}. Choose from {', '.join(FORMATS)}")
    return opts, formats


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "open":
        open_project(Path(args.project))
        return 0
    try:
        opts, formats = options_from_args(args)
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.command == "watch":
        processed: set[str] = set()
        print(f"Watching {', '.join(args.inputs)} -> {out_dir} (Ctrl+C to stop)", flush=True)
        while True:
            for src in iter_inputs(args.inputs):
                key = f"{src.resolve()}:{src.stat().st_mtime_ns}:{opts.cols}:{opts.ramp}:{opts.motion}"
                if key in processed:
                    continue
                try:
                    written = convert_file(src, out_dir, opts, formats)
                    print(f"{src.name} -> {', '.join(p.name for p in written)}", flush=True)
                    processed.add(key)
                except Exception as exc:
                    print(f"FAILED {src}: {exc}", file=sys.stderr, flush=True)
            time.sleep(args.interval)

    count = 0
    for src in iter_inputs(args.inputs):
        try:
            written = convert_file(src, out_dir, opts, formats)
            if args.project:
                write_project(out_dir / f"{src.stem}-project.json", src, opts)
            print(f"{src} -> {', '.join(str(p) for p in written)}")
            count += 1
        except Exception as exc:
            print(f"FAILED {src}: {exc}", file=sys.stderr)
    print(f"Done: {count} file(s) processed.")
    return 0 if count else 1


if __name__ == "__main__":
    raise SystemExit(main())
