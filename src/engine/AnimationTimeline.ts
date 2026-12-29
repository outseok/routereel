import { GeoPoint, TimelineSegment, VideoSettings } from '../types/timeline';
import {
  buildRouteGeoPoints,
  CameraState,
  clampLat,
  computeFitCamera,
  latLngToWorld,
} from '../utils/geo';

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

interface MercatorKeyframe {
  time: number;
  wx: number; // world X at zoom 0 (0..256)
  wy: number; // world Y at zoom 0 (0..256)
  zoom: number;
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
  cameraKeyframes: MercatorKeyframe[];
  originalEnabledCount: number;
  wasCondensed: boolean;
  condensedSegmentIds: Set<string>;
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

function world0ToLatLng(wx: number, wy: number): { lat: number; lng: number } {
  const lng = (wx / 256) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / 256;
  const lat = clampLat((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))));
  return { lat, lng };
}

function cameraToMercatorKeyframe(time: number, cam: CameraState): MercatorKeyframe {
  const w = latLngToWorld(cam.lat, cam.lng, 0);
  return { time, wx: w.x, wy: w.y, zoom: cam.zoom };
}

/**
 * Selects the most representative segments across the whole year when a raw timeline
 * has far more legs than can be read cleanly inside the target video duration.
 */
function condenseSegmentsForBudget(
  active: TimelineSegment[],
  maxLegs: number
): TimelineSegment[] {
  if (active.length <= maxLegs) return active;

  const seenPlaces = new Set<string>();
  const scored = active.map((seg, origIndex) => {
    const d = new Date(seg.startDate);
    const month = Number.isNaN(d.getTime()) ? 0 : d.getMonth();

    let score = Math.log1p(Math.max(0, seg.distanceKm)) * 22;
    if (seg.transport === 'flight') score += 38;
    else if (seg.transport === 'ferry' || seg.transport === 'train') score += 16;
    if (seg.note && seg.note.trim()) score += 35;

    const placeKey = seg.to.name.trim().toLowerCase();
    if (placeKey && !seenPlaces.has(placeKey)) {
      seenPlaces.add(placeKey);
      score += 24;
    }

    return { seg, origIndex, month, score };
  });

  const picked = new Set<number>();

  const byMonth = new Map<number, typeof scored>();
  for (const item of scored) {
    const list = byMonth.get(item.month) ?? [];
    list.push(item);
    byMonth.set(item.month, list);
  }

  for (const list of byMonth.values()) {
    list.sort((a, b) => b.score - a.score);
    if (list.length > 0 && picked.size < maxLegs) {
      picked.add(list[0].origIndex);
    }
  }

  if (picked.size < maxLegs) picked.add(0);
  if (picked.size < maxLegs) picked.add(active.length - 1);

  const remaining = [...scored].sort((a, b) => b.score - a.score);
  for (const item of remaining) {
    if (picked.size >= maxLegs) break;
    picked.add(item.origIndex);
  }

  return active.filter((_, idx) => picked.has(idx));
}

/**
 * Smoothly damps violent zoom spikes between adjacent fast segments so the camera glides
 * fluidly instead of slamming across 5 zoom levels in half a second.
 */
function dampCameraZoomSpikes(cameras: CameraState[], durations: number[]): CameraState[] {
  if (cameras.length <= 2) return cameras;
  const result = cameras.map((c) => ({ ...c }));

  // Two-pass forward/backward rate limiter (~2.6 zoom levels per second max)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < result.length; i++) {
      const maxStep = Math.max(1.2, durations[i] * 2.5);
      if (result[i].zoom > result[i - 1].zoom + maxStep) {
        result[i].zoom = result[i - 1].zoom + maxStep;
      }
    }
    for (let i = result.length - 2; i >= 0; i--) {
      const maxStep = Math.max(1.2, durations[i + 1] * 2.5);
      if (result[i].zoom > result[i + 1].zoom + maxStep) {
        result[i].zoom = result[i + 1].zoom + maxStep;
      }
    }
  }
  return result;
}

/**
 * Monotone cubic Hermite interpolation (Fritsch-Carlson PCHIP) for a 1D track.
 * Guarantees C1 velocity continuity (zero snaps/jerks) AND zero overshoot/wobble!
 */
