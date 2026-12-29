import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Compass,
  Download,
  ExternalLink,
  FileJson,
  Film,
  FolderOpen,
  Gauge,
  Globe,
  KeyRound,
  Layers,
  Map as MapIcon,
  Monitor,
  Moon,
  Route,
  Satellite,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Timer,
  Upload,
  X,
} from 'lucide-react';
import { JsonEditorModal } from './components/JsonEditorModal';
import { TimelineGuideTabs } from './components/TimelineGuideTabs';
import { TimelineInspector } from './components/TimelineInspector';
import { VideoPreviewStage } from './components/VideoPreviewStage';
import { SAMPLE_PRESETS } from './data/sampleTimelines';
import { buildStoryboardPlan } from './engine/AnimationTimeline';
import { MapTileManager } from './engine/MapTileManager';
import {
  detectSupportedVideoFormats,
  ExportFormatPreference,
  ExportProgress,
  ExportResult,
  exportTimelineVideo,
  isInAppBrowser,
  isIosDevice,
  isMobileDevice,
} from './engine/VideoExporter';
import {
  ParsedTimeline,
  TimelineSegment,
  TransportMode,
  VideoSettings,
} from './types/timeline';
import { computeTimelineSummary } from './utils/summaryCalculator';
import { filterSegmentsByYear, parseTimelineFiles } from './utils/timelineParser';

const FORMAT_LABELS: Record<ParsedTimeline['sourceFormat'], string> = {
  'custom-stops': '커스텀 JSON',
  'custom-segments': '커스텀 구간 JSON',
  'google-semantic': 'Google 타임라인',
  'google-takeout': 'Google Takeout',
  'google-records': 'Google GPS 로그',
};

const MAPTILER_KEY_STORAGE = 'routereel_maptiler_free_key';

const DEFAULT_SETTINGS: VideoSettings = {
  aspectRatio: '9:16',
  mapStyle: 'dark',
  maptilerApiKey:
    typeof window !== 'undefined' ? window.localStorage.getItem(MAPTILER_KEY_STORAGE) || '' : '',
  routeColorMode: 'transport',
  timingMode: 'duration',
  targetDurationSec: 30,
  speedMultiplier: 1,
  autoCondense: true,
  quality: isMobileDevice() ? '720p' : '1080p',
  fps: isMobileDevice() ? 30 : 60,
  titleOverride: '',
  subtitleOverride: '',
  showLabels: true,
  showMidpointBadges: true,
  showHud: true,
  showSummary: true,
  minDistanceKm: 0,
  summaryHoldSeconds: 5.0,
};

const DURATION_PRESETS = [15, 30, 45, 60] as const;
const SPEED_PRESETS = [0.5, 1, 2, 4, 8] as const;

type MobileTab = 'upload' | 'style' | 'timeline';

