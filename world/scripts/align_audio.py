"""Align the English narration and derive named invention cue timestamps."""
import argparse
import json
import math
import re
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def tokens(text):
    text = text.lower().replace("’", "'").replace("ö", "o")
    variants = {"fibre": "fiber"}
    text = text.replace("paper-making", "papermaking")
    return [variants.get(word, word) for word in re.findall(r"[a-z0-9]+(?:'[a-z]+)?", text)]


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--whisper-model", default="small")
    args = parser.parse_args()

    import torch
    import whisperx

    torch.set_num_threads(2)
    audio = whisperx.load_audio(str(ROOT / "input/narration_master.wav"))
    model = whisperx.load_model(args.whisper_model, "cpu", compute_type="int8", language="en",
                                vad_method="silero", threads=2)
    recognized = model.transcribe(audio, batch_size=3)
    print("Transcribed English narration", flush=True)
    del model
    aligner, metadata = whisperx.load_align_model("en", "cpu")
    alignment = whisperx.align(recognized["segments"], aligner, metadata, audio, "cpu")
    write_timeline(alignment, len(audio) / 16000)


def write_timeline(alignment, duration):
    data = ROOT / "data"
    script = json.loads((data / "narration_segments.json").read_text())
    cue_text = json.loads((data / "cues.json").read_text())
    observed = [(token, word) for word in alignment["word_segments"] for token in tokens(word["word"])]
    expected = [token for paragraph in script for token in tokens(paragraph["text"])]
    matcher = SequenceMatcher(None, expected, [token for token, _ in observed], autojunk=False)
    matches = {
        i + offset: observed[j + offset][1]
        for i, j, count in matcher.get_matching_blocks()
        for offset in range(count)
        if "start" in observed[j + offset][1] and "end" in observed[j + offset][1]
    }
    cursor = 0
    timed_paragraphs = []
    cues = []
    subtitles = []
    for paragraph in script:
        reference = tokens(paragraph["text"])
        words = [matches.get(cursor + i) for i in range(len(reference))]
        timed = [word for word in words if word]
        if not timed:
            raise ValueError(f"No aligned words in paragraph {paragraph['id']}.")
        timed_paragraphs.append({**paragraph, "start": timed[0]["start"], "end": timed[-1]["end"],
                                 "coverage": round(len(timed) / len(reference), 3)})
        # Keep lexical chunks short and preserve the spelling in the reviewed script.
        groups = []
        group = []
        first = 0
        consumed = 0
        for displayed in paragraph["text"].split():
            group.append(displayed)
            consumed += len(tokens(displayed))
            if len(group) >= 7 or displayed.endswith((".", "!", "?")):
                groups.append((group, first, consumed))
                group = []
                first = consumed
        if group:
            groups.append((group, first, consumed))
        for display, start, stop in groups:
            hits = [word for word in words[start:stop] if word]
            if hits:
                subtitles.append(dict(text=" ".join(display), start_frame=round(hits[0]["start"] * 30),
                                      end_frame=round(hits[-1]["end"] * 30)))
        search_from = 0
        for cue_id in paragraph["cues"]:
            if cue_id not in cue_text:
                continue
            phrase = tokens(cue_text[cue_id])
            index = next(i for i in range(search_from, len(reference)) if reference[i:i + len(phrase)] == phrase)
            search_from = index + len(phrase)
            hits = [word for word in words[index:search_from] if word]
            if words[index]:
                start = words[index]["start"]
                method = "aligned_words"
            else:
                before = next((word for word in reversed(words[:index]) if word), None)
                after = next((word for word in words[search_from:] if word), None)
                start = before["end"] if before else hits[0]["start"] if hits else after["start"] if after else None
                method = "neighbor_bound"
            cues.append(dict(id=cue_id, phrase=cue_text[cue_id], seconds=start,
                             frame=round(start * 30) if start is not None else None,
                             method=method, alignment_confidence=min(
                                 (word.get("score", 0) for word in hits), default=0)))
        cursor += len(reference)
    for earlier, later in zip(subtitles, subtitles[1:]):
        earlier["end_frame"] = min(earlier["end_frame"], later["start_frame"])
    subtitles = [row for row in subtitles if row["end_frame"] > row["start_frame"]]
    result = dict(language="en", duration_seconds=duration, script_paragraphs=timed_paragraphs,
                  words=alignment["word_segments"], recognized_segments=alignment["segments"])
    (data / "audio_alignment.json").write_text(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + "\n")
    (data / "timeline.json").write_text(json.dumps(dict(
        fps=30, duration_seconds=duration, total_frames=math.ceil(duration * 30),
        intro_end_frame=round(timed_paragraphs[0]["end"] * 30),
        closing_start_frame=round(timed_paragraphs[-2]["start"] * 30), invention_cues=cues, subtitles=subtitles,
    ), ensure_ascii=False, indent=2) + "\n")
    print(f"Recorded {len(cues)} cues with script word coverage {len(matches) / len(expected):.1%}", flush=True)


if __name__ == "__main__":
    run()
