import { TransportMode } from '../types/timeline';

export interface TransportMeta {
  mode: TransportMode;
  label: string;
  shortLabel: string;
  english: string;
  color: string;
  lightColor: string;
  glow: string;
  bgDark: string;
  bgLight: string;
}

export const TRANSPORT_META: Record<TransportMode, TransportMeta> = {
  flight: {
    mode: 'flight',
    label: '비행기',
    shortLabel: '항공',
    english: 'Flight',
    color: '#38bdf8',
    lightColor: '#0284c7',
    glow: 'rgba(56, 189, 248, 0.55)',
    bgDark: '#0c273b',
    bgLight: '#e0f2fe',
  },
  train: {
    mode: 'train',
    label: '기차 · KTX',
    shortLabel: '기차',
    english: 'Train',
    color: '#10b981',
    lightColor: '#059669',
    glow: 'rgba(16, 185, 129, 0.55)',
    bgDark: '#0b2b22',
    bgLight: '#d1fae5',
  },
  subway: {
    mode: 'subway',
    label: '지하철',
    shortLabel: '지하철',
    english: 'Subway',
    color: '#818cf8',
    lightColor: '#4f46e5',
    glow: 'rgba(129, 140, 248, 0.55)',
    bgDark: '#1b1d45',
    bgLight: '#e0e7ff',
  },
  car: {
    mode: 'car',
    label: '자동차',
    shortLabel: '자동차',
    english: 'Car',
    color: '#f59e0b',
    lightColor: '#d97706',
    glow: 'rgba(245, 158, 11, 0.55)',
    bgDark: '#332208',
    bgLight: '#fef3c7',
  },
  bus: {
    mode: 'bus',
    label: '버스',
    shortLabel: '버스',
    english: 'Bus',
    color: '#fb7185',
    lightColor: '#e11d48',
    glow: 'rgba(251, 113, 133, 0.55)',
    bgDark: '#38121d',
    bgLight: '#ffe4e6',
  },
  ferry: {
    mode: 'ferry',
    label: '배 · 페리',
    shortLabel: '선박',
    english: 'Ferry',
    color: '#2dd4bf',
    lightColor: '#0d9488',
    glow: 'rgba(45, 212, 191, 0.55)',
    bgDark: '#0d2e2c',
    bgLight: '#ccfbf1',
  },
  bike: {
    mode: 'bike',
    label: '자전거',
    shortLabel: '자전거',
    english: 'Bike',
    color: '#a3e635',
    lightColor: '#65a30d',
    glow: 'rgba(163, 230, 53, 0.55)',
    bgDark: '#21300b',
    bgLight: '#ecfccb',
  },
  walk: {
    mode: 'walk',
    label: '도보',
    shortLabel: '도보',
    english: 'Walk',
    color: '#c084fc',
    lightColor: '#9333ea',
    glow: 'rgba(192, 132, 252, 0.55)',
    bgDark: '#29153d',
    bgLight: '#f3e8ff',
  },
};

export const TRANSPORT_MODES: TransportMode[] = [
  'flight',
  'train',
  'subway',
  'car',
  'bus',
  'ferry',
  'bike',
  'walk',
];

export function normalizeTransportMode(
  raw?: string | null,
  distanceKm?: number,
  durationMinutes?: number
): TransportMode {
  if (raw) {
    const s = String(raw).trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (
      s.includes('flight') ||
      s.includes('fly') ||
      s.includes('plane') ||
      s.includes('air') ||
      s.includes('비행') ||
      s.includes('항공')
    ) {
      return 'flight';
    }
    if (
      s.includes('subway') ||
      s.includes('metro') ||
      s.includes('지하철') ||
      s.includes('전철') ||
      s.includes('도시철도')
    ) {
      return 'subway';
    }
    if (
      s.includes('train') ||
      s.includes('rail') ||
      s.includes('ktx') ||
      s.includes('srt') ||
      s.includes('shinkansen') ||
      s.includes('tram') ||
      s.includes('기차') ||
      s.includes('열차') ||
      s.includes('신칸센')
    ) {
      return 'train';
    }
    if (
      s.includes('bus') ||
      s.includes('coach') ||
      s.includes('shuttle') ||
      s.includes('버스') ||
      s.includes('리무진')
    ) {
      return 'bus';
    }
    if (
      s.includes('ferry') ||
      s.includes('boat') ||
      s.includes('ship') ||
      s.includes('cruise') ||
      s.includes('sail') ||
      s.includes('배') ||
      s.includes('페리') ||
      s.includes('여객선') ||
      s.includes('크루즈')
    ) {
      return 'ferry';
    }
    if (
      s.includes('bike') ||
      s.includes('cycl') ||
      s.includes('kickboard') ||
      s.includes('scooter') ||
      s.includes('자전거') ||
      s.includes('따릉이') ||
      s.includes('킥보드')
    ) {
      return 'bike';
    }
    if (
      s.includes('walk') ||
      s.includes('foot') ||
      s.includes('run') ||
      s.includes('hike') ||
      s.includes('도보') ||
      s.includes('걷') ||
      s.includes('산책') ||
      s.includes('러닝') ||
      s.includes('등산')
    ) {
      return 'walk';
    }
    if (
      s.includes('car') ||
      s.includes('driv') ||
      s.includes('vehicle') ||
      s.includes('taxi') ||
      s.includes('auto') ||
      s.includes('moto') ||
      s.includes('자동차') ||
      s.includes('승용차') ||
      s.includes('운전') ||
      s.includes('택시') ||
      s.includes('차량') ||
      s === '차'
    ) {
      return 'car';
    }
  }

  // Fallback inference based on speed and distance
  if (distanceKm !== undefined) {
    const speedKmh =
      durationMinutes && durationMinutes > 0
        ? distanceKm / (durationMinutes / 60)
        : undefined;

    if (distanceKm >= 450 || (speedKmh && speedKmh > 260)) return 'flight';
    if (distanceKm >= 120 || (speedKmh && speedKmh > 125)) return 'train';
    if (distanceKm >= 8) return 'car';
    if (distanceKm >= 2.2) return 'subway';
    return 'walk';
  }

  return 'car';
}

export function getTransportColor(mode: TransportMode, isLight: boolean): string {
  const meta = TRANSPORT_META[mode];
  return isLight ? meta.lightColor : meta.color;
}
