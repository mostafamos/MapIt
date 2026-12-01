"""Export food cutouts traced on the supplied Egyptian food infographic."""
import argparse
import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[1] / os.environ.get("MAPIT_PROJECT", ".")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Original infographic image")
    args = parser.parse_args()

    source = ImageOps.exif_transpose(Image.open(args.source)).convert("RGB")
    layout = json.loads((ROOT / "data/food_crops.json").read_text())
    locations = json.loads((ROOT / "data/locations.json").read_text())
    ref_width, ref_height = layout["reference_size"]
    width, height = source.size
    if abs((width / height) / (ref_width / ref_height) - 1) > 0.005:
        parser.error("Use the complete infographic with its original aspect ratio.")

    outlines = layout["outlines"]
    if set(outlines) != {location["id"] for location in locations}:
        raise ValueError("Food outlines and locations must have matching IDs.")

    sheet = Image.new("RGB", (1000, ((len(locations) + 3) // 4) * 170), "#202a35")
    sheet_draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=15)
    for index, location in enumerate(locations):
        points = [
            (round(x * width / ref_width), round(y * height / ref_height))
            for x, y in outlines[location["id"]]
        ]
        alpha = Image.new("L", source.size)
        ImageDraw.Draw(alpha).polygon(points, fill=255)
        alpha = alpha.filter(ImageFilter.GaussianBlur(max(0.6, width / ref_width * 0.75)))
        bounds = alpha.getbbox()
        crop = source.crop(bounds)
        crop.putalpha(alpha.crop(bounds))
        path = ROOT / location["food_image_path"]
        path.parent.mkdir(parents=True, exist_ok=True)
        crop.save(path)

        crop.thumbnail((225, 121), Image.Resampling.LANCZOS)
        column, row = index % 4, index // 4
        tile_x, tile_y = column * 250, row * 170
        sheet_draw.rounded_rectangle(
            (tile_x + 5, tile_y + 5, tile_x + 244, tile_y + 164),
            radius=10, fill="#323e4b",
        )
        sheet.paste(crop, (tile_x + (250 - crop.width) // 2, tile_y + 12), crop)
        sheet_draw.text(
            (tile_x + 125, tile_y + 145), location["city_en"],
            font=font, fill="white", anchor="mm",
        )

    (ROOT / "output").mkdir(exist_ok=True)
    sheet.save(ROOT / "output/contact_sheet.png")


if __name__ == "__main__":
    main()
