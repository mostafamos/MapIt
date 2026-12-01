import {join} from "node:path";
import {bundle} from "@remotion/bundler";
import {renderMedia, renderStill, selectComposition} from "@remotion/renderer";
import {execFileSync} from "node:child_process";
import {access, mkdir, rename, unlink, writeFile} from "node:fs/promises";

const mode = process.argv[2] ?? "final";
const cwd = process.cwd();
const serveUrl = await bundle({entryPoint:join(cwd,"src/Video.tsx"), publicDir:join(cwd,"assets")});
const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || "/usr/bin/chromium";
const composition = await selectComposition({serveUrl,id:"WorldInventions",browserExecutable});
if (mode === "check") {
  await renderStill({composition,serveUrl,browserExecutable,frame:Number(process.argv[3]),scale:.5,
    output:join(cwd,"output","sample.png")});
} else {
  const preview = mode === "preview";
  const out = join(cwd,"output");
  const picture = join(out,preview ? "preview-picture.mp4" : "world-picture.mp4");
  const video = join(out,preview ? "preview.mp4" : "The-Inventions-That-Built-Our-World.mp4");
  const options = {
    composition,serveUrl,browserExecutable,codec:"h264",muted:true,
    scale:preview ? .5 : 1,everyNthFrame:preview ? 5 : 1,
    imageFormat:"jpeg",jpegQuality:86,pixelFormat:"yuv420p",crf:20,concurrency:2,
  };
  if (preview) {
    await renderMedia({...options,outputLocation:picture});
  } else {
    const cache = join(out, ".parts-v1");
    await mkdir(cache,{recursive:true});
    const list = [];
    for(let first=0;first<composition.durationInFrames;first+=780){
      const last=Math.min(first+779,composition.durationInFrames-1);
      const part=`part-${String(first).padStart(4,"0")}.mp4`;
      const completed=join(cache,part);
      list.push(`file '${part}'`);
      try {await access(completed);console.log(`Reusing frames ${first}–${last}`);continue;} catch {}
      const staging=join(cache,"current.mp4");
      let reported=-1;
      await renderMedia({...options,frameRange:[first,last],outputLocation:staging,
        onProgress:({renderedFrames})=>{
          if(renderedFrames%120===0 && reported!==renderedFrames){
            reported=renderedFrames;
            console.log(`Rendered ${first+renderedFrames} frames`);
          }
        }});
      const result=JSON.parse(execFileSync("ffprobe",["-v","error","-select_streams","v:0",
        "-show_entries","stream=nb_frames","-of","json",staging],{encoding:"utf8"}));
      if(Number(result.streams[0].nb_frames)!==last-first+1) throw new Error(`Incomplete part: ${part}`);
      await rename(staging,completed);
    }
    const manifest = join(cache,"parts.txt");
    await writeFile(manifest,list.join("\n")+"\n");
    execFileSync("ffmpeg",["-v","error","-xerror","-y","-f","concat","-safe","1","-i",manifest,
      "-c:v","copy",picture],{stdio:"inherit"});
  }
  execFileSync("ffmpeg",["-v","error","-xerror","-y","-i",picture,"-i",join(cwd,"input/narration_master.wav"),
    "-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-ac","2","-b:a","192k","-movflags","+faststart",video],{stdio:"inherit"});
  await unlink(picture);
}
