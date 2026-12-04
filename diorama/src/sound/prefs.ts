// The visitor's sound choice, remembered in localStorage. Off unless they turned it on themselves; a storage that
// is blocked or throws reads as off.

export const SOUND_KEY = 'diorama:sound';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The page's localStorage, or null where reading it throws (some privacy modes). */
export function pageStorage(): Store | null {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

export function loadSoundOn(store: Store | null): boolean {
    try {
        return store?.getItem(SOUND_KEY) === '1';
    } catch {
        return false;
    }
}

export function saveSoundOn(store: Store | null, on: boolean): void {
    try {
        store?.setItem(SOUND_KEY, on ? '1' : '0');
    } catch {
        // Not remembered; the choice still holds for this visit.
    }
}
