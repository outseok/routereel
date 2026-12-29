import {
  GeoPoint,
  TimelineSummary,
  VideoSettings,
} from '../types/timeline';
import {
  CameraState,
  formatDateKR,
  formatDistance,
  formatMonthKR,
  worldToScreen,
} from '../utils/geo';
import { getTransportColor, TRANSPORT_META } from '../utils/transport';
import {
  evaluateCameraAtTime,
  PlannedSegment,
  StoryboardPlan,
} from './AnimationTimeline';
import {
  clamp01,
  drawTransportCircleBadge,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  roundRectPath,
} from './CanvasIcons';
import { isLightMapStyle, MapTileManager } from './MapTileManager';

const FONT_FAMILY =
  'Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

interface ScreenPt {
  x: number;
  y: number;
}

function projectPoints(
  geoPoints: GeoPoint[],
  cam: CameraState,
  width: number,
  height: number
): ScreenPt[] {
  return geoPoints.map((pt) =>
    worldToScreen(pt.lat, pt.lng, cam.lat, cam.lng, cam.zoom, width, height)
  );
}

function samplePolylineAtProgress(
  pts: ScreenPt[],
  progress: number
): {
  partial: ScreenPt[];
  head: ScreenPt;
  angleRad: number;
  mid: ScreenPt;
} {
  if (pts.length === 0) {
    return { partial: [], head: { x: 0, y: 0 }, angleRad: 0, mid: { x: 0, y: 0 } };
  }
  if (pts.length === 1) {
    return { partial: [pts[0]], head: pts[0], angleRad: 0, mid: pts[0] };
  }

  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(d);
    totalLen += d;
  }

  const getPointAtDist = (targetDist: number): { pt: ScreenPt; idx: number; angle: number } => {
    let acc = 0;
    for (let i = 0; i < segLens.length; i++) {
      const len = segLens[i];
      if (acc + len >= targetDist || i === segLens.length - 1) {
        const local = len > 0.0001 ? clamp01((targetDist - acc) / len) : 0;
        const a = pts[i];
        const b = pts[i + 1];
        return {
          pt: { x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local },
          idx: i,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
        };
      }
      acc += len;
    }
    const last = pts[pts.length - 1];
    return { pt: last, idx: pts.length - 2, angle: 0 };
  };

  const target = clamp01(progress) * totalLen;
  const sampled = getPointAtDist(target);
  const midSampled = getPointAtDist(totalLen * 0.5);

  const partial: ScreenPt[] = [];
  for (let i = 0; i <= sampled.idx; i++) {
    partial.push(pts[i]);
  }
  partial.push(sampled.pt);

  return {
    partial,
    head: sampled.pt,
    angleRad: sampled.angle,
    mid: midSampled.pt,
  };
}

function getGradientSegmentColor(index: number, total: number, isLight: boolean): string {
  const ratio = total <= 1 ? 0 : index / (total - 1);
  // Smooth cyan -> indigo -> rose palette
  const hue = 195 + ratio * 145;
  return isLight ? `hsl(${hue}, 80%, 42%)` : `hsl(${hue}, 92%, 64%)`;
}

function drawPolylineStroke(
  ctx: CanvasRenderingContext2D,
  pts: ScreenPt[],
  color: string,
  lineWidth: number,
  isDashed: boolean,
  alpha: number,
  glowWidth: number,
  isLight: boolean
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
  };

  // Outer glow
  ctx.globalAlpha = alpha * (isLight ? 0.22 : 0.32);
  ctx.strokeStyle = color;
  ctx.lineWidth = glowWidth;
  if (isDashed) ctx.setLineDash([]);
  trace();
  ctx.stroke();

  // Dark/light casing for crisp separation over map labels
  ctx.globalAlpha = alpha * (isLight ? 0.72 : 0.75);
  ctx.strokeStyle = isLight ? '#ffffff' : '#050914';
  ctx.lineWidth = lineWidth + Math.max(2, lineWidth * 0.45);
  if (isDashed) ctx.setLineDash([lineWidth * 2.5, lineWidth * 1.9]);
  trace();
  ctx.stroke();

  // Main vivid route stroke
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  if (isDashed) ctx.setLineDash([lineWidth * 2.5, lineWidth * 1.9]);
  trace();
  ctx.stroke();

  ctx.restore();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