export function App() {
  const tileManagerRef = useRef<MapTileManager | null>(null);
  if (!tileManagerRef.current) {
    tileManagerRef.current = new MapTileManager();
  }

  const initialSample = SAMPLE_PRESETS[0];
  const [rawJsonText, setRawJsonText] = useState<string>(() =>
    JSON.stringify(initialSample.data, null, 2)
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(initialSample.id);
  const [loadedFileNames, setLoadedFileNames] = useState<string[]>([initialSample.fileName]);
  const [parsed, setParsed] = useState<ParsedTimeline>(() =>
    parseTimelineFiles([{ fileName: initialSample.fileName, data: initialSample.data }])
  );
  const [allSegments, setAllSegments] = useState<TimelineSegment[]>(() => parsed.allSegments);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(
    () => parsed.availableYears[0] ?? 'all'
  );
  const [settings, setSettings] = useState<VideoSettings>(DEFAULT_SETTINGS);
  const [formatPref, setFormatPref] = useState<ExportFormatPreference>('auto');

  const [seekTarget, setSeekTarget] = useState<{ time: number; seq: number }>({ time: 0, seq: 0 });
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isJsonModalOpen, setIsJsonModalOpen] = useState<boolean>(false);
  const [showApiKeyBox, setShowApiKeyBox] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('upload');
  const [showInAppBanner, setShowInAppBanner] = useState<boolean>(() => isInAppBrowser());
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const iosDevice = useMemo(() => isIosDevice(), []);

  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const supportedFormats = useMemo(() => detectSupportedVideoFormats(), []);

  // Filtered segments for the selected year and min distance
  const yearSegments = useMemo(
    () => filterSegmentsByYear(allSegments, selectedYear, settings.minDistanceKm),
    [allSegments, selectedYear, settings.minDistanceKm]
  );

  // Derived title & subtitle
  const effectiveTitle = useMemo(() => {
    if (settings.titleOverride.trim()) return settings.titleOverride.trim();
    if (selectedYear === 'all') {
      if (parsed.title && /\b20\d{2}\b/.test(parsed.title)) {
        const stripped = parsed.title.replace(/\b20\d{2}\s*/g, '').trim();
        return stripped ? `전체 ${stripped}` : '전체 타임라인 기록';
      }
      return parsed.title || '전체 타임라인 기록';
    }
    if (parsed.title) {
      if (/\b20\d{2}\b/.test(parsed.title)) {
        return parsed.title.replace(/\b20\d{2}\b/, String(selectedYear));
      }
      return `${selectedYear} ${parsed.title}`;
    }
    return `${selectedYear} 나의 타임라인`;
  }, [settings.titleOverride, selectedYear, parsed.title]);

  const effectiveSubtitle = useMemo(
    () => settings.subtitleOverride.trim() || parsed.subtitle,
    [settings.subtitleOverride, parsed.subtitle]
  );

  const summary = useMemo(
    () => computeTimelineSummary(yearSegments, selectedYear, effectiveTitle, effectiveSubtitle),
    [yearSegments, selectedYear, effectiveTitle, effectiveSubtitle]
  );

  // Preview resolution (crisp 720p base in live preview for smooth 60fps; full selected quality on export)
  const previewRes = useMemo(
    () =>
      settings.aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : { width: 1280, height: 720 },
    [settings.aspectRatio]
  );

  const plan = useMemo(
    () => buildStoryboardPlan(yearSegments, settings, previewRes.width, previewRes.height),
    [yearSegments, settings, previewRes.width, previewRes.height]
  );

  const seekTo = useCallback((time: number) => {
    setSeekTarget((prev) => ({ time, seq: prev.seq + 1 }));
  }, []);

  // Identify currently active segment index in yearSegments (only updates when active leg changes!)
  const activeSegmentIndex = useMemo(() => {
    if (!activeSegmentId) return -1;
    return yearSegments.findIndex((s) => s.id === activeSegmentId);
  }, [activeSegmentId, yearSegments]);

  const loadPayloads = useCallback(
    (
      payloads: Array<{ fileName: string; data: unknown }>,
      presetId: string | null,
      rawTextForEditor?: string
    ) => {
      try {
        const result = parseTimelineFiles(payloads);
        if (result.allSegments.length === 0) {
          setUploadError(
            '유효한 이동 경로를 찾지 못했습니다. 날짜와 장소(또는 좌표)가 2개 이상 포함된 JSON인지 확인해 주세요.'
          );
          return;
        }
        setUploadError(null);
        setParsed(result);
        setAllSegments(result.allSegments);
        setSelectedYear(result.availableYears[0] ?? 'all');
        setActivePresetId(presetId);
        setLoadedFileNames(payloads.map((p) => p.fileName));
        if (rawTextForEditor !== undefined) {
          setRawJsonText(rawTextForEditor);
        } else {
          setRawJsonText(JSON.stringify(payloads[0].data, null, 2));
        }
        setSettings((prev) => ({
          ...prev,
          titleOverride: '',
          subtitleOverride: '',
          minDistanceKm: result.allSegments.length > 50 ? 1 : 0,
        }));
        seekTo(0);
        setIsPlaying(true);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'JSON 파일을 분석하지 못했습니다.');
      }
    },
    []
  );

  const handleFilesSelected = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter(
        (f) => f.name.toLowerCase().endsWith('.json') || f.type.includes('json')
      );
      if (list.length === 0) {
        setUploadError('JSON(.json) 파일만 업로드할 수 있습니다.');
        return;
      }

      try {
        const payloads: Array<{ fileName: string; data: unknown }> = [];
        let firstRaw = '';
        for (let i = 0; i < list.length; i++) {
          const text = await list[i].text();
          if (i === 0) firstRaw = text.length < 200_000 ? text : JSON.stringify(JSON.parse(text), null, 2).slice(0, 120_000);
          payloads.push({ fileName: list[i].name, data: JSON.parse(text) });
        }
        loadPayloads(payloads, null, firstRaw);
      } catch (err) {
        setUploadError(
          err instanceof Error ? `JSON 파싱 오류: ${err.message}` : '파일을 읽는 중 오류가 발생했습니다.'
        );
      }
    },
    [loadPayloads]
  );

  const handlePresetClick = (presetId: string) => {
    const preset = SAMPLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    loadPayloads([{ fileName: preset.fileName, data: preset.data }], preset.id);
  };

  const handleToggleSegment = (id: string) => {
    setAllSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const handleChangeTransport = (id: string, mode: TransportMode) => {
    setAllSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, transport: mode } : s))
    );
  };

  const handleSelectSegment = (yearIdx: number) => {
    const targetSeg = yearSegments[yearIdx];
    if (!targetSeg) return;
    const found = plan.plannedSegments.find((ps) => ps.segment.id === targetSeg.id);
    if (found) {
      setIsPlaying(false);
      // Jump to mid-animation so user immediately sees the moving line & circular transport badge
      seekTo(found.startTime + found.duration * 0.52);
    }
  };

  const handleJumpToSummary = () => {
    if (!settings.showSummary) {
      setSettings((s) => ({ ...s, showSummary: true }));
    }
    setIsPlaying(false);
    // Jump ~1.4s into summary so all staggered KPI cards & count-up animations are fully crisp
    seekTo(Math.min(plan.totalDuration, plan.summaryStart + 1.4));
  };

  const handleTogglePlay = useCallback(
    (currentTimeSec: number) => {
      if (isPlaying) {
        setIsPlaying(false);
      } else {
        if (currentTimeSec >= plan.totalDuration - 0.05) {
          seekTo(0);
        }
        setIsPlaying(true);
      }
    },
    [isPlaying, plan.totalDuration, seekTo]
  );

  const handleUserScrub = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const handlePlaybackEnded = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const handleQuickCycleTiming = () => {
    setSettings((s) => {
      if (s.timingMode === 'duration') {
        const idx = DURATION_PRESETS.indexOf(s.targetDurationSec as (typeof DURATION_PRESETS)[number]);
        const nextSec = DURATION_PRESETS[(idx + 1) % DURATION_PRESETS.length];
        return { ...s, targetDurationSec: nextSec };
      }
      const idx = SPEED_PRESETS.indexOf(s.speedMultiplier as (typeof SPEED_PRESETS)[number]);
      const nextMult = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
      return { ...s, speedMultiplier: nextMult };
    });
  };

  const handleRestart = () => {
    seekTo(0);
    setIsPlaying(true);
  };

  const handleExportVideo = async () => {
    if (plan.plannedSegments.length === 0 || exportProgress) return;
    setIsPlaying(false);

    if (lastExport?.url) {
      URL.revokeObjectURL(lastExport.url);
      setLastExport(null);
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportTimelineVideo({
        segments: yearSegments,
        summary,
        settings,
        tileManager: tileManagerRef.current!,
        formatPref,
        onProgress: setExportProgress,
        signal: controller.signal,
      });

      setLastExport(result);
      // Trigger browser file download automatically (on iOS Safari user can also tap Share/Save button)
      const a = document.createElement('a');
      a.href = result.url;
      a.download = result.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setUploadError(err instanceof Error ? err.message : '영상 생성에 실패했습니다.');
      }
    } finally {
      setExportProgress(null);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleShareSite = async () => {
    const shareUrl = window.location.href;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && isMobileDevice()) {
      try {
        await navigator.share({
          title: 'RouteReel — JSON 타임라인 경로 영상 제작기',
          text: '구글 타임라인 JSON만 넣으면 1년 이동 경로 영상을 자동으로 만들어 줘요!',
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  // Global window drag & drop support
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="app-shell"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingFile) setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
    >
      {/* Top Studio Header */}
      <header className="studio-header">
        <div className="brand-group">
          <div className="brand-mark">
            <Compass size={20} />
          </div>
          <div>
            <div className="brand-title-row">
              <h1>RouteReel</h1>
              <span className="brand-badge">TIMELINE VIDEO STUDIO</span>
            </div>
            <p className="brand-sub">
              JSON 타임라인으로 연도별 이동 경로 · 원형 이동수단 배지 · 엔딩 요약 영상을 제작하세요
            </p>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn-secondary hide-on-xs"
            onClick={handleShareSite}
            title="친구에게 링크 공유"
          >
            {linkCopied ? <Check size={15} className="success-icon" /> : <Share2 size={15} />}
            <span className="btn-label-desktop">{linkCopied ? '링크 복사됨' : '친구 공유'}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setIsJsonModalOpen(true)}
            title="JSON 파일 열기 및 기기별 이용 방법"
          >
            <FolderOpen size={16} />
            <span className="btn-label-desktop">파일 열기 · 방법</span>
            <span className="btn-label-mobile">파일 · 방법</span>
          </button>
          <button
            type="button"
            className="btn-export-cta"
            onClick={handleExportVideo}
            disabled={plan.plannedSegments.length === 0 || Boolean(exportProgress)}
          >
            <Download size={16} />
            <span className="btn-label-desktop">
              {exportProgress
                ? `렌더링 ${Math.round(exportProgress.progress * 100)}%`
                : `영상 만들기 (${settings.quality})`}
            </span>
            <span className="btn-label-mobile">
              {exportProgress ? `${Math.round(exportProgress.progress * 100)}%` : '영상 저장'}
            </span>
          </button>
        </div>
      </header>

      {/* In-App Browser Helper Banner (KakaoTalk / Instagram / Naver on mobile) */}
      {showInAppBanner && (
        <div className="inapp-banner">
          <ExternalLink size={15} className="accent-icon" />
          <span>
            앱 내 브라우저에서는 파일 선택·영상 저장이 제한될 수 있어요. 메뉴에서{' '}
            <strong>Safari / Chrome으로 열기</strong>를 눌러 주세요!
          </span>
          <button
            type="button"
            className="icon-btn-xs"
            onClick={() => setShowInAppBanner(false)}
            aria-label="닫기"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main 3-Column Studio Workspace (Adapts to Top-Preview + Bottom-Tabs on Mobile) */}
      <div className={`studio-workspace mobile-tab-${mobileTab}`}>
        {/* Mobile Tab Bar (visible only on <= 960px, positioned between preview & controls) */}
        <nav className="mobile-tab-bar" aria-label="모바일 편집 탭">
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'upload' ? 'active' : ''}`}
            onClick={() => setMobileTab('upload')}
          >
            <FileJson size={15} />
            <span>JSON · 연도</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'style' ? 'active' : ''}`}
            onClick={() => setMobileTab('style')}
          >
            <SlidersHorizontal size={15} />
            <span>지도 · 스타일</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'timeline' ? 'active' : ''}`}
            onClick={() => setMobileTab('timeline')}
          >
            <Route size={15} />
            <span>경로 ({yearSegments.length})</span>
          </button>
        </nav>

        {/* LEFT PANEL: Upload, Year Filter & Video Settings */}
        <aside className="studio-panel left-panel">
          {/* 1. JSON File Dropzone */}
          <section className="panel-section section-upload-group">
            <div className="section-head">
              <span className="section-title">
                <FileJson size={15} className="accent-icon" /> JSON 파일 불러오기
              </span>
              <span className="format-chip">{FORMAT_LABELS[parsed.sourceFormat]}</span>
            </div>

            <div
              className={`dropzone ${isDraggingFile ? 'is-dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={iosDevice ? undefined : '.json,application/json'}
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              <span className="dropzone-primary-cta">
                <FolderOpen size={16} /> 내 기기에서 JSON 파일 열기
              </span>
              <span className="dropzone-sub">
                iPhone · Android 타임라인, Google Takeout, 커스텀 JSON 지원 (드래그 가능 · 기기 내 처리)
              </span>
              {loadedFileNames.length > 0 && (
                <div className="loaded-file-pill">
                  {loadedFileNames.length === 1
                    ? loadedFileNames[0]
                    : `${loadedFileNames[0]} 외 ${loadedFileNames.length - 1}개`}
                </div>
              )}
            </div>

            <TimelineGuideTabs compact />

            {uploadError && (
              <div className="alert-box error">
                <AlertTriangle size={15} />
                <span>{uploadError}</span>
              </div>
            )}

            {parsed.warnings.length > 0 && (
              <div className="alert-box warn">
                <AlertTriangle size={15} />
                <span>{parsed.warnings[0]}</span>
              </div>
            )}

            {/* Quick Sample Presets */}
            <div className="preset-list">
              <span className="sub-label">샘플 JSON 바로 체험</span>
              <div className="preset-grid">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`preset-btn ${activePresetId === preset.id ? 'active' : ''}`}
                    onClick={() => handlePresetClick(preset.id)}
                  >
                    <div className="preset-top">
                      <strong>{preset.name}</strong>
                      <span className="preset-badge">{preset.badge}</span>
                    </div>
                    <p>{preset.description}</p>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2. Year Selector */}
          <section className="panel-section section-upload-group">
            <div className="section-head">
              <span className="section-title">
                <Calendar size={15} className="accent-icon" /> 해당 연도 선택
              </span>
            </div>
            <div className="year-pills">
              {parsed.availableYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  className={`year-pill ${selectedYear === yr ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedYear(yr);
                    seekTo(0);
                    setIsPlaying(true);
                  }}
                >
                  {yr}년
                </button>
              ))}
              {parsed.availableYears.length > 1 && (
                <button
                  type="button"
                  className={`year-pill ${selectedYear === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedYear('all');
                    seekTo(0);
                    setIsPlaying(true);
                  }}
                >
                  전체 연도
                </button>
              )}
            </div>
          </section>

          {/* 3. Video Style & Map Settings */}
          <section className="panel-section section-style-group">
            <div className="section-head">
              <span className="section-title">
                <SlidersHorizontal size={15} className="accent-icon" /> 영상 · 지도 설정
              </span>
            </div>

            {/* Aspect Ratio */}
            <div className="control-group">
              <label className="sub-label">화면 비율</label>
              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.aspectRatio === '9:16' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, aspectRatio: '9:16' }))}
                >
                  <Smartphone size={15} /> 9:16 세로
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.aspectRatio === '16:9' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, aspectRatio: '16:9' }))}
                >
                  <Monitor size={15} /> 16:9 가로
                </button>
              </div>
            </div>

            {/* Map Style (4 free key-less styles + optional free MapTiler key) */}
            <div className="control-group">
              <div className="slider-head">
                <label className="sub-label">
                  <MapIcon size={13} /> 지도 스타일 (무료)
                </label>
                <button
                  type="button"
                  className="api-key-toggle-btn"
                  onClick={() => setShowApiKeyBox((v) => !v)}
                >
                  <KeyRound size={11} />
                  {settings.maptilerApiKey.trim() ? '무료 키 적용됨' : '무료 키 연동 (선택)'}
                </button>
              </div>

              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.mapStyle === 'dark' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, mapStyle: 'dark' }))}
                >
                  <Moon size={14} /> 다크 미니멀
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.mapStyle === 'light' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, mapStyle: 'light' }))}
                >
                  <Sun size={14} /> 라이트 미니멀
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.mapStyle === 'korean' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, mapStyle: 'korean' }))}
                >
                  <Globe size={14} /> 한국어 상세
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.mapStyle === 'satellite' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, mapStyle: 'satellite' }))}
                >
                  <Satellite size={14} /> 위성 지도
                </button>
              </div>

              {showApiKeyBox && (
                <div className="api-key-box">
                  <p>
                    기본 지도 4종은 <strong>API 키·과금 없이 무료</strong>입니다. 고해상도(
                    <code>@2x</code>) 벡터 스타일을 원하면 카드 등록 없이 무료인{' '}
                    <a
                      href="https://cloud.maptiler.com/account/keys/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      MapTiler Free
                    </a>
                    (월 10만 타일 무료, 자동 과금 없음) 키를 넣을 수 있어요.
                  </p>
                  <input
                    type="password"
                    className="text-input"
                    placeholder="MapTiler 무료 API 키 입력 (비우면 기본 무료 지도)"
                    value={settings.maptilerApiKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      window.localStorage.setItem(MAPTILER_KEY_STORAGE, val);
                      setSettings((s) => ({ ...s, maptilerApiKey: val }));
                    }}
                  />
                </div>
              )}
            </div>

            {/* Video Length / Playback Speed Controls (Target Duration Fit is default) */}
            <div className="control-group timing-card">
              <div className="slider-head">
                <label className="sub-label">
                  {settings.timingMode === 'duration' ? <Timer size={13} /> : <Gauge size={13} />}
                  영상 길이 · 배속
                </label>
                <span className="slider-val">예상 {plan.totalDuration.toFixed(1)}초</span>
              </div>

              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.timingMode === 'duration' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, timingMode: 'duration' }))}
                >
                  <Timer size={14} /> 목표 시간 맞춤
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.timingMode === 'speed' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, timingMode: 'speed' }))}
                >
                  <Gauge size={14} /> 배속 조절
                </button>
              </div>

              {settings.timingMode === 'duration' ? (
                <>
                  <div className="segmented-four">
                    {DURATION_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`seg-btn ${settings.targetDurationSec === sec ? 'active' : ''}`}
                        onClick={() => setSettings((s) => ({ ...s, targetDurationSec: sec }))}
                      >
                        {sec}초
                      </button>
                    ))}
                  </div>

                  <div className="slider-subrow">
                    <span>목표 길이 직접 조절</span>
                    <strong>{settings.targetDurationSec}초</strong>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={120}
                    step={5}
                    value={settings.targetDurationSec}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, targetDurationSec: Number(e.target.value) }))
                    }
                    className="range-slider"
                  />

                  <label className="toggle-row compact-toggle">
                    <span>구간이 많으면 핵심 경로 자동 정리</span>
                    <input
                      type="checkbox"
                      checked={settings.autoCondense}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, autoCondense: e.target.checked }))
                      }
                    />
                  </label>

                  {plan.wasCondensed ? (
                    <div className="condense-notice">
                      전체 <strong>{plan.originalEnabledCount}개</strong> 중 핵심{' '}
                      <strong>{plan.plannedSegments.length}개</strong> 경로로 자동 정리됨 (엔딩
                      요약은 전체 통계 반영)
                    </div>
                  ) : (
                    <div className="timing-helper-note">
                      지정한 {settings.targetDurationSec}초에 맞춰 구간 속도와 인트로·요약 길이를
                      자동 조절합니다.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="segmented-five">
                    {SPEED_PRESETS.map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        className={`seg-btn ${settings.speedMultiplier === mult ? 'active' : ''}`}
                        onClick={() => setSettings((s) => ({ ...s, speedMultiplier: mult }))}
                      >
                        {mult}x
                      </button>
                    ))}
                  </div>

                  <div className="slider-subrow">
                    <span>세부 배속</span>
                    <strong>{settings.speedMultiplier.toFixed(1)}x</strong>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={settings.speedMultiplier}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, speedMultiplier: Number(e.target.value) }))
                    }
                    className="range-slider"
                  />
                  <div className="timing-helper-note">
                    모든 활성화 구간({plan.originalEnabledCount}개)을 {settings.speedMultiplier}배속으로
                    재생·저장합니다.
                  </div>
                </>
              )}
            </div>

            {/* Route Color Mode */}
            <div className="control-group">
              <label className="sub-label">
                <Layers size={13} /> 경로 선 스타일
              </label>
              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.routeColorMode === 'transport' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, routeColorMode: 'transport' }))}
                >
                  이동수단별 컬러
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.routeColorMode === 'gradient' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, routeColorMode: 'gradient' }))}
                >
                  시간 그라데이션
                </button>
              </div>
            </div>

            {/* Title / Subtitle Override */}
            <div className="control-group">
              <label className="sub-label">영상 제목 / 부제목</label>
              <input
                type="text"
                className="text-input"
                placeholder={effectiveTitle}
                value={settings.titleOverride}
                onChange={(e) => setSettings((s) => ({ ...s, titleOverride: e.target.value }))}
              />
              <input
                type="text"
                className="text-input"
                placeholder={effectiveSubtitle}
                value={settings.subtitleOverride}
                onChange={(e) => setSettings((s) => ({ ...s, subtitleOverride: e.target.value }))}
              />
            </div>

            {/* Min Distance Filter (Great for noisy Google Timeline logs) */}
            <div className="control-group">
              <div className="slider-head">
                <label className="sub-label">짧은 이동 필터 (최소 거리)</label>
                <span className="slider-val">
                  {settings.minDistanceKm === 0 ? '모두 표시' : `${settings.minDistanceKm} km 이상`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={settings.minDistanceKm}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, minDistanceKm: Number(e.target.value) }))
                }
                className="range-slider"
              />
            </div>

            {/* Toggles */}
            <div className="toggle-list">
              <label className="toggle-row">
                <span>선 중간 원형 이동수단 배지</span>
                <input
                  type="checkbox"
                  checked={settings.showMidpointBadges}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, showMidpointBadges: e.target.checked }))
                  }
                />
              </label>
              <label className="toggle-row">
                <span>장소 이름 라벨 표시</span>
                <input
                  type="checkbox"
                  checked={settings.showLabels}
                  onChange={(e) => setSettings((s) => ({ ...s, showLabels: e.target.checked }))}
                />
              </label>
              <label className="toggle-row">
                <span>날짜 · 누적 거리 HUD 표시</span>
                <input
                  type="checkbox"
                  checked={settings.showHud}
                  onChange={(e) => setSettings((s) => ({ ...s, showHud: e.target.checked }))}
                />
              </label>
              <label className="toggle-row">
                <span>
                  <Sparkles size={13} className="inline-icon" /> 마지막 전체 정보 요약 화면
                </span>
                <input
                  type="checkbox"
                  checked={settings.showSummary}
                  onChange={(e) => setSettings((s) => ({ ...s, showSummary: e.target.checked }))}
                />
              </label>
            </div>

            {/* Export Resolution, FPS & Format */}
            <div className="control-group export-options-box">
              <div className="slider-head">
                <label className="sub-label">
                  <Film size={13} /> 내보내기 화질 · 프레임
                </label>
                {supportedFormats.webCodecs && (
                  <span className="slider-val">무끊김 MP4 지원</span>
                )}
              </div>
              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.quality === '1080p' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, quality: '1080p' }))}
                >
                  1080p FHD
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.quality === '720p' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, quality: '720p' }))}
                >
                  720p HD
                </button>
              </div>
              <div className="segmented-two">
                <button
                  type="button"
                  className={`seg-btn ${settings.fps === 60 ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, fps: 60 }))}
                >
                  60fps (초부드러움)
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.fps === 30 ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, fps: 30 }))}
                >
                  30fps (빠른 저장)
                </button>
              </div>
              <div className="segmented-three">
                <button
                  type="button"
                  className={`seg-btn ${formatPref === 'auto' ? 'active' : ''}`}
                  onClick={() => setFormatPref('auto')}
                >
                  자동 ({supportedFormats.mp4 ? 'MP4' : 'WebM'})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${formatPref === 'mp4' ? 'active' : ''}`}
                  disabled={!supportedFormats.mp4}
                  onClick={() => setFormatPref('mp4')}
                >
                  MP4
                </button>
                <button
                  type="button"
                  className={`seg-btn ${formatPref === 'webm' ? 'active' : ''}`}
                  disabled={!supportedFormats.webm}
                  onClick={() => setFormatPref('webm')}
                >
                  WebM
                </button>
              </div>
            </div>
          </section>
        </aside>

        {/* CENTER STAGE: Live Interactive Canvas Video Preview */}
        <VideoPreviewStage
          plan={plan}
          summary={summary}
          settings={settings}
          tileManager={tileManagerRef.current}
          seekTarget={seekTarget}
          isPlaying={isPlaying}
          onActiveSegmentChange={setActiveSegmentId}
          onPlaybackEnded={handlePlaybackEnded}
          onTogglePlay={handleTogglePlay}
          onUserScrub={handleUserScrub}
          onRestart={handleRestart}
          onJumpToSummary={handleJumpToSummary}
          onQuickCycleTiming={handleQuickCycleTiming}
          exportProgress={exportProgress}
          lastExport={lastExport}
          onCancelExport={handleCancelExport}
          onDismissExport={() => setLastExport(null)}
        />

        {/* RIGHT PANEL: Parsed Timeline Segments & Quick Summary */}
        <TimelineInspector
          segments={yearSegments}
          summary={summary}
          activeSegmentIndex={activeSegmentIndex}
          wasCondensed={plan.wasCondensed}
          condensedSegmentIds={plan.condensedSegmentIds}
          onSelectSegment={handleSelectSegment}
          onToggleSegment={handleToggleSegment}
          onChangeTransport={handleChangeTransport}
          onJumpToSummary={handleJumpToSummary}
        />
      </div>

      {/* Global Drag Overlay */}
      {isDraggingFile && (
        <div className="drag-overlay">
          <div className="drag-overlay-card">
            <Upload size={44} className="accent-icon" />
            <h3>JSON 타임라인 파일을 여기에 놓으세요</h3>
            <p>구글 지도 타임라인 JSON 또는 커스텀 JSON을 자동으로 분석합니다</p>
          </div>
        </div>
      )}

      {/* JSON File Opener, Platform Guide & Optional Code Editor Modal */}
      <JsonEditorModal
        isOpen={isJsonModalOpen}
        initialText={rawJsonText}
        loadedFileNames={loadedFileNames}
        onClose={() => setIsJsonModalOpen(false)}
        onFilesSelected={handleFilesSelected}
        onApplyJson={(rawText, fileName) => {
          loadPayloads([{ fileName, data: JSON.parse(rawText) }], null, rawText);
        }}
      />
    </div>
  );
}

export default App;
