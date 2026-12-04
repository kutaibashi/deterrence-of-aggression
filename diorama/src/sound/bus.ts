// The one line between the page and the optional sound: the scene and the page say what happened (a step changed, a
// strike landed, a city was freed, how many columns are on the move), the sound engine (engine.ts, its own chunk,
// fetched only once the visitor turns sound on) listens. With nobody listening an event costs nothing.

export type SoundEvent =
    | { type: 'step' }
    | { type: 'thud'; weight: number }
    /** A strike lands, heard by its kind: an air strike's bomb, a drone's warhead, a shell. */
    | { type: 'impact'; kind: 'drone' | 'airstrike' | 'shelling'; weight: number }
    /** A shelling salvo goes out far off (tube guns, or a rocket launcher's ripple), before it lands. */
    | { type: 'launch'; rocket: boolean }
    /** A jet's approach for an air strike: it is over the target APPROACH_MS later. */
    | { type: 'jet' }
    /** Where the nearest airborne drone is heard: 0..1 near the camera, -1..1 left to right. */
    | { type: 'droneEar'; near: number; pan: number }
    | { type: 'chime' }
    | { type: 'moving'; count: number }
    /** Drones in the air now (0 when none): a thin buzz whose level follows the count. */
    | { type: 'drones'; count: number }
    /** A drone starts its dive (the strike's own thud follows on impact). */
    | { type: 'dive' }
    /** Small-arms fire now: how many tracer lanes are firing (0 when none). */
    | { type: 'firefight'; count: number }
    /** A whole city is freed and its people come out: 'city' (Aleppo, Hama, Homs, Daraa), 'capital' (Damascus). */
    | { type: 'celebrate'; city: string; size: 'city' | 'capital' }
    /** Columns riding with motorcycles on the move now (0 when none). */
    | { type: 'bikes'; count: number }
    /** Saydnaya prison's cell door unlocks (the step that frees it). */
    | { type: 'door' }
    /**
     * The final page opens: the climax of the whole board. `bellAt` (s from now): the camera reaches Idlib's clock
     * tower on the finale's tour and its bell strikes once (absent when the tour does not play).
     */
    | { type: 'finale'; bellAt?: number };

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
