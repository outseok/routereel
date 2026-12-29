import { TransportMode } from '../types/timeline';
import { getTransportColor, TRANSPORT_META } from '../utils/transport';

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draws crisp custom vector glyphs for each transport mode centered at (0, 0) in a 24x24 design space.
 */
export function drawTransportGlyph(
  ctx: CanvasRenderingContext2D,
  mode: TransportMode,
  cx: number,
  cy: number,
  size: number,
  strokeColor: string,
  angleRad = 0
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (mode === 'flight' && angleRad !== 0) {
    ctx.rotate(angleRad);
  }
  const s = size / 24;
  ctx.scale(s, s);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (mode) {
    case 'flight': {
      // Sleek airplane pointing right (+X) when angleRad = 0
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(3, -2);
      ctx.lineTo(-3, -9.5);
      ctx.lineTo(-5.5, -9.5);
      ctx.lineTo(-2.5, -2);
      ctx.lineTo(-7.5, -1.5);
      ctx.lineTo(-9.8, -4.5);
      ctx.lineTo(-11, -4.5);
      ctx.lineTo(-9.5, 0);
      ctx.lineTo(-11, 4.5);
      ctx.lineTo(-9.8, 4.5);
      ctx.lineTo(-7.5, 1.5);
      ctx.lineTo(-2.5, 2);
      ctx.lineTo(-5.5, 9.5);
      ctx.lineTo(-3, 9.5);
      ctx.lineTo(3, 2);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'train': {
      // High-speed train / KTX front
      roundRectPath(ctx, -7, -9, 14, 15, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, -2.5);
      ctx.lineTo(7, -2.5);
      ctx.stroke();
      // Windshield highlight
      ctx.beginPath();
      ctx.moveTo(-4, -6);
      ctx.lineTo(4, -6);
      ctx.stroke();
      // Headlights
      ctx.beginPath();
      ctx.arc(-3.5, 2.2, 1.3, 0, Math.PI * 2);
      ctx.arc(3.5, 2.2, 1.3, 0, Math.PI * 2);
      ctx.fill();
      // Rails
      ctx.beginPath();
      ctx.moveTo(-5, 6.2);
      ctx.lineTo(-7.5, 10);
      ctx.moveTo(5, 6.2);
      ctx.lineTo(7.5, 10);
      ctx.moveTo(-6.2, 8.5);
      ctx.lineTo(6.2, 8.5);
      ctx.stroke();
      break;
    }
    case 'subway': {
      // Metro tunnel arch + train
      ctx.beginPath();
      ctx.arc(0, -1, 9.5, Math.PI, 0);
      ctx.stroke();
      roundRectPath(ctx, -5.5, -5.5, 11, 11, 2.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5.5, -0.5);
      ctx.lineTo(5.5, -0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-2.5, 2.5, 1.1, 0, Math.PI * 2);
      ctx.arc(2.5, 2.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4, 5.8);
      ctx.lineTo(-6.5, 9.5);
      ctx.moveTo(4, 5.8);
      ctx.lineTo(6.5, 9.5);
      ctx.stroke();
      break;
    }
    case 'car': {
      // Side profile sedan
      ctx.beginPath();
      ctx.moveTo(-9, 1);
      ctx.lineTo(-6.5, -4.5);
      ctx.lineTo(-4.5, -6.5);
      ctx.lineTo(4.2, -6.5);
      ctx.lineTo(6.8, -1.5);
      ctx.lineTo(9.5, 0.5);
      ctx.lineTo(9.5, 4.5);
      ctx.lineTo(-9.5, 4.5);
      ctx.lineTo(-9.5, 1.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, -1.2);
      ctx.lineTo(6.5, -1.2);
      ctx.moveTo(0, -6.3);
      ctx.lineTo(0, -1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-5, 5.2, 2.3, 0, Math.PI * 2);
      ctx.arc(5, 5.2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bus': {
      // Bus front
      roundRectPath(ctx, -7.5, -8.5, 15, 15, 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7.5, -1.5);
      ctx.lineTo(7.5, -1.5);
      ctx.moveTo(-7.5, -5.5);
      ctx.lineTo(7.5, -5.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4, 2.6, 1.3, 0, Math.PI * 2);
      ctx.arc(4, 2.6, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-5, 6.5);
      ctx.lineTo(-5, 9.5);
      ctx.moveTo(5, 6.5);
      ctx.lineTo(5, 9.5);
      ctx.stroke();
      break;
    }
    case 'ferry': {
      // Ship + waves
      ctx.beginPath();
      ctx.moveTo(-4.5, -2.5);
      ctx.lineTo(-4.5, -7.5);
      ctx.lineTo(4.5, -7.5);
      ctx.lineTo(4.5, -2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1.5, -7.5);
      ctx.lineTo(-1.5, -10);
      ctx.lineTo(1.5, -10);
      ctx.lineTo(1.5, -7.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9, -2);
      ctx.lineTo(9, -2);
      ctx.lineTo(6.5, 4.5);
      ctx.lineTo(-6.5, 4.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9.5, 8.2);
      ctx.quadraticCurveTo(-5, 5.8, 0, 8.2);
      ctx.quadraticCurveTo(5, 10.6, 9.5, 8.2);
      ctx.stroke();
      break;
    }
    case 'bike': {
      // Bicycle
      ctx.beginPath();
      ctx.arc(-6, 4.5, 3.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6, 4.5, 3.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, 4.5);
      ctx.lineTo(-1.2, -3.5);
      ctx.lineTo(5.2, -3.5);
      ctx.lineTo(0.2, 4.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(6, 4.5);
      ctx.lineTo(4.5, -6.5);
      ctx.lineTo(7.5, -6.5);
      ctx.moveTo(-3.2, -5.5);
      ctx.lineTo(0.5, -5.5);
      ctx.stroke();
      break;
    }
    case 'walk': {
      // Walking figure
      ctx.beginPath();
      ctx.arc(1.2, -7.2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0.8, -4);
      ctx.lineTo(-0.5, 2);
      ctx.lineTo(-4.8, 9);
      ctx.moveTo(-0.5, 2);
      ctx.lineTo(3.5, 5.2);
      ctx.lineTo(5.2, 9.2);
      ctx.moveTo(0.4, -2.5);
      ctx.lineTo(-4.8, 0.8);
      ctx.moveTo(0.6, -2.5);
      ctx.lineTo(5.4, 0.4);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export interface TransportBadgeOptions {
  isLight: boolean;
  scale?: number;
  pulse?: number; // 0..1 continuous pulse phase
  angleRad?: number;
  label?: string;
  variant: 'active' | 'midpoint' | 'summary';
  opacity?: number;
}

/**
 * Draws the signature circular transport badge on the route!
 */
export function drawTransportCircleBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  mode: TransportMode,
  opts: TransportBadgeOptions
) {
  const scale = opts.scale ?? 1;
  const opacity = opts.opacity ?? 1;
  if (scale <= 0.01 || opacity <= 0.01) return;

  const meta = TRANSPORT_META[mode];
  const accent = getTransportColor(mode, opts.isLight);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Outer radar pulse ring for active moving badge
  if (opts.variant === 'active') {
    const p = opts.pulse ?? 0;
    const pulseR = radius * (1.05 + p * 0.95);
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = opacity * (1 - p) * 0.28;
    ctx.fill();

    // Soft ambient halo
    ctx.globalAlpha = opacity * 0.35;
    const halo = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, radius * 1.9);
    halo.addColorStop(0, accent);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
    ctx.fillStyle = halo;
    ctx.fill();
    ctx.globalAlpha = opacity;
  }

  // Lightweight layered shadow (avoids expensive Canvas shadowBlur Gaussian pass!)
  ctx.beginPath();
  ctx.arc(0, opts.variant === 'active' ? 3 : 2, radius + (opts.variant === 'active' ? 3 : 2), 0, Math.PI * 2);
  ctx.fillStyle = opts.isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  // Main filled circle
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle =
    opts.variant === 'active'
      ? accent
      : opts.isLight
        ? '#ffffff'
        : '#0f172a';
  ctx.fill();

  // Crisp ring border
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.lineWidth = opts.variant === 'active' ? Math.max(2.5, radius * 0.14) : Math.max(2, radius * 0.14);
  ctx.strokeStyle =
    opts.variant === 'active'
      ? opts.isLight
        ? '#ffffff'
        : '#f8fafc'
      : accent;
  ctx.stroke();

  // Inner subtle tinted circle for midpoint/summary variant
  if (opts.variant !== 'active') {
    ctx.beginPath();
    ctx.arc(0, 0, radius - ctx.lineWidth * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = opts.isLight ? meta.bgLight : meta.bgDark;
    ctx.fill();
  }

  // Vector transport icon inside circle
  const glyphColor =
    opts.variant === 'active'
      ? '#ffffff'
      : accent;
  drawTransportGlyph(
    ctx,
    mode,
    0,
    0,
    radius * 1.15,
    glyphColor,
    opts.variant === 'active' ? (opts.angleRad ?? 0) : 0
  );

  // Floating pill label underneath active badge (shows transport mode name clearly!)
  if (opts.label) {
    const fontSize = Math.max(12, Math.round(radius * 0.56));
    ctx.font = `700 ${fontSize}px Pretendard, -apple-system, BlinkMacSystemFont, "Malgun Gothic", sans-serif`;
    const textW = ctx.measureText(opts.label).width;
    const padX = fontSize * 0.75;
    const pillH = fontSize * 1.75;
    const pillW = textW + padX * 2;
    const pillY = radius + 9;

    roundRectPath(ctx, -pillW / 2 - 1, pillY + 2, pillW + 2, pillH + 1, (pillH + 1) / 2);
    ctx.fillStyle = opts.isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    roundRectPath(ctx, -pillW / 2, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = opts.isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.92)';
    ctx.fill();

    roundRectPath(ctx, -pillW / 2, pillY, pillW, pillH, pillH / 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = opts.isLight ? '#0f172a' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label, 0, pillY + pillH / 2 + 0.5);
  }

  ctx.restore();
}
