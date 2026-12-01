"""Force-align Japanese narration to each source MP3 in manifest order."""
import argparse
import json
import re
import subprocess
import unicodedata
from pathlib import Path

import torch
import whisperx

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    return json.loads((ROOT / "data" / name).read_text())


def normalized(char):
    return unicodedata.category(char)[0] in {"L", "N"}


def mark(chars, start, length, offset):
    measured = [char for char in chars[start:start + length] if "start" in char]
    if not measured:
        raise ValueError("No aligned characters for a required cue.")
    return dict(start=round(offset + measured[0]["start"], 3),
                end=round(offset + measured[-1]["end"], 3),
                confidence=round(sum(char.get("score", 0) for char in measured) / len(measured), 3),
                method="whisperx_japanese_ctc")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", help="Japanese wav2vec2 model ID or local directory")
    args = parser.parse_args()
    torch.set_num_threads(2)
    model, metadata = whisperx.load_align_model("ja", "cpu", model_name=args.model)
    script = {segment["id"]: segment for segment in load("narration_segments.json")}
    aligned = []
    offset = 0.0
    for part in load("narration_parts.json"):
        source = ROOT / "input" / part["audio"]
        audio = whisperx.load_audio(str(source))
        duration = len(audio) / 16000
        scenes = [script[key] for key in part["segments"]]
        lines = ["".join(c for c in scene["text"] if normalized(c)) for scene in scenes]
        transcript = "".join(lines)
        result = whisperx.align([dict(start=0, end=duration, text=transcript)],
                                model, metadata, audio, "cpu", return_char_alignments=True)
        actual = [char for segment in result["segments"] for char in segment.get("chars", [])]
        if "".join(char["char"] for char in actual) != transcript:
            raise ValueError(f"Japanese alignment did not preserve text for {source.name}.")
        start_index = 0
        for scene, line in zip(scenes, lines, strict=True):
            boundary = mark(actual, start_index, len(line), offset)
            cues = {}
            review = []
            for name in ("city_trigger", "food_trigger"):
                if name in scene:
                    phrase = scene[name]
                    cue = mark(actual, start_index + line.index(phrase), len(phrase), offset)
                    if cue["confidence"] < 0.40:
                        review.append(f"Review low CTC confidence: {phrase}")
                    cues[name + "_event"] = cue
            captions = []
            cursor = start_index
            for phrase in re.findall(r"[^。！？]+[。！？]?", scene["text"]):
                phrase = phrase.strip()
                length = sum(normalized(char) for char in phrase)
                if length:
                    timing = mark(actual, cursor, length, offset)
                    captions.append({"text": phrase, "start": timing["start"], "end": timing["end"]})
                    cursor += length
            assert cursor == start_index + len(line)
            aligned.append({**scene, **boundary, **cues, "captions": captions,
                            "review": review, "part": part["audio"]})
            start_index += len(line)
        print(f"Aligned {source.name}: {duration:.3f} s", flush=True)
        offset += duration

    master_duration = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "csv=p=0", str(ROOT / "input/narration.wav"),
    ], text=True))
    if abs(offset - master_duration) > 0.03:
        raise ValueError("Clip offsets disagree with the stitched master.")
    path = ROOT / "data/audio_alignment.json"
    path.write_text(json.dumps(dict(language="ja", duration_seconds=master_duration,
                                   script_segments=aligned), ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
