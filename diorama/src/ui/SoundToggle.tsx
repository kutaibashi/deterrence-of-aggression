// «الصوت»: the optional sound, off unless the visitor turns it on (remembered in localStorage). Its engine
// (sound/engine.ts) is a chunk of its own, fetched only once sound is on. A choice remembered from an earlier visit
// waits for the visitor's first tap or key on the page before any sound plays (browsers require a gesture anyway).

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadSoundOn, pageStorage, saveSoundOn } from '../sound/prefs';

const loadEngine = () => import('../sound/engine').then((m) => m.soundEngine());

export function SoundToggle() {
    const [on, setOn] = useState(() => loadSoundOn(pageStorage()));
    const started = useRef(false);
    const apply = useCallback((next: boolean) => {
        if (next) {
            started.current = true;
            loadEngine().then((e) => e.start(), () => undefined);
        } else if (started.current) loadEngine().then((e) => e.stop(), () => undefined);
    }, []);
    // A remembered "on": wait for the first gesture anywhere on the page.
    useEffect(() => {
        if (!on || started.current) return;
        const go = () => {
            if (!started.current) apply(true);
        };
        window.addEventListener('pointerdown', go, { once: true });
        window.addEventListener('keydown', go, { once: true });
        return () => {
            window.removeEventListener('pointerdown', go);
            window.removeEventListener('keydown', go);
        };
    }, [on, apply]);
    const toggle = () => {
        const next = !on;
        setOn(next);
        saveSoundOn(pageStorage(), next);
        apply(next);
    };
    return (
        <button type="button" className="btn btn--dark btn--sound" aria-pressed={on} onClick={toggle} title={on ? 'إيقاف الصوت' : 'تشغيل الصوت'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path className="fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
                {on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
            </svg>
            <span>الصوت</span>
        </button>
    );
}
