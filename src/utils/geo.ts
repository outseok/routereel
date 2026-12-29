import { GeoPoint, TransportMode } from '../types/timeline';

export interface KnownPlace {
  name: string;
  aliases: string[];
  country: string;
  lat: number;
  lng: number;
  radiusKm?: number;
}

export const KNOWN_PLACES: KnownPlace[] = [
  // Seoul districts & landmarks
  { name: '서울', aliases: ['seoul', '서울특별시', '서울역', '명동', '광화문'], country: '대한민국', lat: 37.5665, lng: 126.978, radiusKm: 18 },
  { name: '강남', aliases: ['gangnam', '강남역', '코엑스', '삼성동', '역삼'], country: '대한민국', lat: 37.4979, lng: 127.0276, radiusKm: 6 },
  { name: '홍대', aliases: ['hongdae', '홍대입구', '연남동', '마포', '합정'], country: '대한민국', lat: 37.5563, lng: 126.9237, radiusKm: 5 },
  { name: '성수', aliases: ['seongsu', '성수동', '서울숲', '뚝섬'], country: '대한민국', lat: 37.5446, lng: 127.056, radiusKm: 4 },
  { name: '잠실', aliases: ['jamsil', '롯데월드타워', '송파', '석촌호수'], country: '대한민국', lat: 37.5133, lng: 127.1001, radiusKm: 5 },
  { name: '여의도', aliases: ['yeouido', '더현대', '한강공원'], country: '대한민국', lat: 37.5219, lng: 126.9245, radiusKm: 4 },
  { name: '이태원', aliases: ['itaewon', '한남동', '용산'], country: '대한민국', lat: 37.5345, lng: 126.9946, radiusKm: 4 },
  { name: '북촌 · 종로', aliases: ['종로', '북촌', '익선동', '인사동', '경복궁'], country: '대한민국', lat: 37.5796, lng: 126.983, radiusKm: 4 },
  { name: '김포공항', aliases: ['gimpo', '김포국제공항', 'gmp'], country: '대한민국', lat: 37.5583, lng: 126.7906, radiusKm: 5 },
  { name: '인천공항', aliases: ['incheon airport', 'icn', '인천국제공항', '영종도'], country: '대한민국', lat: 37.4602, lng: 126.4407, radiusKm: 12 },

  // Major Korean cities & destinations
  { name: '인천', aliases: ['incheon', '송도', '인천광역시'], country: '대한민국', lat: 37.4563, lng: 126.7052, radiusKm: 18 },
  { name: '수원', aliases: ['suwon', '수원화성', '광교'], country: '대한민국', lat: 37.2636, lng: 127.0286, radiusKm: 15 },
  { name: '성남 · 판교', aliases: ['판교', '분당', '성남', 'pangyo'], country: '대한민국', lat: 37.3948, lng: 127.1112, radiusKm: 12 },
  { name: '춘천', aliases: ['chuncheon'], country: '대한민국', lat: 37.8813, lng: 127.7298, radiusKm: 20 },
  { name: '강릉', aliases: ['gangneung', '경포대', '안목해변'], country: '대한민국', lat: 37.7519, lng: 128.8761, radiusKm: 25 },
  { name: '속초', aliases: ['sokcho', '양양'], country: '대한민국', lat: 38.207, lng: 128.5918, radiusKm: 25 },
  { name: '대전', aliases: ['daejeon', '대전역', '성심당'], country: '대한민국', lat: 36.3504, lng: 127.3845, radiusKm: 22 },
  { name: '청주', aliases: ['cheongju'], country: '대한민국', lat: 36.6424, lng: 127.489, radiusKm: 20 },
  { name: '전주', aliases: ['jeonju', '전주한옥마을'], country: '대한민국', lat: 35.8242, lng: 127.148, radiusKm: 20 },
  { name: '광주', aliases: ['gwangju'], country: '대한민국', lat: 35.1595, lng: 126.8526, radiusKm: 22 },
  { name: '여수', aliases: ['yeosu', '여수엑스포'], country: '대한민국', lat: 34.7604, lng: 127.6622, radiusKm: 22 },
  { name: '목포', aliases: ['mokpo'], country: '대한민국', lat: 34.8118, lng: 126.3922, radiusKm: 20 },
  { name: '대구', aliases: ['daegu', '동대구'], country: '대한민국', lat: 35.8714, lng: 128.6014, radiusKm: 22 },
  { name: '경주', aliases: ['gyeongju', '황리단길', '불국사'], country: '대한민국', lat: 35.8562, lng: 129.2247, radiusKm: 22 },
  { name: '포항', aliases: ['pohang'], country: '대한민국', lat: 36.019, lng: 129.3435, radiusKm: 22 },
  { name: '울산', aliases: ['ulsan'], country: '대한민국', lat: 35.5384, lng: 129.3114, radiusKm: 22 },
  { name: '부산', aliases: ['busan', '해운대', '광안리', '부산역', '서면'], country: '대한민국', lat: 35.1796, lng: 129.0756, radiusKm: 25 },
  { name: '통영', aliases: ['tongyeong', '거제'], country: '대한민국', lat: 34.8544, lng: 128.4332, radiusKm: 22 },
  { name: '제주', aliases: ['jeju', '제주시', '제주공항', '애월', '서귀포', '제주도'], country: '대한민국', lat: 33.4996, lng: 126.5312, radiusKm: 45 },
  { name: '울릉도', aliases: ['ulleungdo', '울릉'], country: '대한민국', lat: 37.4845, lng: 130.9057, radiusKm: 20 },

  // East & Southeast Asia
  { name: '도쿄', aliases: ['tokyo', '나리타', '하네다', '시부야', '신주쿠'], country: '일본', lat: 35.6762, lng: 139.6503, radiusKm: 60 },
  { name: '오사카', aliases: ['osaka', '간사이', '도톤보리'], country: '일본', lat: 34.6937, lng: 135.5023, radiusKm: 40 },
  { name: '교토', aliases: ['kyoto'], country: '일본', lat: 35.0116, lng: 135.7681, radiusKm: 25 },
  { name: '후쿠오카', aliases: ['fukuoka', '하카타'], country: '일본', lat: 33.5902, lng: 130.4017, radiusKm: 35 },
  { name: '삿포로', aliases: ['sapporo', '홋카이도', '오타루'], country: '일본', lat: 43.0618, lng: 141.3545, radiusKm: 50 },
  { name: '오키나와', aliases: ['okinawa', '나하'], country: '일본', lat: 26.2124, lng: 127.6809, radiusKm: 50 },
  { name: '타이베이', aliases: ['taipei', '대만', '타이완'], country: '대만', lat: 25.033, lng: 121.5654, radiusKm: 45 },
  { name: '홍콩', aliases: ['hong kong', 'hongkong'], country: '홍콩', lat: 22.3193, lng: 114.1694, radiusKm: 35 },
  { name: '상하이', aliases: ['shanghai'], country: '중국', lat: 31.2304, lng: 121.4737, radiusKm: 55 },
  { name: '베이징', aliases: ['beijing'], country: '중국', lat: 39.9042, lng: 116.4074, radiusKm: 55 },
  { name: '방콕', aliases: ['bangkok', '태국'], country: '태국', lat: 13.7563, lng: 100.5018, radiusKm: 55 },
  { name: '치앙마이', aliases: ['chiang mai', 'chiangmai'], country: '태국', lat: 18.7883, lng: 98.9853, radiusKm: 40 },
  { name: '다낭', aliases: ['danang', 'da nang', '호이안'], country: '베트남', lat: 16.0544, lng: 108.2022, radiusKm: 40 },
  { name: '하노이', aliases: ['hanoi'], country: '베트남', lat: 21.0278, lng: 105.8342, radiusKm: 45 },
  { name: '호치민', aliases: ['ho chi minh', 'saigon'], country: '베트남', lat: 10.8231, lng: 106.6297, radiusKm: 45 },
  { name: '싱가포르', aliases: ['singapore'], country: '싱가포르', lat: 1.3521, lng: 103.8198, radiusKm: 35 },
  { name: '발리', aliases: ['bali', '덴파사르'], country: '인도네시아', lat: -8.4095, lng: 115.1889, radiusKm: 55 },
  { name: '세부', aliases: ['cebu'], country: '필리핀', lat: 10.3157, lng: 123.8854, radiusKm: 45 },
  { name: '마닐라', aliases: ['manila'], country: '필리핀', lat: 14.5995, lng: 120.9842, radiusKm: 45 },
  { name: '쿠알라룸푸르', aliases: ['kuala lumpur', 'kl'], country: '말레이시아', lat: 3.139, lng: 101.6869, radiusKm: 45 },

  // Europe, Americas & Oceania
  { name: '파리', aliases: ['paris', '프랑스'], country: '프랑스', lat: 48.8566, lng: 2.3522, radiusKm: 50 },
  { name: '런던', aliases: ['london', '영국'], country: '영국', lat: 51.5074, lng: -0.1278, radiusKm: 50 },
  { name: '로마', aliases: ['rome', 'roma', '이탈리아'], country: '이탈리아', lat: 41.9028, lng: 12.4964, radiusKm: 45 },
  { name: '밀라노', aliases: ['milan', 'milano'], country: '이탈리아', lat: 45.4642, lng: 9.19, radiusKm: 45 },
  { name: '바르셀로나', aliases: ['barcelona', '스페인'], country: '스페인', lat: 41.3874, lng: 2.1686, radiusKm: 45 },
  { name: '마드리드', aliases: ['madrid'], country: '스페인', lat: 40.4168, lng: -3.7038, radiusKm: 45 },
  { name: '취리히', aliases: ['zurich', '스위스'], country: '스위스', lat: 47.3769, lng: 8.5417, radiusKm: 45 },
  { name: '인터라켄', aliases: ['interlaken', '융프라우'], country: '스위스', lat: 46.6863, lng: 7.8632, radiusKm: 35 },
  { name: '프라하', aliases: ['prague', '체코'], country: '체코', lat: 50.0755, lng: 14.4378, radiusKm: 45 },
  { name: '비엔나', aliases: ['vienna', '빈', '오스트리아'], country: '오스트리아', lat: 48.2082, lng: 16.3738, radiusKm: 45 },
  { name: '암스테르담', aliases: ['amsterdam', '네덜란드'], country: '네덜란드', lat: 52.3676, lng: 4.9041, radiusKm: 40 },
  { name: '베를린', aliases: ['berlin', '독일'], country: '독일', lat: 52.52, lng: 13.405, radiusKm: 45 },
  { name: '뉴욕', aliases: ['new york', 'nyc', '맨해튼'], country: '미국', lat: 40.7128, lng: -74.006, radiusKm: 60 },
  { name: '로스앤젤레스', aliases: ['los angeles', 'la', '엘에이'], country: '미국', lat: 34.0522, lng: -118.2437, radiusKm: 60 },
  { name: '샌프란시스코', aliases: ['san francisco', 'sf'], country: '미국', lat: 37.7749, lng: -122.4194, radiusKm: 50 },
  { name: '하와이', aliases: ['hawaii', '호놀룰루', 'honolulu'], country: '미국', lat: 21.3069, lng: -157.8583, radiusKm: 60 },
  { name: '밴쿠버', aliases: ['vancouver', '캐나다'], country: '캐나다', lat: 49.2827, lng: -123.1207, radiusKm: 50 },
  { name: '시드니', aliases: ['sydney', '호주'], country: '호주', lat: -33.8688, lng: 151.2093, radiusKm: 55 },
  { name: '멜버른', aliases: ['melbourne'], country: '호주', lat: -37.8136, lng: 144.9631, radiusKm: 55 },
  { name: '두바이', aliases: ['dubai'], country: '아랍에미리트', lat: 25.2048, lng: 55.2708, radiusKm: 55 },
  { name: '이스탄불', aliases: ['istanbul', '튀르키예'], country: '튀르키예', lat: 41.0082, lng: 28.9784, radiusKm: 55 },
];

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lookupPlaceByName(query: string): KnownPlace | null {
  const norm = query.trim().toLowerCase();
  if (!norm) return null;
  for (const place of KNOWN_PLACES) {
    if (place.name.toLowerCase() === norm) return place;
    if (place.aliases.some((a) => a.toLowerCase() === norm)) return place;
  }
  for (const place of KNOWN_PLACES) {
    if (
      norm.includes(place.name.toLowerCase()) ||
      place.aliases.some((a) => norm.includes(a.toLowerCase()))
    ) {
      return place;
    }
  }
  return null;
}

