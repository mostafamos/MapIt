import React from "react";
import {AbsoluteFill, Composition, Img, registerRoot, staticFile, useCurrentFrame} from "remotion";
import inventions from "../data/inventions.json";
import timeline from "../data/timeline.json";
import atlas from "../data/map_extents.json";

const W = 1080;
const H = 1920;
const gold = "#f6cb77";
const ink = "#071725";
const regions = {
  australia: "Australia",
  "east-asia": "East Asia",
  "china-india": "China & India",
  "middle-east": "Middle East & North Africa",
  europe: "Continental Europe",
  britain: "Britain & Switzerland",
  "north-america": "North America",
} as const;
type Region = keyof typeof regions;

const stops = timeline.invention_cues.map((cue, index) => {
  const invention = inventions[index];
  if (invention.id !== cue.id) throw new Error(`Out-of-order cue: ${cue.id}`);
  return {...invention, frame: cue.frame, region: invention.region as Region};
});
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const ratio = (n: number, a: number, b: number) => clamp((n - a) / Math.max(1, b - a), 0, 1);
const smooth = (t: number) => t * t * (3 - 2 * t);
const interpolate = (a: number, b: number, t: number) => a + (b - a) * t;

function coordinates(stop: typeof stops[number]) {
  const extent = atlas[stop.region];
  const radius = 6378137;
  const x = radius * stop.longitude * Math.PI / 180;
  const y = radius * Math.log(Math.tan(Math.PI / 4 + stop.latitude * Math.PI / 360));
  return [(x - extent.xmin) / (extent.xmax - extent.xmin), (extent.ymax - y) / (extent.ymax - extent.ymin)];
}

function MapPlate({index, target, scale, opacity, connectors}:{
  index: number; target: [number, number]; scale: number; opacity: number; connectors: boolean;
}) {
  const frame = useCurrentFrame();
  const stop = stops[index];
  const size = H * scale;
  const left = clamp(W / 2 - target[0] * size, W - size, 0);
  const top = clamp(720 - target[1] * size, H - size, 0);
  const [x, y] = coordinates(stop);
  const point = [left + x * size, top + y * size];
  const seen = frame >= stop.frame;
  const pulse = ((frame - stop.frame + 45) % 45) / 45;

  return <AbsoluteFill style={{opacity}}>
    <Img src={staticFile(`maps/${stop.region}.jpg`)} style={{
      position: "absolute", left, top, width: size, height: size,
    }}/>
    <AbsoluteFill style={{background:"linear-gradient(180deg,#071725f0 0%,#0717254d 23%,transparent 36%,#08152329 55%,#071725ec 83%,#06121e 100%)"}}/>
    {seen && connectors && <>
      <svg width={W} height={H} style={{position:"absolute",inset:0}}>
        <path d={`M ${point[0]} ${point[1]} L ${point[0]} ${Math.min(point[1]+88, 1020)} L ${W/2} 1085`}
          fill="none" stroke={gold} strokeWidth={2} opacity={0.7}/>
      </svg>
      <div style={{position:"absolute",left:point[0],top:point[1],width:19,height:19,borderRadius:"50%",
        transform:"translate(-50%,-50%)",background:gold,boxShadow:"0 0 28px 8px #f7b34d85"}}/>
      <div style={{position:"absolute",left:point[0],top:point[1],width:22,height:22,borderRadius:"50%",
        transform:`translate(-50%,-50%) scale(${1+4*pulse})`,border:`2px solid ${gold}`,opacity:1-pulse}}/>
    </>}
  </AbsoluteFill>;
}

function Globe({closing}:{closing:boolean}) {
  const frame = useCurrentFrame();
  const local = closing ? frame - timeline.closing_start_frame : frame;
  const duration = closing ? timeline.total_frames - timeline.closing_start_frame : timeline.intro_end_frame;
  const growth = smooth(ratio(local, 0, duration));
  return <AbsoluteFill style={{background:"radial-gradient(ellipse at 50% 48%,#193650,#071623 64%,#040c15)"}}>
    <Img src={staticFile(`maps/globe-${closing ? "west" : "east"}.png`)} style={{
      position:"absolute",left:53,top:460,width:974,height:974,
      transform:`scale(${closing ? 1.12-growth*.22 : .86+growth*.14}) rotate(${closing ? 2-growth*5 : -4+growth*7}deg)`,
      filter:"drop-shadow(0 0 40px #6aa9df30)",
    }}/>
    <div style={{position:"absolute",top:223,left:95,right:95,textAlign:"center"}}>
      <div style={{fontSize:30,letterSpacing:7,fontWeight:800,color:gold}}>MAPIT • WORLD</div>
      <div style={{fontSize:closing ? 72 : 88,fontWeight:850,lineHeight:1.02,marginTop:22,textWrap:"balance"}}>
        {closing ? "What will you invent?" : "The Inventions That Built Our World"}
      </div>
    </div>
  </AbsoluteFill>;
}

