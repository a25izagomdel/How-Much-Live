#!/usr/bin/env python3
"""Genera el fons del client Unity, equivalent al CSS del frontend Vue:

    background: radial-gradient(circle at 50% 25%, #18283a 0%, #0d1622 100%);

UI Toolkit (Unity 6.3) no suporta gradients a USS, així que es pre-renderitza
un PNG i es pinta amb `background-image` + `-unity-background-scale-mode:
scale-and-crop` (vegeu Assets/UI/Styles/theme.uss).

Ús:
    python3 Unity/tools/generate-bg-gradient.py
"""

from pathlib import Path

from PIL import Image

WIDTH, HEIGHT = 1280, 720
CENTER_INNER = (0x18, 0x28, 0x3A)  # #18283a
CENTER_OUTER = (0x0D, 0x16, 0x22)  # #0d1622
CENTER_X, CENTER_Y = 0.5, 0.25

OUT = Path(__file__).resolve().parents[1] / "My project/Assets/UI/Textures/bg-gradient.png"


def main() -> None:
    cx, cy = CENTER_X * WIDTH, CENTER_Y * HEIGHT
    # CSS: la mida per defecte del gradient radial és "farthest-corner".
    max_dist = max(
        ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
        for x in (0, WIDTH - 1)
        for y in (0, HEIGHT - 1)
    )

    img = Image.new("RGB", (WIDTH, HEIGHT))
    px = img.load()
    for y in range(HEIGHT):
        for x in range(WIDTH):
            t = min(1.0, (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5) / max_dist)
            px[x, y] = tuple(
                round(a + (b - a) * t) for a, b in zip(CENTER_INNER, CENTER_OUTER)
            )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT, optimize=True)
    print(f"Escrit {OUT} ({OUT.stat().st_size / 1024:.1f} kB)")


if __name__ == "__main__":
    main()