export function inferPlaceFromCoords(lat: number, lng: number): {
  name: string;
  country?: string;
} {
  let best: KnownPlace | null = null;
  let bestDist = Infinity;

  for (const place of KNOWN_PLACES) {
    const dist = haversineKm({ lat, lng }, { lat: place.lat, lng: place.lng });
    const limit = place.radiusKm ?? 25;
    if (dist <= limit && dist < bestDist) {
      bestDist = dist;
      best = place;
    }
  }

  if (best) {
    return { name: best.name, country: best.country };
  }

  // Try broader fallback within 180km
  let nearCity: KnownPlace | null = null;
  let nearDist = Infinity;
  for (const place of KNOWN_PLACES) {
    const dist = haversineKm({ lat, lng }, { lat: place.lat, lng: place.lng });
    if (dist < 180 && dist < nearDist) {
      nearDist = dist;
      nearCity = place;
    }
  }
  if (nearCity) {
    return { name: `${nearCity.name} 인근`, country: nearCity.country };
  }

  return {
    name: `${lat.toFixed(2)}°, ${lng.toFixed(2)}°`,
  };
}

export function inferCountryFromCoords(lat: number, lng: number): string | undefined {
  let nearest: KnownPlace | null = null;
  let bestDist = Infinity;
  for (const place of KNOWN_PLACES) {
    const dist = haversineKm({ lat, lng }, { lat: place.lat, lng: place.lng });
    if (dist < 400 && dist < bestDist) {
      bestDist = dist;
      nearest = place;
    }
  }
  return nearest?.country;
}

