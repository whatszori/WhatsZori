import type { ReactNode } from 'react';
import {
  Bell,
  Brush,
  CircleUser,
  History,
  Info,
  Palette,
  Puzzle,
  ShieldCheck,
  Store,
  Users,
  MessageSquareText,
  ArchiveRestore,
  Captions,
} from 'lucide-react';
import type { SettingsSection } from '../../../stores/ui';
import { AboutSection } from './AboutSection';
import { AppearanceSection } from './AppearanceSection';
import { MarketplaceSection, PluginsSection } from './ExtensionsSections';
import { HistorySection } from './HistorySection';
import { NotificationsSection } from './NotificationsSection';
import { PrivacySection } from './PrivacySection';
import { ProfileSection } from './ProfileSection';
import { ThemesSection } from './ThemesSection';
import { Page } from './common';
import { QuickRepliesSection } from './QuickRepliesSection';
import { BackupSection } from './BackupSection';
import { VoiceSection } from '../../voice/VoiceSetup';
import { AccountsSection } from '../../accounts/Accounts';

export interface SectionInfo {
  id: SettingsSection;
  label: string;
  hint: string;
  icon: ReactNode;
}

export const SECTIONS: SectionInfo[] = [
  {
    id: 'profile',
    label: 'Profile',
    hint: 'Name, about, phone number',
    icon: <CircleUser size={18} />,
  },
  {
    id: 'accounts',
    label: 'Accounts',
    hint: 'Several numbers in one WhatsZori',
    icon: <Users size={18} />,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    hint: 'Theme, accent, layout, text size',
    icon: <Palette size={18} />,
  },
  {
    id: 'quick-replies',
    label: 'Quick replies',
    hint: 'Saved answers, typed as /shortcut',
    icon: <MessageSquareText size={18} />,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    hint: 'Desktop notifications, preview, sound',
    icon: <Bell size={18} />,
  },
  {
    id: 'privacy',
    label: 'Privacy',
    hint: 'Ghost mode, read receipts',
    icon: <ShieldCheck size={18} />,
  },
  {
    id: 'history',
    label: 'Anti-delete & history',
    hint: 'Deleted messages, edit history',
    icon: <History size={18} />,
  },
  {
    id: 'voice',
    label: 'Voice to text',
    hint: 'Voice notes as text, on this computer',
    icon: <Captions size={18} />,
  },
  {
    id: 'backup',
    label: 'Backup',
    hint: 'Every account in one encrypted file',
    icon: <ArchiveRestore size={18} />,
  },
  { id: 'plugins', label: 'Plugins', hint: 'Installed plugins', icon: <Puzzle size={18} /> },
  {
    id: 'themes',
    label: 'Themes',
    hint: 'Installed themes and their modules',
    icon: <Brush size={18} />,
  },
  { id: 'marketplace', label: 'Marketplace', hint: 'Coming soon', icon: <Store size={18} /> },
  {
    id: 'about',
    label: 'About',
    hint: 'Version, disclaimer, links, log out',
    icon: <Info size={18} />,
  },
];

export function SectionBody({ section }: { section: SettingsSection }) {
  switch (section) {
    case 'profile':
      return <ProfileSection />;
    case 'accounts':
      return (
        <Page title="Accounts" lead="Add your other numbers: a shop, work, personal.">
          <AccountsSection />
        </Page>
      );
    case 'voice':
      return <VoiceSection />;
    case 'backup':
      return <BackupSection />;
    case 'quick-replies':
      return <QuickRepliesSection />;
    case 'notifications':
      return <NotificationsSection />;
    case 'privacy':
      return <PrivacySection />;
    case 'history':
      return <HistorySection />;
    case 'plugins':
      return <PluginsSection />;
    case 'themes':
      return <ThemesSection />;
    case 'marketplace':
      return <MarketplaceSection />;
    case 'about':
      return <AboutSection />;
    default:
      return <AppearanceSection />;
  }
}
