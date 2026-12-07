import { useEffect, useRef, useState } from 'react';
import { listTakes, saveTake, startCapture, type SavedTake } from './recordings';

export type PianoMix = { context: AudioContext; output: GainNode; captureDone?: Promise<void> };
export function RecordingPanel({ en, getMix }: { en: boolean; getMix: () => PianoMix }) {
  const [takes, setTakes] = useState<SavedTake[]>([]),
    [selected, setSelected] = useState('');
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'saving'>('idle');
  const [metro, setMetro] = useState(false),
    [tempo, setTempo] = useState(96),
    [tempoInput, setTempoInput] = useState('96');
  const [title, setTitle] = useState(''),
    [error, setError] = useState(''),
    [url, setUrl] = useState('');
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const live = useRef(false),
    busy = useRef(false),
    capture = useRef<Awaited<ReturnType<typeof startCapture>> | null>(null);
  const chosen = takes.find((t) => t.id === selected);
  function stop() {
    if (capture.current) {
      capture.current.stop();
      if (live.current) setStatus('saving');
    }
  }
  useEffect(() => {
    live.current = true;
    let current = true;
    void listTakes().then(
      (rows) => {
        if (current) {
          setTakes((prev) => [
            ...prev,
            ...rows.filter((row) => !prev.some((t) => t.id === row.id)),
          ]);
          setSelected((id) => id || rows[0]?.id || '');
        }
      },
      () => {
        if (current) setError('storage');
      },
    );
    const hide = () => {
      if (document.hidden) {
        stop();
        setMetro(false);
      }
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      current = false;
      live.current = false;
      stop();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  useEffect(() => {
    if (!chosen) {
      setUrl('');
      return;
    }
    const next = URL.createObjectURL(chosen.audio);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [chosen]);
  useEffect(() => {
    if (!metro) return;
    const { context, output } = getMix();
    let next = context.currentTime + 0.015;
    const clicks = new Set<OscillatorNode>();
    const tick = () => {
      if (context.state !== 'running') return;
      if (next < context.currentTime) next = context.currentTime + 0.005;
      if (next > context.currentTime + 0.06) return;
      const osc = context.createOscillator(),
        gain = context.createGain();
      osc.frequency.value = 1400;
      gain.gain.setValueAtTime(0.22, next);
      gain.gain.exponentialRampToValueAtTime(0.0001, next + 0.035);
      osc.connect(gain);
      gain.connect(output);
      clicks.add(osc);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        clicks.delete(osc);
      };
      osc.start(next);
      osc.stop(next + 0.04);
      next += 60 / tempo;
    };
    tick();
    const timer = window.setInterval(tick, 20);
    return () => {
      clearInterval(timer);
      for (const osc of clicks) osc.stop();
    };
  }, [metro, tempo, getMix]);
  function toggleMetro() {
    if (metro) {
      setMetro(false);
      return;
    }
    try {
      const { context } = getMix();
      void context.resume().then(
        () => {
          if (live.current && !document.hidden) setMetro(true);
        },
        () => setError('audio'),
      );
    } catch {
      setError('audio');
    }
  }
  async function start() {
    if (busy.current) return;
    busy.current = true;
    setStatus('starting');
    setError('');
    try {
      const mix = getMix();
      const { context, output } = mix;
      await context.resume();
      if (!live.current || document.hidden) return;
      const pending = startCapture(context, output);
      mix.captureDone = pending
        .then((session) => session.result)
        .then(
          () => {},
          () => {},
        );
      const session = await pending;
      capture.current = session;
      if (!live.current || document.hidden) session.stop();
      else setStatus('recording');
      const blob = await session.result;
      if (blob.size <= 44) return;
      const created = Date.now(),
        take = {
          id: crypto.randomUUID(),
          created,
          name:
            title.trim() ||
            (en ? 'Melody ' : 'Мелодия ') +
              new Date(created).toLocaleString(en ? 'en-GB' : 'ru-RU'),
          audio: blob,
        };
      try {
        await saveTake(take);
      } catch {
        if (live.current) {
          setUnsaved((old) => [...old, take.id]);
          setError('save');
        }
      }
      if (live.current) {
        setTakes((old) => [take, ...old]);
        setSelected(take.id);
        setTitle('');
      }
    } catch {
      if (live.current) setError('audio');
    } finally {
      capture.current = null;
      busy.current = false;
      if (live.current) setStatus('idle');
    }
  }
  function changeTempo(value: string) {
    setTempoInput(value);
    const n = Number(value);
    if (Number.isInteger(n) && n >= 40 && n <= 240) setTempo(n);
  }
  return (
    <section
      className="piano-panel piano-recorder"
      data-update-blocked={status !== 'idle' || metro || unsaved.length > 0}
    >
      <div className="piano-tools">
        <h2>{en ? 'Recording' : 'Запись'}</h2>
        <button
          disabled={status === 'saving' || status === 'starting'}
          aria-pressed={status === 'recording'}
          onClick={status === 'recording' ? stop : () => void start()}
        >
          {status === 'recording'
            ? en
              ? '■ Stop recording'
              : '■ Остановить запись'
            : status === 'saving'
              ? en
                ? 'Saving…'
                : 'Сохранение…'
              : status === 'starting'
                ? en
                  ? 'Preparing…'
                  : 'Подготовка…'
                : en
                  ? '● Record audio'
                  : '● Записать исполнение'}
        </button>
      </div>
      <div className="piano-record-controls">
        <label>
          {en ? 'Recording name' : 'Название записи'}{' '}
          <input
            value={title}
            disabled={status !== 'idle'}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={en ? 'Melody' : 'Мелодия'}
          />
        </label>
        <button onClick={toggleMetro} aria-pressed={metro}>
          {en ? 'Metronome' : 'Метроном'} · {metro ? (en ? 'on' : 'вкл.') : en ? 'off' : 'выкл.'}
        </button>
        <label>
          {en ? 'Tempo' : 'Темп'}{' '}
          <input
            type="number"
            min={40}
            max={240}
            value={tempoInput}
            onChange={(e) => changeTempo(e.target.value)}
            onBlur={() => setTempoInput(String(tempo))}
          />{' '}
          BPM
        </label>
      </div>
      <p>
        {en
          ? 'Stop to save the performance on this device. When enabled, the metronome is included in the WAV.'
          : '«Остановить запись» сохраняет исполнение на устройстве. Включённый метроном будет слышен в WAV.'}
      </p>
      {error && (
        <p role="alert">
          {error === 'save'
            ? en
              ? 'Storage failed. Download the WAV before leaving.'
              : 'Не удалось сохранить на устройстве. Скачайте WAV перед выходом.'
            : error === 'storage'
              ? en
                ? 'Could not open saved recordings.'
                : 'Не удалось открыть сохранённые записи.'
              : en
                ? 'Audio unavailable. Check your browser audio settings.'
                : 'Звук недоступен. Проверьте настройки браузера.'}
        </p>
      )}
      {chosen && (
        <div className="piano-take">
          <label>
            {en ? 'Recordings' : 'Мои записи'}{' '}
            <select value={selected} onChange={(e) => setSelected(e.target.value)}>
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {url && (
            <>
              <audio key={url} controls src={url} aria-label={chosen.name} />
              <a
                className="secondary-button"
                href={url}
                download={chosen.name.replace(/[<>:"/\\|?*]/g, '-') + '.wav'}
              >
                {en ? 'Download WAV' : 'Скачать WAV'}
              </a>
            </>
          )}
        </div>
      )}
    </section>
  );
}
