import { useState } from 'react';
import { MessageCircle, User, Users } from 'lucide-react';
import { backend, type JID } from '../api';
import { initials, nameHue } from '../lib/format';
import { missingAvatars, useAvatars } from '../stores/avatars';
import './Avatar.css';

interface AvatarProps {
  name: string;
  // with a jid the real picture is shown when there is one; initials stay as the fallback
  jid?: JID;
  size?: number;
  group?: boolean;
  online?: boolean;
  // statuses from the last day: a coloured ring while some are unseen, a grey one after
  ring?: 'new' | 'seen';
}

// unsaved contacts are just a number; digits as initials look like a badge, so use a silhouette
const PHONE_LIKE = /^\+?[\d\s().-]+$/;

// the preview from WhatsApp is ~96 px; bigger avatars ask for the full picture
const FULL_FROM = 72;

function useAvatarUrl(jid: JID | undefined, size: number): string {
  const version = useAvatars((s) => (jid ? (s.versions[jid] ?? 0) : 0));
  if (!jid) return '';
  const url = backend.media.avatarUrl(jid, size >= FULL_FROM);
  if (!url || !version) return url;
  return `${url}${url.includes('?') ? '&' : '?'}v=${version}`;
}

// WhatsApp's own account ("+0"): its picture from the server, or a green mark until then
const OFFICIAL = '0@s.whatsapp.net';
// the WhatsZori contact (stores/news NEWS_JID): the app's own logo, nothing to fetch
const WHATSZORI = 'whatszori@news';

export function Avatar({ name, jid, size = 40, group, online, ring }: AvatarProps) {
  const official = jid === OFFICIAL;
  const text = official || PHONE_LIKE.test(name.trim()) ? '' : initials(name);
  const Fallback = official ? MessageCircle : group ? Users : User;
  const url = useAvatarUrl(jid === WHATSZORI ? undefined : jid, size);
  const [loaded, setLoaded] = useState('');
  const [, setMissing] = useState(0);
  if (jid === WHATSZORI)
    return (
      <span
        className="wz-avatar wz-avatar--photo wz-avatar--whatszori"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <img className="wz-avatar__img" src="/logo.svg" alt="" draggable={false} />
      </span>
    );
  const showImg = url !== '' && !missingAvatars.has(url);
  return (
    <span
      className={`wz-avatar${group ? ' wz-avatar--group' : ''}${official ? ' wz-avatar--official' : ''}${loaded === url && showImg ? ' wz-avatar--photo' : ''}${ring ? ` wz-avatar--ring-${ring}` : ''}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        ['--wz-avatar-hue' as string]: nameHue(name),
      }}
      aria-hidden="true"
    >
      {text || <Fallback size={Math.round(size * 0.5)} strokeWidth={1.75} />}
      {showImg && (
        <img
          key={url}
          className="wz-avatar__img"
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(url)}
          onError={() => {
            missingAvatars.add(url);
            setMissing((n) => n + 1);
          }}
        />
      )}
      {online && <span className="wz-avatar__online" />}
    </span>
  );
}
