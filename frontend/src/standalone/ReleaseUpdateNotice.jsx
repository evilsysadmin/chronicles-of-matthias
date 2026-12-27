import { useEffect, useState } from 'react';
import { APP_BUILD_ID } from '../release.js';
import { CHECK_INTERVAL_MS, fetchPublishedReleaseDetails, requestReleaseReload, updateAvailable } from './releaseUpdate.js';
import './release-update.css';
import {fetchPlayerNotes} from '../playerReleaseNotes.mjs';

const DISMISSED_PREFIX = 'chronicles-release-dismissed:';

function isDismissed(release) {
  try { return sessionStorage.getItem(DISMISSED_PREFIX + release) === '1'; }
  catch { return false; }
}

function rememberDismissed(release) {
  try { sessionStorage.setItem(DISMISSED_PREFIX + release, '1'); }
  catch { /* Storage may be blocked; notice is still dismissible in memory. */ }
}

// Never force a reload. During gameplay, require explicit confirmation before
// using the same refresh/resume path as a browser reload.
export default function ReleaseUpdateNotice({ deferReload = true }) {
  const [latest, setLatest] = useState(null);
  const [notes,setNotes] = useState(null);
  const [dismissedReleases, setDismissedReleases] = useState(() => new Set());
  const [snoozed, setSnoozed] = useState(false);
  useEffect(() => {
    let active = true;
    let timer = null;
    let rerun = false;
    let inFlight = false;
    const controller = new AbortController();

    async function check() {
      if (inFlight) { rerun = true; return; }
      inFlight = true;
      try {
        do {
          rerun = false;
          const result = await fetchPublishedReleaseDetails({
            base: import.meta.env.BASE_URL || '/', signal: controller.signal,
          });
          const current = result?.identity;
          if (active && current) {
            setLatest(current);
            if (isDismissed(current)) {
              setDismissedReleases(previous => previous.has(current)
                ? previous : new Set([...previous, current]));
            }
            if (/^[a-f0-9]{40}$/.test(current) && updateAvailable(current, APP_BUILD_ID)) {
              const url = new URL(`${import.meta.env.BASE_URL}release-notes.json`, location.origin);
              url.searchParams.set('sha',current);
              const entries=await fetchPlayerNotes(result.receipt,current,url,controller.signal);
              if(active&&!controller.signal.aborted)setNotes({identity:current,entries});
            }
          }
        } while (active && !controller.signal.aborted && rerun);
      } finally {
        inFlight = false;
      }
    }

    const start = () => {
      if (document.visibilityState === 'hidden' || timer) return;
      void check();
      timer = setInterval(() => void check(), CHECK_INTERVAL_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        clearInterval(timer); timer = null;
      } else start();
    };
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') void check();
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
    };
  }, []);

  useEffect(() => { setSnoozed(false); }, [latest]);
  if (!updateAvailable(latest, APP_BUILD_ID) || dismissedReleases.has(latest) || (deferReload && snoozed)) return null;

  const fresh=notes?.identity===latest?notes.entries:[];
  const dismiss = () => {
    rememberDismissed(latest);
    setDismissedReleases(previous => new Set([...previous, latest]));
  };

  return (
    <aside className="chronicles-release-notice" role="status" aria-live="polite">
      <div className="chronicles-release-copy">
        <strong>Nueva versión disponible</strong>
        <span>{deferReload
          ? 'Puedes recargar ahora o continuar tu expedición.'
          : 'Hay mejoras nuevas listas para cargar.'}</span>
        {fresh.length>0&&<details className="chronicles-release-notes" key={latest}><summary>Novedades ({fresh.length})</summary><ul>{fresh.slice(0,3).map(note=><li key={note.id}>{note.text}</li>)}</ul>{fresh.length>3&&<details><summary>Más novedades</summary><ul>{fresh.slice(3).map(note=><li key={note.id}>{note.text}</li>)}</ul></details>}</details>}
      </div>
      <div className="chronicles-release-actions">
        <button type="button" className="chronicles-release-primary"
          onClick={() => requestReleaseReload({ deferReload })}>Recargar</button>
        {deferReload ? (
          <button type="button" onClick={() => setSnoozed(true)}>Después</button>
        ) : (
          <button type="button" onClick={dismiss}>Ahora no</button>
        )}
      </div>
    </aside>
  );
}
