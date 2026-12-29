import {
  GeoPoint,
  ParsedTimeline,
  TimelineSegment,
  TimelineStop,
} from '../types/timeline';
import {
  haversineKm,
  inferCountryFromCoords,
  inferPlaceFromCoords,
  lookupPlaceByName,
} from './geo';
import { normalizeTransportMode } from './transport';

function parseLatLngValue(input: unknown): GeoPoint | null {
  if (!input) return null;

  if (typeof input === 'string') {
    // Handles "37.5665°, 126.9780°", "geo:37.5665,126.9780", "37.5665, 126.9780"
    const cleaned = input.replace(/^geo:/i, '').replace(/°/g, '').trim();
    const parts = cleaned.split(/[,\s]+/).filter(Boolean);
    if (parts.length >= 2) {
      const lat = Number(parts[0]);
      const lng = Number(parts[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
    return null;
  }

  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (typeof obj.latLng === 'string') {
      return parseLatLngValue(obj.latLng);
    }
    if (typeof obj.point === 'string') {
      return parseLatLngValue(obj.point);
    }
    if (typeof obj.latitudeE7 === 'number' && typeof obj.longitudeE7 === 'number') {
      return { lat: obj.latitudeE7 / 1e7, lng: obj.longitudeE7 / 1e7 };
    }
    if (typeof obj.latE7 === 'number' && typeof obj.lngE7 === 'number') {
      return { lat: obj.latE7 / 1e7, lng: obj.lngE7 / 1e7 };
    }
    const latRaw = obj.lat ?? obj.latitude ?? obj['위도'];
    const lngRaw = obj.lng ?? obj.lon ?? obj.longitude ?? obj['경도'];
    if (latRaw !== undefined && lngRaw !== undefined) {
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
  }
  return null;
}

function normalizeDateString(raw: unknown, fallbackYear?: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // Handle YYYY.MM.DD or YYYY/MM/DD
    const normalized = trimmed.replace(/\./g, '-').replace(/\//g, '-');
    // Handle MM-DD with fallbackYear
    if (/^\d{1,2}-\d{1,2}$/.test(normalized) && fallbackYear) {
      const [m, d] = normalized.split('-').map((n) => n.padStart(2, '0'));
      return `${fallbackYear}-${m}-${d}T09:00:00.000Z`;
    }
    // Handle YYYY-MM-DD
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(normalized)) {
      const [y, m, d] = normalized.split('-');
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T09:00:00.000Z`;
    }
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
    const parsedOrig = new Date(trimmed);
    if (!Number.isNaN(parsedOrig.getTime())) {
      return parsedOrig.toISOString();
    }
  }
  return null;
}

function getYearFromIso(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  return y >= 1970 && y <= 2100 ? y : null;
}

function extractDurationMinutes(startIso: string, endIso?: string): number | undefined {
  if (!endIso) return undefined;
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return undefined;
  return (e - s) / 60000;
}

function resolveStop(
  raw: unknown,
  fallbackId: string,
  fallbackDate: string,
  warnings: string[]
): TimelineStop | null {
  if (typeof raw === 'string') {
    const found = lookupPlaceByName(raw);
    if (!found) {
      warnings.push(`"${raw}" 장소의 좌표를 찾을 수 없어 건너뛰었습니다.`);
      return null;
    }
    return {
      id: fallbackId,
      name: raw,
      country: found.country,
      lat: found.lat,
      lng: found.lng,
      date: fallbackDate,
    };
  }

  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nameRaw =
    obj.name ??
    obj.place ??
    obj.label ??
    obj.title ??
    obj.city ??
    obj.locationName ??
    obj['장소'] ??
    obj['이름'];
  let name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
  let coords = parseLatLngValue(obj) ?? parseLatLngValue(obj.location) ?? parseLatLngValue(obj.coords);
  let country =
    typeof (obj.country ?? obj['국가']) === 'string'
      ? String(obj.country ?? obj['국가']).trim()
      : undefined;

  if (!coords && name) {
    const found = lookupPlaceByName(name);
    if (found) {
      coords = { lat: found.lat, lng: found.lng };
      if (!country) country = found.country;
    }
  }

  if (!coords) {
    warnings.push(`"${name || fallbackId}" 항목에 좌표(lat/lng)가 없어 건너뛰었습니다.`);
    return null;
  }

  if (!name) {
    const inferred = inferPlaceFromCoords(coords.lat, coords.lng);
    name = inferred.name;
    if (!country) country = inferred.country;
  } else if (!country) {
    const byName = lookupPlaceByName(name);
    country = byName?.country ?? inferCountryFromCoords(coords.lat, coords.lng);
  }

  const date =
    normalizeDateString(
      obj.date ?? obj.startDate ?? obj.startTime ?? obj.timestamp ?? obj.time ?? obj['날짜'] ?? obj['일시']
    ) ?? fallbackDate;

  const endDate =
    normalizeDateString(obj.endDate ?? obj.endTime ?? obj['종료일']) ?? undefined;

  const noteRaw = obj.note ?? obj.description ?? obj.memo ?? obj['메모'] ?? obj['설명'];
  const note = typeof noteRaw === 'string' && noteRaw.trim() ? noteRaw.trim() : undefined;

  return {
    id: typeof obj.id === 'string' ? obj.id : fallbackId,
    name,
    city: typeof obj.city === 'string' ? obj.city : undefined,
    country,
    lat: coords.lat,
    lng: coords.lng,
    date,
    endDate,
    note,
    category: typeof obj.category === 'string' ? obj.category : undefined,
  };
}

function parseGoogleSemanticSegments(
  rawSegments: unknown[],
  warnings: string[]
): TimelineSegment[] {
  interface VisitRecord {
    name: string;
    country?: string;
    lat: number;
    lng: number;
    startMs: number;
    endMs: number;
    startIso: string;
    endIso?: string;
    note?: string;
  }

  const visits: VisitRecord[] = [];
  const rawPathTimed: Array<{ timeMs: number; pt: GeoPoint }> = [];

  // First pass: collect visits and timelinePath points
  for (const item of rawSegments) {
    if (!item || typeof item !== 'object') continue;
    const seg = item as Record<string, unknown>;
    const startIso = normalizeDateString(seg.startTime);
    const endIso = normalizeDateString(seg.endTime);

    if (seg.visit && typeof seg.visit === 'object') {
      const visit = seg.visit as Record<string, unknown>;
      const top = (visit.topCandidate ?? {}) as Record<string, unknown>;
      const loc = parseLatLngValue(top.placeLocation) ?? parseLatLngValue(visit.placeLocation);
      if (loc && startIso) {
        const inferred = inferPlaceFromCoords(loc.lat, loc.lng);
        const explicitName =
          typeof top.placeName === 'string'
            ? top.placeName
            : typeof top.name === 'string'
              ? top.name
              : typeof visit.name === 'string'
                ? visit.name
                : undefined;
        const semanticLabel =
          typeof top.semanticType === 'string' && top.semanticType !== 'UNKNOWN'
            ? top.semanticType
            : undefined;
        visits.push({
          name: explicitName?.trim() || inferred.name,
          country: inferred.country,
          lat: loc.lat,
          lng: loc.lng,
          startMs: new Date(startIso).getTime(),
          endMs: endIso ? new Date(endIso).getTime() : new Date(startIso).getTime(),
          startIso,
          endIso: endIso ?? undefined,
          note: semanticLabel && !explicitName ? undefined : undefined,
        });
      }
    }

    if (Array.isArray(seg.timelinePath)) {
      const baseStartMs = startIso ? new Date(startIso).getTime() : NaN;
      for (const tp of seg.timelinePath) {
        if (!tp || typeof tp !== 'object') continue;
        const ptObj = tp as Record<string, unknown>;
        const pt = parseLatLngValue(ptObj.point ?? ptObj);
        let tIso = normalizeDateString(ptObj.time);
        if (!tIso && ptObj.durationMinutesOffsetFromStartTime !== undefined && !Number.isNaN(baseStartMs)) {
          const offsetMin = Number(ptObj.durationMinutesOffsetFromStartTime);
          if (Number.isFinite(offsetMin)) {
            tIso = new Date(baseStartMs + offsetMin * 60000).toISOString();
          }
        }
        if (!tIso) tIso = startIso;
        if (pt && tIso) {
          rawPathTimed.push({ timeMs: new Date(tIso).getTime(), pt });
        }
      }
    }
  }

  rawPathTimed.sort((a, b) => a.timeMs - b.timeMs);

  const matchVisitName = (pt: GeoPoint, nearMs: number): { name: string; country?: string } => {
    let best: VisitRecord | null = null;
    let bestScore = Infinity;
    for (const v of visits) {
      const dist = haversineKm(pt, v);
      if (dist > 1.5) continue;
      const timeGapHours = Math.min(Math.abs(nearMs - v.startMs), Math.abs(nearMs - v.endMs)) / 3600000;
      const score = dist * 4 + timeGapHours;
      if (score < bestScore) {
        bestScore = score;
        best = v;
      }
    }
    if (best) return { name: best.name, country: best.country };
    return inferPlaceFromCoords(pt.lat, pt.lng);
  };

  const segments: TimelineSegment[] = [];
  let idx = 0;

  // Second pass: extract activities
  for (const item of rawSegments) {
    if (!item || typeof item !== 'object') continue;
    const seg = item as Record<string, unknown>;
    if (!seg.activity || typeof seg.activity !== 'object') continue;

    const act = seg.activity as Record<string, unknown>;
    const startPt = parseLatLngValue(act.start);
    const endPt = parseLatLngValue(act.end);
    const startIso = normalizeDateString(seg.startTime);
    const endIso = normalizeDateString(seg.endTime);

    if (!startPt || !endPt || !startIso) continue;

    const startMs = new Date(startIso).getTime();
    const endMs = endIso ? new Date(endIso).getTime() : startMs;
    const directDist = haversineKm(startPt, endPt);
    const distMetersRaw = Number(act.distanceMeters);
    const distMeters = Number.isFinite(distMetersRaw) && distMetersRaw > 0 ? distMetersRaw : undefined;
    const distanceKm = distMeters ? Math.max(distMeters / 1000, directDist) : directDist;

    if (distanceKm < 0.05) continue;

    const top = (act.topCandidate ?? {}) as Record<string, unknown>;
    const durationMinutes = extractDurationMinutes(startIso, endIso ?? undefined);
    const transport = normalizeTransportMode(
      typeof top.type === 'string' ? top.type : undefined,
      distanceKm,
      durationMinutes
    );

    const fromMeta = matchVisitName(startPt, startMs);
    const toMeta = matchVisitName(endPt, endMs);

    // Find intermediate timelinePath points inside [startMs, endMs]
    const pathPoints: GeoPoint[] = [];
    if (rawPathTimed.length > 0 && endMs > startMs) {
      for (const rp of rawPathTimed) {
        if (rp.timeMs >= startMs && rp.timeMs <= endMs) {
          pathPoints.push(rp.pt);
        }
      }
    }

    const noteRaw = typeof act.note === 'string' ? act.note : typeof seg.note === 'string' ? seg.note : undefined;

    segments.push({
      id: `gseg-${idx++}`,
      from: {
        id: `gstop-from-${idx}`,
        name: fromMeta.name,
        country: fromMeta.country,
        lat: startPt.lat,
        lng: startPt.lng,
        date: startIso,
      },
      to: {
        id: `gstop-to-${idx}`,
        name: toMeta.name,
        country: toMeta.country,
        lat: endPt.lat,
        lng: endPt.lng,
        date: endIso ?? startIso,
      },
      transport,
      startDate: startIso,
      endDate: endIso ?? undefined,
      distanceKm,
      durationMinutes,
      note: noteRaw,
      pathPoints: pathPoints.length >= 3 ? pathPoints : undefined,
      enabled: true,
    });
  }

  // Fallback: if file only had visits and no activity items, connect consecutive visits
  if (segments.length === 0 && visits.length >= 2) {
    visits.sort((a, b) => a.startMs - b.startMs);
    for (let i = 0; i < visits.length - 1; i++) {
      const a = visits[i];
      const b = visits[i + 1];
      const distanceKm = haversineKm(a, b);
      if (distanceKm < 0.05) continue;
      const durationMinutes = extractDurationMinutes(a.endIso ?? a.startIso, b.startIso);
      segments.push({
        id: `gvis-${i}`,
        from: {
          id: `gvs-${i}`,
          name: a.name,
          country: a.country,
          lat: a.lat,
          lng: a.lng,
          date: a.startIso,
        },
        to: {
          id: `gve-${i}`,
          name: b.name,
          country: b.country,
          lat: b.lat,
          lng: b.lng,
          date: b.startIso,
        },
        transport: normalizeTransportMode(undefined, distanceKm, durationMinutes),
        startDate: a.endIso ?? a.startIso,
        endDate: b.startIso,
        distanceKm,
        durationMinutes,
        enabled: true,
      });
    }
    warnings.push('이동 구간(activity)이 없어 방문 기록(visit)을 시간순으로 연결했습니다.');
  }

  return segments;
}

function parseGoogleTakeoutObjects(rawObjects: unknown[]): TimelineSegment[] {
  interface PlaceVisitInfo {
    name: string;
    country?: string;
    lat: number;
    lng: number;
    startMs: number;
    endMs: number;
    startIso: string;
  }

  const visits: PlaceVisitInfo[] = [];
  for (const item of rawObjects) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!obj.placeVisit || typeof obj.placeVisit !== 'object') continue;
    const pv = obj.placeVisit as Record<string, unknown>;
    const loc = (pv.location ?? {}) as Record<string, unknown>;
    const pt = parseLatLngValue(loc);
    const dur = (pv.duration ?? {}) as Record<string, unknown>;
    const startIso = normalizeDateString(dur.startTimestamp ?? dur.startTimestampMs);
    const endIso = normalizeDateString(dur.endTimestamp ?? dur.endTimestampMs);
    if (!pt || !startIso) continue;
    const inferred = inferPlaceFromCoords(pt.lat, pt.lng);
    const name =
      typeof loc.name === 'string' && loc.name.trim()
        ? loc.name.trim()
        : inferred.name;
    visits.push({
      name,
      country: inferred.country,
      lat: pt.lat,
      lng: pt.lng,
      startMs: new Date(startIso).getTime(),
      endMs: endIso ? new Date(endIso).getTime() : new Date(startIso).getTime(),
      startIso,
    });
  }

  const findPlaceName = (pt: GeoPoint, nearMs: number): { name: string; country?: string } => {
    let best: PlaceVisitInfo | null = null;
    let bestScore = Infinity;
    for (const v of visits) {
      const dist = haversineKm(pt, v);
      if (dist > 1.5) continue;
      const gap = Math.min(Math.abs(nearMs - v.startMs), Math.abs(nearMs - v.endMs)) / 3600000;
      const score = dist * 4 + gap;
      if (score < bestScore) {
        bestScore = score;
        best = v;
      }
    }
    if (best) return { name: best.name, country: best.country };
    return inferPlaceFromCoords(pt.lat, pt.lng);
  };

  const segments: TimelineSegment[] = [];
  let idx = 0;

  for (const item of rawObjects) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!obj.activitySegment || typeof obj.activitySegment !== 'object') continue;
    const act = obj.activitySegment as Record<string, unknown>;
    const startPt = parseLatLngValue(act.startLocation);
    const endPt = parseLatLngValue(act.endLocation);
    const dur = (act.duration ?? {}) as Record<string, unknown>;
    const startIso = normalizeDateString(dur.startTimestamp ?? dur.startTimestampMs);
    const endIso = normalizeDateString(dur.endTimestamp ?? dur.endTimestampMs);
    if (!startPt || !endPt || !startIso) continue;

    const startMs = new Date(startIso).getTime();
    const endMs = endIso ? new Date(endIso).getTime() : startMs;
    const directDist = haversineKm(startPt, endPt);
    const distMeters = typeof act.distance === 'number' ? act.distance : undefined;
    const distanceKm = distMeters && distMeters > 0 ? Math.max(distMeters / 1000, directDist) : directDist;
    if (distanceKm < 0.05) continue;

    const durationMinutes = extractDurationMinutes(startIso, endIso ?? undefined);
    const transport = normalizeTransportMode(
      typeof act.activityType === 'string' ? act.activityType : undefined,
      distanceKm,
      durationMinutes
    );

    const pathPoints: GeoPoint[] = [];
    const wp = (act.waypointPath as Record<string, unknown> | undefined)?.waypoints;
    if (Array.isArray(wp)) {
      for (const w of wp) {
        const pt = parseLatLngValue(w);
        if (pt) pathPoints.push(pt);
      }
    } else {
      const srp = (act.simplifiedRawPath as Record<string, unknown> | undefined)?.points;
      if (Array.isArray(srp)) {
        for (const p of srp) {
          const pt = parseLatLngValue(p);
          if (pt) pathPoints.push(pt);
        }
      }
    }

    const fromMeta = findPlaceName(startPt, startMs);
    const toMeta = findPlaceName(endPt, endMs);

    segments.push({
      id: `takeout-${idx++}`,
      from: {
        id: `tk-f-${idx}`,
        name: fromMeta.name,
        country: fromMeta.country,
        lat: startPt.lat,
        lng: startPt.lng,
        date: startIso,
      },
      to: {
        id: `tk-t-${idx}`,
        name: toMeta.name,
        country: toMeta.country,
        lat: endPt.lat,
        lng: endPt.lng,
        date: endIso ?? startIso,
      },
      transport,
      startDate: startIso,
      endDate: endIso ?? undefined,
      distanceKm,
      durationMinutes,
      pathPoints: pathPoints.length >= 3 ? pathPoints : undefined,
      enabled: true,
    });
  }

  return segments;
}

function parseGoogleRecordsLocations(
  rawLocations: unknown[],
  warnings: string[]
): TimelineSegment[] {
  interface RawPing {
    lat: number;
    lng: number;
    ms: number;
    iso: string;
    activity?: string;
  }

  const pings: RawPing[] = [];
  for (const item of rawLocations) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const pt = parseLatLngValue(obj);
    const iso = normalizeDateString(obj.timestamp ?? obj.timestampMs);
    if (!pt || !iso) continue;
    let actType: string | undefined;
    if (Array.isArray(obj.activity) && obj.activity.length > 0) {
      const firstAct = obj.activity[0] as Record<string, unknown>;
      if (Array.isArray(firstAct?.activity) && firstAct.activity.length > 0) {
        const sub = firstAct.activity[0] as Record<string, unknown>;
        if (typeof sub?.type === 'string') actType = sub.type;
      }
    }
    pings.push({ lat: pt.lat, lng: pt.lng, ms: new Date(iso).getTime(), iso, activity: actType });
  }

  pings.sort((a, b) => a.ms - b.ms);
  if (pings.length < 2) return [];

  // Compress raw GPS pings into meaningful anchor stops (> 2km movement)
  const anchors: Array<{ ping: RawPing; viaPoints: GeoPoint[]; activity?: string }> = [
    { ping: pings[0], viaPoints: [] },
  ];
  let buffer: GeoPoint[] = [];
  let lastActivity: string | undefined;

  for (let i = 1; i < pings.length; i++) {
    const prev = anchors[anchors.length - 1].ping;
    const cur = pings[i];
    if (cur.activity) lastActivity = cur.activity;
    const dist = haversineKm(prev, cur);
    if (dist >= 2.0) {
      anchors.push({
        ping: cur,
        viaPoints: buffer.length >= 2 ? buffer : [],
        activity: lastActivity,
      });
      buffer = [];
      lastActivity = undefined;
    } else if (buffer.length < 30) {
      buffer.push({ lat: cur.lat, lng: cur.lng });
    }
  }

  const segments: TimelineSegment[] = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i].ping;
    const b = anchors[i + 1].ping;
    const distanceKm = haversineKm(a, b);
    const durationMinutes = extractDurationMinutes(a.iso, b.iso);
    const fromMeta = inferPlaceFromCoords(a.lat, a.lng);
    const toMeta = inferPlaceFromCoords(b.lat, b.lng);
    segments.push({
      id: `rec-${i}`,
      from: {
        id: `rf-${i}`,
        name: fromMeta.name,
        country: fromMeta.country,
        lat: a.lat,
        lng: a.lng,
        date: a.iso,
      },
      to: {
        id: `rt-${i}`,
        name: toMeta.name,
        country: toMeta.country,
        lat: b.lat,
        lng: b.lng,
        date: b.iso,
      },
      transport: normalizeTransportMode(anchors[i + 1].activity, distanceKm, durationMinutes),
      startDate: a.iso,
      endDate: b.iso,
      distanceKm,
      durationMinutes,
      pathPoints: anchors[i + 1].viaPoints.length >= 3 ? anchors[i + 1].viaPoints : undefined,
      enabled: true,
    });
  }

  if (pings.length > 500) {
    warnings.push(`원본 GPS 좌표 ${pings.length.toLocaleString()}개를 주요 이동 ${segments.length}개 구간으로 자동 압축했습니다.`);
  }
  return segments;
}

function parseSingleJsonObject(
  data: unknown,
  warnings: string[]
): {
  sourceFormat: ParsedTimeline['sourceFormat'];
  title?: string;
  subtitle?: string;
  defaultYear?: number;
  segments: TimelineSegment[];
} {
  // Top-level array -> detect iOS Google location-history.json OR custom segments/stops
  if (Array.isArray(data)) {
    const sampleItems = data.slice(0, 12).filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    const looksLikeIosGoogle = sampleItems.some(
      (item) => 'visit' in item || 'activity' in item || 'timelinePath' in item
    );
    if (looksLikeIosGoogle) {
      return {
        sourceFormat: 'google-semantic',
        segments: parseGoogleSemanticSegments(data, warnings),
      };
    }

    const first = sampleItems[0];
    if (first && ('from' in first || 'startLocation' in first || '출발' in first)) {
      return parseSingleJsonObject({ segments: data }, warnings);
    }
    return parseSingleJsonObject({ stops: data }, warnings);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('올바른 JSON 객체 또는 배열 형식이 아닙니다.');
  }

  const root = data as Record<string, unknown>;
  const title = typeof (root.title ?? root['제목']) === 'string' ? String(root.title ?? root['제목']) : undefined;
  const subtitle =
    typeof (root.subtitle ?? root.description ?? root['부제목']) === 'string'
      ? String(root.subtitle ?? root.description ?? root['부제목'])
      : undefined;
  const defaultYear =
    typeof (root.year ?? root['연도']) === 'number'
      ? Number(root.year ?? root['연도'])
      : undefined;

  // 1. Google Timeline (new mobile semanticSegments)
  if (Array.isArray(root.semanticSegments)) {
    return {
      sourceFormat: 'google-semantic',
      title,
      subtitle,
      defaultYear,
      segments: parseGoogleSemanticSegments(root.semanticSegments, warnings),
    };
  }

  // 2. Google Takeout Semantic Location History (timelineObjects)
  if (Array.isArray(root.timelineObjects)) {
    return {
      sourceFormat: 'google-takeout',
      title,
      subtitle,
      defaultYear,
      segments: parseGoogleTakeoutObjects(root.timelineObjects),
    };
  }

  // 3. Google Takeout Records.json (locations)
  if (Array.isArray(root.locations)) {
    return {
      sourceFormat: 'google-records',
      title,
      subtitle,
      defaultYear,
      segments: parseGoogleRecordsLocations(root.locations, warnings),
    };
  }

  // 4. Custom Segments format
  const rawSegArray = root.segments ?? root.routes ?? root.trips ?? root['구간'];
  if (Array.isArray(rawSegArray)) {
    const segments: TimelineSegment[] = [];
    rawSegArray.forEach((entry, i) => {
      if (!entry || typeof entry !== 'object') return;
      const obj = entry as Record<string, unknown>;
      const fallbackDate =
        normalizeDateString(
          obj.date ?? obj.startDate ?? obj.startTime ?? obj['날짜'],
          defaultYear
        ) ?? `${defaultYear ?? new Date().getFullYear()}-01-01T09:00:00.000Z`;
      const endDate = normalizeDateString(obj.endDate ?? obj.endTime, defaultYear) ?? undefined;

      const fromStop = resolveStop(obj.from ?? obj.origin ?? obj['출발'], `seg-f-${i}`, fallbackDate, warnings);
      const toStop = resolveStop(obj.to ?? obj.destination ?? obj['도착'], `seg-t-${i}`, endDate ?? fallbackDate, warnings);
      if (!fromStop || !toStop) return;

      const directDist = haversineKm(fromStop, toStop);
      const explicitDist = Number(obj.distanceKm ?? obj.distance ?? obj['거리']);
      const distanceKm =
        Number.isFinite(explicitDist) && explicitDist > 0 ? explicitDist : directDist;
      const durationMinutes = extractDurationMinutes(fallbackDate, endDate);
      const transport = normalizeTransportMode(
        (obj.transport ?? obj.mode ?? obj.vehicle ?? obj['이동수단'] ?? obj['교통수단']) as string | undefined,
        distanceKm,
        durationMinutes
      );

      let pathPoints: GeoPoint[] | undefined;
      if (Array.isArray(obj.path) || Array.isArray(obj.waypoints)) {
        const pts = ((obj.path ?? obj.waypoints) as unknown[])
          .map((p) => parseLatLngValue(p))
          .filter((p): p is GeoPoint => p !== null);
        if (pts.length >= 3) pathPoints = pts;
      }

      const noteRaw = obj.note ?? obj.description ?? obj.memo ?? obj['메모'] ?? obj['설명'];
      segments.push({
        id: typeof obj.id === 'string' ? obj.id : `cseg-${i}`,
        from: fromStop,
        to: toStop,
        transport,
        startDate: fallbackDate,
        endDate,
        distanceKm,
        durationMinutes,
        note: typeof noteRaw === 'string' && noteRaw.trim() ? noteRaw.trim() : toStop.note,
        pathPoints,
        enabled: true,
      });
    });

    return {
      sourceFormat: 'custom-segments',
      title,
      subtitle,
      defaultYear,
      segments,
    };
  }

  // 5. Custom Stops / Events / Timeline / Places format
  const rawStopsArray =
    root.stops ?? root.places ?? root.events ?? root.timeline ?? root.points ?? root.items ?? root['경로'] ?? root['장소들'];

  if (Array.isArray(rawStopsArray)) {
    const resolvedStops: Array<{ stop: TimelineStop; transportRaw?: string; nextTransportRaw?: string; pathPoints?: GeoPoint[] }> = [];

    rawStopsArray.forEach((entry, i) => {
      if (!entry || typeof entry !== 'object') return;
      const obj = entry as Record<string, unknown>;
      const fallbackDate = `${defaultYear ?? new Date().getFullYear()}-${String(Math.min(12, Math.floor((i / Math.max(1, rawStopsArray.length)) * 12) + 1)).padStart(2, '0')}-15T09:00:00.000Z`;
      const stop = resolveStop(obj, `stop-${i}`, fallbackDate, warnings);
      if (!stop) return;

      const transportRaw = obj.transport ?? obj.mode ?? obj.vehicle ?? obj.transportToHere ?? obj['이동수단'] ?? obj['교통수단'];
      const nextTransportRaw = obj.nextTransport ?? obj.departTransport;

      let pathPoints: GeoPoint[] | undefined;
      if (Array.isArray(obj.path) || Array.isArray(obj.waypoints)) {
        const pts = ((obj.path ?? obj.waypoints) as unknown[])
          .map((p) => parseLatLngValue(p))
          .filter((p): p is GeoPoint => p !== null);
        if (pts.length >= 3) pathPoints = pts;
      }

      resolvedStops.push({
        stop,
        transportRaw: typeof transportRaw === 'string' ? transportRaw : undefined,
        nextTransportRaw: typeof nextTransportRaw === 'string' ? nextTransportRaw : undefined,
        pathPoints,
      });
    });

    const segments: TimelineSegment[] = [];
    for (let i = 0; i < resolvedStops.length - 1; i++) {
      const a = resolvedStops[i];
      const b = resolvedStops[i + 1];
      const distanceKm = haversineKm(a.stop, b.stop);
      const durationMinutes = extractDurationMinutes(a.stop.endDate ?? a.stop.date, b.stop.date);
      const modeRaw = b.transportRaw ?? a.nextTransportRaw;
      const transport = normalizeTransportMode(modeRaw, distanceKm, durationMinutes);

      segments.push({
        id: `cstop-seg-${i}`,
        from: a.stop,
        to: b.stop,
        transport,
        startDate: b.stop.date,
        endDate: b.stop.endDate,
        distanceKm,
        durationMinutes,
        note: b.stop.note,
        pathPoints: b.pathPoints,
        enabled: true,
      });
    }

    return {
      sourceFormat: 'custom-stops',
      title,
      subtitle,
      defaultYear,
      segments,
    };
  }

  throw new Error(
    '지원하지 않는 JSON 구조입니다. Google 타임라인(semanticSegments, timelineObjects, locations) 또는 커스텀 형식(stops, segments, trips)을 사용해 주세요.'
  );
}

export function parseTimelineFiles(
  jsonPayloads: Array<{ fileName: string; data: unknown }>
): ParsedTimeline {
  const warnings: string[] = [];
  let allSegments: TimelineSegment[] = [];
  let sourceFormat: ParsedTimeline['sourceFormat'] = 'custom-stops';
  let title: string | undefined;
  let subtitle: string | undefined;

  for (const payload of jsonPayloads) {
    const parsed = parseSingleJsonObject(payload.data, warnings);
    sourceFormat = parsed.sourceFormat;
    if (!title && parsed.title) title = parsed.title;
    if (!subtitle && parsed.subtitle) subtitle = parsed.subtitle;
    allSegments = allSegments.concat(
      parsed.segments.map((s, idx) => ({
        ...s,
        id: `${payload.fileName}-${s.id}-${idx}`,
      }))
    );
  }

  // Sort chronologically
  allSegments.sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

  // Extract available years
  const yearSet = new Set<number>();
  for (const seg of allSegments) {
    const y = getYearFromIso(seg.startDate);
    if (y !== null) yearSet.add(y);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  const primaryYear = availableYears[0] ?? new Date().getFullYear();

  return {
    sourceFormat,
    title: title || `${primaryYear} 나의 타임라인`,
    subtitle: subtitle || '지도로 돌아보는 한 해의 발자취',
    availableYears,
    allSegments,
    rawStopCount: allSegments.length > 0 ? allSegments.length + 1 : 0,
    warnings,
  };
}

export function filterSegmentsByYear(
  segments: TimelineSegment[],
  selectedYear: number | 'all',
  minDistanceKm = 0
): TimelineSegment[] {
  return segments.filter((seg) => {
    if (seg.distanceKm < minDistanceKm) return false;
    if (selectedYear === 'all') return true;
    const y = getYearFromIso(seg.startDate);
    return y === selectedYear;
  });
}
