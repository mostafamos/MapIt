"""Join the uploaded Japanese MP3s in manifest order without adding silence."""
import argparse
import json
import subprocess
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio_directory", type=Path)
    parser.add_argument("--output", type=Path, default=PROJECT / "input/narration.wav")
    args = parser.parse_args()
    manifest = json.loads((PROJECT / "data/narration_parts.json").read_text())
    parts = [args.audio_directory / item["audio"] for item in manifest]
    missing = [path.name for path in parts if not path.is_file()]
    if missing:
        parser.error("Missing recordings: " + ", ".join(missing))

    inputs = []
    filters = []
    for index, path in enumerate(parts):
        streams = json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "a:0",
            "-show_entries", "stream=codec_name", "-of", "json", str(path),
        ], text=True)).get("streams", [])
        if not streams or streams[0]["codec_name"] != "mp3":
            parser.error(f"{path.name} must contain MP3 audio.")
        inputs.extend(["-i", str(path)])
        filters.append(f"[{index}:a:0]aresample=48000,aformat=channel_layouts=mono,"
                       f"asetpts=PTS-STARTPTS[part{index}]")
    labels = "".join(f"[part{index}]" for index in range(len(parts)))
    filters.append(f"{labels}concat=n={len(parts)}:v=0:a=1[master]")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(filters),
        "-map", "[master]", "-c:a", "pcm_s16le", str(args.output),
    ], check=True)


if __name__ == "__main__":
    main()
