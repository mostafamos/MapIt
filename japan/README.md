# MapIt Japan

This project has a separate checkpoint from the Egypt example. The original Japan food infographic is saved under `source/infographic.png`. Its Japanese narration covers all 25 entries in map order.

Use the six text files in `narration/`, from `JA-01.txt` through `JA-06.txt`. Every part is under 500 characters and 500 UTF-8 bytes. Export each part with the same TTS settings and save the MP3s as `JA-01.mp3` through `JA-06.mp3`. The order and scene IDs are recorded in `data/narration_parts.json`.

After receiving all recordings, run `python japan/scripts/stitch_audio.py PATH_TO_AUDIO_DIRECTORY` to decode and join them into a lossless WAV in the listed order. The Japanese production render is pending the audio checkpoint. The repository root contains the earlier Egypt example.
