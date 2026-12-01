# MapIt Japan

This project has a separate checkpoint from the Egypt example. The original Japan food infographic is saved under `source/infographic.png`. Its Japanese narration covers all 25 entries in map order.

Use the six text files in `narration/`, from `JA-01.txt` through `JA-06.txt`. Every part is under 500 characters and 500 UTF-8 bytes. Export each part with the same TTS settings and save the MP3s as `JA-01.mp3` through `JA-06.mp3`. The order and scene IDs are recorded in `data/narration_parts.json`.

After receiving all recordings, run `python japan/scripts/stitch_audio.py PATH_TO_AUDIO_DIRECTORY` to decode and join them into a lossless WAV in the listed order. The six source recordings were validated and assembled in the order shown in the manifest. The repository root contains the earlier Egypt example.

## Japan render workflow

From the repository root, with the Python and npm dependencies installed, place the six numbered recordings in `japan/input/` and run:

```sh
python japan/scripts/stitch_audio.py japan/input
python japan/scripts/align_audio.py
MAPIT_PROJECT=japan python scripts/generate_timeline.py
MAPIT_PROJECT=japan python scripts/extract_assets.py japan/source/infographic.png
MAPIT_PROJECT=japan npm run preview
MAPIT_PROJECT=japan python scripts/validate_video.py japan/output/preview.mp4 --preview
MAPIT_PROJECT=japan npm run render
MAPIT_PROJECT=japan python scripts/validate_video.py japan/output/final_video.mp4
```

The alignment script runs Japanese WhisperX character alignment independently on each source recording and translates the measured cues onto the stitched audio clock. The map uses GeoNames city anchors for the prefecture names. Each anchor and its source is recorded in `data/locations.json`. The renderer keeps the final composition at 1080 × 1920 and 30 FPS, with Noto Sans CJK JP for Japanese subtitles and labels.

## Final output

[Download the Japanese master](deliverables/final_video.mp4) (Git LFS), or see the [25 food cutouts](deliverables/contact_sheet.png). The master is 1080 × 1920 at 30 FPS and runs 2:38.60. The original six MP3 uploads are local inputs.
