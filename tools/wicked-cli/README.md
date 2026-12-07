# Wicked Studio CLI

A local, keyless companion to the browser studio. It turns images into ASCII/glyph art, batches folders, animates still pictures, and exports normal files you can open anywhere. No account, API key, cloud service or browser needed.

## Requirements

- Python 3.10+
- Pillow (`python -m pip install Pillow`) — already installed on this machine

## Windows EXE (no Python needed)

A ready-to-run single-file EXE is included at `dist/wicked-ascii.exe` (~30 MB). It bundles Python and Pillow — just double-click it or run it from a terminal:

```cmd
dist\wicked-ascii.exe --help
dist\wicked-ascii.exe convert art.png -o out --cols 120 --format png,txt,gif
```

`wicked.cmd` automatically uses the EXE when present, and falls back to `python wicked_ascii.py` otherwise.

To rebuild the EXE after editing the script, run `build_exe.cmd` (it installs PyInstaller if needed).

## Easiest use (Windows, with Python installed)

Double-click `wicked.cmd` to see help, or from a terminal:

```cmd
tools\wicked-cli\wicked.cmd --help
tools\wicked-cli\wicked.cmd convert photo.png -o out --cols 120 --format png,txt,html
```

On any OS:

```bash
python tools/wicked-cli/wicked_ascii.py --help
```

## What it does

- **Renders any image as glyph art** with 8 character ramps, Floyd/Atkinson/Bayer dithering, contrast, saturation, invert and four colour modes.
- **Exports real, viewable files**: `txt`, `html`, `png`, `jpg`, `webp`, `svg`, `gif`.
- **Animates a still picture**: `--animate` with 12 motion types (drift, wave, ripple, glitch, pulse, scanline, swirl, zoom, shake, kaleido, flip) exported as animated `gif` or `webp`.
- **Batches folders** with glob patterns.
- **Watches a folder** and converts new files automatically.
- **Writes project JSON** compatible with the web app (`wicked-ascii-project`), so you can move work between CLI and browser.

## Examples

```bash
# Single photo, six formats at once
python wicked_ascii.py convert art.png -o out --cols 120 --ramp dense --dither floyd \
  --color duotone --color-a '#ff5fa2' --color-b '#22d3ee' \
  --format txt,html,png,jpg,webp,svg

# Batch a folder
python wicked_ascii.py convert "photos/*.jpg" -o out --cols 90 --ramp blocks --format png

# Animated GIF from a still image (wave motion, 24 frames)
python wicked_ascii.py convert art.png -o out --animate --motion wave --frames 24 \
  --duration 90 --format gif

# Animated WebP (ripple)
python wicked_ascii.py convert art.png -o out --animate --motion ripple --amount 1.2 \
  --frames 30 --format webp

# Export a project file for the browser app
python wicked_ascii.py convert art.png -o out --project out/art-project.json

# Print a project file
python wicked_ascii.py open out/art-project.json

# Watch a folder and process new images automatically
python wicked_ascii.py watch "inbox/*.png" -o out --cols 100 --format png,txt
```

## Notes

- Everything runs locally. Images never leave the machine.
- Animated GIF/WebP use Pillow's `save_all`; frame count is controlled with `--frames` and speed with `--duration` (milliseconds per frame).
- `--color source` samples the source image colours, `mono` uses `--fg`, `duotone` blends `--color-a` to `--color-b`, and `palette` steps through A → foreground → B → white.
