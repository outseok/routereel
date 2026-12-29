import React, { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  MapPin,
  Route,
  Sparkles,
} from 'lucide-react';
import {
  TimelineSegment,
  TimelineSummary,
  TransportMode,
} from '../types/timeline';
import { formatDateKR, formatDistance } from '../utils/geo';
import { TRANSPORT_META, TRANSPORT_MODES } from '../utils/transport';
import { TransportBadgeIcon } from './TransportBadgeIcon';

interface Props {
  segments: TimelineSegment[];
  summary: TimelineSummary;
  activeSegmentIndex: number;
  wasCondensed: boolean;
  condensedSegmentIds: Set<string>;
  onSelectSegment: (index: number) => void;
  onToggleSegment: (id: string) => void;
  onChangeTransport: (id: string, mode: TransportMode) => void;
  onJumpToSummary: () => void;
}

export const TimelineInspector: React.FC<Props> = ({
  segments,
  summary,
  activeSegmentIndex,
  wasCondensed,
  condensedSegmentIds,
  onSelectSegment,
  onToggleSegment,
  onChangeTransport,
  onJumpToSummary,
}) => {
  const [editingModeId, setEditingModeId] = useState<string | null>(null);

  return (
    <aside className="studio-panel right-panel">
      {/* Live Summary Card Preview */}
      <div className="panel-section summary-mini-card">
        <div className="section-head">
          <span className="section-title">
            <Sparkles size={15} className="accent-icon" /> 엔딩 요약 정보
          </span>
          <button className="link-btn" onClick={onJumpToSummary}>
            요약 화면 보기 →
          </button>
        </div>

        <div className="mini-kpi-grid">
          <div className="mini-kpi">
            <span className="mini-kpi-label">총 이동 거리</span>
            <strong className="mini-kpi-value">
              {Math.round(summary.totalDistanceKm).toLocaleString('ko-KR')} km
            </strong>
          </div>
          <div className="mini-kpi">
            <span className="mini-kpi-label">이동 / 장소</span>
            <strong className="mini-kpi-value">
              {summary.totalSegments}회 · {summary.uniquePlacesCount}곳
            </strong>
          </div>
        </div>

        {summary.transportStats.length > 0 && (
          <div className="mini-transport-list">
            {summary.transportStats.slice(0, 5).map((st) => (
              <div key={st.mode} className="mini-transport-pill">
                <TransportBadgeIcon mode={st.mode} size={22} />
                <span className="mini-tr-name">{TRANSPORT_META[st.mode].shortLabel}</span>
                <span className="mini-tr-meta">
                  {st.count}회 · {Math.round(st.percentage)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Segment List */}
      <div className="panel-section segment-list-section">
        <div className="section-head">
          <span className="section-title">
            <Route size={15} className="accent-icon" /> 경로 타임라인 ({segments.length})
          </span>
          <span className="section-hint">원 클릭 시 이동수단 변경</span>
        </div>

        {wasCondensed && (
          <div className="condense-notice">
            목표 시간에 맞춰 핵심 <strong>{condensedSegmentIds.size}개</strong> 구간만 지도
            애니메이션으로 재생되며, 전체 <strong>{segments.length}개</strong> 기록은 엔딩 요약에
            모두 집계됩니다.
          </div>
        )}

        {segments.length === 0 ? (
          <div className="empty-list">
            <MapPin size={24} />
            <p>선택한 연도에 표시할 이동 경로가 없습니다.</p>
          </div>
        ) : (
          <div className="segment-scroll">
            {segments.map((seg, idx) => {
              const isCurrent = idx === activeSegmentIndex;
              const isOpenPicker = editingModeId === seg.id;
              const isSkippedByCondense = wasCondensed && seg.enabled && !condensedSegmentIds.has(seg.id);

              return (
                <div
                  key={seg.id}
                  className={`segment-row ${isCurrent ? 'is-active' : ''} ${!seg.enabled ? 'is-disabled' : ''} ${isSkippedByCondense ? 'is-condensed-skip' : ''}`}
                >
                  <div className="segment-row-main">
                    <button
                      type="button"
                      className="mode-circle-trigger"
                      title="이동수단 변경"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingModeId(isOpenPicker ? null : seg.id);
                      }}
                    >
                      <TransportBadgeIcon mode={seg.transport} size={32} active={isCurrent} />
                    </button>

                    <div
                      className="segment-info"
                      onClick={() => onSelectSegment(idx)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onSelectSegment(idx);
                      }}
                    >
                      <div className="segment-route-line">
                        <span className="seg-place">{seg.from.name}</span>
                        <span className="seg-arrow">→</span>
                        <span className="seg-place">{seg.to.name}</span>
                      </div>
                      <div className="segment-sub-line">
                        <span>{formatDateKR(seg.startDate, false)}</span>
                        <span>·</span>
                        <span style={{ color: TRANSPORT_META[seg.transport].color }}>
                          {TRANSPORT_META[seg.transport].shortLabel}
                        </span>
                        <span>·</span>
                        <span>{formatDistance(seg.distanceKm)}</span>
                      </div>
                      {seg.note && <div className="segment-note">{seg.note}</div>}
                    </div>

                    <button
                      type="button"
                      className="icon-toggle-btn"
                      title={seg.enabled ? '영상에서 숨기기' : '영상에 포함하기'}
                      onClick={() => onToggleSegment(seg.id)}
                    >
                      {seg.enabled ? <Eye size={15} /> : <EyeOff size={15} />}
                    </button>
                  </div>

                  {isOpenPicker && (
                    <div className="mode-picker-grid">
                      {TRANSPORT_MODES.map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`mode-pick-chip ${seg.transport === m ? 'selected' : ''}`}
                          onClick={() => {
                            onChangeTransport(seg.id, m);
                            setEditingModeId(null);
                          }}
                        >
                          <TransportBadgeIcon mode={m} size={20} active={seg.transport === m} />
                          <span>{TRANSPORT_META[m].shortLabel}</span>
                          {seg.transport === m && <Check size={12} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
