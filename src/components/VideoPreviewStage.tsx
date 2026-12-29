import React, { useCallback, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Gauge,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { TimelineSummary, VideoSettings } from '../types/timeline';
import { sampleStoryboardCameras, StoryboardPlan } from '../engine/AnimationTimeline';
import { MapTileManager } from '../engine/MapTileManager';
import { renderTimelineFrame } from '../engine/VideoCanvasRenderer';
import { canShareFile, ExportProgress, ExportResult } from '../engine/VideoExporter';
import { TRANSPORT_META } from '../utils/transport';

interface Props {
  plan: StoryboardPlan;
  summary: TimelineSummary;
  settings: VideoSettings;
  tileManager: MapTileManager;
  seekTarget: { time: number; seq: number };
  isPlaying: boolean;
  onActiveSegmentChange: (segmentId: string | null) => void;
  onPlaybackEnded: () => void;
  onTogglePlay: (currentTimeSec: number) => void;
  onUserScrub: () => void;
  onRestart: () => void;
  onJumpToSummary: () => void;
  onQuickCycleTiming: () => void;
  exportProgress: ExportProgress | null;
  lastExport: ExportResult | null;
  onCancelExport: () => void;
  onDismissExport: () => void;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  const tenth = Math.floor((clamped % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenth}`;
}

function getPhaseLabel(plan: StoryboardPlan, t: number): string {
  if (t < plan.introEnd) return '인트로';
  if (t < plan.journeyEnd) return '경로 애니메이션';
  if (t < plan.summaryStart) return '전체 지도 뷰';
  return '엔딩 요약';
}

function findActiveSegmentId(plan: StoryboardPlan, t: number): string | null {
  if (t < plan.journeyStart || t >= plan.journeyEnd) return null;
  for (const ps of plan.plannedSegments) {
    if (t >= ps.startTime && t <= ps.endTime) return ps.segment.id;
  }
  return null;
}

export const VideoPreviewStage: React.FC<Props> = ({
  plan,
  summary,
  settings,
  tileManager,
  seekTarget,
  isPlaying,
  onActiveSegmentChange,
  onPlaybackEnded,
  onTogglePlay,
  onUserScrub,
  onRestart,
  onJumpToSummary,
  onQuickCycleTiming,
  exportProgress,
  lastExport,
  onCancelExport,
  onDismissExport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockCurrentRef = useRef<HTMLElement | null>(null);
  const phaseLabelRef = useRef<HTMLSpanElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const scrubberInputRef = useRef<HTMLInputElement | null>(null);

  const timeRef = useRef<number>(seekTarget.time);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const lastReportedSegRef = useRef<string | null>(null);
  const planRef = useRef(plan);
  const summaryRef = useRef(summary);
  const settingsRef = useRef(settings);

  isPlayingRef.current = isPlaying;
  planRef.current = plan;
  summaryRef.current = summary;
  settingsRef.current = settings;

  // Imperatively paint one frame + sync lightweight DOM indicators (ZERO React re-render!)
  const paintAt = useCallback(
    (t: number) => {
      const curPlan = planRef.current;
      const clamped = Math.max(0, Math.min(curPlan.totalDuration, t));
      timeRef.current = clamped;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          renderTimelineFrame(
            ctx,
            curPlan,
            clamped,
            summaryRef.current,
            settingsRef.current,
            tileManager
          );
        }
      }

      if (clockCurrentRef.current) {
        clockCurrentRef.current.textContent = formatClock(clamped);
      }
      if (phaseLabelRef.current) {
        phaseLabelRef.current.textContent = getPhaseLabel(curPlan, clamped);
      }
      const pct = curPlan.totalDuration > 0 ? Math.min(100, (clamped / curPlan.totalDuration) * 100) : 0;
      if (playheadRef.current) {
        playheadRef.current.style.width = `${pct}%`;
      }
      if (scrubberInputRef.current) {
        scrubberInputRef.current.value = String(clamped);
      }

      const segId = findActiveSegmentId(curPlan, clamped);
      if (segId !== lastReportedSegRef.current) {
        lastReportedSegRef.current = segId;
        onActiveSegmentChange(segId);
      }
    },
    [tileManager, onActiveSegmentChange]
  );

  // Respond to explicit external seeks (restart, jump to summary, click segment)
  useEffect(() => {
    paintAt(seekTarget.time);
  }, [seekTarget.seq, seekTarget.time, paintAt]);

  // Repaint when plan / summary / settings change (e.g. map style, aspect ratio, title)
  useEffect(() => {
    paintAt(Math.min(timeRef.current, plan.totalDuration));
  }, [plan, summary, settings, paintAt]);

  // Silently background-preload trajectory tiles so live playback glides without network stalls!
  useEffect(() => {
    if (plan.plannedSegments.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const cams = sampleStoryboardCameras(plan);
      // Pick up to ~40 representative cameras across the year for gentle background warm-up
      const stride = Math.max(1, Math.floor(cams.length / 40));
      const warmCams = cams.filter((_, i) => i % stride === 0);
      void tileManager.preloadForCameras(
        warmCams,
        plan.width,
        plan.height,
        settings.mapStyle,
        settings.maptilerApiKey
      );
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [plan, settings.mapStyle, settings.maptilerApiKey, tileManager]);

  // Only repaint on async tile arrival when paused (during playback rAF already paints at 60fps!)
  useEffect(() => {
    tileManager.setOnTileLoaded(() => {
      if (!isPlayingRef.current) {
        paintAt(timeRef.current);
      }
    });
  }, [tileManager, paintAt]);

  // Silky 60fps imperative playback loop (0 React re-renders per frame!)
  useEffect(() => {
    if (!isPlaying || exportProgress) return;
    let rafId = 0;
    let lastPerf = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastPerf) / 1000));
      lastPerf = now;

      const curPlan = planRef.current;
      const next = timeRef.current + dt;

      if (next >= curPlan.totalDuration) {
        paintAt(curPlan.totalDuration);
        onPlaybackEnded();
        return;
      }

      paintAt(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, exportProgress, paintAt, onPlaybackEnded]);

  const introEndPct = (plan.introEnd / plan.totalDuration) * 100;
  const summaryStartPct = (plan.summaryStart / plan.totalDuration) * 100;

  return (
    <main className="preview-stage">
      {/* Slim status header bar OUTSIDE the canvas so HUD is never covered */}
      <div className="stage-topbar">
        <div className="canvas-phase-pill">
          <span className="phase-dot" />
          <span ref={phaseLabelRef}>{getPhaseLabel(plan, timeRef.current)}</span>
          <span className="phase-res">
            {settings.aspectRatio} · 프리뷰 {plan.width}×{plan.height}
          </span>
        </div>
        <span className="stage-hint">캔버스를 클릭해 재생 / 일시정지</span>
      </div>

      {/* Canvas Viewport Container */}
      <div className="canvas-stage-area">
        <div
          className={`canvas-frame ${settings.aspectRatio === '9:16' ? 'portrait' : 'landscape'}`}
        >
          <canvas
            ref={canvasRef}
            width={plan.width}
            height={plan.height}
            className="video-canvas"
            onClick={() => onTogglePlay(timeRef.current)}
          />

          {/* Export Progress Overlay */}
          {exportProgress && (
            <div className="export-overlay">
              <div className="export-modal-card">
                <Loader2 size={32} className="spin accent-icon" />
                <h4>무끊김 영상 만드는 중...</h4>
                <p>{exportProgress.message}</p>
                <div className="export-progress-track">
                  <div
                    className="export-progress-fill"
                    style={{ width: `${Math.round(exportProgress.progress * 100)}%` }}
                  />
                </div>
                <span className="export-pct">{Math.round(exportProgress.progress * 100)}%</span>
                <button className="btn-ghost-sm" onClick={onCancelExport}>
                  생성 취소
                </button>
              </div>
            </div>
          )}

          {/* Export Complete Toast */}
          {lastExport && !exportProgress && (
            <div className="export-done-toast">
              <CheckCircle2 size={18} className="success-icon" />
              <div className="export-done-text">
                <strong>영상 생성 완료!</strong>
                <span>
                  {lastExport.extension.toUpperCase()} · {lastExport.width}×{lastExport.height} ·{' '}
                  {lastExport.durationSec.toFixed(1)}초
                  {lastExport.encoderMode === 'webcodecs-mp4' ? ' · 고정프레임' : ''}
                </span>
              </div>
              <div className="export-done-actions">
                {canShareFile(lastExport.blob, lastExport.fileName) && (
                  <button
                    type="button"
                    className="btn-share-xs"
                    onClick={async () => {
                      try {
                        const file = new File([lastExport.blob], lastExport.fileName, {
                          type: lastExport.mimeType,
                        });
                        await navigator.share({
                          files: [file],
                          title: summary.title,
                        });
                      } catch {
                        // User cancelled share sheet
                      }
                    }}
                  >
                    <Share2 size={14} /> 공유 · 갤러리
                  </button>
                )}
                <a
                  href={lastExport.url}
                  download={lastExport.fileName}
                  className="btn-primary-xs"
                >
                  <Download size={14} /> 저장
                </a>
                <button className="icon-btn-xs" onClick={onDismissExport} aria-label="닫기">
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Transport & Timeline Scrubber Deck */}
      <div className="playback-deck">
        <div className="playback-controls-row">
          <div className="playback-left-btns">
            <button
              type="button"
              className="play-main-btn"
              onClick={() => onTogglePlay(timeRef.current)}
              disabled={plan.plannedSegments.length === 0}
              title={isPlaying ? '일시정지' : '재생'}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onRestart}
              title="처음부터 재생"
            >
              <RotateCcw size={16} />
            </button>
            <div className="clock-readout">
              <strong ref={clockCurrentRef}>{formatClock(timeRef.current)}</strong>
              <span> / {formatClock(plan.totalDuration)}</span>
            </div>
          </div>

          <div className="playback-right-btns">
            <button
              type="button"
              className="btn-ghost-sm timing-quick-pill"
              onClick={onQuickCycleTiming}
              title={
                settings.timingMode === 'duration'
                  ? '클릭해서 목표 영상 시간(15/30/45/60초) 빠르게 변경'
                  : '클릭해서 배속(0.5x/1x/2x/4x/8x) 빠르게 변경'
              }
            >
              {settings.timingMode === 'duration' ? (
                <>
                  <Timer size={13} /> {settings.targetDurationSec}초 맞춤
                </>
              ) : (
                <>
                  <Gauge size={13} /> {settings.speedMultiplier}x
                </>
              )}
            </button>
            {settings.showSummary && (
              <button
                type="button"
                className="btn-ghost-sm summary-jump-btn"
                onClick={onJumpToSummary}
              >
                <Sparkles size={14} /> 엔딩 요약 바로보기
              </button>
            )}
            <span className="fps-pill">
              <Film size={13} /> {settings.fps}fps
            </span>
          </div>
        </div>

        {/* Visual Multi-Phase Scrubber */}
        <div className="scrubber-wrap">
          <div className="scrubber-phase-zones">
            <div className="zone zone-intro" style={{ width: `${introEndPct}%` }} title="인트로" />
            <div
              className="zone zone-journey"
              style={{ width: `${Math.max(0, summaryStartPct - introEndPct)}%` }}
              title="경로 애니메이션"
            />
            <div
              className="zone zone-summary"
              style={{ width: `${Math.max(0, 100 - summaryStartPct)}%` }}
              title="엔딩 요약"
            />
          </div>

          <div className="scrubber-ticks">
            {plan.plannedSegments.map((ps) => {
              const leftPct = (ps.startTime / plan.totalDuration) * 100;
              return (
                <span
                  key={ps.segment.id}
                  className="scrubber-tick-dot"
                  style={{
                    left: `${leftPct}%`,
                    backgroundColor: TRANSPORT_META[ps.segment.transport].color,
                  }}
                  title={`${ps.segment.from.name} → ${ps.segment.to.name}`}
                />
              );
            })}
          </div>

          <input
            ref={scrubberInputRef}
            type="range"
            className="scrubber-input"
            min={0}
            max={plan.totalDuration}
            step={0.02}
            defaultValue={0}
            onChange={(e) => {
              onUserScrub();
              paintAt(Number(e.target.value));
            }}
            aria-label="영상 타임라인 탐색"
          />
          <div ref={playheadRef} className="scrubber-playhead" style={{ width: '0%' }} />
        </div>

        <div className="scrubber-legend">
          <span>인트로</span>
          <span>경로 이동 (원형 이동수단 배지)</span>
          <span>전체 요약 카드</span>
        </div>
      </div>
    </main>
  );
};
