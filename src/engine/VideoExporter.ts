import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { TimelineSegment, TimelineSummary, VideoSettings } from '../types/timeline';
import {
  buildStoryboardPlan,
  getCanvasResolution,
  sampleStoryboardCameras,
  StoryboardPlan,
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
  encoderMode: 'webcodecs-mp4' | 'mediarecorder';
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

export function supportsWebCodecsMp4(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  );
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
  webCodecs: boolean;
} {
  const webCodecs = supportsWebCodecsMp4();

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

  const mp4 =
    (webCodecs ? 'video/mp4;codecs=avc1' : null) ??
    mp4Candidates.find(safeIsTypeSupported) ??
    null;
  const webm = webmCandidates.find(safeIsTypeSupported) ?? null;

  return { mp4, webm, webCodecs };
}

async function pickSupportedAvcConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (!supportsWebCodecsMp4()) return null;

  // High / Main / Baseline H.264 levels that handle 720p & 1080p60 broadly across Windows/Mac/iOS/Android
  const codecs = ['avc1.64002A', 'avc1.4D002A', 'avc1.42002A', 'avc1.42E01F'];
  const accelModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];

  for (const hardwareAcceleration of accelModes) {
    for (const codec of codecs) {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return cfg;
      } catch {
        // try next codec
      }
    }
  }
  return null;
}

/**
 * Deterministic frame-by-frame offline H.264 MP4 encoder using WebCodecs + mp4-muxer.
 * Zero dropped frames, constant smooth fps, faster than real-time!
 */