const TILE_SIZE = 256;

export function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

export function latLngToWorld(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = clampLat(lat);
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldToScreen(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number,
  zoom: number,
  width: number,
  height: number
): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const p = latLngToWorld(lat, lng, zoom);
  const c = latLngToWorld(centerLat, centerLng, zoom);
  let dx = p.x - c.x;
  // Handle antimeridian wrap smoothly
  if (dx > scale / 2) dx -= scale;
  if (dx < -scale / 2) dx += scale;
  return {
    x: width / 2 + dx,
    y: height / 2 + (p.y - c.y),
  };
}

export interface CameraState {
  lat: number;
  lng: number;
  zoom: number;
}

export function computeFitCamera(
  points: GeoPoint[],
  width: number,
  height: number,
  paddingTop = 180,
  paddingBottom = 220,
  paddingX = 110,
  minZoom = 2.2,
  maxZoom = 14.5
): CameraState {
  if (points.length === 0) {
    return { lat: 36.5, lng: 127.8, zoom: 6.5 };
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: points[0].lng, zoom: Math.min(maxZoom, 11) };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const pt of points) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  const availW = Math.max(120, width - paddingX * 2);
  const availH = Math.max(120, height - paddingTop - paddingBottom);

  const pNW = latLngToWorld(maxLat, minLng, 0);
  const pSE = latLngToWorld(minLat, maxLng, 0);

  const spanX = Math.max(0.00015, Math.abs(pSE.x - pNW.x));
  const spanY = Math.max(0.00015, Math.abs(pSE.y - pNW.y));

  const zoomX = Math.log2(availW / spanX);
  const zoomY = Math.log2(availH / spanY);
  const rawZoom = Math.min(zoomX, zoomY) - 0.12;
  const zoom = Math.max(minZoom, Math.min(maxZoom, rawZoom));

  // Shift center slightly to account for asymmetric top/bottom HUD padding
  const verticalShiftPx = (paddingBottom - paddingTop) / 2;
  const cWorld = latLngToWorld(centerLat, centerLng, zoom);
  const shiftedY = cWorld.y + verticalShiftPx;
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const n = Math.PI - (2 * Math.PI * shiftedY) / scale;
  const adjustedLat = clampLat((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))));

  return {
    lat: adjustedLat,
    lng: centerLng,
    zoom,
  };
}

