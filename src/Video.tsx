import { useState } from "react";
import { AbsoluteFill, Audio, Composition, Img, registerRoot, staticFile, useCurrentFrame } from "remotion";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/800.css";
import "cesium/Build/Cesium/Widgets/widgets.css";
import timeline from "@mapit-data/timeline.json";
import map from "@mapit-data/map.json";
import { Satellite, type Point } from "./map/Satellite";
import { height, journey, progress, sceneAt, width } from "./scenes/journey";

const japanese = "language" in map && map.language === "ja";
const direction = japanese ? "ltr" : "rtl";
const gold = "#ffd487";
const shadow = "0 4px 18px #000a";
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function Video({ imageryUrl, mapResolution }: { imageryUrl: string; mapResolution: number }) {
  const frame = useCurrentFrame();
  const {pose, active, next, intro, outro} = sceneAt(frame);
  const [points, setPoints] = useState<(Point | undefined)[]>([]);
  const activePoint = active && points[journey.indexOf(active)];
  const cityOpacity = active ? progress(frame, active.cue.city_frame - 1, active.cue.city_frame + 7) : 0;
  const foodStart = active?.cue.food_frame ?? 0;
  const scheduledEnd = active?.cue.food_end_frame ?? 0;
  const nextDeparture = next?.travelStart ?? timeline.outro_start_frame;
  const nextCut = japanese && nextDeparture - foodStart < 18 && next
    ? next.cue.city_frame : nextDeparture;
  const foodEnd = Math.min(scheduledEnd, nextCut);
  const reveal = progress(frame, foodStart, foodStart + (japanese ? 6 : 9));
  const foodOpacity = reveal * (1 - progress(frame, Math.max(foodStart + 6, foodEnd - (japanese ? 5 : 8)), foodEnd));
  const pulse = active ? ((frame - active.cue.city_frame) % 27) / 27 : 0;
  const subtitle = timeline.subtitles.find(cue => frame >= cue.start_frame && frame < cue.end_frame);
  const foodX = clamp(activePoint?.x ?? width / 2, 240, width - 240);
  const foodY = clamp((activePoint?.y ?? height / 2) - 300, 410, 1120);

  return <AbsoluteFill style={{background: "#02060d", fontFamily: japanese ? "MapItJapanese, Noto Sans CJK JP, sans-serif" : "Cairo, sans-serif", color: "white"}}>
    {japanese && <style>{`@font-face{font-family:MapItJapanese;src:url("${staticFile("fonts/japanese.otf")}") format("opentype");font-weight:600 800;font-display:block;}`}</style>}
    <Audio src={staticFile(japanese ? "narration.wav" : "narration.mp3")}/>
    <Satellite pose={pose} setPoints={setPoints} imageryUrl={imageryUrl} mapResolution={mapResolution}/>
    <AbsoluteFill style={{background: "linear-gradient(180deg,#02071355,transparent 28%,transparent 64%,#020713bb)"}} />
    {intro && <div dir={direction} style={{
      position: "absolute", top: 294, width: "100%", textAlign: "center", textShadow: shadow,
      opacity: progress(frame, 54, 82) * (1 - progress(frame, timeline.intro_end_frame - 30, timeline.intro_end_frame)),
    }}>
      <div style={{fontSize: japanese ? 79 : 96, fontWeight: 800}}>{map.title}</div>
      <div style={{display: "inline-block", fontSize: 46, color: gold, background: "#071525bb", borderRadius: 24, padding: "2px 22px"}}>{map.subtitle}</div>
    </div>}
    {outro && points.map((p, i) => p && p.x > 20 && p.x < width - 20 && p.y > 20 && p.y < height - 20 && (
      <div key={journey[i].location.id} style={{
        position: "absolute", left: p.x - 6, top: p.y - 6, width: 12, height: 12, borderRadius: "50%",
        background: gold, boxShadow: "0 0 14px 5px #ef9a42", opacity: progress(frame, timeline.outro_start_frame + 14, timeline.outro_start_frame + 52),
      }}/>
    ))}
    {!outro && active && activePoint && activePoint.x > 0 && activePoint.x < width && activePoint.y > 0 && activePoint.y < height && <>
      <div style={{
        position: "absolute", left: activePoint.x, top: activePoint.y, transform: "translate(-50%, -50%)",
        width: 18, height: 18, borderRadius: "50%", background: gold, boxShadow: "0 0 18px 6px #f19e44", opacity: cityOpacity,
      }}/>
      <div style={{
        position: "absolute", left: activePoint.x, top: activePoint.y, transform: `translate(-50%, -50%) scale(${1 + 4 * pulse})`,
        width: 19, height: 19, border: "2px solid #ffd487", borderRadius: "50%", opacity: (1 - pulse) * cityOpacity,
      }}/>
      <div dir={direction} style={{
        position: "absolute", left: clamp(activePoint.x, 220, 860), top: clamp(activePoint.y + 32, 170, 1435), transform: "translateX(-50%)",
        padding: "4px 24px", borderRadius: 30, background: "#08121edd", fontSize: 46,
        whiteSpace: "nowrap", fontWeight: 800, color: "#fff1d5", opacity: cityOpacity, textShadow: shadow,
      }}>{active.location.city_ar}</div>
      {foodOpacity > 0 && <>
        <svg width={width} height={height} style={{position: "absolute", inset: 0, opacity: foodOpacity}}>
          {[{stroke: "#142131", width: 5}, {stroke: gold, width: 2.5}].map(line => (
            <line key={line.width} x1={activePoint.x} y1={activePoint.y - 10}
              x2={activePoint.x + (foodX - activePoint.x) * reveal}
              y2={activePoint.y - 10 + (foodY + 112 - activePoint.y) * reveal}
              stroke={line.stroke} strokeWidth={line.width} />
          ))}
        </svg>
        <div dir={direction} style={{
          position: "absolute", left: foodX, top: foodY + 4 * Math.sin((frame - foodStart) / 17),
          transform: `translate(-50%,-50%) scale(${0.8 + 0.2 * reveal})`, width: 420,
          textAlign: "center", opacity: foodOpacity, textShadow: shadow,
        }}>
          <Img src={staticFile(active.location.food_image_path)} style={{
            width: 380, height: 205, objectFit: "contain", filter: "drop-shadow(0 12px 14px #0009)",
          }}/>
          <div style={{
            margin: "0 auto", width: "max-content", maxWidth: "100%", padding: "3px 16px",
            borderRadius: 20, background: "#08121edd", color: "#fff1d5",
            fontSize: 38, fontWeight: 800, lineHeight: 1.3,
          }}>{active.location.food_ar}</div>
        </div>
      </>}
    </>}
    {subtitle && <div dir={direction} style={{
      position: "absolute", left: 92, right: 92, bottom: 235, textAlign: "center",
      fontSize: japanese ? 38 : 43, lineHeight: 1.45, fontWeight: 600,
    }}><span style={{background: "#06101de0", padding: "8px 20px", borderRadius: 12, boxDecorationBreak: "clone"}}>{subtitle.text}</span></div>}
    <div style={{
      position: "absolute", bottom: 112, left: 92, right: 92, textAlign: "center",
      fontSize: 20, color: "#fff", textShadow: "0 2px 4px #000",
    }}>Imagery: Esri, Vantor, Earthstar Geographics, and the GIS User Community</div>
    <AbsoluteFill style={{background: "#000", opacity: progress(frame, timeline.total_frames - 16, timeline.total_frames - 1)}}/>
  </AbsoluteFill>;
}

registerRoot(() => <Composition
  id="MapItDocumentary" component={Video} width={width} height={height}
  fps={timeline.fps} durationInFrames={timeline.total_frames}
  defaultProps={{mapResolution: 1, imageryUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"}}
/>);
