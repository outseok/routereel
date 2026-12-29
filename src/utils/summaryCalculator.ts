import {
  TimelineSegment,
  TimelineSummary,
  TransportMode,
  TransportStat,
} from '../types/timeline';
import { formatDateKR, formatDistance } from './geo';

export function computeTimelineSummary(
  segments: TimelineSegment[],
  selectedYear: number | 'all',
  title: string,
  subtitle: string
): TimelineSummary {
  const active = segments.filter((s) => s.enabled);
  const yearLabel = selectedYear === 'all' ? 'ALL TIME' : String(selectedYear);

  if (active.length === 0) {
    return {
      yearLabel,
      title,
      subtitle,
      dateRangeLabel: '-',
      totalDistanceKm: 0,
      totalSegments: 0,
      uniquePlacesCount: 0,
      uniquePlaces: [],
      uniqueCountriesCount: 0,
      uniqueCountries: [],
      activeDaysCount: 0,
      activeMonthsCount: 0,
      longestSegment: null,
      topTransport: null,
      transportStats: [],
      monthlyDistances: new Array(12).fill(0),
      highlights: [],
    };
  }

  let totalDistanceKm = 0;
  let longestSegment: TimelineSegment | null = null;

  const placeOrder: string[] = [];
  const placeSet = new Set<string>();
  const countrySet = new Set<string>();
  const daySet = new Set<string>();
  const monthSet = new Set<number>();
  const monthlyDistances = new Array<number>(12).fill(0);

  const modeAgg = new Map<TransportMode, { count: number; distanceKm: number }>();

  const registerPlace = (name: string, country?: string) => {
    const clean = name.trim();
    if (clean && !placeSet.has(clean)) {
      placeSet.add(clean);
      placeOrder.push(clean);
    }
    if (country && country.trim()) {
      countrySet.add(country.trim());
    }
  };

  for (const seg of active) {
    totalDistanceKm += seg.distanceKm;
    if (!longestSegment || seg.distanceKm > longestSegment.distanceKm) {
      longestSegment = seg;
    }

    registerPlace(seg.from.name, seg.from.country);
    registerPlace(seg.to.name, seg.to.country);

    const d = new Date(seg.startDate);
    if (!Number.isNaN(d.getTime())) {
      daySet.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
      const m = d.getMonth();
      monthSet.add(m);
      monthlyDistances[m] += seg.distanceKm;
    }

    const prev = modeAgg.get(seg.transport) ?? { count: 0, distanceKm: 0 };
    prev.count += 1;
    prev.distanceKm += seg.distanceKm;
    modeAgg.set(seg.transport, prev);
  }

  const transportStats: TransportStat[] = Array.from(modeAgg.entries())
    .map(([mode, v]) => ({
      mode,
      count: v.count,
      distanceKm: v.distanceKm,
      percentage: totalDistanceKm > 0 ? (v.distanceKm / totalDistanceKm) * 100 : (v.count / active.length) * 100,
    }))
    .sort((a, b) => b.distanceKm - a.distanceKm || b.count - a.count);

  const firstDate = active[0].startDate;
  const lastDate = active[active.length - 1].endDate ?? active[active.length - 1].startDate;
  const dateRangeLabel = `${formatDateKR(firstDate, true)} — ${formatDateKR(lastDate, true)}`;

  // Pick up to 4 notable highlights (segments with notes or longest distances)
  const sortedForHighlights = [...active].sort((a, b) => {
    const scoreA = (a.note ? 1000 : 0) + a.distanceKm;
    const scoreB = (b.note ? 1000 : 0) + b.distanceKm;
    return scoreB - scoreA;
  });

  const pickedSet = new Set<string>();
  const highlightSegments: TimelineSegment[] = [];
  for (const seg of sortedForHighlights) {
    if (highlightSegments.length >= 4) break;
    const key = `${seg.from.name}->${seg.to.name}`;
    if (pickedSet.has(key)) continue;
    pickedSet.add(key);
    highlightSegments.push(seg);
  }
  highlightSegments.sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

  const highlights = highlightSegments.map((seg) => ({
    dateLabel: formatDateKR(seg.startDate, false),
    label: `${seg.from.name} → ${seg.to.name}`,
    detail: seg.note ? `${seg.note} · ${formatDistance(seg.distanceKm)}` : formatDistance(seg.distanceKm),
    transport: seg.transport,
  }));

  return {
    yearLabel,
    title,
    subtitle,
    dateRangeLabel,
    totalDistanceKm,
    totalSegments: active.length,
    uniquePlacesCount: placeOrder.length,
    uniquePlaces: placeOrder,
    uniqueCountriesCount: Math.max(1, countrySet.size),
    uniqueCountries: Array.from(countrySet),
    activeDaysCount: daySet.size,
    activeMonthsCount: monthSet.size,
    longestSegment,
    topTransport: transportStats[0] ?? null,
    transportStats,
    monthlyDistances,
    highlights,
  };
}