export function WorldVideo() {
  const frame = useCurrentFrame();
  const shown = stops.findLastIndex(stop => frame >= stop.frame);
  const index = Math.max(shown, 0);
  const stop = stops[index];
  const next = stops[index+1];
  const initial = frame < timeline.intro_end_frame + 14;
  const closing = frame >= timeline.closing_start_frame;
  const enter = ratio(frame, timeline.intro_end_frame-14, timeline.intro_end_frame+14);
  const departure = next ? smooth(ratio(frame, next.frame-25, next.frame)) : 0;
  const target = coordinates(stop) as [number, number];
  const nextTarget = next ? coordinates(next) : target;
  const inRegion = next && next.region === stop.region;
  const animatedTarget = inRegion
    ? [interpolate(target[0],nextTarget[0],departure),interpolate(target[1],nextTarget[1],departure)] as [number,number]
    : target;
  const cut = next && !inRegion ? departure : 0;
  const reveal = ratio(frame,stop.frame,stop.frame+9);
  const outro = ratio(frame,timeline.closing_start_frame,timeline.closing_start_frame+17);
  const subtitle = timeline.subtitles.find(s => frame >= s.start_frame && frame < s.end_frame);
  return <AbsoluteFill style={{fontFamily:"Arial, sans-serif",background:ink,color:"#f5f9fb"}}>
    {(!initial || enter > 0) && (!closing || outro < 1) && <AbsoluteFill style={{opacity:Math.min(enter,1-outro)}}>
      <MapPlate index={index} target={animatedTarget} scale={1.12} opacity={1} connectors={shown >= 0 && cut < .65}/>
      {next && cut > 0 && <MapPlate index={index+1} target={nextTarget as [number,number]} scale={1.12} opacity={cut} connectors={false}/>}
      <div style={{position:"absolute",top:151,left:79,right:79,display:"flex",alignItems:"center",justifyContent:"space-between",
        borderBottom:"1px solid #c0d8ee63",paddingBottom:19,fontSize:29,letterSpacing:2,fontWeight:700}}>
        <span style={{color:gold}}>THE INVENTIONS THAT BUILT OUR WORLD</span>
        <span style={{fontVariantNumeric:"tabular-nums"}}>{String(index+1).padStart(2,"0")}/30</span>
      </div>
      <div style={{position:"absolute",top:228,left:79,fontSize:31,fontWeight:750,color:"#e9f4ff"}}>{regions[stop.region]}</div>
      {shown >= 0 && <div style={{position:"absolute",left:79,right:79,top:1080,minHeight:225,
        display:"flex",alignItems:"center",gap:30,padding:"31px 32px",boxSizing:"border-box",
        background:"#071725ec",border:"1px solid #7897b578",borderTop:`4px solid ${gold}`,borderRadius:24,
        opacity:reveal*(1-cut*.85),transform:`translateY(${(1-reveal)*18}px)`}}>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:26,letterSpacing:1.1,fontWeight:750,color:gold,marginBottom:12}}>{stop.place}</div>
          <div style={{fontSize:stop.title.length > 25 ? 55 : 62,fontWeight:850,letterSpacing:-1.5,lineHeight:1.01}}>{stop.title}</div>
          <div style={{fontSize:30,lineHeight:1.18,color:"#d7e5f3",marginTop:13}}>{stop.credit}</div>
          {stop.on_screen_context && <div style={{fontSize:25,lineHeight:1.22,color:gold,marginTop:13}}>{stop.on_screen_context}</div>}
        </div>
        {stop.artwork && <Img src={staticFile(`artwork/${stop.id}.png`)} style={{
          width:195,height:178,objectFit:"contain",background:"#0a1f31",borderRadius:15,flexShrink:0,
        }}/>}
      </div>}
    </AbsoluteFill>}
    {initial && <AbsoluteFill style={{opacity:1-enter}}><Globe closing={false}/></AbsoluteFill>}
    {closing && <AbsoluteFill style={{opacity:outro}}><Globe closing/></AbsoluteFill>}
    {subtitle && <div style={{position:"absolute",left:86,right:86,bottom:242,textAlign:"center",
      color:"white",fontSize:43,lineHeight:1.22,fontWeight:750,textWrap:"balance"}}>
      <span style={{background:"#050e18ed",padding:"8px 16px",borderRadius:10,boxDecorationBreak:"clone"}}>{subtitle.text}</span>
    </div>}
    <div style={{position:"absolute",bottom:108,left:65,right:65,color:"#cedeef",fontSize:20,textAlign:"center"}}>
      Imagery: Esri, Vantor, Earthstar Geographics, and the GIS User Community
    </div>
    <AbsoluteFill style={{background:"black",opacity:ratio(frame,timeline.total_frames-13,timeline.total_frames-1)}}/>
  </AbsoluteFill>;
}
registerRoot(() => <Composition id="WorldInventions" component={WorldVideo} width={W} height={H}
  fps={30} durationInFrames={timeline.total_frames}/>);
