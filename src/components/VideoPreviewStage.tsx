import React, { useEffect, useRef } from 'react';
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
import {
  TimelineSummary,
  VideoSettings,
} from '../types/timeline';
import { StoryboardPlan } from '../engine/AnimationTimeline';
import { MapTileManager } from '../engine/MapTileManager';
import { renderTimelineFrame } from '../engine/VideoCanvasRenderer';
import { canShareFile, ExportProgress, ExportResult } from '../engine/VideoExporter';
import { TRANSPORT_META } from '../utils/transport';

interface Props {
  plan: StoryboardPlan;
  summary: TimelineSummary;
  settings: VideoSettings;
  tileManager: MapTileManager;
  currentTime: number;
  isPlaying: boolean;
  onTimeChange: (t: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onJumpToSummary: () => void;
  onQuickCycleTiming: () => void;
  exportProgress: ExportProgress | null;
  lastExport: ExportResult | null;
  onCancelExport: () => void;
  onDismissExport: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenth = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenth}`;
}

export const VideoPreviewStage: React.FC<Props> = ({
  plan,
  summary,
  settings,
  tileManager,
  currentTime,
  isPlaying,
  onTimeChange,
  onTogglePlay,
  onRestart,
  onJumpToSummary,
  onQuickCycleTiming,
  exportProgress,
  lastExport,
  onCancelExport,
  onDismissExport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;

  // Trigger re-render when map tiles finish loading asynchronously
  useEffect(() => {
    const paint = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      renderTimelineFrame(ctx, plan, timeRef.current, summary, settings, tileManager);
    };

    tileManager.setOnTileLoaded(() => {
      requestAnimationFrame(paint);
    });
    paint();
  }, [plan, summary, settings, tileManager, currentTime]);

  const progressRatio = plan.totalDuration > 0 ? currentTime / plan.totalDuration : 0;
  const introEndPct = (plan.introEnd / plan.totalDuration) * 100;
  const summaryStartPct = (plan.summaryStart / plan.totalDuration) * 100;

  const phaseLabel =
    currentTime < plan.introEnd
      ? '인트로'
      : currentTime < plan.journeyEnd
        ? '경로 애니메이션'
        : currentTime < plan.summaryStart
          ? '전체 지도 뷰'
          : '엔딩 요약';

  return (
    <main className="preview-stage">
      {/* Slim status header bar OUTSIDE the canvas so HUD is never covered */}
      <div className="stage-topbar">
        <div className="canvas-phase-pill">
          <span className="phase-dot" />
          <span>{phaseLabel}</span>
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
            onClick={onTogglePlay}
          />

          {/* Export Progress Overlay */}
          {exportProgress && (
            <div className="export-overlay">
              <div className="export-modal-card">
                <Loader2 size={32} className="spin accent-icon" />
                <h4>영상 만드는 중...</h4>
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
              onClick={onTogglePlay}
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
              <strong>{formatClock(currentTime)}</strong>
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

          {/* Segment tick markers colored by transport mode */}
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
            type="range"
            className="scrubber-input"
            min={0}
            max={plan.totalDuration}
            step={0.02}
            value={Math.min(plan.totalDuration, currentTime)}
            onChange={(e) => onTimeChange(Number(e.target.value))}
            aria-label="영상 타임라인 탐색"
          />
          <div
            className="scrubber-playhead"
            style={{ width: `${Math.min(100, progressRatio * 100)}%` }}
          />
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
