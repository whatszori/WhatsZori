import { AlertCircle, Info, X } from 'lucide-react';
import { useToasts } from '../stores/toasts';
import './Toasts.css';

import { t } from '../i18n';
export function Toasts() {
  const items = useToasts((s) => s.items);
  if (items.length === 0) return null;
  return (
    <div className="wz-toasts" role="region" aria-label={t('Notifications')}>
      {items.map((it) => (
        <div
          key={it.id}
          className={`wz-toast wz-toast--${it.kind}`}
          role={it.kind === 'error' ? 'alert' : 'status'}
        >
          {it.kind === 'error' ? (
            <AlertCircle size={16} strokeWidth={1.75} className="wz-toast__icon" />
          ) : (
            <Info size={16} strokeWidth={1.75} className="wz-toast__icon" />
          )}
          <span className="wz-toast__text">{it.text}</span>
          <button
            type="button"
            className="wz-toast__close"
            aria-label={t('Dismiss')}
            onClick={() => useToasts.getState().dismiss(it.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
