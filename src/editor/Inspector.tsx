import {
  ArrowDown,
  ArrowUp,
  Code2,
  Copy,
  GitBranch,
  GitCommitHorizontal,
  Layers,
  Terminal,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  AnimationDefaults,
  CanvasSlide,
  CommitFile,
  CommitMetaDisplay,
  CommitCornerDisplay,
  CommitCornerMode,
  CommitSlide,
  DeleteMode,
  EntranceAnimation,
  FileTypingMode,
  PauseMode,
  ProjectFonts,
  ProjectFontSizes,
  Slide,
  TerminalSlide,
  TerminalCommand,
  TextRevealEffect,
  TextSlide,
  TypingMode,
} from '../shared/types';
import {
  DEFAULT_FOOTER_TEXT,
  DEFAULT_PAGE_NUMBER_FORMAT,
  DEFAULT_COMMIT_CORNER_TEMPLATE,
  DEFAULT_TEXT_EYEBROWS,
  DELETE_MODE_LABEL,
  ENTRANCE_LABEL,
  PAUSE_MODE_LABEL,
  SLIDE_KIND_LABEL,
  clampTypingSpeed,
  resolveCommitMetaDisplay,
  resolveCommitCornerDisplay,
  resolveTerminalCommands,
  resolveTextEyebrow,
} from '../shared/types';
import { baseName } from '../shared/program';
import { markdownUnits } from '../shared/markdownBlocks';
import {
  DEFAULT_PROJECT_FONT_SIZES,
  PROJECT_FONT_SIZE_LIMITS,
  resolveProjectFonts,
  resolveProjectFontSizes,
  sanitizeFontFamily,
} from '../shared/fonts';
import { CANVAS_TEMPLATES } from '../shared/canvasTemplates';
import { ENTRANCE_OPTIONS, fileStatusLabel, uid } from '../shared/defaults';
import type { Appearance, ThemeFamilyId } from '../shared/themes';
import {
  THEME_FAMILIES,
  getThemeFamily,
  getThemeLabel,
  isThemeFamilyId,
  themeSwatches,
} from '../shared/themes';
import { Field, OverrideRange, RangeControl, Segmented, Toggle } from './controls';

const KIND_ICON = {
  commit: GitCommitHorizontal,
  terminal: Terminal,
  text: Type,
  canvas: Code2,
} as const;

const PAUSE_HELP: Record<PauseMode, string> = {
  line: '每敲完一行新代码后暂停，按空格再敲下一行。',
  function: '完成一个函数内的修改后暂停，按空格继续；顶层代码按改动段落暂停。',
  file: '每个文件展示完成后暂停，按空格再进入下一个文件。',
  hunk: '每个差异块（hunk）展示完成后暂停，按空格继续；同一 hunk 内的改动连续完成。',
};

const TYPING_HELP: Record<TypingMode, string> = {
  auto: '新增文件整块显示，修改的文件逐字键入。',
  typing: '所有文件都逐字录入，新增文件也会被敲出来。',
  instant: '所有文件直接显示最终内容，不做逐字动画。',
};

const FILE_MODE_LABEL: Record<FileTypingMode, string> = {
  inherit: '默认',
  typing: '逐字',
  instant: '整块',
};

const COMMIT_META_TOGGLES: Array<{
  key: 'showAuthor' | 'showDate' | 'showFileCount' | 'showHash' | 'showPacing';
  label: string;
  ariaLabel: string;
}> = [
  { key: 'showAuthor', label: '作者与头像', ariaLabel: '显示作者与头像' },
  { key: 'showDate', label: '日期', ariaLabel: '显示日期' },
  { key: 'showFileCount', label: '文件数量', ariaLabel: '显示文件数量' },
  { key: 'showHash', label: '提交哈希', ariaLabel: '显示提交哈希' },
  { key: 'showPacing', label: '断点提示', ariaLabel: '显示断点提示' },
];

export interface InspectorProps {
  slide: Slide;
  index: number;
  total: number;
  theme: ThemeFamilyId;
  appearance: Appearance;
  onThemeChange: (theme: ThemeFamilyId) => void;
  onAppearanceChange: (appearance: Appearance) => void;
  defaults: AnimationDefaults;
  onDefaultsChange: (patch: Partial<AnimationDefaults>) => void;
  fonts?: ProjectFonts;
  onFontsChange: (patch: Partial<ProjectFonts>) => void;
  fontSizes?: ProjectFontSizes;
  onFontSizesChange: (patch: Partial<ProjectFontSizes>) => void;
  footerText?: string;
  onFooterTextChange: (footerText: string | undefined) => void;
  topLeftText?: string;
  onTopLeftTextChange: (text: string | undefined) => void;
  topRightText?: string;
  onTopRightTextChange: (text: string | undefined) => void;
  showPageNumber?: boolean;
  onShowPageNumberChange: (show: boolean) => void;
  pageNumberFormat?: string;
  onPageNumberFormatChange: (format: string | undefined) => void;
  onChange: (next: Slide) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSplit: () => void;
  canMergeNext: boolean;
  onMergeNext: () => void;
}

