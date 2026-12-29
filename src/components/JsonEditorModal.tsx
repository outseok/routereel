import React, { useEffect, useState } from 'react';
import { Code2, Copy, Check, Download, FileJson, Sparkles, X } from 'lucide-react';
import { CUSTOM_JSON_TEMPLATE } from '../data/sampleTimelines';

interface Props {
  isOpen: boolean;
  initialText: string;
  onClose: () => void;
  onApplyJson: (rawText: string, fileName: string) => void;
}

export const JsonEditorModal: React.FC<Props> = ({
  isOpen,
  initialText,
  onClose,
  onApplyJson,
}) => {
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setText(initialText);
      setError(null);
    }
  }, [isOpen, initialText]);

  if (!isOpen) return null;

  const handleApply = () => {
    try {
      JSON.parse(text);
      setError(null);
      onApplyJson(text, 'custom-edited.json');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? `JSON 문법 오류: ${err.message}` : '올바른 JSON 형식이 아닙니다.');
    }
  };

  const handleCopyTemplate = async () => {
    await navigator.clipboard.writeText(CUSTOM_JSON_TEMPLATE);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([CUSTOM_JSON_TEMPLATE], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'timeline-sample-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-shell" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <Code2 size={20} className="accent-icon" />
            <div>
              <h3>JSON 직접 편집 · 형식 가이드</h3>
              <p>구글 지도 타임라인 JSON 또는 커스텀 JSON을 붙여넣고 바로 적용할 수 있습니다.</p>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="json-guide-box">
            <div className="guide-item">
              <strong>1. 커스텀 JSON 형식</strong>
              <p>
                <code>stops</code> 배열에 <code>name</code>, <code>date</code>,{' '}
                <code>transport</code>(flight/train/subway/car/bus/ferry/bike/walk 또는 한글{' '}
                “비행기”, “KTX”, “자동차” 등), <code>lat</code>/<code>lng</code>,{' '}
                <code>note</code>를 적습니다. 주요 도시는 좌표 없이 이름만 써도 자동 인식됩니다.
              </p>
            </div>
            <div className="guide-item">
              <strong>2. 구글 지도 타임라인 JSON</strong>
              <p>
                스마트폰 구글 지도 앱 → 프로필 → <em>내 타임라인</em> → 설정 →{' '}
                <em>타임라인 데이터 내보내기</em>로 받은 <code>Timeline.json</code>(
                <code>semanticSegments</code>) 및 기존 Google Takeout(<code>timelineObjects</code>,{' '}
                <code>Records.json</code>)을 그대로 넣을 수 있습니다.
              </p>
            </div>
          </div>

          <div className="editor-toolbar">
            <span className="editor-label">
              <FileJson size={15} /> JSON 코드
            </span>
            <div className="editor-actions">
              <button
                className="btn-ghost-sm"
                onClick={() => {
                  setText(CUSTOM_JSON_TEMPLATE);
                  setError(null);
                }}
              >
                <Sparkles size={14} /> 기본 템플릿 채우기
              </button>
              <button className="btn-ghost-sm" onClick={handleCopyTemplate}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? '복사됨' : '템플릿 복사'}
              </button>
              <button className="btn-ghost-sm" onClick={handleDownloadTemplate}>
                <Download size={14} /> 템플릿 파일 저장
              </button>
            </div>
          </div>

          <textarea
            className="json-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            spellCheck={false}
          />

          {error && <div className="error-banner">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            취소
          </button>
          <button className="btn-primary" onClick={handleApply}>
            타임라인에 적용하기
          </button>
        </div>
      </div>
    </div>
  );
};