function drawPlacePin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string,
  isLight: boolean,
  isHighlighted: boolean,
  arrivalPulse = 0
) {
  ctx.save();
  if (arrivalPulse > 0 && arrivalPulse < 1) {
    const r = (12 + arrivalPulse * 38) * s;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * s;
    ctx.globalAlpha = (1 - arrivalPulse) * 0.85;
    ctx.stroke();
  }

  const radius = (isHighlighted ? 9.5 : 6.5) * s;
  ctx.globalAlpha = 1;

  // Fast shadow disc (avoids expensive shadowBlur)
  ctx.beginPath();
  ctx.arc(x, y + 1.5 * s, radius + 2.5 * s, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.44)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? '#ffffff' : '#0f172a';
  ctx.fill();

  ctx.lineWidth = (isHighlighted ? 3.5 : 2.5) * s;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, radius * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawPlaceLabelPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  s: number,
  isLight: boolean,
  isPrimary: boolean,
  occupiedBoxes: Array<{ x: number; y: number; w: number; h: number }>
) {
  const fontSize = Math.round((isPrimary ? 21 : 16) * s);
  ctx.font = `${isPrimary ? 700 : 600} ${fontSize}px ${FONT_FAMILY}`;
  const textW = ctx.measureText(label).width;
  const padX = (isPrimary ? 13 : 9) * s;
  const h = (isPrimary ? 34 : 26) * s;
  const w = textW + padX * 2;

  const boxX = x - w / 2;
  const boxY = y - h - (isPrimary ? 18 : 13) * s;

  // Collision check against previously placed labels with generous padding
  if (!isPrimary) {
    for (const b of occupiedBoxes) {
      if (
        boxX < b.x + b.w + 14 * s &&
        boxX + w + 14 * s > b.x &&
        boxY < b.y + b.h + 10 * s &&
        boxY + h + 10 * s > b.y
      ) {
        return;
      }
    }
  }
  occupiedBoxes.push({ x: boxX, y: boxY, w, h });

  // Fast offset shadow pill
  roundRectPath(ctx, boxX - 1 * s, boxY + 2 * s, w + 2 * s, h + 1 * s, (h + 1 * s) / 2);
  ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  roundRectPath(ctx, boxX, boxY, w, h, h / 2);
  ctx.fillStyle = isLight
    ? isPrimary
      ? 'rgba(15, 23, 42, 0.92)'
      : 'rgba(255, 255, 255, 0.9)'
    : isPrimary
      ? 'rgba(248, 250, 252, 0.95)'
      : 'rgba(15, 23, 42, 0.86)';
  ctx.fill();

  roundRectPath(ctx, boxX, boxY, w, h, h / 2);
  ctx.lineWidth = 1.2 * s;
  ctx.strokeStyle = isLight
    ? isPrimary
      ? 'rgba(255,255,255,0.2)'
      : 'rgba(15,23,42,0.14)'
    : isPrimary
      ? 'rgba(255,255,255,0.4)'
      : 'rgba(148,163,184,0.28)';
  ctx.stroke();

  ctx.font = `${isPrimary ? 700 : 600} ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = isLight
    ? isPrimary
      ? '#ffffff'
      : '#0f172a'
    : isPrimary
      ? '#0f172a'
      : '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + w / 2, boxY + h / 2 + 0.5 * s);
}

/**
 * Renders the Intro Title Screen over the map.
 */
function drawIntroOverlay(
  ctx: CanvasRenderingContext2D,
  plan: StoryboardPlan,
  timeSec: number,
  summary: TimelineSummary,
  isLight: boolean,
  s: number
) {
  const { width, height } = plan;
  const p = clamp01(timeSec / Math.max(0.01, plan.introEnd));
  const fadeIn = easeOutCubic(clamp01(p / 0.25));
  const fadeOut = 1 - easeInOutCubic(clamp01((p - 0.78) / 0.22));
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft centered backdrop
  const bg = ctx.createRadialGradient(
    width / 2,
    height / 2,
    width * 0.05,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.65
  );
  if (isLight) {
    bg.addColorStop(0, 'rgba(248, 250, 252, 0.86)');
    bg.addColorStop(1, 'rgba(241, 245, 249, 0.52)');
  } else {
    bg.addColorStop(0, 'rgba(6, 10, 22, 0.82)');
    bg.addColorStop(1, 'rgba(6, 10, 22, 0.45)');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const slideY = (1 - fadeIn) * 32 * s;
  const cy = height * 0.48 + slideY;

  // Year badge pill
  const yearBadgeText = `${summary.yearLabel} TIMELINE`;
  ctx.font = `800 ${Math.round(24 * s)}px ${FONT_FAMILY}`;
  const badgeW = ctx.measureText(yearBadgeText).width + 44 * s;
  const badgeH = 48 * s;
  roundRectPath(ctx, width / 2 - badgeW / 2, cy - 126 * s, badgeW, badgeH, badgeH / 2);
  const pillGrad = ctx.createLinearGradient(width / 2 - badgeW / 2, 0, width / 2 + badgeW / 2, 0);
  pillGrad.addColorStop(0, '#38bdf8');
  pillGrad.addColorStop(1, '#818cf8');
  ctx.fillStyle = pillGrad;
  ctx.fill();

  ctx.fillStyle = '#06111f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(yearBadgeText, width / 2, cy - 126 * s + badgeH / 2 + 1 * s);

  // Main Title
  const titleSize = Math.round((plan.isPortrait ? 66 : 74) * s);
  ctx.font = `800 ${titleSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
  const titleText = truncateText(ctx, summary.title, width * 0.86);
  ctx.fillText(titleText, width / 2, cy - 22 * s);

  // Subtitle
  const subSize = Math.round(28 * s);
  ctx.font = `500 ${subSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = isLight ? '#334155' : '#cbd5e1';
  const subText = truncateText(ctx, summary.subtitle, width * 0.82);
  ctx.fillText(subText, width / 2, cy + 46 * s);

  // Quick preview of transport circles used this year
  const modes = summary.transportStats.slice(0, 6);
  if (modes.length > 0) {
    const r = 22 * s;
    const gap = 58 * s;
    const startX = width / 2 - ((modes.length - 1) * gap) / 2;
    const rowY = cy + 126 * s;
    modes.forEach((m, i) => {
      const pop = easeOutBack(clamp01((p - 0.14 - i * 0.04) / 0.25));
      drawTransportCircleBadge(ctx, startX + i * gap, rowY, r, m.mode, {
        isLight,
        scale: pop,
        variant: 'midpoint',
        opacity: alpha,
      });
    });
  }

  // Date & quick count footnote
  ctx.font = `600 ${Math.round(21 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
  ctx.fillText(
    `${summary.dateRangeLabel}  ·  ${summary.totalSegments}회 이동`,
    width / 2,
    cy + 190 * s
  );

  ctx.restore();
}

/**
 * Renders Top & Bottom HUD during Journey & Overview phases.
 */
function drawJourneyHud(
  ctx: CanvasRenderingContext2D,
  plan: StoryboardPlan,
  timeSec: number,
  activeSeg: PlannedSegment | null,
  activeDrawProgress: number,
  currentDistanceKm: number,
  completedCount: number,
  summary: TimelineSummary,
  isLight: boolean,
  s: number
) {
  const { width, height, isPortrait } = plan;
  const marginX = (isPortrait ? 44 : 56) * s;
  const topY = (isPortrait ? 64 : 40) * s;

  // Fade HUD out smoothly as summary begins
  let hudAlpha = 1;
  if (timeSec < plan.introEnd) {
    hudAlpha = clamp01((timeSec - (plan.introEnd - 0.4)) / 0.4);
  } else if (timeSec >= plan.summaryStart) {
    hudAlpha = 1 - clamp01((timeSec - plan.summaryStart) / 0.45);
  }
  if (hudAlpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = hudAlpha;

  const glassBg = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(11, 17, 32, 0.84)';
  const glassBorder = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.22)';
  const textPrimary = isLight ? '#0f172a' : '#f8fafc';
  const textMuted = isLight ? '#475569' : '#94a3b8';

  // --- TOP LEFT: Year & Current Date Pill ---
  const currentIso =
    activeSeg?.segment.startDate ??
    plan.plannedSegments[plan.plannedSegments.length - 1]?.segment.startDate ??
    '';
  const dateLabel = currentIso ? formatDateKR(currentIso, false) : '';
  const monthLabel = currentIso ? formatMonthKR(currentIso) : '';

  const topPillH = 74 * s;
  const topLeftW = (isPortrait ? 310 : 340) * s;

  roundRectPath(ctx, marginX - 2 * s, topY + 3 * s, topLeftW + 4 * s, topPillH + 2 * s, 21 * s);
  ctx.fillStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(0,0,0,0.34)';
  ctx.fill();

  roundRectPath(ctx, marginX, topY, topLeftW, topPillH, 20 * s);
  ctx.fillStyle = glassBg;
  ctx.fill();

  roundRectPath(ctx, marginX, topY, topLeftW, topPillH, 20 * s);
  ctx.strokeStyle = glassBorder;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  // Year tag inside top-left pill
  const yTagW = 104 * s;
  const yTagH = 44 * s;
  roundRectPath(ctx, marginX + 15 * s, topY + 15 * s, yTagW, yTagH, 12 * s);
  ctx.fillStyle = isLight ? '#0f172a' : '#38bdf8';
  ctx.fill();
  ctx.font = `800 ${Math.round(22 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = isLight ? '#ffffff' : '#06111f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(summary.yearLabel, marginX + 15 * s + yTagW / 2, topY + 15 * s + yTagH / 2 + 1 * s);

  ctx.textAlign = 'left';
  ctx.font = `800 ${Math.round(28 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = textPrimary;
  ctx.fillText(dateLabel || monthLabel, marginX + 134 * s, topY + topPillH * 0.42);

  ctx.font = `600 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = textMuted;
  ctx.fillText(
    activeSeg ? `${monthLabel} 이동 중` : '전체 경로 완료',
    marginX + 134 * s,
    topY + topPillH * 0.74
  );

  // --- TOP RIGHT: Live Distance Odometer ---
  const topRightW = (isPortrait ? 310 : 340) * s;
  const topRightX = width - marginX - topRightW;

  roundRectPath(ctx, topRightX - 2 * s, topY + 3 * s, topRightW + 4 * s, topPillH + 2 * s, 21 * s);
  ctx.fillStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(0,0,0,0.34)';
  ctx.fill();

  roundRectPath(ctx, topRightX, topY, topRightW, topPillH, 20 * s);
  ctx.fillStyle = glassBg;
  ctx.fill();

  roundRectPath(ctx, topRightX, topY, topRightW, topPillH, 20 * s);
  ctx.strokeStyle = glassBorder;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.round(28 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = textPrimary;
  ctx.fillText(
    `${Math.round(currentDistanceKm).toLocaleString('ko-KR')} km`,
    topRightX + topRightW - 22 * s,
    topY + topPillH * 0.41
  );

  ctx.font = `600 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = textMuted;
  ctx.fillText(
    `누적 이동 · ${completedCount} / ${plan.plannedSegments.length} 구간`,
    topRightX + topRightW - 22 * s,
    topY + topPillH * 0.74
  );

  // --- BOTTOM HUD: Active Leg Card + Timeline Scrubber ---
  const bottomMargin = (isPortrait ? 72 : 42) * s;
  const cardW = isPortrait ? width - marginX * 2 : Math.min(820 * s, width - marginX * 2);
  const cardH = (isPortrait ? 154 : 126) * s;
  const cardX = (width - cardW) / 2;
  const cardY = height - bottomMargin - cardH;

  roundRectPath(ctx, cardX - 2 * s, cardY + 4 * s, cardW + 4 * s, cardH + 2 * s, 27 * s);
  ctx.fillStyle = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(0,0,0,0.38)';
  ctx.fill();

  roundRectPath(ctx, cardX, cardY, cardW, cardH, 26 * s);
  ctx.fillStyle = glassBg;
  ctx.fill();

  roundRectPath(ctx, cardX, cardY, cardW, cardH, 26 * s);
  ctx.strokeStyle = glassBorder;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  if (activeSeg) {
    const seg = activeSeg.segment;
    const accent = getTransportColor(seg.transport, isLight);
    const meta = TRANSPORT_META[seg.transport];

    // Circular transport badge inside bottom card
    const badgeR = (isPortrait ? 31 : 27) * s;
    const badgeCx = cardX + 26 * s + badgeR;
    const badgeCy = cardY + (isPortrait ? 56 : 48) * s;
    drawTransportCircleBadge(ctx, badgeCx, badgeCy, badgeR, seg.transport, {
      isLight,
      variant: 'midpoint',
      opacity: hudAlpha,
    });

    const textStartX = badgeCx + badgeR + 22 * s;
    const textMaxW = cardW - (textStartX - cardX) - 26 * s;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Route title: From → To
    ctx.font = `800 ${Math.round((isPortrait ? 30 : 27) * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    const routeLine = truncateText(ctx, `${seg.from.name}  →  ${seg.to.name}`, textMaxW);
    ctx.fillText(routeLine, textStartX, badgeCy - 14 * s);

    // Transport pill + distance + note
    ctx.font = `700 ${Math.round((isPortrait ? 20 : 18) * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = accent;
    const modePrefix = `${meta.label} · ${formatDistance(seg.distanceKm)}`;
    ctx.fillText(modePrefix, textStartX, badgeCy + 19 * s);

    if (seg.note) {
      const prefixW = ctx.measureText(modePrefix + '  |  ').width;
      const availNoteW = textMaxW - prefixW;
      if (availNoteW > 90 * s) {
        ctx.font = `500 ${Math.round((isPortrait ? 19 : 17) * s)}px ${FONT_FAMILY}`;
        ctx.fillStyle = textMuted;
        ctx.fillText(
          truncateText(ctx, `·  ${seg.note}`, availNoteW),
          textStartX + ctx.measureText(modePrefix).width + 12 * s,
          badgeCy + 19 * s
        );
      }
    }
  } else {
    // Overview phase message
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(28 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText(
      `${summary.yearLabel} 전체 이동 경로 완성`,
      cardX + cardW / 2,
      cardY + (isPortrait ? 52 : 44) * s
    );
  }

  // Year Month Timeline Bar at the bottom of the card
  const barX = cardX + 28 * s;
  const barW = cardW - 56 * s;
  const barY = cardY + cardH - (isPortrait ? 36 : 28) * s;
  const barH = 7 * s;

  const overallJourneyProgress =
    plan.plannedSegments.length === 0
      ? 1
      : activeSeg
        ? (activeSeg.index + activeDrawProgress) / plan.plannedSegments.length
        : 1;

  // Track background
  roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
  ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(148, 163, 184, 0.22)';
  ctx.fill();

  // Active gradient fill
  const fillW = Math.max(barH, barW * clamp01(overallJourneyProgress));
  roundRectPath(ctx, barX, barY, fillW, barH, barH / 2);
  const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(0.5, '#818cf8');
  grad.addColorStop(1, '#fb7185');
  ctx.fillStyle = grad;
  ctx.fill();

  // Month ticks (1, 3, 6, 9, 12)
  ctx.font = `600 ${Math.round(13 * s)}px ${FONT_FAMILY}`;
  ctx.fillStyle = textMuted;
  ctx.textBaseline = 'top';
  const tickMonths = [1, 3, 6, 9, 12];
  tickMonths.forEach((m) => {
    const tx = barX + ((m - 1) / 11) * barW;
    ctx.textAlign = m === 1 ? 'left' : m === 12 ? 'right' : 'center';
    ctx.fillText(`${m}월`, tx, barY + 11 * s);
  });

  ctx.restore();
}

/**
 * Renders the Ending Summary Finale screen showing ALL timeline information at once!
 */
function drawEndingSummaryOverlay(
  ctx: CanvasRenderingContext2D,
  plan: StoryboardPlan,
  timeSec: number,
  summary: TimelineSummary,
  isLight: boolean,
  s: number
) {
  if (timeSec < plan.summaryStart) return;
  const localT = timeSec - plan.summaryStart;
  const fade = easeOutCubic(clamp01(localT / 0.75));
  const { width, height, isPortrait } = plan;

  ctx.save();
  ctx.globalAlpha = fade;

  // Rich glass overlay dimming the completed route map behind it
  ctx.fillStyle = isLight ? 'rgba(241, 245, 249, 0.86)' : 'rgba(6, 10, 22, 0.84)';
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative glow orbs
  const orb1 = ctx.createRadialGradient(width * 0.18, height * 0.16, 10, width * 0.18, height * 0.16, width * 0.55);
  orb1.addColorStop(0, isLight ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.16)');
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(width * 0.85, height * 0.82, 10, width * 0.85, height * 0.82, width * 0.55);
  orb2.addColorStop(0, isLight ? 'rgba(129, 140, 248, 0.18)' : 'rgba(192, 132, 252, 0.14)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  const cardBg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.82)';
  const cardBorder = isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(148, 163, 184, 0.2)';
  const textPrimary = isLight ? '#0f172a' : '#f8fafc';
  const textSecondary = isLight ? '#475569' : '#94a3b8';

  const countFactor = easeOutCubic(clamp01((localT - 0.15) / 1.15));

  const drawCardShell = (x: number, y: number, w: number, h: number, delay: number) => {
    const enter = easeOutCubic(clamp01((localT - delay) / 0.55));
    const offsetY = (1 - enter) * 26 * s;
    ctx.save();
    ctx.globalAlpha = fade * enter;
    roundRectPath(ctx, x - 2 * s, y + offsetY + 4 * s, w + 4 * s, h + 2 * s, 25 * s);
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(0,0,0,0.32)';
    ctx.fill();
    roundRectPath(ctx, x, y + offsetY, w, h, 24 * s);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.strokeStyle = cardBorder;
    ctx.lineWidth = 1.5 * s;
    ctx.stroke();
    ctx.restore();
    return { enter, y: y + offsetY };
  };

  // Fun distance comparison
  const distComparison =
    summary.totalDistanceKm >= 1000
      ? `지구 ${(summary.totalDistanceKm / 40075).toFixed(2)}바퀴`
      : summary.totalDistanceKm >= 50
        ? `서울–부산 ${(summary.totalDistanceKm / 325).toFixed(1)}회`
        : `${Math.round(summary.totalDistanceKm * 1300).toLocaleString('ko-KR')}보 상당`;

  const kpiData = [
    {
      label: '총 이동 거리',
      value: `${Math.round(summary.totalDistanceKm * countFactor).toLocaleString('ko-KR')} km`,
      sub: distComparison,
      accent: '#38bdf8',
    },
    {
      label: '총 이동 횟수',
      value: `${Math.round(summary.totalSegments * countFactor)}회`,
      sub: `${summary.activeMonthsCount}개월 · ${summary.activeDaysCount}일 기록`,
      accent: '#10b981',
    },
    {
      label: '방문 장소',
      value: `${Math.round(summary.uniquePlacesCount * countFactor)}곳`,
      sub:
        summary.uniqueCountriesCount > 1
          ? `${summary.uniqueCountriesCount}개국 방문`
          : summary.uniqueCountries[0] || '국내 여정',
      accent: '#f59e0b',
    },
    {
      label: '최장 이동 구간',
      value: summary.longestSegment
        ? formatDistance(summary.longestSegment.distanceKm * countFactor)
        : '-',
      sub: summary.longestSegment
        ? `${summary.longestSegment.from.name} → ${summary.longestSegment.to.name}`
        : '데이터 없음',
      accent: '#fb7185',
    },
  ];

  if (isPortrait) {
    // ================= 9:16 PORTRAIT LAYOUT =================
    const padX = 56 * s;
    const innerW = width - padX * 2;
    let cursorY = 104 * s;

    // 1. Header
    const headEnter = easeOutCubic(clamp01(localT / 0.55));
    ctx.save();
    ctx.globalAlpha = fade * headEnter;
    const hSlide = (1 - headEnter) * 20 * s;

    // Year pill
    const badgeLabel = `${summary.yearLabel} TIMELINE SUMMARY`;
    ctx.font = `800 ${Math.round(21 * s)}px ${FONT_FAMILY}`;
    const bW = ctx.measureText(badgeLabel).width + 36 * s;
    const bH = 42 * s;
    roundRectPath(ctx, width / 2 - bW / 2, cursorY + hSlide, bW, bH, bH / 2);
    const pillGrad = ctx.createLinearGradient(width / 2 - bW / 2, 0, width / 2 + bW / 2, 0);
    pillGrad.addColorStop(0, '#38bdf8');
    pillGrad.addColorStop(1, '#818cf8');
    ctx.fillStyle = pillGrad;
    ctx.fill();

    ctx.fillStyle = '#06111f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, width / 2, cursorY + hSlide + bH / 2 + 1 * s);

    ctx.font = `800 ${Math.round(52 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText(truncateText(ctx, summary.title, innerW), width / 2, cursorY + hSlide + 86 * s);

    ctx.font = `600 ${Math.round(22 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textSecondary;
    ctx.fillText(summary.dateRangeLabel, width / 2, cursorY + hSlide + 134 * s);
    ctx.restore();

    cursorY += 176 * s;

    // 2. 2x2 KPI Grid
    const gap = 20 * s;
    const kpiW = (innerW - gap) / 2;
    const kpiH = 166 * s;

    kpiData.forEach((k, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = padX + col * (kpiW + gap);
      const y = cursorY + row * (kpiH + gap);
      const { enter, y: animY } = drawCardShell(x, y, kpiW, kpiH, 0.12 + i * 0.08);
      ctx.save();
      ctx.globalAlpha = fade * enter;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      // Accent top bar
      roundRectPath(ctx, x + 26 * s, animY + 24 * s, 38 * s, 6 * s, 3 * s);
      ctx.fillStyle = k.accent;
      ctx.fill();

      ctx.font = `700 ${Math.round(20 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(k.label, x + 26 * s, animY + 42 * s);

      ctx.font = `800 ${Math.round(40 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(truncateText(ctx, k.value, kpiW - 52 * s), x + 26 * s, animY + 74 * s);

      ctx.font = `600 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = k.accent;
      ctx.fillText(truncateText(ctx, k.sub, kpiW - 52 * s), x + 26 * s, animY + 126 * s);
      ctx.restore();
    });

    cursorY += kpiH * 2 + gap * 2 + 6 * s;

    // 3. Transport Mode Breakdown Card
    const statsToShow = summary.transportStats.slice(0, 6);
    const modeRows = Math.ceil(statsToShow.length / 2);
    const transH = (130 + modeRows * 84) * s;
    const transShell = drawCardShell(padX, cursorY, innerW, transH, 0.38);

    ctx.save();
    ctx.globalAlpha = fade * transShell.enter;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.round(25 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText('이동수단별 요약', padX + 28 * s, transShell.y + 26 * s);

    // Stacked distribution bar
    const barX = padX + 28 * s;
    const barY = transShell.y + 72 * s;
    const barW = innerW - 56 * s;
    const barH = 18 * s;

    ctx.save();
    roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
    ctx.clip();
    let accX = barX;
    summary.transportStats.forEach((st) => {
      const segW = Math.max(6 * s, (st.percentage / 100) * barW * countFactor);
      ctx.fillStyle = getTransportColor(st.mode, isLight);
      ctx.fillRect(accX, barY, segW, barH);
      accX += segW + 2 * s;
    });
    ctx.restore();

    // 2-column grid of circular transport badges + stats
    const colW = (barW - 20 * s) / 2;
    statsToShow.forEach((st, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const rx = barX + col * (colW + 20 * s);
      const ry = transShell.y + 118 * s + row * 84 * s;

      drawTransportCircleBadge(ctx, rx + 26 * s, ry + 28 * s, 24 * s, st.mode, {
        isLight,
        variant: 'summary',
        opacity: fade * transShell.enter,
      });

      const tx = rx + 64 * s;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.round(21 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(
        `${TRANSPORT_META[st.mode].shortLabel}  ${st.count}회`,
        tx,
        ry + 5 * s
      );

      ctx.font = `600 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(
        `${formatDistance(st.distanceKm)} (${Math.round(st.percentage)}%)`,
        tx,
        ry + 33 * s
      );
    });
    ctx.restore();

    cursorY += transH + gap;

    // 4. Monthly Chart + Visited Places + Highlights Card
    const remainH = Math.min(height - cursorY - 96 * s, 540 * s);
    const botShell = drawCardShell(padX, cursorY, innerW, remainH, 0.55);

    ctx.save();
    ctx.globalAlpha = fade * botShell.enter;
    const innerX = padX + 28 * s;
    const innerContentW = innerW - 56 * s;

    // Monthly Activity Bars (1~12월)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.round(24 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText('월별 이동 추이 & 방문 기록', innerX, botShell.y + 26 * s);

    const chartTop = botShell.y + 74 * s;
    const chartH = 122 * s;
    const maxMonth = Math.max(1, ...summary.monthlyDistances);
    const slotW = innerContentW / 12;

    summary.monthlyDistances.forEach((dist, mIdx) => {
      const ratio = dist / maxMonth;
      const bw = slotW * 0.54;
      const bh = Math.max(6 * s, ratio * (chartH - 22 * s) * countFactor);
      const bx = innerX + mIdx * slotW + (slotW - bw) / 2;
      const by = chartTop + (chartH - 22 * s) - bh;

      roundRectPath(ctx, bx, by, bw, bh, 5 * s);
      ctx.fillStyle =
        dist > 0
          ? isLight
            ? '#0284c7'
            : '#38bdf8'
          : isLight
            ? 'rgba(15,23,42,0.08)'
            : 'rgba(148,163,184,0.16)';
      ctx.fill();

      ctx.font = `600 ${Math.round(14 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.textAlign = 'center';
      ctx.fillText(`${mIdx + 1}`, bx + bw / 2, chartTop + chartH - 16 * s);
    });

    // Visited Places Chips
    let chipY = chartTop + chartH + 22 * s;
    let chipX = innerX;
    const chipH = 38 * s;
    const maxChipRows = 2;
    let chipRow = 0;

    ctx.font = `700 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
    for (let i = 0; i < summary.uniquePlaces.length; i++) {
      const place = summary.uniquePlaces[i];
      const remaining = summary.uniquePlaces.length - i;
      const label = chipRow === maxChipRows - 1 && chipX > innerX + innerContentW * 0.72 && remaining > 1
        ? `+${remaining}곳`
        : place;
      const cw = ctx.measureText(label).width + 26 * s;
      if (chipX + cw > innerX + innerContentW) {
        chipRow++;
        if (chipRow >= maxChipRows) break;
        chipX = innerX;
        chipY += chipH + 10 * s;
      }

      roundRectPath(ctx, chipX, chipY, cw, chipH, chipH / 2);
      ctx.fillStyle = isLight ? 'rgba(15,23,42,0.07)' : 'rgba(148,163,184,0.14)';
      ctx.fill();
      ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1 * s;
      ctx.stroke();

      ctx.fillStyle = textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, chipX + cw / 2, chipY + chipH / 2 + 0.5 * s);
      chipX += cw + 10 * s;
      if (label.startsWith('+')) break;
    }

    // Highlight journeys list
    const hlStartY = chipY + chipH + 24 * s;
    const availHlH = botShell.y + remainH - hlStartY - 16 * s;
    const maxHl = Math.min(summary.highlights.length, Math.max(1, Math.floor(availHlH / (54 * s))));

    for (let i = 0; i < maxHl; i++) {
      const hl = summary.highlights[i];
      const hy = hlStartY + i * 54 * s;

      drawTransportCircleBadge(ctx, innerX + 18 * s, hy + 20 * s, 17 * s, hl.transport, {
        isLight,
        variant: 'summary',
        opacity: fade * botShell.enter,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(19 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(
        truncateText(ctx, `${hl.dateLabel}  ${hl.label}`, innerContentW * 0.56),
        innerX + 46 * s,
        hy + 20 * s
      );

      ctx.textAlign = 'right';
      ctx.font = `600 ${Math.round(17 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(
        truncateText(ctx, hl.detail, innerContentW * 0.4),
        innerX + innerContentW,
        hy + 20 * s
      );
    }

    ctx.restore();

    // Footer
    ctx.save();
    ctx.globalAlpha = fade * 0.7;
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textSecondary;
    ctx.fillText(`RouteReel · ${summary.yearLabel} Timeline Recap`, width / 2, height - 46 * s);
    ctx.restore();
  } else {
    // ================= 16:9 LANDSCAPE LAYOUT =================
    const padX = 72 * s;
    const padY = 54 * s;
    const innerW = width - padX * 2;
    const gap = 24 * s;

    // Header Row
    const headEnter = easeOutCubic(clamp01(localT / 0.5));
    ctx.save();
    ctx.globalAlpha = fade * headEnter;
    const hSlide = (1 - headEnter) * 18 * s;

    const badgeLabel = `${summary.yearLabel} TIMELINE SUMMARY`;
    ctx.font = `800 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
    const bW = ctx.measureText(badgeLabel).width + 32 * s;
    const bH = 38 * s;
    roundRectPath(ctx, padX, padY + hSlide, bW, bH, bH / 2);
    const pillGrad = ctx.createLinearGradient(padX, 0, padX + bW, 0);
    pillGrad.addColorStop(0, '#38bdf8');
    pillGrad.addColorStop(1, '#818cf8');
    ctx.fillStyle = pillGrad;
    ctx.fill();

    ctx.fillStyle = '#06111f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, padX + bW / 2, padY + hSlide + bH / 2 + 1 * s);

    ctx.textAlign = 'left';
    ctx.font = `800 ${Math.round(48 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText(truncateText(ctx, summary.title, innerW * 0.65), padX, padY + hSlide + 78 * s);

    ctx.textAlign = 'right';
    ctx.font = `700 ${Math.round(23 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textSecondary;
    ctx.fillText(summary.dateRangeLabel, width - padX, padY + hSlide + 62 * s);
    ctx.font = `500 ${Math.round(19 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(truncateText(ctx, summary.subtitle, innerW * 0.36), width - padX, padY + hSlide + 94 * s);
    ctx.restore();

    // Row 1: 4 KPI Cards across the full width
    const kpiY = padY + 132 * s;
    const kpiW = (innerW - gap * 3) / 4;
    const kpiH = 152 * s;

    kpiData.forEach((k, i) => {
      const x = padX + i * (kpiW + gap);
      const { enter, y: animY } = drawCardShell(x, kpiY, kpiW, kpiH, 0.1 + i * 0.07);
      ctx.save();
      ctx.globalAlpha = fade * enter;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      roundRectPath(ctx, x + 24 * s, animY + 22 * s, 36 * s, 5 * s, 2.5 * s);
      ctx.fillStyle = k.accent;
      ctx.fill();

      ctx.font = `700 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(k.label, x + 24 * s, animY + 38 * s);

      ctx.font = `800 ${Math.round(36 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(truncateText(ctx, k.value, kpiW - 48 * s), x + 24 * s, animY + 68 * s);

      ctx.font = `600 ${Math.round(17 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = k.accent;
      ctx.fillText(truncateText(ctx, k.sub, kpiW - 48 * s), x + 24 * s, animY + 114 * s);
      ctx.restore();
    });

    // Row 2: Two main panels (Left: Transport Modes + Monthly Bar, Right: Places + Highlights)
    const row2Y = kpiY + kpiH + gap;
    const row2H = height - row2Y - 64 * s;
    const leftW = innerW * 0.51;
    const rightW = innerW - leftW - gap;

    // LEFT PANEL: Transport Modes + Monthly Activity
    const leftShell = drawCardShell(padX, row2Y, leftW, row2H, 0.34);
    ctx.save();
    ctx.globalAlpha = fade * leftShell.enter;
    const lx = padX + 28 * s;
    const lw = leftW - 56 * s;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.round(24 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText('이동수단별 요약', lx, leftShell.y + 26 * s);

    // Stacked bar
    const barY = leftShell.y + 68 * s;
    const barH = 16 * s;
    ctx.save();
    roundRectPath(ctx, lx, barY, lw, barH, barH / 2);
    ctx.clip();
    let accX = lx;
    summary.transportStats.forEach((st) => {
      const segW = Math.max(6 * s, (st.percentage / 100) * lw * countFactor);
      ctx.fillStyle = getTransportColor(st.mode, isLight);
      ctx.fillRect(accX, barY, segW, barH);
      accX += segW + 2 * s;
    });
    ctx.restore();

    const statsToShow = summary.transportStats.slice(0, 6);
    const colW = (lw - 18 * s) / 2;
    statsToShow.forEach((st, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const rx = lx + col * (colW + 18 * s);
      const ry = leftShell.y + 106 * s + row * 74 * s;

      drawTransportCircleBadge(ctx, rx + 22 * s, ry + 24 * s, 21 * s, st.mode, {
        isLight,
        variant: 'summary',
        opacity: fade * leftShell.enter,
      });

      const tx = rx + 54 * s;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.round(19 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(`${TRANSPORT_META[st.mode].shortLabel}  ${st.count}회`, tx, ry + 3 * s);

      ctx.font = `600 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(`${formatDistance(st.distanceKm)} (${Math.round(st.percentage)}%)`, tx, ry + 28 * s);
    });

    // Monthly sparkline bar chart at bottom of left panel
    const mChartTop = leftShell.y + row2H - 132 * s;
    ctx.font = `700 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textSecondary;
    ctx.textAlign = 'left';
    ctx.fillText('월별 이동량 (1월–12월)', lx, mChartTop);

    const barsTop = mChartTop + 30 * s;
    const barsH = 66 * s;
    const maxM = Math.max(1, ...summary.monthlyDistances);
    const slotW = lw / 12;
    summary.monthlyDistances.forEach((dist, mIdx) => {
      const bw = slotW * 0.56;
      const bh = Math.max(5 * s, (dist / maxM) * barsH * countFactor);
      const bx = lx + mIdx * slotW + (slotW - bw) / 2;
      const by = barsTop + barsH - bh;
      roundRectPath(ctx, bx, by, bw, bh, 4 * s);
      ctx.fillStyle =
        dist > 0
          ? isLight
            ? '#0284c7'
            : '#38bdf8'
          : isLight
            ? 'rgba(15,23,42,0.08)'
            : 'rgba(148,163,184,0.16)';
      ctx.fill();

      ctx.font = `600 ${Math.round(13 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.textAlign = 'center';
      ctx.fillText(`${mIdx + 1}`, bx + bw / 2, barsTop + barsH + 8 * s);
    });
    ctx.restore();

    // RIGHT PANEL: Visited Places + Major Highlights
    const rightX = padX + leftW + gap;
    const rightShell = drawCardShell(rightX, row2Y, rightW, row2H, 0.44);
    ctx.save();
    ctx.globalAlpha = fade * rightShell.enter;
    const rx = rightX + 28 * s;
    const rw = rightW - 56 * s;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.round(24 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText('방문 장소 & 주요 타임라인', rx, rightShell.y + 26 * s);

    // Visited Place Chips
    let chipX = rx;
    let chipY = rightShell.y + 72 * s;
    const chipH = 36 * s;
    let chipRow = 0;
    const maxRows = 3;

    ctx.font = `700 ${Math.round(17 * s)}px ${FONT_FAMILY}`;
    for (let i = 0; i < summary.uniquePlaces.length; i++) {
      const place = summary.uniquePlaces[i];
      const rem = summary.uniquePlaces.length - i;
      const label =
        chipRow === maxRows - 1 && chipX > rx + rw * 0.72 && rem > 1 ? `+${rem}곳` : place;
      const cw = ctx.measureText(label).width + 24 * s;
      if (chipX + cw > rx + rw) {
        chipRow++;
        if (chipRow >= maxRows) break;
        chipX = rx;
        chipY += chipH + 10 * s;
      }

      roundRectPath(ctx, chipX, chipY, cw, chipH, chipH / 2);
      ctx.fillStyle = isLight ? 'rgba(15,23,42,0.07)' : 'rgba(148,163,184,0.14)';
      ctx.fill();
      ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1 * s;
      ctx.stroke();

      ctx.fillStyle = textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, chipX + cw / 2, chipY + chipH / 2 + 0.5 * s);
      chipX += cw + 10 * s;
      if (label.startsWith('+')) break;
    }

    // Highlights
    const hlYStart = chipY + chipH + 28 * s;
    const maxHl = Math.min(summary.highlights.length, 4);
    for (let i = 0; i < maxHl; i++) {
      const hl = summary.highlights[i];
      const hy = hlYStart + i * 62 * s;
      if (hy + 44 * s > rightShell.y + row2H - 12 * s) break;

      drawTransportCircleBadge(ctx, rx + 20 * s, hy + 22 * s, 18 * s, hl.transport, {
        isLight,
        variant: 'summary',
        opacity: fade * rightShell.enter,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.round(19 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textPrimary;
      ctx.fillText(truncateText(ctx, `${hl.dateLabel}  ${hl.label}`, rw - 56 * s), rx + 50 * s, hy + 2 * s);

      ctx.font = `500 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
      ctx.fillStyle = textSecondary;
      ctx.fillText(truncateText(ctx, hl.detail, rw - 56 * s), rx + 50 * s, hy + 27 * s);
    }

    ctx.restore();

    // Footer
    ctx.save();
    ctx.globalAlpha = fade * 0.65;
    ctx.textAlign = 'right';
    ctx.font = `600 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = textSecondary;
    ctx.fillText(`RouteReel · ${summary.yearLabel} Timeline Recap`, width - padX, height - 28 * s);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Main deterministic frame renderer. Renders exact frame for any `timeSec`.
 */
export function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  plan: StoryboardPlan,
  timeSec: number,
  summary: TimelineSummary,
  settings: VideoSettings,
  tileManager: MapTileManager
) {
  const { width, height, plannedSegments } = plan;
  const s = Math.min(width, height) / 1080;
  const isLight = isLightMapStyle(settings.mapStyle);

  const camera = evaluateCameraAtTime(plan, timeSec);

  // 1. Real map background tiles
  tileManager.drawMap(
    ctx,
    camera,
    width,
    height,
    settings.mapStyle,
    settings.maptilerApiKey
  );

  // Determine active segment & draw progress
  let activeSeg: PlannedSegment | null = null;
  let activeDrawProgress = 0;
  let arrivalPulse = 0;
  let currentDistanceKm = 0;
  let completedCount = 0;

  const plannedTotalDist =
    plannedSegments.length > 0
      ? plannedSegments[plannedSegments.length - 1].cumulativeDistanceBefore +
        plannedSegments[plannedSegments.length - 1].segment.distanceKm
      : 0;
  const distScaleToFull =
    plan.wasCondensed && plannedTotalDist > 0
      ? summary.totalDistanceKm / plannedTotalDist
      : 1;

  if (timeSec >= plan.journeyStart && timeSec < plan.journeyEnd) {
    for (const ps of plannedSegments) {
      if (timeSec >= ps.startTime && timeSec <= ps.endTime) {
        activeSeg = ps;
        const localT = clamp01((timeSec - ps.startTime) / Math.max(0.01, ps.duration));
        // For rapid legs (< 0.8s), start drawing immediately so the moving badge shines
        const drawStart = ps.duration < 0.8 ? 0.06 : 0.13;
        const drawSpan = ps.duration < 0.8 ? 0.82 : 0.72;
        activeDrawProgress = easeInOutCubic(clamp01((localT - drawStart) / drawSpan));
        if (localT > drawStart + drawSpan - 0.02) {
          arrivalPulse = clamp01((localT - (drawStart + drawSpan - 0.02)) / Math.max(0.05, 1 - (drawStart + drawSpan - 0.02)));
        }
        currentDistanceKm =
          (ps.cumulativeDistanceBefore + ps.segment.distanceKm * activeDrawProgress) * distScaleToFull;
        completedCount = ps.index + (activeDrawProgress >= 0.98 ? 1 : 0);
        break;
      }
    }
  } else if (timeSec >= plan.journeyEnd) {
    currentDistanceKm = summary.totalDistanceKm;
    completedCount = plannedSegments.length;
  }

  const getColor = (ps: PlannedSegment): string =>
    settings.routeColorMode === 'transport'
      ? getTransportColor(ps.segment.transport, isLight)
      : getGradientSegmentColor(ps.index, plannedSegments.length, isLight);

  // 2. Draw completed route segments
  const completedEndIdx = activeSeg
    ? activeSeg.index - 1
    : timeSec >= plan.journeyEnd
      ? plannedSegments.length - 1
      : -1;

  const placedMidpoints: Array<{ x: number; y: number }> = [];
  const labelBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];

  // During intro, draw a subtle ghost preview of the whole route network
  if (timeSec < plan.introEnd && plannedSegments.length > 0) {
    for (const ps of plannedSegments) {
      const screenPts = projectPoints(ps.geoPoints, camera, width, height);
      drawPolylineStroke(
        ctx,
        screenPts,
        getColor(ps),
        3.5 * s,
        ps.segment.transport === 'flight',
        0.35,
        10 * s,
        isLight
      );
    }
  }

  // Draw all completed routes
  for (let i = 0; i <= completedEndIdx; i++) {
    const ps = plannedSegments[i];
    const screenPts = projectPoints(ps.geoPoints, camera, width, height);
    const color = getColor(ps);
    const isDashed = ps.segment.transport === 'flight' || ps.segment.transport === 'walk';

    drawPolylineStroke(
      ctx,
      screenPts,
      color,
      4.8 * s,
      isDashed,
      activeSeg ? 0.68 : 0.92,
      14 * s,
      isLight
    );
  }

  // 3. Draw pins for completed stops
  const drawnPins = new Set<string>();
  for (let i = 0; i <= completedEndIdx; i++) {
    const ps = plannedSegments[i];
    const color = getColor(ps);
    const stops = [ps.segment.from, ps.segment.to];
    for (const st of stops) {
      const key = `${st.lat.toFixed(3)},${st.lng.toFixed(3)}`;
      if (drawnPins.has(key)) continue;
      drawnPins.add(key);
      const sp = worldToScreen(st.lat, st.lng, camera.lat, camera.lng, camera.zoom, width, height);
      drawPlacePin(ctx, sp.x, sp.y, s, color, isLight, false);
    }
  }

  // 4. Draw midpoint circular transport badges for completed segments!
  if (settings.showMidpointBadges && completedEndIdx >= 0) {
    const minDistPx = 38 * s;
    for (let i = completedEndIdx; i >= 0; i--) {
      const ps = plannedSegments[i];
      const screenPts = projectPoints(ps.geoPoints, camera, width, height);
      const { mid } = samplePolylineAtProgress(screenPts, 1);

      // Avoid overlapping midpoint badges when zoomed out
      const overlaps = placedMidpoints.some(
        (m) => Math.hypot(m.x - mid.x, m.y - mid.y) < minDistPx
      );
      if (overlaps) continue;
      placedMidpoints.push(mid);

      drawTransportCircleBadge(ctx, mid.x, mid.y, 18.5 * s, ps.segment.transport, {
        isLight,
        variant: 'midpoint',
        scale: activeSeg ? 0.88 : 1.0,
        opacity: activeSeg ? 0.88 : 0.96,
      });
      // Reserve badge footprint so secondary city labels won't sit on top of midpoint circles
      labelBoxes.push({ x: mid.x - 20 * s, y: mid.y - 20 * s, w: 40 * s, h: 40 * s });
    }
  }

  // 5. Draw currently animating segment + moving circular transport badge!
  if (activeSeg) {
    const seg = activeSeg.segment;
    const screenPts = projectPoints(activeSeg.geoPoints, camera, width, height);
    const color = getColor(activeSeg);
    const isDashed = seg.transport === 'flight' || seg.transport === 'walk';

    // Faint dotted guide ahead
    drawPolylineStroke(ctx, screenPts, color, 2.5 * s, true, 0.22, 6 * s, isLight);

    // Animated drawn portion
    const sampled = samplePolylineAtProgress(screenPts, activeDrawProgress);
    if (activeDrawProgress > 0.005) {
      drawPolylineStroke(ctx, sampled.partial, color, 6.2 * s, isDashed, 1, 20 * s, isLight);
    }

    // Origin pin
    const originPt = screenPts[0];
    const destPt = screenPts[screenPts.length - 1];
    drawPlacePin(ctx, originPt.x, originPt.y, s, color, isLight, true);

    // Midpoint circle pops into place once the moving badge passes halfway!
    if (settings.showMidpointBadges && activeDrawProgress > 0.62) {
      const pop = easeOutBack(clamp01((activeDrawProgress - 0.62) / 0.24));
      drawTransportCircleBadge(ctx, sampled.mid.x, sampled.mid.y, 18.5 * s, seg.transport, {
        isLight,
        variant: 'midpoint',
        scale: pop * 0.92,
        opacity: clamp01((activeDrawProgress - 0.62) / 0.16),
      });
    }

    // Destination pin & ripple upon arrival
    if (activeDrawProgress > 0.92) {
      drawPlacePin(ctx, destPt.x, destPt.y, s, color, isLight, true, arrivalPulse);
    }

    // Active Moving Circular Transport Badge right on the moving line head!
    const badgeScale =
      activeDrawProgress < 0.08
        ? easeOutBack(activeDrawProgress / 0.08)
        : activeDrawProgress > 0.94
          ? 1 - clamp01((activeDrawProgress - 0.94) / 0.06) * 0.15
          : 1;

    const activeBadgeLabel = `${TRANSPORT_META[seg.transport].shortLabel} · ${formatDistance(seg.distanceKm)}`;
    drawTransportCircleBadge(ctx, sampled.head.x, sampled.head.y, 30 * s, seg.transport, {
      isLight,
      variant: 'active',
      scale: Math.max(0.01, badgeScale),
      pulse: (timeSec * 1.5) % 1,
      angleRad: sampled.angleRad,
      label: activeBadgeLabel,
    });

    // Primary labels for current origin & destination
    if (settings.showLabels) {
      drawPlaceLabelPill(ctx, originPt.x, originPt.y, seg.from.name, s, isLight, true, labelBoxes);
      if (activeDrawProgress > 0.25) {
        drawPlaceLabelPill(ctx, destPt.x, destPt.y, seg.to.name, s, isLight, true, labelBoxes);
      }
    }
  }

  // 6. Secondary labels for completed stops
  if (settings.showLabels && timeSec >= plan.journeyStart && timeSec < plan.summaryStart) {
    const labeled = new Set<string>();
    if (activeSeg) {
      labeled.add(activeSeg.segment.from.name);
      labeled.add(activeSeg.segment.to.name);
    }
    for (let i = completedEndIdx; i >= 0; i--) {
      const ps = plannedSegments[i];
      for (const st of [ps.segment.to, ps.segment.from]) {
        if (labeled.has(st.name)) continue;
        labeled.add(st.name);
        const sp = worldToScreen(st.lat, st.lng, camera.lat, camera.lng, camera.zoom, width, height);
        if (sp.x < 40 || sp.x > width - 40 || sp.y < 100 || sp.y > height - 160) continue;
        drawPlaceLabelPill(ctx, sp.x, sp.y, st.name, s, isLight, false, labelBoxes);
      }
    }
  }

  // 7. Intro Overlay
  if (timeSec < plan.introEnd) {
    drawIntroOverlay(ctx, plan, timeSec, summary, isLight, s);
  }

  // 8. Journey HUD
  if (settings.showHud && timeSec >= plan.introEnd - 0.45 && timeSec < plan.summaryStart + 0.5) {
    drawJourneyHud(
      ctx,
      plan,
      timeSec,
      activeSeg,
      activeDrawProgress,
      currentDistanceKm,
      completedCount,
      summary,
      isLight,
      s
    );
  }

  // 9. Ending Summary Finale
  if (settings.showSummary && timeSec >= plan.summaryStart) {
    drawEndingSummaryOverlay(ctx, plan, timeSec, summary, isLight, s);
  }
}
