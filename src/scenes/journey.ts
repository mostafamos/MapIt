import locations from "@mapit-data/locations.json";
import timeline from "@mapit-data/timeline.json";
import map from "@mapit-data/map.json";

export type Pose = { longitude: number; latitude: number; altitude: number };

export const width = 1080;
export const height = 1920;
export const journey = timeline.locations.map((cue, i) => {
  const location = locations[i];
  if (location.id !== cue.location_id || !cue.resolved) {
    throw new Error(`Missing or out-of-order cue for ${location.id}`);
  }
  const previous = timeline.locations[i - 1];
  const travelStart = previous
    ? Math.max(cue.travel_start_frame, Math.min(cue.city_frame - 12, previous.food_frame + 25))
    : cue.travel_start_frame;
  return {
    cue, travelStart,
    location,
    pose: { longitude: location.longitude, latitude: location.latitude, altitude: location.camera.altitude_m },
  };
});

const {overview, space} = map;
const japanese = "language" in map && map.language === "ja";
export const progress = (frame: number, start: number, end: number) =>
  Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start)));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function flight(from: Pose, to: Pose, t: number, arc = 0): Pose {
  const p = ease(t);
  return {
    longitude: mix(from.longitude, to.longitude, p),
    latitude: mix(from.latitude, to.latitude, p),
    altitude: Math.exp(mix(Math.log(from.altitude), Math.log(to.altitude), p))
      + Math.sin(Math.PI * p) ** 2 * arc,
  };
}

export function sceneAt(frame: number) {
  const activeIndex = journey.findLastIndex(({cue}) => frame >= cue.city_frame);
  const active = journey[activeIndex];
  const next = journey[activeIndex + 1];
  const outro = frame >= timeline.outro_start_frame;
  let pose = active?.pose ?? overview;

  if (outro) {
    pose = flight(journey.at(-1)!.pose, overview, progress(frame, timeline.outro_start_frame, japanese ? timeline.outro_start_frame + 132 : timeline.total_frames - 26));
  } else if (next && frame >= next.travelStart) {
    const distance = Math.hypot(pose.longitude - next.pose.longitude, pose.latitude - next.pose.latitude);
    pose = flight(pose, next.pose, progress(frame, next.travelStart, next.cue.city_frame), distance * 35_000);
  } else if (!active) {
    pose = flight(space, overview, progress(frame, 0, japanese ? Math.min(156, journey[0].travelStart - 25) : journey[0].travelStart - 25));
  }

  return { pose, active, next, outro, intro: frame < timeline.intro_end_frame };
}
