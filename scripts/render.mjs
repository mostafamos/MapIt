import { access, copyFile, cp, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { feature } from "topojson-client";
import { startImageryRelay } from "./esri-relay.mjs";

const root = process.cwd();
const project = join(root, process.env.MAPIT_PROJECT || ".");
const mode = process.argv[2];
if (!["preview", "final", "check-intro"].includes(mode)) throw new Error("Choose preview, final, or check-intro.");
const checkIntro = mode === "check-intro";
const output = join(project, "output");
const staging = join(project, ".render-public");
const readJson = async path => JSON.parse(await readFile(join(root, path), "utf8"));
const projectData = path => readJson(join(process.env.MAPIT_PROJECT || ".", "data", path));
const locations = await projectData("locations.json");
const map = await projectData("map.json");
const audioPath = map.audio_file || "input/narration.mp3";
const missing = [];
for (const {food_image_path: path} of locations) {
  try {
    await access(join(project, path));
  } catch {
    missing.push(path);
  }
}
if (!checkIntro && missing.length) throw new Error(`Missing ${missing.length} original food cutouts. Run extraction on the original infographic first.`);

await mkdir(join(staging, "assets/foods"), {recursive: true});
await mkdir(output, {recursive: true});
if (!checkIntro) {
  for (const {food_image_path: path} of locations) await copyFile(join(project, path), join(staging, path));
}
const audioName = audioPath.split("/").at(-1);
await copyFile(join(project, audioPath), join(staging, audioName));
if (map.language === "ja") {
  await mkdir(join(staging, "fonts"), {recursive: true});
  await copyFile(join(project, "assets/fonts/japanese.otf"), join(staging, "fonts/japanese.otf"));
}
for (const path of ["Assets", "Workers", "Widgets", "ThirdParty"]) {
  await cp(join(root, "node_modules/cesium/Build/Cesium", path), join(staging, "cesium", path), {recursive: true});
}

const world = await readJson("node_modules/world-atlas/countries-50m.json");
const country = feature(world, world.objects.countries).features.find(country => country.id === map.country_numeric_id);
if (!country) throw new Error("Configured country boundary missing from Natural Earth.");
const boundary = country.geometry.type === "Polygon" ? country.geometry.coordinates : country.geometry.coordinates.flat();
await writeFile(join(staging, "country-boundary.json"), JSON.stringify(boundary));

const serveUrl = await bundle({
  entryPoint: join(root, "src/Video.tsx"), publicDir: staging,
  webpackOverride: config => ({
    ...config,
    resolve: {...config.resolve, alias: {...config.resolve?.alias, "@mapit-data": join(project, "data")}},
  }),
});
const chromiumOptions = {gl: "swangle"};
const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE;
const inputProps = {imageryUrl: await startImageryRelay(), mapResolution: map.language === "ja" ? (mode === "preview" ? 0.53 : 0.60) : (mode === "preview" ? 0.6 : 0.85)};
const composition = await selectComposition({serveUrl, id: "MapItDocumentary", chromiumOptions, browserExecutable, inputProps});
if (checkIntro) {
  await renderStill({composition, serveUrl, chromiumOptions, browserExecutable, inputProps, frame: 132, scale: 0.5,
    output: join(tmpdir(), `mapit-${map.country_numeric_id}-intro-check.png`), timeoutInMilliseconds: 45_000});
  process.exit(0);
}
const outputFile = join(output, mode === "final" ? "final_video.mp4" : "preview.mp4");
const pictureFile = outputFile.replace(/\.mp4$/, ".picture.mp4");
let lastReport = -1;
await renderMedia({
  composition, serveUrl, codec: "h264", muted: true, chromiumOptions, browserExecutable, inputProps,
  scale: mode === "preview" ? 0.5 : 1,
  everyNthFrame: mode === "preview" ? (map.language === "ja" ? 5 : 3) : 1,
  concurrency: 2, timeoutInMilliseconds: 55_000,
  outputLocation: pictureFile,
  onProgress: ({renderedFrames}) => {
    if (renderedFrames % 30 === 0 && renderedFrames !== lastReport) {
      lastReport = renderedFrames;
      console.log(`Rendered ${renderedFrames} frames`);
    }
  },
});

// Mux from the master file to preserve its decoded start and avoid AAC offset.
execFileSync("ffmpeg", [
  "-hide_banner", "-v", "error", "-y", "-i", pictureFile,
  "-i", join(project, audioPath), "-map", "0:v:0", "-map", "1:a:0",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", outputFile,
], {stdio: "inherit"});
await unlink(pictureFile);