export function Inspector({
  slide,
  index,
  total,
  theme,
  appearance,
  onThemeChange,
  onAppearanceChange,
  defaults,
  onDefaultsChange,
  fonts,
  onFontsChange,
  fontSizes,
  onFontSizesChange,
  footerText,
  onFooterTextChange,
  topLeftText,
  onTopLeftTextChange,
  topRightText,
  onTopRightTextChange,
  showPageNumber,
  onShowPageNumberChange,
  pageNumberFormat,
  onPageNumberFormatChange,
  onChange,
  onDelete,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onSplit,
  canMergeNext,
  onMergeNext,
}: InspectorProps) {
  const Icon = KIND_ICON[slide.kind];
  return (
    <aside className="inspector" aria-label="幻灯片属性">
      <div className="inspector-head">
        <div>
          <div className="inspector-eyebrow">INSPECTOR</div>
          <h2>幻灯片属性</h2>
        </div>
        <div className="inspector-order">
          <button
            type="button"
            className="icon-square"
            onClick={onMoveUp}
            disabled={index === 0}
            title="上移一页"
            aria-label="上移一页"
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-square"
            onClick={onMoveDown}
            disabled={index === total - 1}
            title="下移一页"
            aria-label="下移一页"
          >
            <ArrowDown size={15} />
          </button>
        </div>
      </div>
      <div className={`inspector-kind kind-${slide.kind}`}>
        <span className="kind-icon"><Icon size={14} strokeWidth={1.9} /></span>
        <span>{SLIDE_KIND_LABEL[slide.kind]}</span>
        <i>第 {index + 1} 页 / 共 {total} 页</i>
      </div>
      <div className="inspector-scroll">
        <ThemeControls
          theme={theme}
          appearance={appearance}
          onThemeChange={onThemeChange}
          onAppearanceChange={onAppearanceChange}
        />
        <DefaultsControls defaults={defaults} onDefaultsChange={onDefaultsChange} />
        <FontControls
          fonts={fonts}
          onFontsChange={onFontsChange}
          fontSizes={fontSizes}
          onFontSizesChange={onFontSizesChange}
        />
        <FooterBrandControls
          footerText={footerText}
          onFooterTextChange={onFooterTextChange}
          topLeftText={topLeftText}
          onTopLeftTextChange={onTopLeftTextChange}
          topRightText={topRightText}
          onTopRightTextChange={onTopRightTextChange}
          showPageNumber={showPageNumber}
          onShowPageNumberChange={onShowPageNumberChange}
          pageNumberFormat={pageNumberFormat}
          onPageNumberFormatChange={onPageNumberFormatChange}
        />
        <section className="panel-section start-gate-section" aria-label="首段动画设置">
          <div className="focus-lens-row">
            <div>
              <span className="ui-field-label">首段动画前等待空格</span>
              <p className="focus-lens-help">
                开启后，放映进入本页会停在初始画面，按 <kbd>Space</kbd> 才开始第一段动画；编辑器里点「播放」立即开始。
              </p>
            </div>
            <Toggle
              checked={slide.startOnSpace === true}
              onChange={(checked) => onChange({ ...slide, startOnSpace: checked } as Slide)}
              ariaLabel="首段动画前等待空格"
            />
          </div>
        </section>
        {slide.kind === 'commit' && (
          <CommitFields
            slide={slide}
            defaults={defaults}
            onChange={onChange}
            onSplit={onSplit}
            canMergeNext={canMergeNext}
            onMergeNext={onMergeNext}
            onSkipCommit={onDelete}
          />
        )}
        {slide.kind === 'terminal' && (
          <TerminalFields slide={slide} onChange={onChange} defaults={defaults} />
        )}
        {slide.kind === 'text' && <TextFields slide={slide} onChange={onChange} />}
        {slide.kind === 'canvas' && <CanvasFields slide={slide} onChange={onChange} />}
      </div>
      <div className="inspector-foot">
        <button type="button" className="btn btn-ghost inspector-duplicate" onClick={onDuplicate}>
          <Copy size={15} />
          复制此页
        </button>
        <button type="button" className="btn btn-danger-ghost" onClick={onDelete}>
          <Trash2 size={15} />
          {slide.kind === 'commit' ? '跳过此提交' : '删除此页'}
        </button>
      </div>
    </aside>
  );
}

