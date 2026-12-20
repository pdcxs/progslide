import { X } from 'lucide-react';
import type { AnimationDefaults, ProjectFonts, ProjectFontSizes } from '../shared/types';
import type { Appearance, ThemeFamilyId } from '../shared/themes';
import { DefaultsControls, FontControls, FooterBrandControls, ThemeControls } from './Inspector';

export interface GlobalSettingsDialogProps {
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
  onClose: () => void;
}

/**
 * One home for every project-wide setting: theme, animation defaults, fonts /
 * font sizes and the four global corners. Per-slide overrides stay in Inspector.
 */
export function GlobalSettingsDialog({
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
  onClose,
}: GlobalSettingsDialogProps) {
  return (
    <div
      className="modal-backdrop global-settings-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="global-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="global-settings-title"
      >
        <header className="global-settings-head">
          <div>
            <div className="global-settings-eyebrow">PROJECT SETTINGS</div>
            <h2 id="global-settings-title">全局设置</h2>
            <p>主题、统一动画默认、字体字号和四角信息对整个项目生效；单页的覆盖选项仍在右侧属性面板。</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭全局设置">
            <X size={18} />
          </button>
        </header>
        <div className="global-settings-body">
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
        </div>
        <footer className="global-settings-foot">
          <span>修改会立即生效并自动保存。设置完成后可关闭此面板继续编辑幻灯片。</span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </footer>
      </div>
    </div>
  );
}
