"""Extract only usable illustration regions from the supplied world map."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    profile = json.loads((ROOT / "data/artwork_crops.json").read_text())
    ref_width, ref_height = profile["reference_size"]
    with Image.open(args.source) as original:
        source = ImageOps.exif_transpose(original).convert("RGB")
    if abs((source.width / source.height) / (ref_width / ref_height) - 1) > 0.007:
        parser.error("Use the complete source map with its original proportions.")
    target = ROOT / "assets/artwork"
    target.mkdir(parents=True, exist_ok=True)
    for invention, box in profile["illustration_boxes"].items():
        bounds = tuple(round(value * (source.width / ref_width if axis % 2 == 0
                                     else source.height / ref_height))
                       for axis, value in enumerate(box))
        source.crop(bounds).save(target / f"{invention}.png")


if __name__ == "__main__":
    main()
