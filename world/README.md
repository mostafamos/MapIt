# The Inventions That Built Our World

[Download the final video](deliverables/The-Inventions-That-Built-Our-World.mp4) with Git LFS. This 2:36 vertical documentary is 1080 × 1920 at 30 frames per second. It covers 30 inventions and includes 20 illustration crops from the supplied infographic.

The project includes the [narration script](narration/narration.txt), [invention and credit data](data/inventions.json), [audio-derived timeline](data/timeline.json), [source infographic](source/infographic.png), and [crop review sheet](deliverables/artwork-review.png).

## Revised video

[Download the revised MP4](deliverables/The-Inventions-That-Built-Our-World-v2.mp4) with Git LFS. This 2:35.40 edition keeps all 30 inventions, uses the new narration at its recorded speed, and adds zoom-and-lasso map moves and separate image panels. [Image credits](deliverables/image-credits-v2.md)

## 3D globe edition

[Download the latest MP4](deliverables/The-Inventions-That-Built-Our-World-v3.mp4). All 15 country changes use 3D globe flights. The video runs 2:35.40 at 1080 × 1920 and 30 FPS. [Image credits](deliverables/image-credits-v2.md)

## Rebuild

Install the project dependencies from the repository root with `npm ci`. The render scripts use Node.js, Chromium, and FFmpeg. The map preparation scripts use Python, Pillow, and NumPy. WhisperX is needed only to realign new narration. The recorded master and Esri map plates are local render inputs.

From `world/`, place the original English recording at `input/narration.mp3`, then run:

```sh
mkdir -p assets/maps
ffmpeg -i input/narration.mp3 -af atempo=1.556797679 -ar 48000 -c:a pcm_s16le input/narration_master.wav
python scripts/fetch_maps.py
python scripts/make_globes.py
node scripts/render.mjs final
```

The finished file includes Esri imagery attribution. Review the applicable imagery terms before publishing or monetizing the video. [Esri guidance](https://doc.esri.com/en/arcgis-online/latest/reference/static-maps.html)
