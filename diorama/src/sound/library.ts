// The recorded clips, fetched and decoded only once the visitor turns sound on (engine.ts calls load() from start()),
// never at page load. Until a clip has decoded, or if it fails, its voice stays synthesised (core.ts asks get() each
// time it plays). Opus in WebM is tried first where the browser says it plays it, then AAC in M4A.

import { CLIPS, clipUrls, type ClipName } from './samples';

export interface Library {
    /** The clip's buffer once decoded, else null (the voice then plays synthesised). */
    get(name: ClipName): AudioBuffer | null;
    /** Fetches and decodes every clip (once; later calls return the same promise). */
    load(): Promise<void>;
    /** How far it got: decoded and failed clip names. */
    status(): { ready: number; failed: ClipName[]; total: number };
}

type Fetch = (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;

/** Whether this browser says it plays Opus in WebM (some Safaris say no; decoding failures fall back as well). */
export function opusPlayable(): boolean {
    try {
        return typeof Audio !== 'undefined' && new Audio().canPlayType('audio/webm; codecs="opus"') !== '';
    } catch {
        return false;
    }
}

export function createLibrary(ctx: BaseAudioContext, opts: { fetch?: Fetch; opus?: boolean } = {}): Library {
    const fetcher: Fetch = opts.fetch ?? ((url) => fetch(url));
    const opus = opts.opus ?? opusPlayable();
    const buffers = new Map<ClipName, AudioBuffer>();
    const failed: ClipName[] = [];
    let loading: Promise<void> | null = null;

    const one = async (name: ClipName) => {
        for (const url of clipUrls(name, opus)) {
            try {
                const res = await fetcher(url);
                if (!res.ok) continue;
                buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
                return;
            } catch {
                // The next format, or the synthesised voice.
            }
        }
        failed.push(name);
    };

    return {
        get: (name) => buffers.get(name) ?? null,
        load() {
            loading ??= Promise.all((Object.keys(CLIPS) as ClipName[]).map(one)).then(() => undefined);
            return loading;
        },
        status: () => ({ ready: buffers.size, failed: [...failed], total: Object.keys(CLIPS).length }),
    };
}