async function exportWithWebCodecsMp4(params: {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  plan: StoryboardPlan;
  summary: TimelineSummary;
  settings: VideoSettings;
  tileManager: MapTileManager;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<Blob | null> {
  const {
    canvas,
    ctx,
    plan,
    summary,
    settings,
    tileManager,
    width,
    height,
    fps,
    bitrate,
    onProgress,
    signal,
  } = params;

  const config = await pickSupportedAvcConfig(width, height, fps, bitrate);
  if (!config) return null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure(config);

  const totalFrames = Math.max(2, Math.ceil(plan.totalDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(fps, Math.round(fps * 2));

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        encoder.close();
        throw new DOMException('영상 생성이 취소되었습니다.', 'AbortError');
      }
      if (encoderError) throw encoderError;

      // Wait briefly if encoder queue builds up so memory stays low on mobile
      while (encoder.encodeQueueSize >= 8) {
        await new Promise<void>((r) => setTimeout(r, 4));
        if (signal?.aborted) {
          encoder.close();
          throw new DOMException('영상 생성이 취소되었습니다.', 'AbortError');
        }
        if (encoderError) throw encoderError;
      }

      const timeSec = Math.min(plan.totalDuration, i / fps);
      renderTimelineFrame(ctx, plan, timeSec, summary, settings, tileManager);

      const timestampUs = Math.round((i * 1_000_000) / fps);
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      try {
        encoder.encode(frame, { keyFrame: i % keyFrameInterval === 0 });
      } finally {
        frame.close();
      }

      // Yield periodically so progress UI stays fluid and cancel button responds immediately
      if (i % 4 === 0 || i === totalFrames - 1) {
        const ratio = (i + 1) / totalFrames;
        onProgress({
          stage: 'recording',
          progress: ratio,
          message: `무끊김 MP4 렌더링 중 (${i + 1} / ${totalFrames} 프레임 · ${fps}fps)`,
        });
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    }

    onProgress({
      stage: 'finalizing',
      progress: 1,
      message: 'MP4 영상 파일 마무리 중...',
    });

    await encoder.flush();
    if (encoderError) throw encoderError;
    encoder.close();
    muxer.finalize();

    return new Blob([target.buffer], { type: 'video/mp4' });
  } catch (err) {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall back cleanly to MediaRecorder if a device's hardware encoder rejects mid-stream
    return null;
  }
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

async function exportWithMediaRecorder(params: {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  plan: StoryboardPlan;
  summary: TimelineSummary;
  settings: VideoSettings;
  tileManager: MapTileManager;
  fps: number;
  bitrate: number;
  chosenMime: string;
  extension: 'mp4' | 'webm';
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; extension: 'mp4' | 'webm' }> {
  const {
    canvas,
    ctx,
    plan,
    summary,
    settings,
    tileManager,
    fps,
    bitrate,
    chosenMime,
    onProgress,
    signal,
  } = params;
  let extension = params.extension;

  if (typeof canvas.captureStream !== 'function') {
    throw new Error(
      '이 브라우저에서는 영상 저장이 지원되지 않습니다. Safari 또는 Chrome 최신 버전에서 열어 주세요.'
    );
  }

  renderTimelineFrame(ctx, plan, 0, summary, settings, tileManager);

  const stream = canvas.captureStream(fps);
  const recorder = createSafeMediaRecorder(stream, chosenMime, bitrate);
  const actualMime =
    recorder.mimeType || chosenMime || (extension === 'mp4' ? 'video/mp4' : 'video/webm');
  if (actualMime.includes('mp4')) extension = 'mp4';
  else if (actualMime.includes('webm')) extension = 'webm';

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: actualMime }));
    recorder.onerror = (ev) => reject(new Error(`녹화 중 오류가 발생했습니다: ${String(ev)}`));
  });

  recorder.start(1000);

  // Frame-paced loop ensures consistent timing even on busy systems
  const totalFrames = Math.max(2, Math.ceil(plan.totalDuration * fps));
  const frameIntervalMs = 1000 / fps;
  const startPerf = performance.now();

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
      throw new DOMException('영상 생성이 취소되었습니다.', 'AbortError');
    }

    const timeSec = Math.min(plan.totalDuration, i / fps);
    renderTimelineFrame(ctx, plan, timeSec, summary, settings, tileManager);

    if (i % 3 === 0 || i === totalFrames - 1) {
      onProgress({
        stage: 'recording',
        progress: (i + 1) / totalFrames,
        message: `영상 녹화 중 (${timeSec.toFixed(1)}s / ${plan.totalDuration.toFixed(1)}s)`,
      });
    }

    const targetElapsed = (i + 1) * frameIntervalMs;
    const waitMs = targetElapsed - (performance.now() - startPerf);
    if (waitMs > 1) {
      await new Promise<void>((r) => setTimeout(r, waitMs));
    } else {
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  onProgress({
    stage: 'finalizing',
    progress: 1,
    message: '영상 파일 저장 마무리 중...',
  });

  if (recorder.state !== 'inactive') recorder.stop();
  stream.getTracks().forEach((t) => t.stop());

  const blob = await stopPromise;
  return { blob, mimeType: actualMime, extension };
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

  const rawRes = getCanvasResolution(settings.aspectRatio, settings.quality);
  // Ensure even dimensions required by H.264 encoders
  const width = rawRes.width & ~1;
  const height = rawRes.height & ~1;
  const plan = buildStoryboardPlan(segments, settings, width, height);

  // Stage 1: Preload & async-decode ALL required map tiles (including parent fallback zooms)
  onProgress({
    stage: 'tiles',
    progress: 0,
    message: '경로 전체 지도 타일을 미리 준비하는 중...',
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

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D 컨텍스트를 생성하지 못했습니다.');

  const fps = settings.fps;
  const mobile = isMobileDevice();
  const bitrate =
    settings.quality === '1080p'
      ? mobile
        ? 9_000_000
        : fps === 60
          ? 16_000_000
          : 12_000_000
      : mobile
        ? 5_500_000
        : fps === 60
          ? 9_500_000
          : 7_500_000;

  const safeYear = summary.yearLabel.replace(/[^a-zA-Z0-9_-]/g, '');

  // Stage 2A: Prefer deterministic WebCodecs + mp4-muxer (ZERO dropped frames!) unless WebM explicitly requested
  if (formatPref !== 'webm' && supportsWebCodecsMp4()) {
    const mp4Blob = await exportWithWebCodecsMp4({
      canvas,
      ctx,
      plan,
      summary,
      settings,
      tileManager,
      width,
      height,
      fps,
      bitrate,
      onProgress,
      signal,
    });

    if (mp4Blob) {
      const url = URL.createObjectURL(mp4Blob);
      const fileName = `timeline-${safeYear || 'recap'}-${settings.aspectRatio.replace(':', 'x')}.mp4`;
      return {
        blob: mp4Blob,
        url,
        extension: 'mp4',
        mimeType: 'video/mp4',
        durationSec: plan.totalDuration,
        width,
        height,
        fileName,
        encoderMode: 'webcodecs-mp4',
      };
    }
  }

  // Stage 2B: Fallback to MediaRecorder for WebM or browsers without WebCodecs
  const supported = detectSupportedVideoFormats();
  let chosenMime = '';
  let extension: 'mp4' | 'webm' = 'webm';

  if (formatPref === 'webm' && supported.webm) {
    chosenMime = supported.webm;
    extension = 'webm';
  } else if (supported.mp4 && safeIsTypeSupported(supported.mp4)) {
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
      '현재 브라우저에서 영상 저장이 지원되지 않습니다. Chrome 또는 Safari 최신 버전에서 열어 주세요.'
    );
  }

  const mrRes = await exportWithMediaRecorder({
    canvas,
    ctx,
    plan,
    summary,
    settings,
    tileManager,
    fps,
    bitrate,
    chosenMime,
    extension,
    onProgress,
    signal,
  });

  const url = URL.createObjectURL(mrRes.blob);
  const fileName = `timeline-${safeYear || 'recap'}-${settings.aspectRatio.replace(':', 'x')}.${mrRes.extension}`;

  return {
    blob: mrRes.blob,
    url,
    extension: mrRes.extension,
    mimeType: mrRes.mimeType,
    durationSec: plan.totalDuration,
    width,
    height,
    fileName,
    encoderMode: 'mediarecorder',
  };
}
