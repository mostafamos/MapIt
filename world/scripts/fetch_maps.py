"""Fetch Esri map plates and retain exact map extents for marker projection."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SERVICE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"
REGIONS = {
    "australia": (111, -49, 163, -6),
    "east-asia": (96, 18, 150, 53),
    "china-india": (63, 13, 129, 49),
    "middle-east": (20, 18, 57, 43),
    "europe": (-2, 37, 22, 58),
    "britain": (-8, 47, 12, 57),
    "north-america": (-98, 28, -59, 52),
    "world": (-180, -85, 180, 85),
}


def fetch(item):
    name, bounds = item
    world = name == "world"
    request = dict(bbox=",".join(map(str, bounds)), bboxSR=4326, imageSR=4326 if world else 3857,
                   size="2400,1200" if world else "1920,1920", format="jpg", f="pjson")
    with urlopen(SERVICE + "?" + urlencode(request), timeout=45) as stream:
        result = json.load(stream)
    with urlopen(result["href"], timeout=75) as stream:
        (ROOT / "assets/maps" / f"{name}.jpg").write_bytes(stream.read())
    print(name, result["extent"], flush=True)
    return name, result["extent"]


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=5) as pool:
        extents = dict(pool.map(fetch, REGIONS.items()))
    (ROOT / "data/map_extents.json").write_text(json.dumps(extents, indent=2) + "\n")