function evalMonotoneCubic(
  times: number[],
  values: number[],
  t: number
): number {
  const n = times.length;
  if (n === 0) return 0;
  if (n === 1 || t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];

  // Binary search interval [i, i+1]
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const i = lo;
  const h = times[i + 1] - times[i];
  if (h <= 1e-6) return values[i];

  const slopeAt = (idx: number): number => {
    if (idx === 0) {
      const dt = times[1] - times[0];
      return dt > 1e-6 ? (values[1] - values[0]) / dt : 0;
    }
    if (idx === n - 1) {
      const dt = times[n - 1] - times[n - 2];
      return dt > 1e-6 ? (values[n - 1] - values[n - 2]) / dt : 0;
    }
    const dt0 = times[idx] - times[idx - 1];
    const dt1 = times[idx + 1] - times[idx];
    const d0 = dt0 > 1e-6 ? (values[idx] - values[idx - 1]) / dt0 : 0;
    const d1 = dt1 > 1e-6 ? (values[idx + 1] - values[idx]) / dt1 : 0;
    if (d0 * d1 <= 0) return 0;
    // Weighted harmonic mean preserves monotonicity
    const w1 = 2 * dt1 + dt0;
    const w2 = dt1 + 2 * dt0;
    return (w1 + w2) / (w1 / d0 + w2 / d1);
  };

  const m0 = slopeAt(i);
  const m1 = slopeAt(i + 1);
  const u = (t - times[i]) / h;
  const u2 = u * u;
  const u3 = u2 * u;

  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  return h00 * values[i] + h10 * h * m0 + h01 * values[i + 1] + h11 * h * m1;
}

export function buildStoryboardPlan(
  segments: TimelineSegment[],
  settings: VideoSettings,
  width: number,
  height: number
): StoryboardPlan {
  const allActive = segments.filter((s) => s.enabled);
  const originalEnabledCount = allActive.length;
  const isPortrait = height > width;

  const padTop = isPortrait ? height * 0.16 : height * 0.14;
  const padBottom = isPortrait ? height * 0.22 : height * 0.19;
  const padX = isPortrait ? width * 0.11 : width * 0.1;

  let introDuration = 2.0;
  let overviewDuration = 1.4;
  let summaryDuration = settings.showSummary ? Math.max(3.5, settings.summaryHoldSeconds) : 0;
  let chosenSegments = allActive;
  let wasCondensed = false;
  let legDurations: number[] = [];

  if (allActive.length === 0) {
    introDuration = 2.0;
    overviewDuration = 0.5;
  } else if (settings.timingMode === 'duration') {
    const targetSec = Math.max(10, Math.min(180, settings.targetDurationSec));

    if (targetSec <= 18) {
      introDuration = 1.4;
      overviewDuration = 0.9;
      summaryDuration = settings.showSummary ? Math.min(3.8, targetSec * 0.26) : 0;
    } else if (targetSec <= 35) {
      introDuration = 1.8;
      overviewDuration = 1.2;
      summaryDuration = settings.showSummary ? Math.min(4.8, settings.summaryHoldSeconds) : 0;
    } else {
      introDuration = 2.2;
      overviewDuration = 1.6;
      summaryDuration = settings.showSummary ? Math.max(4.5, settings.summaryHoldSeconds) : 0;
    }

    const journeyBudget = Math.max(
      3.5,
      targetSec - introDuration - overviewDuration - summaryDuration
    );

    const minReadableLegSec = 0.55;
    const maxComfortableLegs = Math.max(6, Math.floor(journeyBudget / minReadableLegSec));

    if (settings.autoCondense && allActive.length > maxComfortableLegs) {
      chosenSegments = condenseSegmentsForBudget(allActive, maxComfortableLegs);
      wasCondensed = chosenSegments.length < allActive.length;
    }

    const weights = chosenSegments.map((seg) => (seg.transport === 'flight' ? 1.18 : 1.0));
    const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;
    const rawScale = journeyBudget / weightSum;
    const clampedScale = Math.min(4.5, rawScale);
    legDurations = weights.map((w) => Math.max(0.28, w * clampedScale));
  } else {
    const mult = Math.max(0.25, Math.min(12, settings.speedMultiplier));
    const baseLegSec = 2.2;

    introDuration = Math.max(1.0, Math.min(2.6, 2.2 / Math.sqrt(mult)));
    overviewDuration = Math.max(0.7, Math.min(2.0, 1.5 / Math.sqrt(mult)));
    summaryDuration = settings.showSummary
      ? Math.max(3.2, Math.min(6.5, settings.summaryHoldSeconds / Math.pow(mult, 0.25)))
      : 0;

    legDurations = chosenSegments.map((seg) => {
      const weight = seg.transport === 'flight' ? 1.15 : 1.0;
      return Math.max(0.22, (baseLegSec * weight) / mult);
    });
  }

  const pairUsage = new Map<string, number>();
  const allGeoPoints: GeoPoint[] = [];

  const segmentGeoLists: GeoPoint[][] = chosenSegments.map((seg, i) => {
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
    13.8
  );

  // Compute raw fit cameras per segment, then gently damp huge zoom swings for fluid glides
  const rawLegCameras = segmentGeoLists.map((geoPoints) =>
    computeFitCamera(geoPoints, width, height, padTop, padBottom, padX, 2.3, 13.8)
  );
  const smoothLegCameras = dampCameraZoomSpikes(rawLegCameras, legDurations);

  const introStart = 0;
  const introEnd = introDuration;
  const journeyStart = introEnd;

  let cursor = journeyStart;
  let cumulativeDist = 0;

  const plannedSegments: PlannedSegment[] = chosenSegments.map((seg, idx) => {
    const dur = legDurations[idx] ?? 1.5;
    const item: PlannedSegment = {
      index: idx,
      segment: seg,
      geoPoints: segmentGeoLists[idx],
      startTime: cursor,
      endTime: cursor + dur,
      duration: dur,
      camera: smoothLegCameras[idx],
      cumulativeDistanceBefore: cumulativeDist,
    };
    cumulativeDist += seg.distanceKm;
    cursor += dur;
    return item;
  });

  const journeyEnd = cursor;
  const overviewStart = journeyEnd;
  const overviewEnd = overviewStart + overviewDuration;
  const summaryStart = overviewEnd;
  const summaryEnd = summaryStart + summaryDuration;
  const totalDuration = Math.max(2, summaryEnd);

  // Build C1-continuous camera keyframe spline across the ENTIRE timeline (zero boundary snaps!)
  const cameraKeyframes: MercatorKeyframe[] = [];

  const introStartCam: CameraState = {
    lat: overviewCamera.lat,
    lng: overviewCamera.lng,
    zoom: Math.max(1.8, overviewCamera.zoom - 0.42),
  };
  cameraKeyframes.push(cameraToMercatorKeyframe(0, introStartCam));
  cameraKeyframes.push(cameraToMercatorKeyframe(introEnd * 0.82, overviewCamera));

  for (const ps of plannedSegments) {
    // Anchor camera cleanly around the heart of each segment so panning glides continuously across legs
    const midTime = ps.startTime + ps.duration * 0.52;
    cameraKeyframes.push(cameraToMercatorKeyframe(midTime, ps.camera));
  }

  cameraKeyframes.push(cameraToMercatorKeyframe(overviewEnd, overviewCamera));
  if (summaryEnd > overviewEnd) {
    cameraKeyframes.push(
      cameraToMercatorKeyframe(summaryEnd, {
        lat: overviewCamera.lat,
        lng: overviewCamera.lng,
        zoom: Math.max(1.8, overviewCamera.zoom - 0.08),
      })
    );
  }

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
    totalDuration,
    overviewCamera,
    plannedSegments,
    cameraKeyframes,
    originalEnabledCount,
    wasCondensed,
    condensedSegmentIds: new Set(chosenSegments.map((s) => s.id)),
  };
}

