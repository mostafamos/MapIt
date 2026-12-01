import { access, copyFile, cp, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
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
const renderOptions = {
  composition, serveUrl, codec: "h264", muted: true, chromiumOptions, browserExecutable, inputProps,
  scale: mode === "preview" ? 0.5 : 1,
  everyNthFrame: mode === "preview" ? (map.language === "ja" ? 5 : 3) : 1,
  concurrency: 2, timeoutInMilliseconds: 55_000,
};
if (map.language === "ja" && mode === "final") {
  const fingerprint = createHash("sha256");
  for (const path of ["data/timeline.json", "data/map.json", "data/locations.json"]) {
    fingerprint.update(await readFile(join(project, path)));
  }
  for (const path of ["src/Video.tsx", "src/map/Satellite.tsx", "src/scenes/journey.ts", "scripts/render.mjs"]) {
    fingerprint.update(await readFile(join(root, path)));
  }
  for (const {food_image_path: path} of locations) {
    fingerprint.update(await readFile(join(project, path)));
  }
  const chunks = join(output, ".sections", fingerprint.digest("hex").slice(0, 16));
  await mkdir(chunks, {recursive: true});
  const sections = [];
  for (let first = 0; first < composition.durationInFrames; first += 600) {
    const last = Math.min(first + 599, composition.durationInFrames - 1);
    const name = `section-${String(first).padStart(5, "0")}.mp4`;
    const destination = join(chunks, name);
    sections.push(`file '${name}'`);
    try {
      await access(destination);
      console.log(`Reusing verified frames ${first}–${last}`);
      continue;
    } catch {}
    const temporary = join(chunks, "current.mp4");
    let reported = -1;
    await renderMedia({
      ...renderOptions,
      frameRange: [first, last], outputLocation: temporary,
      onProgress: ({renderedFrames}) => {
        if (renderedFrames % 30 === 0 && renderedFrames !== reported) {
          reported = renderedFrames;
          console.log(`Rendered ${first + renderedFrames} / ${composition.durationInFrames} frames`);
        }
      },
    });
    const count = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=nb_frames", "-of", "json", temporary], {encoding: "utf8"});
    if (Number(JSON.parse(count).streams[0]?.nb_frames) !== last - first + 1) throw new Error(`Incomplete rendered section ${name}`);
    await rename(temporary, destination);
  }
  const list = join(chunks, "sections.txt");
  await writeFile(list, sections.join("\n") + "\n");
  execFileSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-f", "concat",
    "-safe", "1", "-i", list, "-map", "0:v:0", "-c:v", "copy", pictureFile], {stdio: "inherit"});
} else {
  let reported = -1;
  await renderMedia({
    ...renderOptions, outputLocation: pictureFile,
    onProgress: ({renderedFrames}) => {
      if (renderedFrames % 30 === 0 && renderedFrames !== reported) {
        reported = renderedFrames;
        console.log(`Rendered ${renderedFrames} frames`);
      }
    },
  });
}

// Mux from the master file to preserve its decoded start and avoid AAC offset.
execFileSync("ffmpeg", [
  "-hide_banner", "-v", "error", "-y", "-i", pictureFile,
  "-i", join(project, audioPath), "-map", "0:v:0", "-map", "1:a:0",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", outputFile,
], {stdio: "inherit"});
await unlink(pictureFile);
