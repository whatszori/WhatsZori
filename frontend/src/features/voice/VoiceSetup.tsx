import { useCallback, useEffect, useRef, useState } from 'react';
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
  const reload = useCallback(
    () =>
      void backend.voice
        .state()
        .then(setState)
        .catch(() => {}),
    [],
  );
  useEffect(reload, [reload]);
  return [state, reload] as const;
}

// the download, with its progress. It runs in Go and carries on with the window closed, so a
// reopened window picks it up from the state instead of starting another one.
function Installer({
  state,
  reload,
  onDone,
}: {
  state: VoiceState;
  reload: () => void;
  onDone: () => void;
}) {
  const [model, setModel] = useState(state.installModel || 'base');
  const [starting, setStarting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    state.installing ? { done: state.done, total: state.total } : null,
  );
  useEffect(
    () => backend.on('voice:progress', (p) => setProgress({ done: p.done, total: p.total })),
    [],
  );
  const running = starting || state.installing;

  // picked up halfway: watch for the end, since the call that started it isn't ours
  useEffect(() => {
    if (!state.installing || starting) return;
    const id = window.setInterval(reload, 1500);
    return () => window.clearInterval(id);
  }, [state.installing, starting, reload]);
  const wasInstalling = useRef(state.installing);
  useEffect(() => {
    if (wasInstalling.current && !state.installing && !starting) {
      setProgress(null);
      if (state.ready) onDone();
      else if (state.error) toastError(new Error(state.error), t('Download failed'));
    }
    wasInstalling.current = state.installing;
  }, [state.installing, state.ready, state.error, starting, onDone]);

  const install = async () => {
    setStarting(true);
    try {
      await backend.voice.install(model);
      onDone();
    } catch (e) {
      toastError(e, t('Download failed'));
    } finally {
      setStarting(false);
      setProgress(null);
      reload();
    }
  };

  return (
    <div className="wz-voice-setup">
      <Segmented
        label={t('Model')}
        size="sm"
        value={running && state.installModel ? state.installModel : model}
        options={MODELS}
        onChange={(m) => !running && setModel(m)}
      />
      {running && progress && progress.total > 0 ? (
        <div className="wz-voice-setup__progress">
          <progress value={progress.done} max={progress.total} />
          <span>{t('{0} of {1}', { 0: mb(progress.done), 1: mb(progress.total) })}</span>
        </div>
      ) : (
        <Button variant="primary" disabled={running} onClick={() => void install()}>
          {running ? t('Starting…') : t('Download')}
        </Button>
      )}
    </div>
  );
}

const ABOUT = t(
  'Voice notes are turned into text right here, with whisper.cpp: the audio never leaves this computer. It needs the engine and a speech model, downloaded once from whisper.cpp’s GitHub and Hugging Face pages and checked against known checksums. Any language; the bigger model makes fewer mistakes and takes longer.',
);

// asked for the first time someone presses "Transcribe"
export function VoiceSetupDialog({
  onClose,
  onReady,
}: {
  onClose: () => void;
  onReady: () => void;
}) {
  const [state, reload] = useVoiceState();
  return (
    <Dialog open title={t('Voice to text')} onClose={onClose} width={460}>
      <p className="wz-voice-setup__about">{ABOUT}</p>
      {!state ? null : !state.supported ? (
        <p className="wz-voice-setup__about">{t('Not available on this system yet.')}</p>
      ) : (
        <Installer state={state} reload={reload} onDone={onReady} />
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
            label={state.model === 'small' ? t('Ready · accurate model') : t('Ready · fast model')}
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
          <Installer state={state} reload={reload} onDone={reload} />
        )}
      </Group>
    </Page>
  );
}