/**
 * Generates smooth route points between two coordinates.
 * Flights get graceful arched curves; ground routes use provided waypoints or subtle offset curves.
 */
export function buildRouteGeoPoints(
  from: GeoPoint,
  to: GeoPoint,
  transport: TransportMode,
  curveSign = 1,
  rawWaypoints?: GeoPoint[]
): GeoPoint[] {
  // Use real waypoints when available and not flying
  if (transport !== 'flight' && rawWaypoints && rawWaypoints.length >= 3) {
    const cleaned: GeoPoint[] = [from];
    const step = Math.max(1, Math.floor(rawWaypoints.length / 40));
    for (let i = 0; i < rawWaypoints.length; i += step) {
      const p = rawWaypoints[i];
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        cleaned.push(p);
      }
    }
    cleaned.push(to);
    return cleaned;
  }

  const steps = transport === 'flight' ? 48 : 28;
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const chord = Math.hypot(dLat, dLng);

  // Curvature strength: flights arc higher, ferry medium, ground subtle
  const archRatio =
    transport === 'flight'
      ? 0.22
      : transport === 'ferry'
        ? 0.16
        : 0.1;

  // Normal vector perpendicular to line (pointing generally north/upward for flights)
  let nx = -dLat;
  let ny = dLng;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;

  // Prefer upward arch for flights, alternating curveSign for ground legs so round-trips separate
  let sign = curveSign;
  if (transport === 'flight') {
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    sign = curveSign >= 0 ? 1 : 0.72;
  }

  const midLat = (from.lat + to.lat) / 2 + ny * chord * archRatio * sign;
  const midLng = (from.lng + to.lng) / 2 + nx * chord * archRatio * sign;

  const pts: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const lat = inv * inv * from.lat + 2 * inv * t * midLat + t * t * to.lat;
    const lng = inv * inv * from.lng + 2 * inv * t * midLng + t * t * to.lng;
    pts.push({ lat, lng });
  }
  return pts;
}

export function formatDistance(km: number): string {
  if (km >= 100) return `${Math.round(km).toLocaleString('ko-KR')} km`;
  if (km >= 10) return `${km.toFixed(1)} km`;
  if (km >= 1) return `${km.toFixed(1)} km`;
  return `${Math.round(km * 1000)} m`;
}

export function formatDateKR(iso: string, includeYear = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return includeYear ? `${y}.${m}.${day}` : `${m}.${day}`;
}

export function formatMonthKR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월`;
}
