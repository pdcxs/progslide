import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import type { CommitSlide, GitCommitSummary, RepoInspect } from '../shared/types';
import { commitPayloadToSlide } from '../shared/importing';
import { api, errorMessage } from '../lib/api';

export interface ImportResult {
  info: RepoInspect;
  slides: CommitSlide[];
}

const DEFAULT_SELECTED = 5;
const MAX_SELECTED = 30;

function formatCommitDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function ImportDialog({
  mode,
  onClose,
  onImport,
}: {
  mode: 'new' | 'append';
  onClose: () => void;
  onImport: (result: ImportResult) => Promise<void> | void;
}) {
  const [path, setPath] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState<RepoInspect | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = inspecting || importing;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const sortedSelection = useMemo(() => {
    if (!info) return [] as GitCommitSummary[];
    return info.commits.filter((c) => selected.has(c.hash)).reverse();
  }, [info, selected]);

  const inspect = async () => {
    if (busy) return;
    const p = path.trim();
    if (!p) {
      setError('先粘贴一个本地 Git 仓库的文件夹路径。');
      inputRef.current?.focus();
      return;
    }
    setInspecting(true);
    setError('');
    setNotice('');
    setInfo(null);
    setSelected(new Set());
    try {
      const result = await api.inspectRepo(p);
      setInfo(result);
      setSelected(new Set(result.commits.slice(0, DEFAULT_SELECTED).map((c) => c.hash)));
      if (result.commits.length > DEFAULT_SELECTED) {
        setNotice(`默认选中最近 ${DEFAULT_SELECTED} 个提交，你可以在下面调整。`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInspecting(false);
    }
  };

  const toggle = (hash: string) => {
    if (importing) return;
    setNotice('');
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else if (next.size >= MAX_SELECTED) {
        setNotice(`一次最多导入 ${MAX_SELECTED} 个提交，可以分批追加。`);
        return prev;
      } else next.add(hash);
      return next;
    });
  };

  const selectRecent = (count: number) => {
    if (!info || importing) return;
    setNotice('');
    setSelected(new Set(info.commits.slice(0, count).map((c) => c.hash)));
  };

  const selectAll = () => {
    if (!info || importing) return;
    const take = Math.min(MAX_SELECTED, info.commits.length);
    setSelected(new Set(info.commits.slice(0, take).map((c) => c.hash)));
    if (info.commits.length > MAX_SELECTED) {
      setNotice(`一次最多导入 ${MAX_SELECTED} 个提交，已选中最近的 ${MAX_SELECTED} 个。`);
    } else setNotice('');
  };

  const doImport = async () => {
    if (!info || importing || sortedSelection.length === 0) return;
    setImporting(true);
    setError('');
    const total = sortedSelection.length;
    setProgress({ done: 0, total });
    try {
      const slides: CommitSlide[] = [];
      for (let i = 0; i < sortedSelection.length; i++) {
        const commit = sortedSelection[i];
        setProgress({ done: i, total });
        const payload = await api.getCommit(info.root, commit.hash);
        slides.push(commitPayloadToSlide(payload));
      }
      setProgress({ done: total, total });
      await onImport({ info, slides });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setImporting(false);
      setProgress({ done: 0, total: 0 });
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header className="import-head">
          <div>
            <div className="modal-eyebrow">IMPORT FROM GIT</div>
            <h2 id="import-title">{mode === 'new' ? '把你的 Git 历史带进来' : '再导入一些提交'}</h2>
            <p>读取本地仓库当前分支的提交，只读不改动仓库。导入后会自动成为可编辑的时间线。</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} disabled={busy} aria-label="关闭导入窗口">
            <X size={19} />
          </button>
        </header>

        <div className="import-body">
          <div className="import-path-label">
            <span>本地仓库路径</span>
            <span className="import-path-note">支持仓库根目录或其中的任意子文件夹</span>
          </div>
          <div className="import-path-row">
            <div className="import-path-input">
              <FolderGit2 size={17} />
              <input
                ref={inputRef}
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="例如 C:\\code\\my-project 或 /home/me/project"
                spellCheck={false}
                autoComplete="off"
                disabled={importing}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void inspect();
                }}
                aria-label="本地仓库路径"
              />
              {path && !importing && (
                <button
                  type="button"
                  className="import-clear-path"
                  aria-label="清空路径"
                  onClick={() => {
                    setPath('');
                    setError('');
                    inputRef.current?.focus();
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button type="button" className="btn btn-primary import-inspect-btn" onClick={() => void inspect()} disabled={busy}>
              {inspecting ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}
              {inspecting ? '正在读取…' : '读取提交'}
            </button>
          </div>
          {error && (
            <div className="import-error" role="alert">
              <CircleAlert size={16} />
              <span>{error}</span>
            </div>
          )}

          {!info && !inspecting && !error && (
            <div className="import-guide">
              <div className="import-guide-art" aria-hidden="true">
                <span className="g-node n1" />
                <span className="g-node n2" />
                <span className="g-node n3" />
                <span className="g-line l1" />
                <span className="g-line l2" />
                <span className="g-line l3" />
              </div>
              <div>
                <strong>提交历史会怎样变成演示？</strong>
                <p>每个被选中的提交会成为一页：左侧文件树，右侧按差异删除旧代码、敲入新代码。新增文件默认整块显示，修改的文件逐字键入。</p>
              </div>
            </div>
          )}

          {info && (
            <>
              <div className="repo-summary">
                <div className="repo-summary-icon">
                  <FolderGit2 size={20} />
                </div>
                <div className="repo-summary-main">
                  <div className="repo-summary-name">
                    {info.name}
                    {info.branch && (
                      <span className="repo-branch">
                        <GitBranch size={11} /> {info.branch}
                      </span>
                    )}
                  </div>
                  <div className="repo-summary-path" title={info.root}>
                    {info.root}
                  </div>
                </div>
                <div className="repo-summary-count">
                  最近 {info.commits.length} 条
                  {info.totalCommits > info.commits.length ? ` / 共 ${info.totalCommits} 条` : '提交'}
                </div>
              </div>

              <div className="commit-picker-head">
                <div>
                  <strong>选择要演示的提交</strong>
                  <span>
                    已选 <b>{selected.size}</b> 个{selected.size > 0 ? ' · 导入后按从旧到新排列' : ''}
                  </span>
                </div>
                <div className="commit-picker-tools">
                  <button type="button" onClick={() => selectRecent(DEFAULT_SELECTED)} disabled={importing}>
                    最近 {DEFAULT_SELECTED} 个
                  </button>
                  <button type="button" onClick={selectAll} disabled={importing}>
                    全选
                  </button>
                  <button type="button" onClick={() => { setSelected(new Set()); setNotice(''); }} disabled={importing || selected.size === 0}>
                    清空
                  </button>
                </div>
              </div>
              {notice && <div className="import-notice">{notice}</div>}
              <div className="commit-picker" role="group" aria-label="提交列表（新提交在前）">
                {info.commits.map((commit) => {
                  const checked = selected.has(commit.hash);
                  return (
                    <label key={commit.hash} className={`commit-option ${checked ? 'is-checked' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(commit.hash)}
                        disabled={importing}
                        aria-label={`选择提交 ${commit.subject}`}
                      />
                      <span className="commit-check-ui">
                        {checked && <Check size={13} strokeWidth={2.6} />}
                      </span>
                      <span className="commit-option-icon">
                        <GitCommitHorizontal size={16} />
                      </span>
                      <span className="commit-option-main">
                        <span className="commit-option-subject">{commit.subject || '（无提交说明）'}</span>
                        <span className="commit-option-meta">
                          <span className="commit-option-hash">{commit.shortHash}</span>
                          <span>{commit.author}</span>
                          <i />
                          <span>{formatCommitDate(commit.date)}</span>
                          {commit.hash === info.head && <em>HEAD</em>}
                          {commit.parents.length > 1 && <em className="is-merge">merge</em>}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <footer className="import-foot">
          {importing ? (
            <div className="import-progress">
              <div className="import-progress-track">
                <div
                  className="import-progress-fill"
                  style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                />
              </div>
              <span>
                正在读取提交 {Math.min(progress.total, progress.done + 1)} / {progress.total}…
              </span>
            </div>
          ) : (
            <span className="import-foot-hint">每页都可以继续编辑，也可以随时添加终端、文字和 Canvas。</span>
          )}
          <div className="import-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void doImport()}
              disabled={busy || !info || sortedSelection.length === 0}
            >
              {importing ? <LoaderCircle size={16} className="spin" /> : <GitCommitHorizontal size={16} />}
              {importing ? '正在导入…' : `导入所选 ${sortedSelection.length} 个提交`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
