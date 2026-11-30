import { useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { useUI } from '../../stores/ui';
import { IconButton, Input, useLayer } from '../../ui';
import { SettingsResults, useSettingsFind, useSettingsIndex } from './search';
import { SECTIONS, SectionBody } from './sections/registry';
import './SettingsView.css';

import { t } from '../../i18n';
export function SettingsView() {
  const section = useUI((s) => s.settingsSection);
  const { setSettingsSection, closeSettings } = useUI.getState();
  const [query, setQuery] = useState('');
  const { hits, indexer } = useSettingsIndex(query.trim() !== '');
  useSettingsFind(section);
  useLayer(true, () => (query ? setQuery('') : closeSettings()));

  return (
    <div className="wz-settings">
      <nav className="wz-settings__nav" aria-label={t('Settings sections')}>
        <header className="wz-settings__nav-header">
          <IconButton
            label={t('Close settings')}
            hint="Esc"
            icon={<ArrowLeft size={18} />}
            onClick={closeSettings}
          />
          <h1 className="wz-settings__title">{t('Settings')}</h1>
        </header>
        <div className="wz-settings__search">
          <Input
            type="search"
            aria-label={t('Search settings')}
            placeholder={t('Search settings')}
            icon={<Search size={16} strokeWidth={1.75} />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {indexer}
        {query.trim() ? (
          <SettingsResults
            query={query}
            hits={hits}
            onPick={(sec, text) => useUI.getState().findSetting(sec, text)}
          />
        ) : (
          <ul className="wz-settings__list">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`wz-settings__nav-item${section === s.id ? ' wz-settings__nav-item--active' : ''}`}
                  aria-current={section === s.id ? 'page' : undefined}
                  onClick={() => setSettingsSection(s.id)}
                >
                  <span className="wz-settings__nav-icon">{s.icon}</span>
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <div className="wz-settings__body" key={section}>
        <div className="wz-settings__content">
          <SectionBody section={section} />
        </div>
      </div>
    </div>
  );
}