function ThemeControls({
  theme,
  appearance,
  onThemeChange,
  onAppearanceChange,
}: {
  theme: ThemeFamilyId;
  appearance: Appearance;
  onThemeChange: (theme: ThemeFamilyId) => void;
  onAppearanceChange: (appearance: Appearance) => void;
}) {
  const family = getThemeFamily(theme);
  const swatches = themeSwatches(theme, appearance);
  return (
    <section className="theme-panel" aria-label="项目主题设置">
      <div className="theme-panel-head">
        <div>
          <div className="theme-panel-eyebrow">PROJECT THEME</div>
          <div className="theme-panel-title">项目主题</div>
        </div>
        <span className="theme-panel-current">{getThemeLabel(theme, appearance)}</span>
      </div>
      <Field label="配色主题">
        <select
          className="ps-select"
          value={theme}
          aria-label="项目配色主题"
          onChange={(e) => {
            if (isThemeFamilyId(e.target.value)) onThemeChange(e.target.value);
          }}
        >
          {THEME_FAMILIES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="theme-panel-row">
        <span className="ui-field-label">明暗</span>
        <Segmented<Appearance>
          value={appearance}
          onChange={onAppearanceChange}
          ariaLabel="明暗外观"
          options={[
            { value: 'dark', label: '深色' },
            { value: 'light', label: '浅色' },
          ]}
        />
        <span className="theme-swatches" aria-hidden="true">
          {swatches.map((color, i) => (
            <i key={i} style={{ background: color }} />
          ))}
        </span>
      </div>
      <p className="theme-panel-hint">{family.note}。应用于所有幻灯片、总览与放映。</p>
    </section>
  );
}

function FontControls({
  fonts,
  onFontsChange,
  fontSizes,
  onFontSizesChange,
}: {
  fonts?: ProjectFonts;
  onFontsChange: (patch: Partial<ProjectFonts>) => void;
  fontSizes?: ProjectFontSizes;
  onFontSizesChange: (patch: Partial<ProjectFontSizes>) => void;
}) {
  const resolved = resolveProjectFonts(fonts);
  const resolvedSizes = resolveProjectFontSizes(fontSizes);
  const customSizes =
    resolvedSizes.code !== DEFAULT_PROJECT_FONT_SIZES.code ||
    resolvedSizes.ui !== DEFAULT_PROJECT_FONT_SIZES.ui ||
    resolvedSizes.markdown !== DEFAULT_PROJECT_FONT_SIZES.markdown;
  const custom = Boolean(resolved.ui || resolved.code) || customSizes;
  return (
    <section className="panel-section fonts-panel" aria-label="项目字体设置">
      <div className="section-title-row">
        <div className="section-title">项目字体与字号 · 全局统一</div>
        <button
          type="button"
          className="fonts-reset-btn"
          disabled={!custom}
          onClick={() => {
            onFontsChange({ ui: '', code: '' });
            onFontSizesChange({ code: undefined, ui: undefined, markdown: undefined });
          }}
        >
          恢复默认
        </button>
      </div>
      <p className="field-help">
        字体和字号都是项目级设置，对本项目的全部幻灯片统一生效（提交页、终端页、文本页及放映界面），不能按页单独覆盖。字体可填本机已安装的字体名（可写多个，用逗号分隔），缺失时会自动回退到内置字体。编辑器工作台本身保持原字体。
      </p>
      <Field label="界面与正文" hint="例如 Fira Sans、Inter 或「思源黑体」。留空使用内置 Manrope。">
        <input
          className="ps-input"
          value={fonts?.ui ?? ''}
          list="progslide-ui-font-options"
          onChange={(e) => onFontsChange({ ui: e.target.value })}
          onBlur={(e) => onFontsChange({ ui: sanitizeFontFamily(e.target.value) })}
          placeholder="Manrope（默认）"
          aria-label="自定义正文字体"
          maxLength={160}
          spellCheck={false}
        />
        <datalist id="progslide-ui-font-options">
          {['Manrope', 'Inter', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', 'Georgia', 'serif'].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>
      <Field label="代码字体" hint="例如 Fira Code、Cascadia Code、Consolas。留空使用内置 JetBrains Mono；建议选择等宽字体。">
        <input
          className="ps-input"
          value={fonts?.code ?? ''}
          list="progslide-code-font-options"
          onChange={(e) => onFontsChange({ code: e.target.value })}
          onBlur={(e) => onFontsChange({ code: sanitizeFontFamily(e.target.value) })}
          placeholder="JetBrains Mono（默认）"
          aria-label="自定义代码字体"
          maxLength={160}
          spellCheck={false}
        />
        <datalist id="progslide-code-font-options">
          {['JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Consolas', 'Source Code Pro', 'SF Mono', 'Menlo', 'Ubuntu Mono', 'monospace'].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>
      <div className="font-size-controls" aria-label="项目字号基准设置">
        <div className="section-title">字号基准 · 全局统一</div>
        <p className="field-help">
          代码字号作用于提交页代码区和终端；UI 字号作用于文件树、标签页、代码元信息、终端标题栏和生成文件等；Markdown 基准字号会按原比例同时缩放正文、Markdown 标题和文本页大标题（标题与正文保持不同大小，不会统一成同一字号）。
        </p>
        <RangeControl
          label="代码字号"
          value={resolvedSizes.code}
          min={PROJECT_FONT_SIZE_LIMITS.code.min}
          max={PROJECT_FONT_SIZE_LIMITS.code.max}
          step={PROJECT_FONT_SIZE_LIMITS.code.step}
          onChange={(value) => onFontSizesChange({ code: value })}
          display={`${resolvedSizes.code}px`}
          ariaLabel="项目代码字号"
        />
        <RangeControl
          label="UI 字号（文件 / 标签等）"
          value={resolvedSizes.ui}
          min={PROJECT_FONT_SIZE_LIMITS.ui.min}
          max={PROJECT_FONT_SIZE_LIMITS.ui.max}
          step={PROJECT_FONT_SIZE_LIMITS.ui.step}
          onChange={(value) => onFontSizesChange({ ui: value })}
          display={`${resolvedSizes.ui}px`}
          ariaLabel="项目UI字号"
        />
        <RangeControl
          label="Markdown 基准字号"
          value={resolvedSizes.markdown}
          min={PROJECT_FONT_SIZE_LIMITS.markdown.min}
          max={PROJECT_FONT_SIZE_LIMITS.markdown.max}
          step={PROJECT_FONT_SIZE_LIMITS.markdown.step}
          onChange={(value) => onFontSizesChange({ markdown: value })}
          display={`${resolvedSizes.markdown}px`}
          ariaLabel="项目Markdown基准字号"
        />
      </div>
    </section>
  );
}

function FooterBrandControls({
  footerText,
  onFooterTextChange,
  topLeftText,
  onTopLeftTextChange,
  topRightText,
  onTopRightTextChange,
  showPageNumber,
  onShowPageNumberChange,
  pageNumberFormat,
  onPageNumberFormatChange,
}: {
  footerText?: string;
  onFooterTextChange: (footerText: string | undefined) => void;
  topLeftText?: string;
  onTopLeftTextChange: (text: string | undefined) => void;
  topRightText?: string;
  onTopRightTextChange: (text: string | undefined) => void;
  showPageNumber?: boolean;
  onShowPageNumberChange: (show: boolean) => void;
  pageNumberFormat?: string;
  onPageNumberFormatChange: (format: string | undefined) => void;
}) {
  const value = footerText ?? DEFAULT_FOOTER_TEXT;
  const formatValue = pageNumberFormat ?? DEFAULT_PAGE_NUMBER_FORMAT;
  const showNumber = showPageNumber !== false;
  const customized =
    (footerText !== undefined && footerText !== DEFAULT_FOOTER_TEXT) ||
    topLeftText !== undefined ||
    topRightText !== undefined ||
    !showNumber ||
    formatValue !== DEFAULT_PAGE_NUMBER_FORMAT;
  const presets = [
    { label: '01 / 07', value: DEFAULT_PAGE_NUMBER_FORMAT },
    { label: '1 / 7', value: '{page} / {total}' },
    { label: '第 1 / 7 页', value: '第 {page} / {total} 页' },
    { label: '仅当前页 01', value: '{page:2}' },
    { label: '01 — 07', value: '{page:2} — {total:2}' },
  ];
  return (
    <section className="panel-section footer-brand-panel" aria-label="全局四角信息">
      <div className="section-title-row">
        <div className="section-title">全局四角信息</div>
        <button
          type="button"
          className="fonts-reset-btn"
          disabled={!customized}
          onClick={() => {
            onFooterTextChange(undefined);
            onTopLeftTextChange(undefined);
            onTopRightTextChange(undefined);
            onShowPageNumberChange(true);
            onPageNumberFormatChange(undefined);
          }}
        >
          恢复默认
        </button>
      </div>
      <p className="field-help">
        项目级四角设置会同步到编辑器、放映、总览和离线导出，并显示在 Canvas 幻灯片的四个角上。留空的角不显示；提交页的默认左上（仓库 / COMMIT）和右上（哈希 / 页码）只在该角留空时保留，填写全局内容后会替换它们。
      </p>
      <Field
        label="左上角文字"
        hint={'显示在每页左上角（包括 Canvas）。留空时：提交页保留默认仓库 / COMMIT 标识，其他页不显示。支持 {page}/{total}/{hash}/{repo} 和安全内联 HTML。'}
      >
        <input
          className="ps-input ps-mono"
          value={topLeftText ?? ''}
          onChange={(e) => onTopLeftTextChange(e.target.value)}
          placeholder="留空（提交页使用默认标识）"
          aria-label="左上角文字"
          maxLength={500}
          spellCheck={false}
        />
      </Field>
      <Field
        label="右上角文字"
        hint={'显示在每页右上角（包括 Canvas）。留空时：提交页保留各自的右上角设置（默认哈希 + 页码），其他页不显示。支持 {hash}/{fullHash}/{repo}/{page}/{total} 和安全内联 HTML。'}
      >
        <input
          className="ps-input ps-mono"
          value={topRightText ?? ''}
          onChange={(e) => onTopRightTextChange(e.target.value)}
          placeholder="留空（提交页使用各自设置）"
          aria-label="右上角文字"
          maxLength={500}
          spellCheck={false}
        />
      </Field>
      <div className="footer-corner-divider" />
      <Field
        label="左下角文字"
        hint="普通文字或安全内联 HTML；支持 {page}/{total} 页码变量。默认的 {PROGSLIDE 保留原强调色，自定义内容按输入原样显示。"
      >
        <input
          className="ps-input ps-mono"
          value={value}
          onChange={(e) => onFooterTextChange(e.target.value)}
          placeholder={DEFAULT_FOOTER_TEXT}
          aria-label="左下角页脚文字"
          maxLength={500}
          spellCheck={false}
        />
      </Field>
      <p className="field-help footer-html-help">
        {'示例：<span class="ps-footer-accent">{</span> MY TALK · {page}/{total}。可用标签：span / b / strong / i / em / u / s / small / code / kbd / br / sub / sup；用 style 调颜色、字号等，事件属性和脚本会被移除。'}
      </p>
      <div className="footer-page-number-panel">
        <div className="footer-page-number-toggle">
          <div>
            <span className="ui-field-label">右下角页码</span>
            <p className="field-help">关闭后右下角不显示页码，左下角文字不受影响。</p>
          </div>
          <Toggle
            checked={showNumber}
            onChange={onShowPageNumberChange}
            ariaLabel="显示右下角页码"
          />
        </div>
        <Field
          label="页码样式"
          hint={'用 {page} 表示当前页、{total} 表示总页数；加 :2 会补零（{page:2} → 01）。可输入任意文字、标点或安全内联 HTML（如 <span style="color:#69dbe8">…</span>）；清空则不显示页码。'}
        >
          <input
            className="ps-input ps-mono"
            value={formatValue}
            onChange={(e) => onPageNumberFormatChange(e.target.value)}
            placeholder={DEFAULT_PAGE_NUMBER_FORMAT}
            aria-label="右下角页码样式"
            maxLength={500}
            spellCheck={false}
          />
        </Field>
        <div className="footer-page-number-presets" role="group" aria-label="页码样式预设">
          {presets.map((preset) => (
            <button
              type="button"
              key={preset.value}
              className={formatValue === preset.value ? 'is-active' : ''}
              onClick={() => onPageNumberFormatChange(preset.value)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function DefaultsControls({
  defaults,
  onDefaultsChange,
}: {
  defaults: AnimationDefaults;
  onDefaultsChange: (patch: Partial<AnimationDefaults>) => void;
}) {
  const zoomPercent = Math.round(defaults.zoomScale * 100);
  return (
    <section className="defaults-panel" aria-label="全局动画默认值">
      <div className="defaults-panel-head">
        <div>
          <div className="theme-panel-eyebrow">ANIMATION DEFAULTS</div>
          <div className="theme-panel-title">统一动画默认</div>
        </div>
        <span className="defaults-panel-badge">全局</span>
      </div>
      <RangeControl
        label="统一打字速度"
        value={defaults.typingSpeed}
        min={5}
        max={60}
        step={1}
        onChange={(value) => onDefaultsChange({ typingSpeed: value })}
        display={`${defaults.typingSpeed} 字符/秒`}
        ariaLabel="全局打字速度"
      />
      <RangeControl
        label="统一放大比例"
        value={zoomPercent}
        min={100}
        max={180}
        step={5}
        onChange={(value) => onDefaultsChange({ zoomScale: value / 100 })}
        display={`${zoomPercent}%`}
        ariaLabel="全局放大比例"
      />
      <RangeControl
        label="统一删除速度"
        value={defaults.deleteSpeed}
        min={10}
        max={160}
        step={1}
        onChange={(value) => onDefaultsChange({ deleteSpeed: value })}
        display={`${defaults.deleteSpeed} 字符/秒`}
        ariaLabel="全局删除速度"
      />
      <Field label="统一删除方式" hint="逐字删除会从行尾退格；整块删除会先标记再整行移除。">
        <Segmented<DeleteMode>
          value={defaults.deleteMode}
          onChange={(value) => onDefaultsChange({ deleteMode: value })}
          ariaLabel="全局删除方式"
          size="compact"
          options={[
            { value: 'block', label: '整块删除', title: '先标记待删除行，再整块移除；速度控制标记/移除时长' },
            { value: 'typing', label: '逐字删除', title: '从行尾开始逐字符退格，再移除空行' },
          ]}
        />
      </Field>
      <p className="defaults-panel-hint">
        提交页与终端页默认跟随这里；每页的「跟随全局」开关可以改为单独设置。放大比例只作用于当前 Hunk；等行数的替换行会先用字符级差异原地修改。
      </p>
    </section>
  );
}

function AnimationSelect({
  value,
  onChange,
}: {
  value: EntranceAnimation;
  onChange: (value: EntranceAnimation) => void;
}) {
  return (
    <Field label="入场动画" hint="进入这一页时的固定入场效果；代码录入动画由上面的节奏设置控制。">
      <select
        className="ps-select"
        value={value}
        onChange={(e) => onChange(e.target.value as EntranceAnimation)}
        aria-label="入场动画"
      >
        {ENTRANCE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {ENTRANCE_LABEL[o.value]}
          </option>
        ))}
      </select>
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Commit
// ---------------------------------------------------------------------------

function directoryLabel(file: CommitFile): string {
  if (file.oldPath !== file.path) return `由 ${file.oldPath} 重命名`;
  const at = file.path.lastIndexOf('/');
  return at > 0 ? file.path.slice(0, at) : '仓库根目录';
}

function CommitFields({
  slide,
  defaults,
  onChange,
  onSplit,
  canMergeNext,
  onMergeNext,
  onSkipCommit,
}: {
  slide: CommitSlide;
  defaults: AnimationDefaults;
  onChange: (next: Slide) => void;
  onSplit: () => void;
  canMergeNext: boolean;
  onMergeNext: () => void;
  onSkipCommit: () => void;
}) {
  const patch = (next: Partial<CommitSlide>) => onChange({ ...slide, ...next });
  const metaDisplay = resolveCommitMetaDisplay(slide);
  const patchMeta = (next: Partial<CommitMetaDisplay>) =>
    patch({ metaDisplay: { ...metaDisplay, ...next } });
  const cornerDisplay = resolveCommitCornerDisplay(slide);
  const patchCorner = (next: Partial<CommitCornerDisplay>) =>
    patch({ cornerDisplay: { ...cornerDisplay, ...next } });
  const changeCornerMode = (mode: CommitCornerMode) =>
    patchCorner(mode === 'custom' && !cornerDisplay.customText ? { mode, customText: DEFAULT_COMMIT_CORNER_TEMPLATE } : { mode });
  const effectiveSpeed = clampTypingSpeed(slide.typingSpeed ?? defaults.typingSpeed);
  const effectiveZoom = slide.zoomScale ?? defaults.zoomScale;
  const zoomPercent = Math.round(effectiveZoom * 100);
  const effectiveDeleteSpeed = slide.deleteSpeed ?? defaults.deleteSpeed;
  const effectiveDeleteMode = slide.deleteMode ?? defaults.deleteMode;
  const followsGlobalSpeed = slide.typingSpeed == null;
  const followsGlobalZoom = slide.zoomScale == null;
  const followsGlobalDeleteSpeed = slide.deleteSpeed == null;
  const followsGlobalDeleteMode = slide.deleteMode == null;
  const includedCount = slide.files.filter((f) => f.included).length;
  const setFiles = (files: CommitFile[]) => patch({ files });
  const moveFile = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slide.files.length) return;
    const files = slide.files.slice();
    const [item] = files.splice(index, 1);
    files.splice(target, 0, item);
    setFiles(files);
  };
  const cycleFileMode = (index: number) => {
    const order: FileTypingMode[] = ['inherit', 'typing', 'instant'];
    const file = slide.files[index];
    const next = order[(order.indexOf(file.mode) + 1) % order.length];
    setFiles(slide.files.map((f, i) => (i === index ? { ...f, mode: next } : f)));
  };
  const setIncluded = (index: number, included: boolean) => {
    setFiles(slide.files.map((f, i) => (i === index ? { ...f, included } : f)));
  };

  return (
    <>
      <section className="panel-section">
        <div className="section-title">展示文案</div>
        <Field label="标题">
          <input
            className="ps-input"
            value={slide.headline}
            onChange={(e) => patch({ headline: e.target.value })}
            placeholder={slide.commit.subject}
            aria-label="展示标题"
          />
        </Field>
        <Field label="副标题 / 说明" hint="留空则不显示。原提交的正文会保留在项目数据里。">
          <textarea
            className="ps-textarea"
            rows={2}
            value={slide.caption}
            onChange={(e) => patch({ caption: e.target.value })}
            placeholder="补一句上下文，例如这次修改解决了什么问题"
            aria-label="副标题或说明"
          />
        </Field>
        <div className="commit-origin">
          <span className="commit-origin-dot" />
          <span>
            <b>{slide.commit.shortHash}</b> · {slide.commit.author}
          </span>
          <span className="commit-origin-sep">·</span>
          <span>{new Date(slide.commit.date).toLocaleDateString('zh-CN')}</span>
        </div>
      </section>

      <section className="panel-section commit-details-section" aria-label="提交详情显示设置">
        <div className="section-title-row">
          <div className="section-title">提交详情</div>
          <div className="commit-details-actions">
            <button
              type="button"
              onClick={() =>
                patchMeta({ showAuthor: true, showDate: true, showFileCount: true, showHash: true, showPacing: true })
              }
            >
              全部显示
            </button>
            <button
              type="button"
              onClick={() =>
                patchMeta({
                  showAuthor: false,
                  showDate: false,
                  showFileCount: false,
                  showHash: false,
                  showPacing: false,
                  customText: '',
                })
              }
            >
              全部隐藏
            </button>
          </div>
        </div>
        <p className="field-help">选择这一页在幻灯片上显示哪些提交信息；可以只留一部分，也可以全部隐藏后只显示自定义内容。</p>
        <div className="commit-detail-toggles">
          {COMMIT_META_TOGGLES.map((item) => (
            <div className="commit-detail-toggle" key={item.key}>
              <span>{item.label}</span>
              <Toggle
                checked={metaDisplay[item.key]}
                onChange={(checked) => patchMeta({ [item.key]: checked } as Partial<CommitMetaDisplay>)}
                ariaLabel={item.ariaLabel}
              />
            </div>
          ))}
        </div>
        <Field
          label="自定义内容"
          hint="追加在详情末尾。关闭全部内置项并清空这里后，整个详情行（包括顶部的提交哈希）都会隐藏。"
        >
          <input
            className="ps-input"
            value={metaDisplay.customText}
            onChange={(e) => patchMeta({ customText: e.target.value })}
            placeholder="例如：本次讲解重点：令牌补充顺序"
            aria-label="提交详情自定义内容"
            maxLength={160}
          />
        </Field>
      </section>

      <section className="panel-section commit-corner-section" aria-label="提交页右上角显示设置">
        <div className="section-title-row">
          <div className="section-title">右上角信息</div>
          {cornerDisplay.mode === 'custom' && (
            <button
              type="button"
              className="fonts-reset-btn"
              onClick={() => patchCorner({ customText: DEFAULT_COMMIT_CORNER_TEMPLATE })}
            >
              恢复默认模板
            </button>
          )}
        </div>
        <p className="field-help">
          控制提交页右上角显示的内容：默认是短哈希胶囊和页码；可以只保留哈希、完全隐藏，或输入自定义文字/HTML。
        </p>
        <Field label="显示方式">
          <Segmented<CommitCornerMode>
            value={cornerDisplay.mode}
            onChange={changeCornerMode}
            ariaLabel="提交页右上角显示方式"
            size="compact"
            options={[
              { value: 'default', label: '默认' },
              { value: 'hash', label: '仅哈希' },
              { value: 'custom', label: '自定义' },
              { value: 'none', label: '不显示' },
            ]}
          />
        </Field>
        {cornerDisplay.mode === 'default' && (
          <p className="field-help">默认显示短哈希胶囊和页码；「提交详情」里的「提交哈希」开关仍可隐藏哈希，此时右上角只显示页码。</p>
        )}
        {cornerDisplay.mode === 'hash' && (
          <p className="field-help">只显示 <code>#短哈希</code> 胶囊，不显示页码；不受下方「提交详情」的哈希开关影响。</p>
        )}
        {cornerDisplay.mode === 'none' && (
          <p className="field-help">右上角完全隐藏；左侧的仓库名和 COMMIT 标识不受影响。</p>
        )}
        {cornerDisplay.mode === 'custom' && (
          <>
            <Field
              label="自定义内容"
              hint={'变量：{hash} / {shortHash} 短哈希，{fullHash} 完整哈希，{page}/{total} 当前页/总页数（加 :2 补零）。支持安全内联 HTML；留空则不显示。'}
            >
              <textarea
                className="ps-textarea ps-mono"
                rows={3}
                value={cornerDisplay.customText}
                onChange={(e) => patchCorner({ customText: e.target.value })}
                placeholder={DEFAULT_COMMIT_CORNER_TEMPLATE}
                aria-label="提交页右上角自定义内容"
                maxLength={300}
                spellCheck={false}
              />
            </Field>
            <p className="field-help footer-html-help">
              {'示例：<span style="color:#69dbe8">{hash}</span> · {page:2}/{total:2}；只显示 hash code 可填 {hash}。'}
            </p>
          </>
        )}
      </section>

      <section className="panel-section">
        <div className="section-title">动画节奏</div>
        <Field label="录入方式">
          <Segmented<TypingMode>
            value={slide.typingMode}
            onChange={(value) => patch({ typingMode: value })}
            ariaLabel="录入方式"
            options={[
              { value: 'auto', label: '自动', title: '新增文件整块显示，修改的文件逐字键入' },
              { value: 'typing', label: '逐字键入', title: '所有文件都逐字录入' },
              { value: 'instant', label: '整块显示', title: '所有文件直接显示最终内容' },
            ]}
          />
        </Field>
        <p className="field-help">{TYPING_HELP[slide.typingMode]} 单个文件可以在下方覆盖。</p>
        <OverrideRange
          label="录入速度"
          value={effectiveSpeed}
          min={5}
          max={60}
          step={1}
          onChange={(value) => patch({ typingSpeed: value })}
          display={`${effectiveSpeed} 字符/秒`}
          ariaLabel="录入速度（字符每秒）"
          following={followsGlobalSpeed}
          onFollowingChange={(following) => patch({ typingSpeed: following ? null : effectiveSpeed })}
          followLabel="录入速度跟随全局"
          globalValue={`${defaults.typingSpeed} 字符/秒`}
          hint="仅这一页的提交代码使用自定义速度。"
        />
        <OverrideRange
          label="Hunk 放大比例"
          value={zoomPercent}
          min={100}
          max={180}
          step={5}
          onChange={(value) => patch({ zoomScale: value / 100 })}
          display={`${zoomPercent}%`}
          ariaLabel="Hunk 放大比例（百分比）"
          following={followsGlobalZoom}
          onFollowingChange={(following) => patch({ zoomScale: following ? null : effectiveZoom })}
          followLabel="Hunk 放大比例跟随全局"
          globalValue={`${Math.round(defaults.zoomScale * 100)}%`}
          hint="只放大当前 Hunk 的代码行。"
        />
        <OverrideRange
          label="删除速度"
          value={effectiveDeleteSpeed}
          min={10}
          max={160}
          step={1}
          onChange={(value) => patch({ deleteSpeed: value })}
          display={`${effectiveDeleteSpeed} 字符/秒`}
          ariaLabel="删除速度（字符每秒）"
          following={followsGlobalDeleteSpeed}
          onFollowingChange={(following) => patch({ deleteSpeed: following ? null : effectiveDeleteSpeed })}
          followLabel="删除速度跟随全局"
          globalValue={`${defaults.deleteSpeed} 字符/秒`}
          hint="仅这一页的旧代码删除使用自定义速度。"
        />
        <div className={`override-range ${followsGlobalDeleteMode ? 'is-following' : 'is-custom'}`}>
          <div className="override-range-head">
            <span className="ui-field-label">删除方式</span>
            <div className="override-follow">
              <span>{followsGlobalDeleteMode ? '跟随全局' : '单独设置'}</span>
              <Toggle
                checked={followsGlobalDeleteMode}
                onChange={(following) => patch({ deleteMode: following ? null : effectiveDeleteMode })}
                ariaLabel="删除方式跟随全局"
              />
            </div>
          </div>
          <Segmented<DeleteMode>
            value={effectiveDeleteMode}
            onChange={(value) => patch({ deleteMode: value })}
            ariaLabel="删除方式"
            size="compact"
            options={[
              { value: 'block', label: '整块删除' },
              { value: 'typing', label: '逐字删除' },
            ]}
          />
          <p className="override-range-hint">
            {followsGlobalDeleteMode
              ? `使用全局默认 · ${DELETE_MODE_LABEL[defaults.deleteMode]}`
              : '仅这一页的旧代码删除使用此方式；等行数替换行仍会字符级原地修改。'}
          </p>
        </div>
        <Field label="交互断点" hint={PAUSE_HELP[slide.pauseMode]}>
          <Segmented<PauseMode>
            value={slide.pauseMode}
            onChange={(value) => patch({ pauseMode: value })}
            ariaLabel="交互断点单位"
            size="compact"
            options={(Object.keys(PAUSE_MODE_LABEL) as PauseMode[]).map((mode) => ({
              value: mode,
              label: mode === 'hunk' ? 'Hunk' : PAUSE_MODE_LABEL[mode].replace('按', ''),
              title: PAUSE_MODE_LABEL[mode],
            }))}
          />
        </Field>
        <div className="wait-note">
          <kbd>Space</kbd>
          <span>动画会停在所选边界，按空格才进入下一段；不会计时自动继续。</span>
        </div>
        <div className="focus-lens-row">
          <div>
            <span className="ui-field-label">改动聚焦</span>
            <p className="focus-lens-help">
              只高亮并放大当前 Hunk 内的代码，进入下一个 Hunk 前先缩回原大小；关闭后不放大、不高亮，但保留普通滚动定位。
            </p>
          </div>
          <Toggle
            checked={slide.focusLens !== false}
            onChange={(checked) => patch({ focusLens: checked })}
            ariaLabel="改动位置自动聚焦放大"
          />
        </div>
        <AnimationSelect value={slide.animation} onChange={(value) => patch({ animation: value })} />
      </section>

      <section className="panel-section">
        <div className="section-title-row">
          <div className="section-title">
            文件 <em>{includedCount} / {slide.files.length} 已选</em>
          </div>
          <span className="section-side-note">顺序即演示顺序</span>
        </div>
        {slide.files.length === 0 ? (
          <div className="inspector-empty-note">
            这次提交没有可展示的文本文件（可能都是二进制或过大的文件）。
          </div>
        ) : (
          <div className="file-edit-list">
            {slide.files.map((file, i) => (
              <div className={`file-edit-row ${file.included ? '' : 'is-off'}`} key={file.id}>
                <label className="file-edit-check" title={file.included ? '点击从演示中隐藏' : '点击纳入演示'}>
                  <input
                    type="checkbox"
                    checked={file.included}
                    onChange={(e) => setIncluded(i, e.target.checked)}
                    aria-label={`在演示中包含 ${file.path}`}
                  />
                  <span className={`file-edit-check-ui st-${file.status}`}>{fileStatusLabel(file.status)}</span>
                </label>
                <div className="file-edit-main">
                  <span className="file-edit-name" title={file.path}>{baseName(file.path)}</span>
                  <span className="file-edit-dir" title={file.oldPath !== file.path ? `${file.oldPath} → ${file.path}` : file.path}>
                    {directoryLabel(file)}
                  </span>
                </div>
                <button
                  type="button"
                  className={`file-mode-chip mode-${file.mode}`}
                  title={`此文件的录入方式：${FILE_MODE_LABEL[file.mode]}。点击切换：默认 → 逐字 → 整块`}
                  onClick={() => cycleFileMode(i)}
                  aria-label={`切换 ${baseName(file.path)} 的录入方式，当前 ${FILE_MODE_LABEL[file.mode]}`}
                >
                  {FILE_MODE_LABEL[file.mode]}
                </button>
                <button
                  type="button"
                  className="file-order-btn"
                  onClick={() => moveFile(i, -1)}
                  disabled={i === 0}
                  title="上移文件"
                  aria-label={`上移文件 ${baseName(file.path)}`}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="file-order-btn"
                  onClick={() => moveFile(i, 1)}
                  disabled={i === slide.files.length - 1}
                  title="下移文件"
                  aria-label={`下移文件 ${baseName(file.path)}`}
                >
                  <ArrowDown size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        {slide.omitted.length > 0 && (
          <div className="omitted-note">
            <strong>{slide.omitted.length} 个变更未纳入：</strong>
            {slide.omitted
              .slice(0, 3)
              .map((o) => `${baseName(o.path)}（${o.reason}）`)
              .join('、')}
            {slide.omitted.length > 3 ? ' 等' : ''}
          </div>
        )}
        {slide.treeTruncated && (
          <div className="omitted-note">文件树过大，只保留了前 20,000 个路径用于左侧展示。</div>
        )}
        <div className="split-actions">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onSplit}
            disabled={includedCount < 2}
            title={includedCount < 2 ? '至少勾选两个文件才能拆分' : '每个已勾选的文件单独成为一页'}
          >
            <Layers size={14} />
            按文件拆成多页
          </button>
          {canMergeNext && (
            <button type="button" className="btn btn-ghost btn-small" onClick={onMergeNext}>
              <GitBranch size={14} />
              与下一页合并
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger-ghost btn-small"
            onClick={onSkipCommit}
            title="从时间线中移除这个提交，放映和导出都会完全跳过它"
          >
            <Trash2 size={14} />
            跳过此提交
          </button>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Terminal
// ---------------------------------------------------------------------------

function TerminalFields({
  slide,
  defaults,
  onChange,
}: {
  slide: TerminalSlide;
  defaults: AnimationDefaults;
  onChange: (next: Slide) => void;
}) {
  const patch = (next: Partial<TerminalSlide>) => onChange({ ...slide, ...next });
  const effectiveSpeed = clampTypingSpeed(slide.typingSpeed ?? defaults.typingSpeed);
  const commands = resolveTerminalCommands(slide);
  const setCommands = (nextCommands: TerminalCommand[]) =>
    patch({
      commands: nextCommands,
      command: nextCommands[0]?.command ?? '',
      output: nextCommands[0]?.output ?? '',
    });
  const updateCommand = (id: string, field: 'command' | 'output', value: string) =>
    setCommands(commands.map((entry) => (entry.id === id ? { ...entry, [field]: value } : entry)));
  const addCommand = () => setCommands([...commands, { id: uid('cmd'), command: '', output: '' }]);
  const removeCommand = (id: string) => {
    if (commands.length <= 1) return;
    setCommands(commands.filter((entry) => entry.id !== id));
  };
  const moveCommand = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= commands.length) return;
    const next = commands.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setCommands(next);
  };
  return (
    <>
      <section className="panel-section">
        <div className="section-title">终端画面</div>
        <Field label="幻灯片标题" hint="留空则只显示终端窗口。">
          <input
            className="ps-input"
            value={slide.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="例如 从命令行开始"
            aria-label="终端幻灯片标题"
          />
        </Field>
        <div className="field-two-col">
          <Field label="提示符">
            <input
              className="ps-input ps-mono"
              value={slide.prompt}
              onChange={(e) => patch({ prompt: e.target.value })}
              placeholder="❯"
              aria-label="终端提示符"
            />
          </Field>
          <Field label="显示的工作目录">
            <input
              className="ps-input ps-mono"
              value={slide.cwd}
              onChange={(e) => patch({ cwd: e.target.value })}
              placeholder="~/projects"
              aria-label="显示的工作目录"
            />
          </Field>
        </div>
        <Field
          label="命令（多条按顺序播放）"
          hint="每条命令有独立的命令文本和输出，会依次键入/显示；只负责展示，不会在本机真的执行。"
        >
          <div className="terminal-command-list">
            {commands.map((entry, index) => (
              <div className="terminal-command-row" key={entry.id} data-command-id={entry.id}>
                <div className="terminal-command-row-head">
                  <span>命令 {index + 1}</span>
                  <div className="terminal-command-actions">
                    <button
                      type="button"
                      onClick={() => moveCommand(index, -1)}
                      disabled={index === 0}
                      aria-label={`上移命令 ${index + 1}`}
                      title="上移命令"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCommand(index, 1)}
                      disabled={index === commands.length - 1}
                      aria-label={`下移命令 ${index + 1}`}
                      title="下移命令"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCommand(entry.id)}
                      disabled={commands.length <= 1}
                      aria-label={`删除命令 ${index + 1}`}
                      title="删除这条命令"
                    >
                      删除
                    </button>
                  </div>
                </div>
                <input
                  className="ps-input ps-mono"
                  value={entry.command}
                  onChange={(e) => updateCommand(entry.id, 'command', e.target.value)}
                  placeholder={index === 0 ? 'cargo new hello --bin' : 'cd hello'}
                  spellCheck={false}
                  aria-label={index === 0 ? '终端命令' : `终端命令 ${index + 1}`}
                />
                <textarea
                  className="ps-textarea ps-mono"
                  rows={2}
                  value={entry.output}
                  onChange={(e) => updateCommand(entry.id, 'output', e.target.value)}
                  placeholder="这一条命令的输出（每行一条，可留空）"
                  spellCheck={false}
                  aria-label={index === 0 ? '命令输出' : `命令输出 ${index + 1}`}
                />
              </div>
            ))}
            <button type="button" className="terminal-add-command" onClick={addCommand}>
              ＋ 添加命令
            </button>
          </div>
        </Field>
      </section>

      <section className="panel-section">
        <div className="section-title">动画节奏</div>
        <Field label="命令显示">
          <Segmented<'typing' | 'instant'>
            value={slide.commandMode}
            onChange={(value) => patch({ commandMode: value })}
            ariaLabel="命令显示方式"
            options={[
              { value: 'typing', label: '逐字键入' },
              { value: 'instant', label: '整块显示' },
            ]}
          />
        </Field>
        <Field label="输出显示">
          <Segmented<'lines' | 'instant'>
            value={slide.outputMode}
            onChange={(value) => patch({ outputMode: value })}
            ariaLabel="输出显示方式"
            options={[
              { value: 'lines', label: '逐行出现' },
              { value: 'instant', label: '一次显示' },
            ]}
          />
        </Field>
        <OverrideRange
          label="键入速度"
          value={effectiveSpeed}
          min={5}
          max={60}
          step={1}
          onChange={(value) => patch({ typingSpeed: value })}
          display={`${effectiveSpeed} 字符/秒`}
          ariaLabel="终端键入速度（字符每秒）"
          following={slide.typingSpeed == null}
          onFollowingChange={(following) => patch({ typingSpeed: following ? null : effectiveSpeed })}
          followLabel="终端键入速度跟随全局"
          globalValue={`${defaults.typingSpeed} 字符/秒`}
          hint="仅这一页的终端命令使用自定义速度。"
        />
        <AnimationSelect value={slide.animation} onChange={(value) => patch({ animation: value })} />
      </section>

      <section className="panel-section">
        <div className="section-title">生成的文件</div>
        <Field label="文件面板标题">
          <input
            className="ps-input"
            value={slide.generatedTitle}
            onChange={(e) => patch({ generatedTitle: e.target.value })}
            placeholder="刚刚生成的文件"
            aria-label="生成文件面板标题"
          />
        </Field>
        <Field
          label="路径列表"
          hint="每行一个路径。命令结束后，这些路径会在右侧以文件树依次出现——无需逐文件录入动画。"
        >
          <textarea
            className="ps-textarea ps-mono"
            rows={5}
            value={slide.generatedFiles}
            onChange={(e) => patch({ generatedFiles: e.target.value })}
            placeholder={'hello/Cargo.toml\nhello/src/main.rs\nhello/.gitignore'}
            spellCheck={false}
            aria-label="生成的文件路径"
          />
        </Field>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

const TEXT_UNIT_KIND_LABEL: Record<string, string> = {
  paragraph: '段落',
  heading: '标题',
  'list-item': '列表',
  code: '代码',
  quote: '引用',
  math: '公式',
};

function TextFields({ slide, onChange }: { slide: TextSlide; onChange: (next: Slide) => void }) {
  const patch = (next: Partial<TextSlide>) => onChange({ ...slide, ...next });
  const eyebrowValue = resolveTextEyebrow(slide);
  const defaultEyebrow = DEFAULT_TEXT_EYEBROWS[slide.layout];
  const units = markdownUnits(slide.markdown);
  const revealOnSpace = slide.revealOnSpace ?? [];
  const revealSet = new Set(revealOnSpace);
  const effect: TextRevealEffect = slide.revealEffect === 'instant' ? 'instant' : 'typing';
  const nonEmptyIds = units.filter((unit) => unit.chars > 0).map((unit) => unit.id);
  const toggleUnit = (id: string, checked: boolean) => {
    const next = new Set(revealSet);
    if (checked) next.add(id);
    else next.delete(id);
    patch({ revealOnSpace: units.map((unit) => unit.id).filter((unitId) => next.has(unitId)) });
  };
  return (
    <>
      <section className="panel-section">
        <div className="section-title">文本内容</div>
        <Field label="版式">
          <Segmented<'content' | 'hero'>
            value={slide.layout}
            onChange={(value) => patch({ layout: value })}
            ariaLabel="文本版式"
            options={[
              { value: 'content', label: '正文卡片' },
              { value: 'hero', label: '封面标题' },
            ]}
          />
        </Field>
        <Field label="标题">
          <input
            className="ps-input"
            value={slide.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="这一页的标题"
            aria-label="文本标题"
          />
        </Field>
        <Field
          label="标题上方引导小字"
          hint="显示在标题上方；留空可隐藏，不影响正文。未自定义时正文卡片默认 A NOTE，封面标题默认 A STORY IN CODE。"
        >
          <div className="eyebrow-field-row">
            <input
              className="ps-input ps-mono"
              value={eyebrowValue}
              onChange={(e) => patch({ eyebrow: e.target.value })}
              placeholder={defaultEyebrow}
              aria-label="标题上方引导小字"
              maxLength={60}
              spellCheck={false}
            />
            <button
              type="button"
              className="fonts-reset-btn"
              disabled={slide.eyebrow === undefined}
              onClick={() => patch({ eyebrow: undefined })}
            >
              恢复默认
            </button>
          </div>
        </Field>
        <Field
          label="正文（轻量 Markdown）"
          hint="支持 **粗体**、*斜体*、`行内代码`、列表、引用、链接、``` 代码块，以及 $...$ 行内公式、$$...$$ 独立公式块（KaTeX 渲染）。正文里的 HTML 会按文字显示。"
        >
          <textarea
            className="ps-textarea text-markdown-input"
            rows={12}
            value={slide.markdown}
            onChange={(e) => patch({ markdown: e.target.value })}
            placeholder="写下你想说的话……"
            aria-label="Markdown 正文"
          />
        </Field>
      </section>
      <section className="panel-section text-reveal-section" aria-label="文本分步显示设置">
        <div className="section-title-row">
          <div className="section-title">按空格显示</div>
          <div className="commit-details-actions">
            <button type="button" onClick={() => patch({ revealOnSpace: nonEmptyIds })}>
              全选
            </button>
            <button type="button" onClick={() => patch({ revealOnSpace: [] })}>
              全不选
            </button>
          </div>
        </div>
        <p className="field-help">
          勾选的内容会先隐藏；预览或放映时每按一次 Space 显示下一项。列表的每一项都可以单独选择。
        </p>
        {units.length === 0 ? (
          <p className="field-help">正文为空，先写一些内容。</p>
        ) : (
          <div className="text-reveal-units">
            {units.map((unit, index) => (
              <label className={`text-reveal-unit ${revealSet.has(unit.id) ? 'is-selected' : ''}`} key={unit.id}>
                <input
                  type="checkbox"
                  checked={revealSet.has(unit.id)}
                  disabled={unit.chars === 0}
                  onChange={(e) => toggleUnit(unit.id, e.target.checked)}
                  aria-label={`按空格显示第 ${index + 1} 项：${unit.label}`}
                />
                <span className="text-reveal-kind">{TEXT_UNIT_KIND_LABEL[unit.kind] ?? unit.kind}</span>
                <span className="text-reveal-preview" title={unit.label}>
                  {unit.label}
                </span>
                <span className="text-reveal-count">{unit.chars} 字</span>
              </label>
            ))}
          </div>
        )}
        <Field
          label="出现动画"
          hint="只作用于勾选了按空格显示的内容；逐字显示使用项目的统一打字速度，列表项会保留自己的序号。"
        >
          <Segmented<TextRevealEffect>
            value={effect}
            onChange={(value) => patch({ revealEffect: value })}
            ariaLabel="文本逐项出现动画"
            size="compact"
            options={[
              { value: 'typing', label: '逐字打字', title: '每个字符按统一打字速度逐字出现' },
              { value: 'instant', label: '一下子出现', title: '按空格后整个选中项一次出现' },
            ]}
          />
        </Field>
      </section>
      <section className="panel-section">
        <div className="section-title">入场动画</div>
        <AnimationSelect value={slide.animation} onChange={(value) => patch({ animation: value })} />
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

function CanvasFields({ slide, onChange }: { slide: CanvasSlide; onChange: (next: Slide) => void }) {
  const patch = (next: Partial<CanvasSlide>) => onChange({ ...slide, ...next });
  return (
    <>
      <section className="panel-section">
        <div className="section-title">Canvas 组件</div>
        <Field label="页内标题（可选）" hint="留空则让组件铺满整张画布。">
          <input
            className="ps-input"
            value={slide.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="例如 一次提交，一个坐标"
            aria-label="Canvas 标题"
          />
        </Field>
        <Field label="载入示例模板">
          <select
            className="ps-select"
            value=""
            onChange={(e) => {
              const tpl = CANVAS_TEMPLATES.find((t) => t.id === e.target.value);
              if (tpl) patch({ html: tpl.html });
            }}
            aria-label="载入 Canvas 示例模板"
          >
            <option value="">选择模板以替换当前代码…</option>
            {CANVAS_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="HTML / CSS / JavaScript"
          hint="代码在 sandbox 隔离的 iframe 中运行，可以访问 Canvas、DOM、requestAnimationFrame 等浏览器能力，但不能读取编辑器或项目数据。未显式写死背景和文字颜色时会自动采用项目主题与字体。"
        >
          <textarea
            className="ps-textarea canvas-code-input"
            rows={16}
            value={slide.html}
            onChange={(e) => patch({ html: e.target.value })}
            spellCheck={false}
            aria-label="Canvas 组件的 HTML 代码"
          />
        </Field>
        <p className="field-help footer-html-help">
          可用主题变量：--th-bg、--th-surface、--th-surface-2、--th-text、--th-text-soft、--th-text-muted、--th-text-faint、--th-accent、--th-accent2、--th-accent-rgb、--th-accent2-rgb、--th-border-rgb、--th-overlay-rgb、--font-ui、--font-mono、--ui-scale。例如 style=&quot;background:var(--th-bg);color:var(--th-text)&quot;；显式 CSS 仍优先于默认主题。
        </p>
      </section>
      <section className="panel-section">
        <div className="section-title">入场动画</div>
        <AnimationSelect value={slide.animation} onChange={(value) => patch({ animation: value })} />
      </section>
    </>
  );
}
