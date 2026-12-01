"""Project the full-Earth imagery onto two orthographic globe views."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "assets" / "maps"


def globe(name, central_lon, central_lat):
    texture = np.array(Image.open(ROOT / "world.jpg").convert("RGB"), dtype=np.uint8)
    grid = np.linspace(-1.014, 1.014, 1060)
    x, y = np.meshgrid(grid, -grid)
    radius = np.hypot(x, y)
    z = np.sqrt(np.maximum(0, 1 - radius ** 2))
    base = np.deg2rad(central_lat)
    latitude = np.arcsin(np.clip(z * np.sin(base) + y * np.cos(base), -1, 1))
    longitude = np.deg2rad(central_lon) + np.arctan2(x, z * np.cos(base) - y * np.sin(base))
    tx = ((longitude / (2 * np.pi) + 0.5) % 1) * texture.shape[1]
    ty = (0.5 - latitude / np.pi) * (texture.shape[0] - 1)
    x0, y0 = tx.astype(int), ty.astype(int)
    wx = (tx - x0)[..., None]
    wy = (ty - y0)[..., None]
    x1 = (x0 + 1) % texture.shape[1]
    y1 = np.minimum(y0 + 1, texture.shape[0] - 1)
    rgb = ((texture[y0, x0] * (1 - wx) + texture[y0, x1] * wx) * (1 - wy)
           + (texture[y1, x0] * (1 - wx) + texture[y1, x1] * wx) * wy)
    light = np.clip(0.50 * z - 0.21 * x + 0.33 * y + 0.53, 0.48, 1.14)
    shell = ((1 - z) ** 5 * 0.32)[..., None]
    pixels = np.clip(rgb * light[..., None] + shell * [65, 129, 210], 0, 255)
    alpha = (np.clip((1.002 - radius) * 330, 0, 1) * 255)[..., None]
    Image.fromarray(np.concatenate([pixels, alpha], axis=-1).astype(np.uint8), "RGBA").save(ROOT / f"globe-{name}.png")


if __name__ == "__main__":
    globe("east", 105, 12)
    globe("west", -58, 25)
