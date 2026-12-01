# The Inventions That Built Our World

[Download the final video](deliverables/The-Inventions-That-Built-Our-World.mp4) with Git LFS. This 2:36 vertical documentary is 1080 × 1920 at 30 frames per second. It covers 30 inventions and includes 20 illustration crops from the supplied infographic.

The project includes the [narration script](narration/narration.txt), [invention and credit data](data/inventions.json), [audio-derived timeline](data/timeline.json), [source infographic](source/infographic.png), and [crop review sheet](deliverables/artwork-review.png).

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
