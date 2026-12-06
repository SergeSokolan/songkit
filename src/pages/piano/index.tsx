import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../shared/i18n';
import { RecordingPanel, type PianoMix } from './recording-panel';
import './style.css';

// Two piano-like manuals on a physical QWERTY keyboard, in ascending pitch order.
const bindings = 'ZSXDCVGBHNJM,L.;/Q2W3E4RT6Y7UI9O0P-[]';
const punctuation: Record<string, string> = {
  ',': 'Comma',
  '.': 'Period',
  ';': 'Semicolon',
  '/': 'Slash',
  '-': 'Minus',
  '[': 'BracketLeft',
  ']': 'BracketRight',
};
const codes = Array.from(
  bindings,
  (key) => punctuation[key] ?? (/\d/.test(key) ? 'Digit' : 'Key') + key,
);
const american = 'C C♯/D♭ D D♯/E♭ E F F♯/G♭ G G♯/A♭ A A♯/B♭ B'.split(' ');
const russian = 'до до♯/ре♭ ре ре♯/ми♭ ми фа фа♯/соль♭ соль соль♯/ля♭ ля ля♯/си♭ си'.split(' ');
const white = [0, 2, 4, 5, 7, 9, 11, 12];
const major = [0, 2, 4, 5, 7, 9, 11];
const octaveNames = [
  'Субконтроктава',
  'Контроктава',
  'Большая октава',
  'Малая октава',
  'Первая октава',
  'Вторая октава',
  'Третья октава',
  'Четвёртая октава',
  'Пятая октава',
];
const octaveForms = [
  'субконтроктавы',
  'контроктавы',
  'большой октавы',
  'малой октавы',
  'первой октавы',
  'второй октавы',
  'третьей октавы',
  'четвёртой октавы',
  'пятой октавы',
];
function spelling(note: number, names: string[], flat: boolean) {
  const [sharp, alternative] = names[note % 12].split('/');
  return flat && alternative ? alternative : sharp;
}
function scales(notes: number[], en: boolean) {
  const pitches = [...new Set(notes.map((note) => note % 12))];
  if (pitches.length < 3)
    return en
      ? 'Play three different notes to see suggestions.'
      : 'Сыграйте три разные ноты для первой подсказки.';
  const matches: string[] = [];
  for (let root = 0; root < 12; root++) {
    if (pitches.every((p) => major.includes((p - root + 12) % 12))) {
      matches.push(
        american[root] +
          (en ? ' major' : ' мажор') +
          ' / ' +
          american[(root + 9) % 12] +
          (en ? ' minor' : ' минор'),
      );
    }
  }
  return (
    matches.join(' · ') ||
    (en
      ? 'No major or natural minor scale contains every note.'
      : 'Ни одна мажорная или натуральная минорная гамма не содержит все записанные ноты.')
  );
}
export function Piano() {
  const en = useLanguage() === 'en';
  const [oct, setOct] = useState(4),
    [last, setLast] = useState<number | null>(null);
  const [record, setRecord] = useState(false),
    [notes, setNotes] = useState<number[]>([]);
  const [active, setActive] = useState<number[]>([]),
    [audioError, setAudioError] = useState(false);
  const [flat, setFlat] = useState(false);
  function name(note: number, names: string[]) {
    const pitch = spelling(note, names, flat),
      octave = Math.floor(note / 12) - 1;
    return names === american
      ? pitch + octave
      : pitch.replace('♭', '-бемоль').replace('♯', '-диез') + ' ' + octaveForms[octave];
  }
  const audio = useRef<PianoMix | null>(null);
  const getMix = useCallback(() => {
    if (!audio.current) {
      const context = new AudioContext(),
        output = context.createGain();
      output.connect(context.destination);
      audio.current = { context, output };
    }
    return audio.current;
  }, []);
  const voices = useRef(new Map<string, { note: number; stop?: () => void }>());
  function release(id: string) {
    voices.current.get(id)?.stop?.();
    voices.current.delete(id);
    setActive([...voices.current.values()].map((v) => v.note));
  }
  function press(id: string, note: number) {
    if (voices.current.has(id)) return;

    voices.current.set(id, { note });
    setActive([...voices.current.values()].map((v) => v.note));
    setLast(note);
    if (record) setNotes((old) => [...old, note]);
    try {
      const { context: ctx, output } = getMix();
      void ctx.resume().catch(() => setAudioError(true));
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        now = ctx.currentTime;
      osc.type = 'triangle';
      osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.17, now + 0.012);
      gain.gain.setTargetAtTime(0.055, now + 0.04, 0.32);
      osc.connect(gain);
      gain.connect(output);
      osc.start();
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      voices.current.set(id, {
        note,
        stop: () => {
          gain.gain.cancelAndHoldAtTime(ctx.currentTime);
          gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.018);
          osc.stop(ctx.currentTime + 0.12);
        },
      });
    } catch {
      setAudioError(true);
    }
  }
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input,textarea,select,[contenteditable=true]')
      )
        return;
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      const i = codes.indexOf(e.code);
      if (i < 0) return;
      e.preventDefault();
      if (!e.repeat) press(e.code, oct * 12 + i);
    }
    function up(e: KeyboardEvent) {
      if (voices.current.has(e.code)) release(e.code);
    }
    function hush() {
      for (const id of voices.current.keys()) release(id);
    }
    function hidden() {
      if (document.hidden) hush();
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', hush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', hush);
      document.removeEventListener('visibilitychange', hidden);
    };
  });
  useEffect(() => {
    const playing = voices.current;
    return () => {
      for (const voice of playing.values()) voice.stop?.();
      playing.clear();
      const mix = audio.current;
      if (mix)
        void Promise.resolve(mix.captureDone)
          .then(() => mix.context.close())
          .catch(() => {});
      audio.current = null;
    };
  }, []);
  return (
    <main className="piano" data-update-blocked={record || notes.length > 0 || active.length > 0}>
      <h1>{en ? 'Piano' : 'Пианино'}</h1>
      <p className="piano-desktop-help">
        {en
          ? 'Lower notes start at Z, higher notes at Q. The row above each plays the black keys.'
          : 'Нижние ноты начинаются с Z, верхние — с Q. Для чёрных нот используйте клавиши на ряд выше.'}
      </p>
      <p className="piano-touch-help">
        {en
          ? 'Swipe the octave names to move along the keyboard.'
          : 'Проведите по названиям октав, чтобы передвинуть клавиатуру.'}
      </p>
      <section className="piano-panel">
        <div className="piano-tools">
          <strong>
            {last === null ? '—' : name(last, american) + ' · ' + name(last, russian)}
          </strong>
          <div>
            <button
              aria-label={en ? 'Lower octave' : 'Октавой ниже'}
              disabled={oct <= 2}
              onClick={() => setOct(oct - 1)}
            >
              −
            </button>{' '}
            <span>{'C' + (oct - 1) + ' – C' + (oct + 2)}</span>{' '}
            <button
              aria-label={en ? 'Higher octave' : 'Октавой выше'}
              disabled={oct >= 6}
              onClick={() => setOct(oct + 1)}
            >
              +
            </button>
          </div>
        </div>
        <div className="piano-scroll">
          <div className="piano-range">
            {[-1, 0, 1].map((offset) => {
              const register = oct + offset,
                start = (offset + 1) * 12;
              const keys = bindings.slice(start, start + (offset === 1 ? 13 : 12));
              const whiteCount = offset === 1 ? 8 : 7;
              return (
                <div className="piano-octave" key={offset}>
                  <div className="piano-register">
                    {en ? 'Octave ' + register : octaveNames[register]}
                  </div>
                  <div className="piano-keys">
                    {Array.from(keys, (key, i) => {
                      const note = (register + 1) * 12 + i,
                        dark = !white.includes(i);
                      return (
                        <button
                          key={key}
                          className={dark ? 'black' : ''}
                          style={
                            dark
                              ? {
                                  left:
                                    (white.filter((x) => x < i).length / whiteCount) * 100 + '%',
                                  width: 64 / whiteCount + '%',
                                }
                              : { width: 100 / whiteCount + '%' }
                          }
                          aria-label={
                            name(note, american) + ' · ' + name(note, russian) + ' (' + key + ')'
                          }
                          data-active={active.includes(note)}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            press('p' + e.pointerId, note);
                          }}
                          onLostPointerCapture={(e) => release('p' + e.pointerId)}
                          onClick={(e) => {
                            if (e.detail === 0) {
                              const id = 'click' + note;
                              press(id, note);
                              window.setTimeout(() => release(id), 240);
                            }
                          }}
                        >
                          <span className="piano-pitch">
                            {spelling(i, american, flat)}
                            {i % 12 === 0 ? Math.floor(note / 12) - 1 : ''}
                          </span>
                          <kbd>{key}</kbd>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <label className="piano-spelling">
          {en ? 'Black key spelling' : 'Написание чёрных клавиш'}{' '}
          <select
            value={flat ? 'flat' : 'sharp'}
            onChange={(e) => setFlat(e.target.value === 'flat')}
          >
            <option value="sharp">{en ? 'Sharps (♯)' : 'Диезы (♯)'}</option>
            <option value="flat">{en ? 'Flats (♭)' : 'Бемоли (♭)'}</option>
          </select>
        </label>
      </section>
      <RecordingPanel en={en} getMix={getMix} />
      {audioError && (
        <p role="alert">
          {en
            ? 'Audio unavailable. Check your browser audio settings.'
            : 'Звук недоступен. Проверьте настройки звука браузера.'}
        </p>
      )}
      <section className="piano-panel">
        <div className="piano-tools">
          <h2>{en ? 'Note picking' : 'Подбор'}</h2>
          <div>
            <button aria-pressed={record} onClick={() => setRecord(!record)}>
              {record
                ? en
                  ? 'Stop picking'
                  : 'Остановить подбор'
                : en
                  ? 'Start picking'
                  : 'Начать подбор'}
            </button>{' '}
            {notes.length > 0 && (
              <button onClick={() => setNotes([])}>{en ? 'Clear' : 'Очистить'}</button>
            )}
          </div>
        </div>
        {notes.length ? (
          <>
            <p>{notes.map((n) => name(n, american)).join(' · ')}</p>
            <p>{notes.map((n) => name(n, russian)).join(' · ')}</p>
          </>
        ) : (
          <p>
            {record
              ? en
                ? 'Play the first note.'
                : 'Сыграйте первую ноту.'
              : en
                ? 'Start picking to collect notes in order.'
                : 'Нажмите «Начать подбор», чтобы собрать сыгранные ноты в строку.'}
          </p>
        )}
        {notes.length > 0 && (
          <>
            <h3>{en ? 'Compatible keys and scales' : 'Подходящие тональности и гаммы'}</h3>
            <p>{scales(notes, en)}</p>
          </>
        )}
      </section>
    </main>
  );
}
