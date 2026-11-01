"""Build Japanese and text WOFF2 subsets from OtherData/fonts (pip install fonttools brotli)."""
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT.parent / "OtherData" / "fonts"
OUTPUT = ROOT / "src" / "assets" / "fonts"

# Keep these in sync with Common/JapaneseFont.scss's unicode-range.
JAPANESE = [(0xA5, 0xA5), (0x2E80, 0x30FF), (0x31F0, 0x9FFF),
            (0xF900, 0xFAFF), (0xFE30, 0xFE4F), (0xFF00, 0xFFEF), (0x20000, 0x323AF)]


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for weight in ("regular", "bold"):
        for part in ("japanese", "text"):
            with TTFont(SOURCE / f"zen-maru-{weight}.ttf") as font:
                characters = {codepoint for codepoint in font.getBestCmap()
                              if any(start <= codepoint <= end for start, end in JAPANESE) == (part == "japanese")}
                options = subset.Options()
                options.layout_features = ["*"]
                subsetter = subset.Subsetter(options)
                subsetter.populate(unicodes=characters)
                subsetter.subset(font)
                font.flavor = "woff2"
                target = OUTPUT / f"zen-maru-{part}-{weight}.woff2"
                font.save(target)
                print(f"{target.name}: {len(characters)} characters, {target.stat().st_size // 1024} KB")
    (OUTPUT / "zen-maru-OFL.txt").write_bytes((SOURCE / "zen-maru-OFL.txt").read_bytes())


if __name__ == "__main__":
    main()
