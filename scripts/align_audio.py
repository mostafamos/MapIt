"""Transcribe Egyptian Arabic with WhisperX and match its words to the script."""
import argparse
import json
import os
import re
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARABIC_FORMS = str.maketrans("أإآٱىةؤئ", "اااايهوي")


def tokens(text):
    letters = "".join(
        char for char in unicodedata.normalize("NFC", text)
        if unicodedata.category(char) != "Mn" and char != "ـ"
    )
    return re.findall(r"[\w]+", letters.translate(ARABIC_FORMS))


# Recognition variants observed in this recording. Keep the original word
# text and acoustic scores so a reviewer can audit these matches.
RECOGNITION_VARIANTS = {
    "لمرس": "لمرسى",
    "طنطة": "طنطا",
    "نبروها": "نبروه",
    "ضمياط": "دمياط",
    "الكبوريا": "الكابوريا",
    "المنجة": "المانجا",
    "المينيا": "المنيا",
    "أسيوت": "أسيوط",
    "سهاج": "سوهاج",
    "قنة": "قنا",
    "الكركدي": "الكركديه",
    "الجنبري": "الجمبري",
    "هنلاء": "هنلاقي",
    "ندوء": "ندوق",
    "حناءة": "انحناءة",
    "ونعد": "ونعدي",
    "اختار": "تختار",
    "تدوء": "تدوق",
    "نحل": "نحلي",
    "نحية": "ناحية",
    "الخريط": "الخريطة",
}


def observed_tokens(words, egypt_variants=False):
    variants = {tokens(source)[0]: tokens(target)[0] for source, target in RECOGNITION_VARIANTS.items()} if egypt_variants else {}
    observed = [(token, word) for word in words for token in tokens(word["word"])]
    cursor = 0
    while cursor < len(observed):
        token, word = observed[cursor]
        if egypt_variants and token == "بور" and cursor + 1 < len(observed):
            next_token, following = observed[cursor + 1]
            if next_token == "سعيد" and "start" in word and "end" in following:
                yield "بورسعيد", {
                    "word": word["word"] + " " + following["word"],
                    "start": word["start"],
                    "end": following["end"],
                    "score": min(word.get("score", 0), following.get("score", 0)),
                    "recognition_variant": True,
                }
                cursor += 2
                continue
        canonical = variants.get(token, token)
        yield canonical, {**word, "recognition_variant": True} if canonical != token else word
        cursor += 1


def match_segments(script, words, egypt_variants=False):
    expected = [token for segment in script for token in tokens(segment["text"])]
    observed = list(observed_tokens(words, egypt_variants))
    matcher = SequenceMatcher(None, expected, [token for token, _ in observed], autojunk=False)
    matches = {
        i + offset: observed[j + offset][1]
        for i, j, size in matcher.get_matching_blocks()
        for offset in range(size)
        if "start" in observed[j + offset][1] and "end" in observed[j + offset][1]
    }
    offset = 0
    results = []
    for segment in script:
        normalized = tokens(segment["text"])
        timed = [matches[i] for i in range(offset, offset + len(normalized)) if i in matches]
        result = {
            **segment,
            "start": timed[0]["start"] if timed else None,
            "end": timed[-1]["end"] if timed else None,
            "matched_word_fraction": round(len(timed) / len(normalized), 3),
            "review": [],
        }
        if len(timed) / len(normalized) < 0.75:
            result["review"].append("Low script-to-transcript coverage")
        cursor = 0
        for key in ("city_trigger", "food_trigger"):
            if key not in segment:
                continue
            phrase = tokens(segment[key])
            index = next(i for i in range(cursor, len(normalized)) if normalized[i:i + len(phrase)] == phrase)
            cursor = index + len(phrase)
            matched = [matches.get(offset + i) for i in range(index, cursor)]
            scores = [word.get("score", 0) for word in matched if word]
            if all(matched):
                confidence = min(scores)
                if confidence < 0.65:
                    result["review"].append(f"Low alignment confidence for {key}")
                variant = any(word.get("recognition_variant") for word in matched)
                result[key + "_event"] = dict(
                    start=matched[0]["start"], end=matched[-1]["end"],
                    confidence=confidence,
                    method="aligned_recognition_variant" if variant else "aligned_words",
                    recognized_text=" ".join(word["word"] for word in matched),
                )
            else:
                previous = next((matches[offset + i] for i in range(index - 1, -1, -1)
                                 if offset + i in matches), None)
                following = next((matches[offset + i] for i in range(cursor, len(normalized))
                                  if offset + i in matches), None)
                start = matched[0]["start"] if matched[0] else previous["end"] if previous else None
                end = matched[-1]["end"] if matched[-1] else following["start"] if following else None
                result[key + "_event"] = dict(start=start, end=end, confidence=0, method="neighbor_bounds")
                result["review"].append(f"Check missing or differently pronounced {key}")
        results.append(result)
        offset += len(normalized)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio", type=Path, default=ROOT / "input/narration_16k.wav")
    parser.add_argument("--model", default="small")
    parser.add_argument("--align-model", help="Arabic aligner model ID or local directory")
    args = parser.parse_args()

    import whisperx

    audio = whisperx.load_audio(str(args.audio))
    model = whisperx.load_model(args.model, "cpu", language="ar", compute_type="int8",
                                vad_method="silero", threads=min(4, os.cpu_count() or 1))
    transcript = model.transcribe(audio, batch_size=4)
    del model
    aligner, metadata = whisperx.load_align_model(language_code="ar", device="cpu", model_name=args.align_model)
    alignment = whisperx.align(transcript["segments"], aligner, metadata, audio, "cpu")
    script = json.loads((ROOT / "data/narration_segments.json").read_text())
    config = json.loads((ROOT / "data/map.json").read_text())
    result = {
        "language": "ar",
        "duration_seconds": len(audio) / 16000,
        "transcribed_segments": alignment["segments"],
        "words": alignment["word_segments"],
        "script_segments": match_segments(
            script, alignment["word_segments"], config.get("recognition_variants") == "egypt_example"
        ),
    }
    (ROOT / "data/audio_alignment.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
