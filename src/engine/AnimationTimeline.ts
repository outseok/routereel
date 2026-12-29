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

  // First ensure every active month gets at least 1 top representative segment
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

  // Always include first and last trip of the year for clean narrative bookends
  if (picked.size < maxLegs) picked.add(0);
  if (picked.size < maxLegs) picked.add(active.length - 1);

  // Fill remaining slots with highest-scoring legs overall
  const remaining = [...scored].sort((a, b) => b.score - a.score);
  for (const item of remaining) {
    if (picked.size >= maxLegs) break;
    picked.add(item.origIndex);
  }

  // Restore strict chronological order
  return active.filter((_, idx) => picked.has(idx));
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

  // Determine phase durations based on timingMode ('duration' default vs 'speed' multiplier)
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

    // Scale bookend sections cleanly for short targets (e.g. 15s) vs longer targets (30s~120s)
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

    const journeyBudget = Math.max(3.5, targetSec - introDuration - overviewDuration - summaryDuration);

    // Auto-condense very dense timelines so each animated leg remains readable (>= 0.55s)
    const minReadableLegSec = 0.55;
    const maxComfortableLegs = Math.max(6, Math.floor(journeyBudget / minReadableLegSec));

    if (settings.autoCondense && allActive.length > maxComfortableLegs) {
      chosenSegments = condenseSegmentsForBudget(allActive, maxComfortableLegs);
      wasCondensed = chosenSegments.length < allActive.length;
    }

    // Weight longer/flight legs gently higher (+18%) while keeping exact sum == journeyBudget
    const weights = chosenSegments.map((seg) => (seg.transport === 'flight' ? 1.18 : 1.0));
    const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;

    // Cap per-leg max at 4.5s so a tiny 2-leg timeline doesn't crawl in slow motion
    const rawScale = journeyBudget / weightSum;
    const clampedScale = Math.min(4.5, rawScale);
    legDurations = weights.map((w) => Math.max(0.28, w * clampedScale));
  } else {
    // Speed multiplier mode (0.5x ~ 10x)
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

  // Compute curved route geometry with opposite curvature for return trips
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
    14.2
  );

  const introStart = 0;
  const introEnd = introDuration;
  const journeyStart = introEnd;

  let cursor = journeyStart;
  let cumulativeDist = 0;

  const plannedSegments: PlannedSegment[] = chosenSegments.map((seg, idx) => {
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
    const dur = legDurations[idx] ?? 1.5;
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
  const overviewEnd = overviewStart + overviewDuration;
  const summaryStart = overviewEnd;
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
    originalEnabledCount,
    wasCondensed,
    condensedSegmentIds: new Set(chosenSegments.map((s) => s.id)),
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

  if (timeSec < plan.introEnd) {
    const p = clamp01(timeSec / Math.max(0.01, plan.introEnd));
    return {
      lat: overviewCamera.lat,
      lng: overviewCamera.lng,
      zoom: Math.max(1.8, overviewCamera.zoom - 0.55 + easeInOutCubic(p) * 0.55),
    };
  }

  if (timeSec < plan.journeyEnd) {
    for (let i = 0; i < plannedSegments.length; i++) {
      const ps = plannedSegments[i];
      if (timeSec >= ps.startTime && timeSec <= ps.endTime) {
        const localT = clamp01((timeSec - ps.startTime) / Math.max(0.01, ps.duration));
        const prevCam = i === 0 ? overviewCamera : plannedSegments[i - 1].camera;

        // When legs are fast (e.g. 4x speed or condensed), keep camera glide quick and steady
        const glideRatio = ps.duration < 0.7 ? 0.3 : 0.36;
        if (localT < glideRatio) {
          return lerpCamera(prevCam, ps.camera, localT / glideRatio);
        }
        return {
          lat: ps.camera.lat,
          lng: ps.camera.lng,
          zoom: ps.camera.zoom + (localT - glideRatio) * 0.06,
        };
      }
    }
  }

  if (timeSec < plan.overviewEnd) {
    const lastCam = plannedSegments[plannedSegments.length - 1].camera;
    const p = clamp01(
      (timeSec - plan.overviewStart) / Math.max(0.01, plan.overviewEnd - plan.overviewStart)
    );
    return lerpCamera(lastCam, overviewCamera, p);
  }

  const sp = clamp01(
    (timeSec - plan.summaryStart) / Math.max(0.01, plan.summaryEnd - plan.summaryStart)
  );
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
  const step = Math.max(0.25, Math.min(0.5, plan.totalDuration / 80));
  for (let t = 0; t <= plan.totalDuration; t += step) {
    cams.push(evaluateCameraAtTime(plan, t));
  }
  for (const ps of plan.plannedSegments) {
    cams.push(ps.camera);
  }
  return cams;
}
