import { useLayoutEffect, useRef, useState } from "react";
import {
  ArcGisMapServerImageryProvider, Cartesian3, Color, Ellipsoid,
  ImageryLayer, Math as CesiumMath, SceneTransforms, Viewer,
} from "cesium";
import { staticFile, useDelayRender } from "remotion";
import map from "@mapit-data/map.json";
import type { Pose } from "../scenes/journey";
import { journey } from "../scenes/journey";

export type Point = { x: number; y: number };
type Boundary = number[][][];

const japanese = "language" in map && map.language === "ja";
const coordinates = journey.map(({ location }) => Cartesian3.fromDegrees(location.longitude, location.latitude));

export function Satellite({ pose, setPoints, imageryUrl, mapResolution }: {
  pose: Pose;
  imageryUrl: string;
  mapResolution: number;
  setPoints: (points: (Point | undefined)[]) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer>();
  const initializationLock = useRef<number | undefined>(undefined);
  const {delayRender, continueRender, cancelRender} = useDelayRender();

  useLayoutEffect(() => {
    let cancelled = false;
    let instance: Viewer | undefined;
    const lock = delayRender("Initialize Cesium", {timeoutInMilliseconds: 35_000});
    initializationLock.current = lock;
    async function initialize() {
      (globalThis as typeof globalThis & {CESIUM_BASE_URL: string}).CESIUM_BASE_URL = staticFile("cesium/");
      const [imagery, boundary] = await Promise.all([
        ArcGisMapServerImageryProvider.fromUrl(imageryUrl, {enablePickFeatures: false}),
        fetch(staticFile("country-boundary.json")).then(response => {
          if (!response.ok) throw new Error("Country boundary could not be loaded.");
          return response.json() as Promise<Boundary>;
        }),
      ]);
      if (cancelled) return;
      imagery.errorEvent.addEventListener(error => {
        error.retry = error.timesRetried < 3;
        if (!error.retry) cancelRender(new Error(`Esri imagery unavailable at tile ${error.x}/${error.y}/${error.level}`));
      });
      instance = new Viewer(container.current!, {
        baseLayer: new ImageryLayer(imagery),
        animation: false, baseLayerPicker: false, fullscreenButton: false,
        geocoder: false, homeButton: false, infoBox: false, navigationHelpButton: false,
        sceneModePicker: false, selectionIndicator: false, timeline: false,
        useDefaultRenderLoop: false, useBrowserRecommendedResolution: false,
        contextOptions: {webgl: {preserveDrawingBuffer: true}},
      });
      instance.resolutionScale = mapResolution;
      instance.scene.msaaSamples = 1;
      instance.scene.postProcessStages.fxaa.enabled = false;
      instance.scene.globe.maximumScreenSpaceError = 2.5;
      instance.scene.backgroundColor = Color.fromCssColorString("#02060d");
      instance.scene.screenSpaceCameraController.enableInputs = false;
      instance.clock.shouldAnimate = false;
      for (const ring of boundary) {
        instance.entities.add({
          polyline: {
            positions: Cartesian3.fromDegreesArray(ring.flat(), Ellipsoid.WGS84),
            width: 2, material: Color.fromCssColorString("#f7d587").withAlpha(0.85),
          },
        });
      }
      setViewer(instance);
    }
    initialize().catch(error => { if (!cancelled) cancelRender(error); });
    return () => {
      cancelled = true;
      initializationLock.current = undefined;
      if (instance && !instance.isDestroyed()) instance.destroy();
      continueRender(lock);
    };
  }, [delayRender, continueRender, cancelRender, imageryUrl, mapResolution]);

  useLayoutEffect(() => {
    if (!viewer) return;
    const lock = delayRender("Wait for satellite frame tiles", {timeoutInMilliseconds: 35_000});
    if (initializationLock.current !== undefined) {
      continueRender(initializationLock.current);
      initializationLock.current = undefined;
    }
    if (japanese) viewer.entities.show = pose.altitude >= 700_000;
    viewer.camera.setView({
      destination: Cartesian3.fromDegrees(pose.longitude, pose.latitude, pose.altitude),
      orientation: {heading: 0, pitch: CesiumMath.toRadians(-90), roll: 0},
    });
    let ticksReady = 0;
    let callback = 0;
    let released = false;
    function release() {
      if (!released) {
        released = true;
        continueRender(lock);
      }
    }
    function draw() {
      if (!viewer || viewer.isDestroyed()) return;
      try {
        viewer.resize();
        viewer.render();
        ticksReady = viewer.scene.globe.tilesLoaded ? ticksReady + 1 : 0;
        if (ticksReady < 2) {
          callback = requestAnimationFrame(draw);
          return;
        }
        setPoints(coordinates.map(point => {
          const windowPoint = SceneTransforms.worldToWindowCoordinates(viewer.scene, point);
          return windowPoint ? {x: windowPoint.x, y: windowPoint.y} : undefined;
        }));
        callback = requestAnimationFrame(release);
      } catch (error) {
        cancelRender(error instanceof Error ? error : new Error(String(error)));
      }
    }
    draw();
    return () => {
      cancelAnimationFrame(callback);
      release();
    };
  }, [viewer, pose.longitude, pose.latitude, pose.altitude, setPoints, delayRender, continueRender, cancelRender]);

  return <div ref={container} style={{position: "absolute", inset: 0}} />;
}
