// The one line between the page and the optional sound: the scene and the page say what happened (a step changed, a
// strike landed, a city was freed, how many columns are on the move), the sound engine (engine.ts, its own chunk,
// fetched only once the visitor turns sound on) listens. With nobody listening an event costs nothing.

export type SoundEvent =
    | { type: 'step' }
    | { type: 'thud'; weight: number }
    | { type: 'chime' }
    | { type: 'moving'; count: number };

type Listener = (e: SoundEvent) => void;
let listener: Listener | null = null;

export const soundBus = {
    /** Whether the engine listens: callers may skip working out events when it does not. */
    get on(): boolean {
        return listener !== null;
    },
    emit(e: SoundEvent): void {
        listener?.(e);
    },
    /** The engine's ear; returns the way to stop listening. */
    listen(l: Listener): () => void {
        listener = l;
        return () => {
            if (listener === l) listener = null;
        };
    },
};
