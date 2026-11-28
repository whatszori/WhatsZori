import { BadgeCheck } from 'lucide-react';
import type { Chat } from '../api';
import './VerifiedTick.css';

// the green tick: WhatsApp's own account and verified channels
export function isVerified(chat: Pick<Chat, 'official' | 'channel'>): boolean {
  return !!chat.official || !!chat.channel?.verified;
}

export function VerifiedTick({ chat, size = 15 }: { chat: Chat; size?: number }) {
  if (!isVerified(chat)) return null;
  const label = chat.official ? 'Official WhatsApp account' : 'Verified channel';
  return (
    <span className="wz-verified" title={label}>
      <BadgeCheck size={size} aria-label={label} />
    </span>
  );
}
