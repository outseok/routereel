import { TimelineSegment, TimelineSummary, VideoSettings } from '../types/timeline';
import {
  buildStoryboardPlan,
  getCanvasResolution,
  sampleStoryboardCameras,
} from './AnimationTimeline';
import { MapTileManager } from './MapTileManager';
import { renderTimelineFrame } from './VideoCanvasRenderer';

export type ExportFormatPreference = 'auto' | 'mp4' | 'webm';

export interface ExportProgress {
  stage: 'tiles' | 'recording' | 'finalizing';
  progress: number; // 0..1
  message: string;
}

export interface ExportResult {
  blob: Blob;
  url: string;
  extension: 'mp4' | 'webm';
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  fileName: string;
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|DaumApps/i.test(navigator.userAgent);
}

export function canShareFile(blob: Blob, fileName: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const file = new File([blob], fileName, { type: blob.type || 'video/mp4' });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function safeIsTypeSupported(mime: string): boolean {
  try {
    return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime);
  } catch {
    return false;
  }
}

export function detectSupportedVideoFormats(): {
  mp4: string | null;
  webm: string | null;
} {
  if (typeof MediaRecorder === 'undefined') {
    return { mp4: null, webm: null };
  }

  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1.4D401E',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  const mp4 = mp4Candidates.find(safeIsTypeSupported) ?? null;
  const webm = webmCandidates.find(safeIsTypeSupported) ?? null;

  return { mp4, webm };
}

function createSafeMediaRecorder(
  stream: MediaStream,
  mimeType: string,
  videoBitsPerSecond: number
): MediaRecorder {
  try {
    return new MediaRecorder(stream, { mimeType, videoBitsPerSecond });
  } catch {
    try {
      return new MediaRecorder(stream, { mimeType });
    } catch {
      return new MediaRecorder(stream);
    }
  }
}

export async function exportTimelineVideo(params: {
  segments: TimelineSegment[];
  summary: TimelineSummary;
  settings: VideoSettings;
  tileManager: MapTileManager;
  formatPref: ExportFormatPreference;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const { segments, summary, settings, tileManager, formatPref, onProgress, signal } = params;

  const supported = detectSupportedVideoFormats();
  let chosenMime = '';
  let extension: 'mp4' | 'webm' = 'mp4';

  if (formatPref === 'mp4' && supported.mp4) {
    chosenMime = supported.mp4;
    extension = 'mp4';
  } else if (formatPref === 'webm' && supported.webm) {
    chosenMime = supported.webm;
    extension = 'webm';
  } else if (supported.mp4) {
    chosenMime = supported.mp4;
    extension = 'mp4';
  } else if (supported.webm) {
    chosenMime = supported.webm;
    extension = 'webm';
  } else if (typeof MediaRecorder !== 'undefined') {
    chosenMime = '';
    extension = isIosDevice() ? 'mp4' : 'webm';
  } else {
    throw new Error(
      '현재 브라우저에서 영상 녹화가 지원되지 않습니다. Safari 또는 Chrome 브라우저로 열어 다시 시도해 주세요.'
    );
  }

  const { width, height } = getCanvasResolution(settings.aspectRatio, settings.quality);
  const plan = buildStoryboardPlan(segments, settings, width, height);

  // Stage 1: Preload all needed map tiles so recording has zero blank tiles
  onProgress({
    stage: 'tiles',
    progress: 0,
    message: '지도 타일을 미리 불러오는 중...',
  });

  const sampleCams = sampleStoryboardCameras(plan);
  await tileManager.preloadForCameras(
    sampleCams,
    width,
    height,
    settings.mapStyle,
    settings.maptilerApiKey,
    (ratio) => {
      onProgress({
        stage: 'tiles',
        progress: ratio,
        message: `지도 타일 준비 중 (${Math.round(ratio * 100)}%)`,
      });
    }
  );

  if (signal?.aborted) {
    throw new DOMException('영상 생성이 취소되었습니다.', 'AbortError');
  }

  // Stage 2: Dedicated offscreen recording canvas at full export resolution
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D 컨텍스트를 생성하지 못했습니다.');

  if (typeof canvas.captureStream !== 'function') {
    throw new Error(
      '이 브라우저에서는 캔버스 영상 캡처가 지원되지 않습니다. Safari 또는 Chrome 최신 버전에서 열어 주세요.'
    );
  }

  // Paint initial frame before starting MediaRecorder
  renderTimelineFrame(ctx, plan, 0, summary, settings, tileManager);

  const fps = settings.fps;
  const stream = canvas.captureStream(fps);
  const mobile = isMobileDevice();
  const videoBitsPerSecond =
    settings.quality === '1080p'
      ? mobile
        ? 8_500_000
        : 12_000_000
      : mobile
        ? 5_200_000
        : 7_500_000;

  const recorder = createSafeMediaRecorder(stream, chosenMime, videoBitsPerSecond);
  const actualMime = recorder.mimeType || chosenMime || (extension === 'mp4' ? 'video/mp4' : 'video/webm');
  if (actualMime.includes('mp4')) extension = 'mp4';
  else if (actualMime.includes('webm')) extension = 'webm';

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: actualMime }));
    };
    recorder.onerror = (ev) => {
      reject(new Error(`녹화 중 오류가 발생했습니다: ${String(ev)}`));
    };
  });

  // 1000ms timeslice is much more stable on iOS Safari than tiny slices
  recorder.start(1000);

  const totalMs = plan.totalDuration * 1000;
  const startPerf = performance.now();

  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) {
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new DOMException('영상 생성이 취소되었습니다.', 'AbortError'));
        return;
      }

      const elapsedMs = performance.now() - startPerf;
      const clampedSec = Math.min(plan.totalDuration, elapsedMs / 1000);

      renderTimelineFrame(ctx, plan, clampedSec, summary, settings, tileManager);

      const ratio = Math.min(1, elapsedMs / Math.max(1, totalMs));
      onProgress({
        stage: 'recording',
        progress: ratio,
        message: `영상 렌더링 중 (${clampedSec.toFixed(1)}s / ${plan.totalDuration.toFixed(1)}s)`,
      });

      if (elapsedMs >= totalMs + 160) {
        resolve();
        return;
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  });

  onProgress({
    stage: 'finalizing',
    progress: 1,
    message: '영상 파일을 마무리하는 중...',
  });

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  stream.getTracks().forEach((t) => t.stop());

  const blob = await stopPromise;
  const url = URL.createObjectURL(blob);
  const safeYear = summary.yearLabel.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `timeline-${safeYear || 'recap'}-${settings.aspectRatio.replace(':', 'x')}.${extension}`;

  return {
    blob,
    url,
    extension,
    mimeType: actualMime,
    durationSec: plan.totalDuration,
    width,
    height,
    fileName,
  };
}
