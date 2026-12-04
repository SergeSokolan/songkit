import { watchUpdates } from './watch-updates';
import { Piano } from '../pages/piano';
import { Guitar } from '../pages/guitar';
import { StrictMode, useEffect, useRef, useState, type MouseEventHandler } from 'react';
import { createRoot } from 'react-dom/client';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { DrumEditor } from '../pages/drum-editor';
import { WelcomePage } from '../pages/welcome';
import { InstallationGuide } from '../pages/installation-guide';
import { loadDraft } from '../features/draft-recovery';
import type { Draft } from '../entities/drum-pattern';
import { activateUpdate } from './activate-update';
import { Preferences, PreferencesControls } from './preferences';
import { useLanguage } from '../shared/i18n';
import {
  alreadyOpenedEditor,
  entryHref,
  readEntryView,
  rememberEditorVisit,
  type EntryView,
} from './entry-view';
import { useInstallation } from './use-installation';
import './styles/global.css';
function App() {
  const english = useLanguage() === 'en';
  const { installed, install } = useInstallation();
  const [initialEditor] = useState(() => alreadyOpenedEditor() || installed);
  const [explicitView, setExplicitView] = useState(readEntryView);
  const [keepEditor, setKeepEditor] = useState(false);
  const focusHeading = useRef<'pointer' | 'keyboard' | 'history' | null>(null);
  const visiblePage = useRef<HTMLDivElement>(null);
  const [boot, setBoot] = useState<{
    draft: Draft | null;
    error: string;
    route: EntryView | null;
  } | null>(null);
  const [ready, setReady] = useState(false);
  const [offlineError, setOfflineError] = useState('');
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [updateAvailable],
  } = useRegisterSW({
    onNeedReload() {},
    onRegisteredSW(_url, registration) {
      setRegistration(registration);
    },
    onOfflineReady() {
      setReady(true);
    },
    onRegisterError() {
      setOfflineError('Офлайн-режим недоступен. Проверьте соединение и перезагрузите страницу.');
    },
  });
  useEffect(() => {
    if (registration)
      return watchUpdates(registration, window.matchMedia('(any-pointer: fine)').matches);
  }, [registration]);
  useEffect(() => {
    if (keepEditor || (explicitView && explicitView !== 'editor')) return;
    let active = true;
    loadDraft().then(
      (draft) => {
        if (active) setBoot({ draft, error: '', route: explicitView });
      },
      (error) => {
        if (active)
          setBoot({
            draft: null,
            route: explicitView,
            error: error instanceof Error ? error.message : 'Хранилище недоступно',
          });
      },
    );
    return () => {
      active = false;
    };
  }, [explicitView, keepEditor]);
  useEffect(() => {
    let active = true;
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker.ready.then(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const view =
    explicitView ?? (boot && (initialEditor || boot.draft || boot.error ? 'editor' : 'welcome'));
  const readyView =
    view === 'editor' && (!boot || (!keepEditor && boot.route !== explicitView)) ? null : view;
  useEffect(() => {
    const pop = () => {
      focusHeading.current = 'history';
      setExplicitView(readEntryView());
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (readyView === 'editor') {
      setKeepEditor(true);
      rememberEditorVisit();
    }
    if (readyView && focusHeading.current) {
      const focusOrigin = focusHeading.current;
      focusHeading.current = null;
      const heading = visiblePage.current?.querySelector('h1');
      if (heading) {
        heading.dataset.routeFocus = focusOrigin;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      window.scrollTo(0, 0);
    }
  }, [readyView]);

  const navigate =
    (next: EntryView): MouseEventHandler<HTMLAnchorElement> =>
    (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (readyView === next) return;
      history.pushState(null, '', entryHref(next));
      focusHeading.current = event.detail > 0 ? 'pointer' : 'keyboard';
      setExplicitView(next);
    };

  const guitarLink = (
    <a className="secondary-button" href={entryHref('guitar')} onClick={navigate('guitar')}>
      {english ? 'Guitar' : 'Гитара'}
    </a>
  );
  const pianoLink = (
    <a className="secondary-button" href={entryHref('piano')} onClick={navigate('piano')}>
      {english ? 'Piano' : 'Пианино'}
    </a>
  );
  return (
    <>
      {offlineError && (
        <div role="alert" className="inline-notice warning">
          {english
            ? 'Offline mode is unavailable. Check your connection and reload.'
            : offlineError}
        </div>
      )}
      {boot && (keepEditor || readyView === 'editor') && (
        <div hidden={readyView !== 'editor'} ref={readyView === 'editor' ? visiblePage : undefined}>
          <DrumEditor
            visible={readyView === 'editor'}
            guitarLink={guitarLink}
            pianoLink={pianoLink}
            guideHref={entryHref('guide')}
            onGuide={navigate('guide')}
            preferences={<PreferencesControls />}
            initial={boot.draft}
            recoveryError={boot.error}
            offlineReady={ready}
            updateAvailable={updateAvailable}
            onUpdate={activateUpdate}
          />
        </div>
      )}
      {readyView === 'piano' && (
        <div ref={visiblePage}>
          <a className="guitar-link" href={entryHref('editor')} onClick={navigate('editor')}>
            {english ? 'Drums' : 'Ударные'}
          </a>
          <Piano />
        </div>
      )}
      {readyView === 'guitar' && (
        <div ref={visiblePage}>
          <a className="guitar-link" href={entryHref('editor')} onClick={navigate('editor')}>
            {english ? 'Drums' : 'Ударные'}
          </a>
          <Guitar />
        </div>
      )}{' '}
      {readyView === 'welcome' && (
        <div ref={visiblePage}>
          <WelcomePage
            editorHref={entryHref('editor')}
            guitarLink={
              <>
                {guitarLink}
                {pianoLink}
              </>
            }
            guideHref={entryHref('guide')}
            onEditor={navigate('editor')}
            onGuide={navigate('guide')}
          />
        </div>
      )}
      {readyView === 'guide' && (
        <div ref={visiblePage}>
          <InstallationGuide
            editorHref={entryHref('editor')}
            welcomeHref={entryHref('welcome')}
            onEditor={navigate('editor')}
            onWelcome={navigate('welcome')}
            install={install}
            installed={installed}
          />
        </div>
      )}
      {!readyView && (
        <div className="boot-screen">
          songkit<span>.</span>
          <p>{english ? 'Opening the workshop…' : 'Открываем мастерскую…'}</p>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preferences>
      <App />
    </Preferences>
  </StrictMode>,
);
