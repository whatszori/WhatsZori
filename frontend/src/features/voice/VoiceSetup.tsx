import { useEffect, useState } from 'react';
import { backend, type VoiceState } from '../../api';
import { toastError } from '../../stores/toasts';
import { Button, Dialog, Segmented } from '../../ui';
import { Group, Page, Row } from '../settings/sections/common';
import './Voice.css';

import { t } from '../../i18n';
// Voice to text: whisper.cpp and a speech model, downloaded once, run on this computer.

const MODELS = [
  { value: 'base', label: t('Fast · 148 MB') },
  { value: 'small', label: t('Accurate · 488 MB') },
];

function mb(n: number) {
  return `${Math.round(n / 1024 / 1024)} MB`;
}

function useVoiceState() {
  const [state, setState] = useState<VoiceState | null>(null);
  const reload = () =>
    void backend.voice
      .state()
      .then(setState)
      .catch(() => {});
  useEffect(reload, []);
  return [state, reload] as const;
}

// the download, with its progress
function Installer({ onDone }: { onDone: () => void }) {
  const [model, setModel] = useState('base');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  useEffect(
    () => backend.on('voice:progress', (p) => setProgress({ done: p.done, total: p.total })),
    [],
  );

  const install = async () => {
    setBusy(true);
    try {
      await backend.voice.install(model);
      onDone();
    } catch (e) {
      toastError(e, t('Download failed'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="wz-voice-setup">
      <Segmented label={t('Model')} size="sm" value={model} options={MODELS} onChange={setModel} />
      {busy && progress && progress.total > 0 ? (
        <div className="wz-voice-setup__progress">
          <progress value={progress.done} max={progress.total} />
          <span>
            {mb(progress.done)} of {mb(progress.total)}
          </span>
        </div>
      ) : (
        <Button variant="primary" disabled={busy} onClick={() => void install()}>
          {busy ? t('Starting…') : t('Download')}
        </Button>
      )}
    </div>
  );
}

const ABOUT =
  'Voice notes are turned into text right here, with whisper.cpp: the audio never leaves this computer. It needs the engine and a speech model, downloaded once from whisper.cpp’s GitHub and Hugging Face pages and checked against known checksums. Any language; the bigger model makes fewer mistakes and takes longer.';

// asked for the first time someone presses "Transcribe"
export function VoiceSetupDialog({
  onClose,
  onReady,
}: {
  onClose: () => void;
  onReady: () => void;
}) {
  const [state] = useVoiceState();
  return (
    <Dialog open title={t('Voice to text')} onClose={onClose} width={460}>
      <p className="wz-voice-setup__about">{ABOUT}</p>
      {state && !state.supported ? (
        <p className="wz-voice-setup__about">{t('Not available on this system yet.')}</p>
      ) : (
        <Installer onDone={onReady} />
      )}
    </Dialog>
  );
}

// Settings → Voice to text
export function VoiceSection() {
  const [state, reload] = useVoiceState();
  return (
    <Page title={t('Voice to text')} lead={ABOUT}>
      <Group>
        {!state ? null : !state.supported ? (
          <p className="wz-voice-setup__about">{t('Not available on this system yet.')}</p>
        ) : state.ready ? (
          <Row
            label={`Ready · ${state.model === 'small' ? 'accurate model' : 'fast model'}`}
            description={
              state.system
                ? t(
                    'Using the whisper-cli installed on this system. Press “Transcribe” on any voice note.',
                  )
                : t(
                    'Press “Transcribe” on any voice note. Removing the download keeps the transcripts already made.',
                  )
            }
          >
            <Button
              variant="ghost"
              onClick={() =>
                void backend.voice
                  .remove()
                  .then(reload)
                  .catch((e) => toastError(e))
              }
            >
              {t('Remove download')}
            </Button>
          </Row>
        ) : (
          <Installer onDone={reload} />
        )}
      </Group>
    </Page>
  );
}
