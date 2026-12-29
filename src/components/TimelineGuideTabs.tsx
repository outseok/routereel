import React, { useState } from 'react';
import {
  Apple,
  Download,
  FolderOpen,
  Globe,
  Info,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { CUSTOM_JSON_TEMPLATE } from '../data/sampleTimelines';
import { isIosDevice, isMobileDevice } from '../engine/VideoExporter';

type PlatformMode = 'mobile' | 'web';
type MobileOs = 'ios' | 'android';

interface Props {
  compact?: boolean;
  onOpenFilePicker?: () => void;
}

export const TimelineGuideTabs: React.FC<Props> = ({ compact = false, onOpenFilePicker }) => {
  const [platform, setPlatform] = useState<PlatformMode>(() =>
    isMobileDevice() ? 'mobile' : 'web'
  );
  const [mobileOs, setMobileOs] = useState<MobileOs>(() => (isIosDevice() ? 'ios' : 'android'));

  const handleDownloadSample = () => {
    const blob = new Blob([CUSTOM_JSON_TEMPLATE], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'timeline-sample-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`guide-tabs-card ${compact ? 'is-compact' : ''}`}>
      <div className="guide-tabs-header">
        <span className="guide-tabs-title">내 타임라인 파일 가져오는 방법</span>
        <div className="guide-platform-switch" role="tablist" aria-label="이용 환경 선택">
          <button
            type="button"
            role="tab"
            aria-selected={platform === 'mobile'}
            className={`guide-plat-btn ${platform === 'mobile' ? 'active' : ''}`}
            onClick={() => setPlatform('mobile')}
          >
            <Smartphone size={14} /> {compact ? '모바일' : '모바일에서 하기'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={platform === 'web'}
            className={`guide-plat-btn ${platform === 'web' ? 'active' : ''}`}
            onClick={() => setPlatform('web')}
          >
            <Monitor size={14} /> {compact ? '인터넷 (PC)' : '인터넷(PC)에서 하기'}
          </button>
        </div>
      </div>

      {platform === 'mobile' ? (
        <div className="guide-body">
          {/* Apple iOS vs Android selector */}
          <div className="guide-os-switch" role="tablist" aria-label="모바일 기기 선택">
            <button
              type="button"
              role="tab"
              aria-selected={mobileOs === 'ios'}
              className={`guide-os-btn ${mobileOs === 'ios' ? 'active' : ''}`}
              onClick={() => setMobileOs('ios')}
            >
              <Apple size={14} /> 애플 (iPhone)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileOs === 'android'}
              className={`guide-os-btn ${mobileOs === 'android' ? 'active' : ''}`}
              onClick={() => setMobileOs('android')}
            >
              <Smartphone size={14} /> 안드로이드 (갤럭시)
            </button>
          </div>

          {mobileOs === 'ios' ? (
            <div className="guide-steps-wrap">
              <div className="guide-file-chip">생성 파일명: location-history.json</div>
              <ol className="guide-step-list">
                <li>
                  아이폰에서 <strong>Google 지도 앱</strong>을 열고 오른쪽 위{' '}
                  <strong>프로필 사진</strong>을 눌러요.
                </li>
                <li>
                  <strong>설정</strong> → <strong>개인 콘텐츠</strong>(또는{' '}
                  <strong>위치 및 개인정보 보호</strong>)로 들어가요.
                </li>
                <li>
                  아래로 내려 <strong>타임라인 데이터 내보내기</strong>를 누른 뒤 공유 창에서{' '}
                  <strong>파일에 저장</strong>(나의 iPhone / 다운로드)을 선택해요.
                </li>
                <li>
                  <strong>Safari</strong>에서 아래 <strong>내 파일 열기</strong> 버튼을 눌러 방금
                  저장한 <code>location-history.json</code> 파일을 선택하면 끝!
                </li>
              </ol>
              <div className="guide-tip">
                <Info size={13} />
                <span>
                  카카오톡 앱 안에서 열었다면 파일 선택·영상 저장이 막힐 수 있어요.{' '}
                  <strong>Safari로 열기</strong> 후 이용해 주세요.
                </span>
              </div>
            </div>
          ) : (
            <div className="guide-steps-wrap">
              <div className="guide-file-chip">생성 파일명: Timeline.json</div>
              <ol className="guide-step-list">
                <li>
                  Google 지도 앱이 아니라 휴대폰 기본 <strong>설정 앱</strong>을 열어요.
                </li>
                <li>
                  <strong>위치</strong> → <strong>위치 서비스</strong> → <strong>타임라인</strong>을
                  눌러요. <em>(설정 검색창에 “타임라인” 검색 가능)</em>
                </li>
                <li>
                  <strong>타임라인 데이터 내보내기</strong> → <strong>계속</strong>을 누르고{' '}
                  <code>Download(다운로드)</code> 폴더에 저장해요.
                </li>
                <li>
                  <strong>Chrome</strong>에서 아래 <strong>내 파일 열기</strong> 버튼을 눌러{' '}
                  <code>Timeline.json</code> 파일을 선택하면 바로 영상이 만들어져요!
                </li>
              </ol>
              <div className="guide-tip">
                <Info size={13} />
                <span>
                  갤럭시/안드로이드에서는 카카오톡 내 브라우저 대신 <strong>Chrome</strong>에서 열면
                  파일 선택과 영상 저장이 가장 안정적이에요.
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="guide-body">
          <div className="guide-steps-wrap">
            <div className="guide-web-block">
              <strong>
                <Globe size={13} /> 방법 1. 폰에서 뽑은 구글 타임라인 JSON을 PC에서 열기 (추천)
              </strong>
              <ol className="guide-step-list">
                <li>
                  구글 타임라인은 기기에 직접 저장되므로, 먼저 스마트폰에서 위{' '}
                  <strong>모바일에서 하기(애플/안드로이드)</strong> 방법으로 JSON 파일을 저장해요.
                </li>
                <li>
                  저장한 <code>Timeline.json</code> 또는 <code>location-history.json</code>을{' '}
                  <strong>AirDrop · 구글 드라이브 · 카카오톡 나에게 보내기 · USB</strong>로 PC에
                  옮겨요.
                </li>
                <li>
                  PC 브라우저에서 <strong>내 파일 열기</strong> 버튼을 누르거나 화면에 파일을 끌어다
                  놓으면 바로 경로가 그려져요!
                </li>
              </ol>
            </div>

            <div className="guide-web-block">
              <strong>방법 2. 예전 Google Takeout 백업 / 직접 만든 JSON 열기</strong>
              <p className="guide-sub-p">
                기존에 저장해 둔 Google Takeout(<code>Semantic Location History</code> 월별 JSON
                여러 개 동시 선택 가능 / <code>Records.json</code>)이나 커스텀 여행 JSON 파일도{' '}
                <strong>내 파일 열기</strong>로 바로 불러올 수 있어요.
              </p>
              <button type="button" className="btn-ghost-sm" onClick={handleDownloadSample}>
                <Download size={13} /> 커스텀 JSON 샘플 파일 내려받기
              </button>
            </div>
          </div>
        </div>
      )}

      {onOpenFilePicker && (
        <button type="button" className="guide-open-file-cta" onClick={onOpenFilePicker}>
          <FolderOpen size={16} /> 내 기기에서 JSON 파일 열기
        </button>
      )}
    </div>
  );
};
