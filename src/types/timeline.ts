export type TransportMode =
  | 'flight'
  | 'train'
  | 'subway'
  | 'car'
  | 'bus'
  | 'ferry'
  | 'bike'
  | 'walk';

export type AspectRatio = '9:16' | '16:9';
export type MapTheme = 'dark' | 'light';
export type MapStyle = 'dark' | 'light' | 'korean' | 'satellite';
export type RouteColorMode = 'transport' | 'gradient';
export type VideoQuality = '720p' | '1080p';
export type TimingMode = 'duration' | 'speed';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TimelineStop {
  id: string;
  name: string;
  city?: string;
  country?: string;
  lat: number;
  lng: number;
  date: string;
  endDate?: string;
  note?: string;
  category?: string;
}

export interface TimelineSegment {
  id: string;
  from: TimelineStop;
  to: TimelineStop;
  transport: TransportMode;
  startDate: string;
  endDate?: string;
  distanceKm: number;
  durationMinutes?: number;
  note?: string;
  pathPoints?: GeoPoint[];
  enabled: boolean;
}

export interface ParsedTimeline {
  sourceFormat:
    | 'custom-stops'
    | 'custom-segments'
    | 'google-semantic'
    | 'google-takeout'
    | 'google-records';
  title: string;
  subtitle: string;
  availableYears: number[];
  allSegments: TimelineSegment[];
  rawStopCount: number;
  warnings: string[];
}

export interface TransportStat {
  mode: TransportMode;
  count: number;
  distanceKm: number;
  percentage: number;
}

export interface TimelineSummary {
  yearLabel: string;
  title: string;
  subtitle: string;
  dateRangeLabel: string;
  totalDistanceKm: number;
  totalSegments: number;
  uniquePlacesCount: number;
  uniquePlaces: string[];
  uniqueCountriesCount: number;
  uniqueCountries: string[];
  activeDaysCount: number;
  activeMonthsCount: number;
  longestSegment: TimelineSegment | null;
  topTransport: TransportStat | null;
  transportStats: TransportStat[];
  monthlyDistances: number[];
  highlights: Array<{
    dateLabel: string;
    label: string;
    detail: string;
    transport: TransportMode;
  }>;
}

export interface VideoSettings {
  aspectRatio: AspectRatio;
  mapStyle: MapStyle;
  maptilerApiKey: string;
  routeColorMode: RouteColorMode;
  timingMode: TimingMode;
  targetDurationSec: number;
  speedMultiplier: number;
  autoCondense: boolean;
  quality: VideoQuality;
  fps: 30 | 60;
  titleOverride: string;
  subtitleOverride: string;
  showLabels: boolean;
  showMidpointBadges: boolean;
  showHud: boolean;
  showSummary: boolean;
  minDistanceKm: number;
  summaryHoldSeconds: number;
}
