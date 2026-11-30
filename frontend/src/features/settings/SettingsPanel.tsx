import { useState } from 'react';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useConnection } from '../../stores/connection';
import { useProfile } from '../../stores/profile';
import { useUI, type SettingsSection } from '../../stores/ui';
import { Avatar, IconButton, Input, useLayer } from '../../ui';
import { SECTIONS, SectionBody } from './sections/registry';
import { SettingsResults, useSettingsFind, useSettingsIndex } from './search';
import './SettingsView.css';
import './SettingsPanel.css';

import { t } from '../../i18n';
// Settings inside the sidebar (rail layout): a list of sections, then one section with a back
// arrow. Esc goes back a level.
export function SettingsPanel() {
  const initial = useUI((s) => s.settingsSection);
  const direct = useUI((s) => s.settingsDirect);
  const [page, setPage] = useState<SettingsSection | null>(direct ? initial : null);
  const [query, setQuery] = useState('');
  const profile = useProfile((s) => s.profile);
  const myJid = useConnection((s) => s.auth.me?.jid);
  const closeSettings = useUI((s) => s.closeSettings);

  useLayer(true, () => (page ? setPage(null) : query ? setQuery('') : closeSettings()));
  const { hits, indexer } = useSettingsIndex(query.trim() !== '');
  useSettingsFind(page ?? 'profile');

  if (page) {
    const info = SECTIONS.find((s) => s.id === page);
    return (
      <div className="wz-settings-panel">
        <header className="wz-settings-panel__header">
          <IconButton
            label={t('Back')}
            hint="Esc"
            icon={<ArrowLeft size={18} />}
            onClick={() => setPage(null)}
          />
          <h1 className="wz-settings-panel__title">{info?.label}</h1>
        </header>
        <div className="wz-settings-panel__body" key={page}>
          <SectionBody section={page} />
        </div>
      </div>
    );
  }

  return (
    <div className="wz-settings-panel">
      <header className="wz-settings-panel__header">
        <h1 className="wz-settings-panel__title wz-settings-panel__title--large">
          {t('Settings')}
        </h1>
      </header>
      <div className="wz-settings-panel__search">
        <Input
          type="search"
          aria-label={t('Search settings')}
          placeholder={t('Search settings')}
          icon={<Search size={16} strokeWidth={1.75} />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>
      <div className="wz-settings-panel__scroll">
        {!query && (
          <button
            type="button"
            className="wz-settings-panel__profile"
            onClick={() => setPage('profile')}
          >
            <Avatar name={profile.name || profile.phone} jid={myJid} size={56} />
            <span className="wz-settings-panel__profile-text">
              <span className="wz-settings-panel__profile-name">{profile.name}</span>
              <span className="wz-settings-panel__profile-sub">{profile.about}</span>
            </span>
          </button>
        )}
        {indexer}
        {query.trim() ? (
          <SettingsResults
            query={query}
            hits={hits}
            onPick={(sec, text) => {
              useUI.getState().findSetting(sec, text);
              setPage(sec);
            }}
          />
        ) : (
          <ul className="wz-settings-panel__list">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="wz-settings-panel__item"
                  onClick={() => setPage(s.id)}
                >
                  <span className="wz-settings-panel__icon">{s.icon}</span>
                  <span className="wz-settings-panel__text">
                    <span className="wz-settings-panel__label">{s.label}</span>
                    <span className="wz-settings-panel__hint">{s.hint}</span>
                  </span>
                  <ChevronRight className="wz-settings-panel__chevron" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
