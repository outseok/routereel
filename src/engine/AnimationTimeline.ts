import { GeoPoint, TimelineSegment, VideoSettings } from '../types/timeline';
import { buildRouteGeoPoints, CameraState, computeFitCamera } from '../utils/geo';
import { clamp01, easeInOutCubic } from './CanvasIcons';

export interface PlannedSegment {
  index: number;
  segment: TimelineSegment;
  geoPoints: GeoPoint[];
  startTime: number;
  endTime: number;
  duration: number;
  camera: CameraState;
  cumulativeDistanceBefore: number;
}

export interface StoryboardPlan {
  width: number;
  height: number;
  isPortrait: boolean;
  introStart: number;
  introEnd: number;
  journeyStart: number;
  journeyEnd: number;
  overviewStart: number;
  overviewEnd: number;
  summaryStart: number;
  summaryEnd: number;
  totalDuration: number;
  overviewCamera: CameraState;
  plannedSegments: PlannedSegment[];
}

export function getCanvasResolution(
  aspectRatio: VideoSettings['aspectRatio'],
  quality: VideoSettings['quality']
): { width: number; height: number } {
  if (aspectRatio === '9:16') {
    return quality === '1080p' ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return quality === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

export function buildStoryboardPlan(
  segments: TimelineSegment[],
  settings: VideoSettings,
  width: number,
  height: number
): StoryboardPlan {
  const active = segments.filter((s) => s.enabled);
  const isPortrait = height > width;

  const padTop = isPortrait ? height * 0.16 : height * 0.14;
  const padBottom = isPortrait ? height * 0.22 : height * 0.19;
  const padX = isPortrait ? width * 0.11 : width * 0.1;

  // Compute pair occurrence counts so return trips curve in opposite directions cleanly
  const pairUsage = new Map<string, number>();
  const allGeoPoints: GeoPoint[] = [];

  const segmentGeoLists: GeoPoint[][] = active.map((seg, i) => {
    const keyA = `${seg.from.lat.toFixed(2)},${seg.from.lng.toFixed(2)}`;
    const keyB = `${seg.to.lat.toFixed(2)},${seg.to.lng.toFixed(2)}`;
    const pairKey = keyA < keyB ? `${keyA}|${keyB}` : `${keyB}|${keyA}`;
    const count = pairUsage.get(pairKey) ?? 0;
    pairUsage.set(pairKey, count + 1);

    const curveSign = count % 2 === 0 ? (i % 2 === 0 ? 1 : -1) : -(i % 2 === 0 ? 1 : -1);
    const pts = buildRouteGeoPoints(
      { lat: seg.from.lat, lng: seg.from.lng },
      { lat: seg.to.lat, lng: seg.to.lng },
      seg.transport,
      curveSign,
      seg.pathPoints
    );
    allGeoPoints.push(...pts);
    return pts;
  });

  const overviewCamera = computeFitCamera(
    allGeoPoints,
    width,
    height,
    padTop,
    padBottom,
    padX,
    2.1,
    14.2
  );

  const speedBase =
    settings.speed === 'fast' ? 1.55 : settings.speed === 'cinematic' ? 3.2 : 2.3;

  // Compress per-segment duration gently when there are many segments so videos stay engaging
  const densityScale =
    active.length > 25
      ? 0.58
      : active.length > 16
        ? 0.76
        : active.length > 10
          ? 0.88
          : 1.0;

  const segDuration = Math.max(0.95, speedBase * densityScale);

  const introDuration = active.length > 0 ? 2.4 : 2.0;
  const introStart = 0;
  const introEnd = introDuration;

  const journeyStart = introEnd;
  let cursor = journeyStart;
  let cumulativeDist = 0;

  const plannedSegments: PlannedSegment[] = active.map((seg, idx) => {
    const geoPoints = segmentGeoLists[idx];
    const cam = computeFitCamera(
      geoPoints,
      width,
      height,
      padTop,
      padBottom,
      padX,
      2.3,
      14.6
    );
    // Slightly favor longer flights/major moves with +15% time
    const dur = seg.transport === 'flight' ? segDuration * 1.15 : segDuration;
    const item: PlannedSegment = {
      index: idx,
      segment: seg,
      geoPoints,
      startTime: cursor,
      endTime: cursor + dur,
      duration: dur,
      camera: cam,
      cumulativeDistanceBefore: cumulativeDist,
    };
    cumulativeDist += seg.distanceKm;
    cursor += dur;
    return item;
  });

  const journeyEnd = cursor;
  const overviewStart = journeyEnd;
  const overviewDuration = active.length > 0 ? 1.8 : 0.5;
  const overviewEnd = overviewStart + overviewDuration;

  const summaryStart = overviewEnd;
  const summaryDuration = settings.showSummary ? Math.max(3.5, settings.summaryHoldSeconds) : 0;
  const summaryEnd = summaryStart + summaryDuration;

  return {
    width,
    height,
    isPortrait,
    introStart,
    introEnd,
    journeyStart,
    journeyEnd,
    overviewStart,
    overviewEnd,
    summaryStart,
    summaryEnd,
    totalDuration: Math.max(2, summaryEnd),
    overviewCamera,
    plannedSegments,
  };
}

function lerpCamera(a: CameraState, b: CameraState, t: number): CameraState {
  const e = easeInOutCubic(t);
  return {
    lat: a.lat + (b.lat - a.lat) * e,
    lng: a.lng + (b.lng - a.lng) * e,
    zoom: a.zoom + (b.zoom - a.zoom) * e,
  };
}

/**
 * Evaluates the exact smooth camera state at any timestamp in the storyboard.
 */
export function evaluateCameraAtTime(plan: StoryboardPlan, timeSec: number): CameraState {
  const { overviewCamera, plannedSegments } = plan;
  if (plannedSegments.length === 0) return overviewCamera;

  // Intro: gentle dramatic push-in toward overview
  if (timeSec < plan.introEnd) {
    const p = clamp01(timeSec / Math.max(0.01, plan.introEnd));
    const introCam: CameraState = {
      lat: overviewCamera.lat,
      lng: overviewCamera.lng,
      zoom: Math.max(1.8, overviewCamera.zoom - 0.55 + easeInOutCubic(p) * 0.55),
    };
    return introCam;
  }

  // Journey segments
  if (timeSec < plan.journeyEnd) {
    for (let i = 0; i < plannedSegments.length; i++) {
      const ps = plannedSegments[i];
      if (timeSec >= ps.startTime && timeSec <= ps.endTime) {
        const localT = clamp01((timeSec - ps.startTime) / Math.max(0.01, ps.duration));
        const prevCam = i === 0 ? overviewCamera : plannedSegments[i - 1].camera;

        // First 38% of segment: smoothly glide camera from previous view to current segment view
        if (localT < 0.38) {
          return lerpCamera(prevCam, ps.camera, localT / 0.38);
        }
        // Subtle gentle drift/zoom while line draws
        return {
          lat: ps.camera.lat,
          lng: ps.camera.lng,
          zoom: ps.camera.zoom + (localT - 0.38) * 0.08,
        };
      }
    }
  }

  // Overview pull-back from last segment camera to full-year overview
  if (timeSec < plan.overviewEnd) {
    const lastCam = plannedSegments[plannedSegments.length - 1].camera;
    const p = clamp01((timeSec - plan.overviewStart) / Math.max(0.01, plan.overviewEnd - plan.overviewStart));
    return lerpCamera(lastCam, overviewCamera, p);
  }

  // Summary finale: subtle slow breathing zoom on full overview map behind summary card
  const sp = clamp01((timeSec - plan.summaryStart) / Math.max(0.01, plan.summaryEnd - plan.summaryStart));
  return {
    lat: overviewCamera.lat,
    lng: overviewCamera.lng,
    zoom: overviewCamera.zoom - 0.08 * sp,
  };
}

/**
 * Samples representative camera frames across the entire storyboard for tile preloading.
 */
export function sampleStoryboardCameras(plan: StoryboardPlan): CameraState[] {
  const cams: CameraState[] = [plan.overviewCamera];
  const step = 0.5;
  for (let t = 0; t <= plan.totalDuration; t += step) {
    cams.push(evaluateCameraAtTime(plan, t));
  }
  for (const ps of plan.plannedSegments) {
    cams.push(ps.camera);
  }
  return cams;
}
