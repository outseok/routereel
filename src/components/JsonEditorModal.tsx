import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CUSTOM_JSON_TEMPLATE } from '../data/sampleTimelines';
import { isIosDevice } from '../engine/VideoExporter';
import { TimelineGuideTabs } from './TimelineGuideTabs';

interface Props {
  isOpen: boolean;
  initialText: string;
  loadedFileNames: string[];
  onClose: () => void;
  onFilesSelected: (files: FileList | File[]) => Promise<void> | void;
  onApplyJson: (rawText: string, fileName: string) => void;
}

export const JsonEditorModal: React.FC<Props> = ({
  isOpen,
  initialText,
  loadedFileNames,
  onClose,
  onFilesSelected,
  onApplyJson,
}) => {
  const [activeTab, setActiveTab] = useState<'file' | 'code'>('file');
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const modalFileInputRef = useRef<HTMLInputElement | null>(null);
  const ios = isIosDevice();

  useEffect(() => {
    if (isOpen) {
      setText(initialText);
      setError(null);
      setActiveTab('file');
    }
  }, [isOpen, initialText]);

  if (!isOpen) return null;

  const handleOpenFiles = async (files: FileList | File[]) => {
    setError(null);
    await onFilesSelected(files);
    onClose();
  };

  const handleApplyCode = () => {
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
      <div
        className="modal-shell"
        role="dialog"
        aria-modal="true"
        aria-label="JSON 파일 열기 및 기기별 이용 방법"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <FolderOpen size={20} className="accent-icon" />
            <div>
              <h3>JSON 파일 열기 · 기기별 이용 방법</h3>
              <p>붙여넣기 없이 기기에 저장된 JSON 파일을 바로 열어 불러올 수 있습니다.</p>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        {/* File-first vs Optional Code Editor Tab Bar */}
        <div className="modal-tab-strip">
          <button
            type="button"
            className={`modal-tab-btn ${activeTab === 'file' ? 'active' : ''}`}
            onClick={() => setActiveTab('file')}
          >
            <FolderOpen size={15} /> 내 파일 열기 · 기기별 가이드
          </button>
          <button
            type="button"
            className={`modal-tab-btn ${activeTab === 'code' ? 'active' : ''}`}
            onClick={() => setActiveTab('code')}
          >
            <Code2 size={15} /> JSON 코드 직접 보기 · 수정
          </button>
        </div>

        <div className="modal-body">
          <input
            ref={modalFileInputRef}
            type="file"
            accept={ios ? undefined : '.json,application/json'}
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleOpenFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          {activeTab === 'file' ? (
            <>
              <div
                className={`modal-file-dropcard ${isDragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleOpenFiles(e.dataTransfer.files);
                  }
                }}
              >
                <Upload size={26} className="accent-icon" />
                <div className="modal-file-dropcopy">
                  <strong>기기에서 JSON 파일 선택하기</strong>
                  <span>
                    iPhone(<code>location-history.json</code>), Android(<code>Timeline.json</code>),
                    Google Takeout 월별 JSON, 커스텀 JSON 모두 지원
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => modalFileInputRef.current?.click()}
                >
                  <FolderOpen size={16} /> 내 파일 열기
                </button>
                {loadedFileNames.length > 0 && (
                  <div className="loaded-file-pill">
                    현재 불러온 파일:{' '}
                    {loadedFileNames.length === 1
                      ? loadedFileNames[0]
                      : `${loadedFileNames[0]} 외 ${loadedFileNames.length - 1}개`}
                  </div>
                )}
              </div>

              <TimelineGuideTabs
                onOpenFilePicker={() => modalFileInputRef.current?.click()}
              />
            </>
          ) : (
            <>
              <div className="editor-toolbar">
                <span className="editor-label">
                  <FileJson size={15} /> JSON 코드 직접 편집 (선택)
                </span>
                <div className="editor-actions">
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => modalFileInputRef.current?.click()}
                  >
                    <FolderOpen size={14} /> 파일에서 불러오기
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => {
                      setText(CUSTOM_JSON_TEMPLATE);
                      setError(null);
                    }}
                  >
                    <Sparkles size={14} /> 기본 템플릿 채우기
                  </button>
                  <button type="button" className="btn-ghost-sm" onClick={handleCopyTemplate}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? '복사됨' : '템플릿 복사'}
                  </button>
                  <button type="button" className="btn-ghost-sm" onClick={handleDownloadTemplate}>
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
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            닫기
          </button>
          {activeTab === 'code' && (
            <button type="button" className="btn-primary" onClick={handleApplyCode}>
              수정한 JSON 적용하기
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