/**
 * Evaluates a C1-continuous, zero-jerk camera state at any timestamp.
 */
export function evaluateCameraAtTime(plan: StoryboardPlan, timeSec: number): CameraState {
  const kfs = plan.cameraKeyframes;
  if (kfs.length === 0) return plan.overviewCamera;
  if (kfs.length === 1) return plan.overviewCamera;

  const times = kfs.map((k) => k.time);
  const wxs = kfs.map((k) => k.wx);
  const wys = kfs.map((k) => k.wy);
  const zooms = kfs.map((k) => k.zoom);

  const wx = evalMonotoneCubic(times, wxs, timeSec);
  const wy = evalMonotoneCubic(times, wys, timeSec);
  const zoom = evalMonotoneCubic(times, zooms, timeSec);

  const { lat, lng } = world0ToLatLng(wx, wy);
  return { lat, lng, zoom };
}

/**
 * Samples dense camera states across the entire storyboard so every zoom level tile is preloaded.
 */
export function sampleStoryboardCameras(plan: StoryboardPlan): CameraState[] {
  const cams: CameraState[] = [plan.overviewCamera];
  const step = Math.max(0.12, Math.min(0.22, plan.totalDuration / 140));
  for (let t = 0; t <= plan.totalDuration; t += step) {
    cams.push(evaluateCameraAtTime(plan, t));
  }
  for (const ps of plan.plannedSegments) {
    cams.push(ps.camera);
  }
  return cams;
}
