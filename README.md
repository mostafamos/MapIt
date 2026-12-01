# MapIt

MapIt turns a reviewed geographic infographic into a vertical documentary using CesiumJS, Esri World Imagery, Remotion, and WhisperX. Its guided workflow asks for the map, exports narration for your external TTS engine, then pauses for your MP3.

## Run the Egypt food map example

Use Node.js 22 or newer, Python 3.11 or 3.12, FFmpeg and FFprobe. Install Git LFS to download the full example master. The workflow runs locally and can take time on a CPU-based renderer.

```sh
git lfs install
git clone https://github.com/mostafamos/MapIt.git
cd MapIt
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm start
```

1. Enter the path to the original geographic infographic. For the included example, enter `examples/egypt/infographic.jpg`. MapIt compares the image with the reviewed reference before using its crop coordinates.
2. Copy the printed Arabic narration or open `output/narration.txt`. The Egypt script is 844 characters, including spaces and punctuation.
3. Generate an MP3 with your preferred TTS engine and enter its file path when prompted. You can leave and resume later. The map and checkpoint are saved locally.
4. MapIt aligns the recording, renders and validates a preview, then renders and validates the final 1080 × 1920, 30 FPS MP4 under `output/final_video.mp4`.

To start and resume across separate sessions, run:

```sh
python scripts/mapit.py --map examples/egypt/infographic.jpg --prepare-only
python scripts/mapit.py --audio /path/to/narration.mp3
```

The first audio run downloads the Whisper and Arabic alignment models. If you already have local models, pass `--whisper-model PATH --align-model PATH`. Inside a Cloud workspace that uses an HTTPS proxy, set `NODE_USE_ENV_PROXY=1`. To select installed Chromium, set `REMOTION_BROWSER_EXECUTABLE=/usr/bin/chromium`.

## Use a different map

Open this repo in Codex and say **Start MapIt with a new map**. [AGENTS.md](AGENTS.md) describes the guided intake and profile preparation. Each new map needs reviewed crop outlines, geographic locations, and a narration. The local renderer uses that reviewed profile.

## Example and outputs

- [Original infographic](examples/egypt/infographic.jpg), [narration](examples/egypt/narration.txt), and [external MP3](examples/egypt/narration.mp3)
- [Food contact sheet](examples/egypt/contact_sheet.png), [preview](examples/egypt/preview.mp4), and [1080p master](examples/egypt/final_video.mp4)
- Individual cutouts in [assets/foods](assets/foods) and Arabic Cairo fonts in [assets/fonts](assets/fonts)
- [Locations](data/locations.json), [word alignment](data/audio_alignment.json), and [frame timeline](data/timeline.json)

Natural Earth supplies the country outline via World Atlas. MapIt displays the Esri World Imagery provider attribution in the video. Review the applicable imagery terms before publishing or monetizing a video. [Esri guidance](https://doc.esri.com/en/arcgis-online/latest/reference/static-maps.html)
