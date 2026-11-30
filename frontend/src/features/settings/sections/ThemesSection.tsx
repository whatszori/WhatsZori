import { AlertTriangle, Dices, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { previewPalette, screenColor } from '../../../themes/preview';
import { currentMode, ThemeCard, useFilePalette } from './ThemeGallery';
import { backend, type UserTheme } from '../../../api';
import { useSettings } from '../../../stores/settings';
import { allThemePackages, packageProblem, useUserThemes } from '../../../themes/user-themes';
import { isModuleEnabled, moduleKey } from '../../../themes/loader';
import type { ThemePackage } from '../../../themes/types';
import { Button, Dialog, IconButton, Toggle } from '../../../ui';
import { useUI } from '../../../stores/ui';
import { toastError } from '../../../stores/toasts';
import { draftFromScreen } from '../../../themes/editor/draft';
import { surpriseTheme } from '../../../themes/editor/surprise';
import { Group, Page } from './common';

import { t } from '../../../i18n';
// a built-in theme or a theme folder: a card; clicking turns it on or off
function ThemeEntry({ pkg }: { pkg: ThemePackage }) {
  const { manifest } = pkg;
  const enabled = useSettings((s) => !!s.settings.themes[manifest.id]);
  const update = useSettings((s) => s.update);
  const mode = useSettings((s) => s.settings.appearance.theme);
  const palette = useMemo(
    () => previewPalette(Object.values(pkg.css).join('\n'), currentMode(), screenColor),
    // the mode is read from the page; the setting only says when it changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pkg, mode],
  );
  return (
    <ThemeCard
      name={manifest.name}
      meta={manifest.description}
      palette={palette}
      on={enabled}
      onToggle={() =>
        update((s) => ({
          ...s,
          themes: { ...s.themes, [manifest.id]: !enabled },
          // a theme built for a layout brings it along; the user can switch back after
          appearance:
            !enabled && manifest.layout
              ? { ...s.appearance, layout: manifest.layout }
              : s.appearance,
        }))
      }
    />
  );
}

// the parts of the themes that are on, to switch separately
function ThemeModules({ pkg }: { pkg: ThemePackage }) {
  const { manifest } = pkg;
  const enabled = useSettings((s) => !!s.settings.themes[manifest.id]);
  const modules = useSettings((s) => s.settings.themeModules);
  const update = useSettings((s) => s.update);
  const optional = manifest.modules.filter((m) => !m.required);
  if (!enabled || optional.length === 0) return null;
  return (
    <Group title={t('{0}: parts', { 0: manifest.name })}>
      <div className="wz-theme-modules" role="group" aria-label={`${manifest.name} modules`}>
        {optional.map((m) => (
          <Toggle
            key={m.id}
            label={m.name}
            description={m.description}
            checked={isModuleEnabled(manifest.id, m, modules)}
            onChange={(on) =>
              update((s) => ({
                ...s,
                themeModules: { ...s.themeModules, [moduleKey(manifest.id, m.id)]: on },
              }))
            }
          />
        ))}
      </div>
    </Group>
  );
}

function UserThemeEntry({ theme, onDelete }: { theme: UserTheme; onDelete: () => void }) {
  const active = useSettings((s) => s.settings.userTheme === theme.file);
  const update = useSettings((s) => s.update);
  const mode = theme.mode === 'light' || theme.mode === 'dark' ? theme.mode : null;
  const palette = useFilePalette(theme.file, theme.hash, mode ?? currentMode());
  return (
    <ThemeCard
      name={theme.name}
      meta={theme.description}
      palette={palette}
      on={active}
      // one file theme at a time; turning another on replaces it. A theme made for light or
      // dark switches the app to it.
      onToggle={() =>
        update((s) => ({
          ...s,
          userTheme: active ? null : theme.file,
          appearance: !active && mode ? { ...s.appearance, theme: mode } : s.appearance,
        }))
      }
      actions={
        <>
          <IconButton
            size="sm"
            label={t('Edit {0}', { 0: theme.name })}
            icon={<Pencil size={14} />}
            onClick={() => useUI.getState().openThemeEditor({ file: theme.file })}
          />
          <IconButton
            size="sm"
            label={t('Delete {0}', { 0: theme.name })}
            icon={<Trash2 size={14} />}
            onClick={onDelete}
          />
        </>
      }
    />
  );
}

function UserThemes() {
  const themes = useUserThemes((s) => s.themes);
  const [deleting, setDeleting] = useState<UserTheme | null>(null);
  const update = useSettings((s) => s.update);
  return (
    <Group title={t('Your themes')}>
      <div className="wz-theme-make">
        <Button
          icon={<Plus size={16} />}
          onClick={() => useUI.getState().openThemeEditor({ file: null, draft: draftFromScreen() })}
        >
          {t('Create a theme')}
        </Button>
        <Button
          icon={<Dices size={16} />}
          onClick={() => useUI.getState().openThemeEditor({ file: null, draft: surpriseTheme() })}
        >
          {t('Surprise me')}
        </Button>
      </div>
      {themes.length > 0 ? (
        <div className="wz-theme-grid">
          {themes.map((th) => (
            <UserThemeEntry key={th.file} theme={th} onDelete={() => setDeleting(th)} />
          ))}
        </div>
      ) : (
        <p className="wz-setting-row wz-setting-row__desc">
          {t(
            'Make one here, or drop a .css file into the themes folder and it shows up here. Edits apply as soon as you save.',
          )}
        </p>
      )}
      {deleting && (
        <Dialog
          open
          title={t('Delete “{0}”?', { 0: deleting.name })}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button onClick={() => setDeleting(null)}>{t('Cancel')}</Button>
              <Button
                variant="danger"
                onClick={() => {
                  const file = deleting.file;
                  setDeleting(null);
                  void backend.userThemes
                    .remove(file)
                    .then(() => {
                      update((s) => (s.userTheme === file ? { ...s, userTheme: null } : s));
                      return useUserThemes.getState().load();
                    })
                    .catch((err) => toastError(err));
                }}
              >
                {t('Delete')}
              </Button>
            </>
          }
        >
          <p className="wz-dialog-text">
            {t('The file {0} is deleted from the themes folder.', { 0: deleting.file })}
          </p>
        </Dialog>
      )}
    </Group>
  );
}

