"""Build frame events from WhisperX alignment and flag uncertain timing."""
import json
import os
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / os.environ.get("MAPIT_PROJECT", ".")
FPS = 30


def main():
    alignment = json.loads((ROOT / "data/audio_alignment.json").read_text())
    duration = alignment["duration_seconds"]
    segments = alignment["script_segments"]

    def frame(seconds):
        if seconds is None:
            return None
        return min(math.ceil(duration * FPS), max(0, round(seconds * FPS)))

    events = []
    subtitles = []
    review = []
    previous_city = -1
    for index, segment in enumerate(segments):
        start = segment["start"]
        end = segment["end"]
        if start is not None and end is not None and end > start:
            captions = segment.get("captions") or [segment]
            for caption_index, caption in enumerate(captions):
                subtitles.append(dict(id=f"{segment['id']}-{caption_index}", text=caption["text"],
                                      start_frame=frame(caption["start"]), end_frame=frame(caption["end"])))
        if segment["review"]:
            review.append(dict(id=segment["id"], issues=segment["review"]))
        if segment["location_id"] is None:
            continue
        city = segment["city_trigger_event"]
        food = segment["food_trigger_event"]
        city_frame = frame(city["start"] if city["start"] is not None else city["end"])
        food_frame = frame(food["start"] if food["start"] is not None else food["end"])
        valid = (city_frame is not None and food_frame is not None
                 and city_frame >= previous_city and food_frame >= city_frame)
        if valid:
            previous_city = city_frame
        else:
            review.append(dict(id=segment["id"], issues=["Unresolved city or food timing"]))
        next_start = segments[index + 1]["start"]
        events.append(dict(
            location_id=segment["location_id"],
            travel_start_frame=max(0, city_frame - round(1.2 * FPS)) if valid else None,
            city_frame=city_frame, food_frame=food_frame,
            food_end_frame=frame(next_start if next_start is not None else end),
            city_method=city["method"], food_method=food["method"], resolved=valid,
        ))
    subtitle_start = 0
    for subtitle in subtitles:
        subtitle["start_frame"] = max(subtitle["start_frame"], subtitle_start)
        subtitle_start = subtitle["start_frame"]
    for subtitle, following in zip(subtitles, subtitles[1:]):
        subtitle["end_frame"] = min(subtitle["end_frame"], following["start_frame"])
    result = dict(
        fps=FPS, duration_seconds=duration, total_frames=math.ceil(duration * FPS),
        intro_end_frame=frame(segments[0]["end"]), outro_start_frame=frame(segments[-1]["start"]),
        locations=events, subtitles=subtitles, review=review,
    )
    (ROOT / "data/timeline.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
