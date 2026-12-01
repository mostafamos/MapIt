"""Check a documentary render against the audio-derived master timeline."""
import argparse
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / os.environ.get("MAPIT_PROJECT", ".")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args()
    timeline = json.loads((ROOT / "data/timeline.json").read_text())
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(args.video)
    ], text=True))
    video = next(stream for stream in info["streams"] if stream["codec_type"] == "video")
    audio = next(stream for stream in info["streams"] if stream["codec_type"] == "audio")
    map_profile = json.loads((ROOT / "data/map.json").read_text())
    step = (5 if map_profile.get("language") == "ja" else 3) if args.preview else 1
    width, height, fps = (540, 960, 30 // step) if args.preview else (1080, 1920, 30)
    assert (video["width"], video["height"], video["r_frame_rate"]) == (width, height, f"{fps}/1")
    assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
    expected_frames = (timeline["total_frames"] + step - 1) // step
    assert int(video["nb_frames"]) == expected_frames, video["nb_frames"]
    duration = timeline["duration_seconds"]
    for stream in (video, audio):
        assert abs(float(stream["duration"]) - duration) < max(0.13, step / 30 + 0.01), stream["duration"]

    scan = subprocess.run([
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(args.video),
        "-vf", "blackdetect=d=0.16:pix_th=0.09", "-an", "-f", "null", "-"
    ], check=True, capture_output=True, text=True)
    black_intervals = [line for line in scan.stderr.splitlines() if "black_start:" in line]
    for interval in black_intervals:
        start = float(interval.split("black_start:", 1)[1].split()[0])
        assert start >= duration - 0.6, interval
    print(json.dumps({
        "video": str(args.video), "resolution": [width, height], "fps": fps,
        "video_codec": "h264", "audio_codec": "aac", "video_frames": expected_frames,
        "video_seconds": float(video["duration"]),
        "audio_seconds": float(audio["duration"]),
        "unexpected_black_intervals": 0,
    }, indent=2))


if __name__ == "__main__":
    main()