function BrokenPackages() {
  const packages = useUserThemes((s) => s.packages);
  const broken = packages.filter((p) => packageProblem(p));
  if (broken.length === 0) return null;
  return (
    <Group title={t("Theme folders that can't load")}>
      <div className="wz-ext-list">
        {broken.map((p) => (
          <div key={p.manifest.id} className="wz-ext-item">
            <span className="wz-ext-item__icon" aria-hidden="true">
              <AlertTriangle size={18} strokeWidth={1.75} />
            </span>
            <div className="wz-toggle">
              <div className="wz-toggle__text">
                <span className="wz-toggle__label">{p.manifest.name || p.manifest.id}</span>
                <p className="wz-toggle__description">{packageProblem(p)}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Group>
  );
}

export function ThemesSection() {
  const desktop = backend.kind === 'wails';
  const packages = useUserThemes((s) => s.packages);
  return (
    <Page
      title={t('Themes')}
      lead={t(
        'A theme is a folder with a manifest and CSS modules that override the --wz-* variables. Turn modules on and off to mix and match.',
      )}
    >
      <Group title={t('Installed')}>
        <div className="wz-theme-grid">
          {allThemePackages(packages).map((p) => (
            <ThemeEntry key={p.manifest.id} pkg={p} />
          ))}
        </div>
      </Group>
      {allThemePackages(packages).map((p) => (
        <ThemeModules key={p.manifest.id} pkg={p} />
      ))}
      <BrokenPackages />
      <UserThemes />
      <div className="wz-settings-actions">
        <Button
          icon={<FolderOpen size={16} />}
          disabled={!desktop}
          title={desktop ? undefined : t('Available in the desktop app')}
          onClick={() => void backend.system.openConfigFolder('themes')}
        >
          {t('Open themes folder')}
        </Button>
      </div>
    </Page>
  );
}
