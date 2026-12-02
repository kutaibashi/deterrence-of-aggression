// Parses Wikipedia's "Module:Syrian Civil War overview map" Lua data into control points.

/** Prefix of a mark id → actor. Order matters: longer/more specific prefixes first. */
const PREFIX_TO_ACTOR = [
    ['stable_gov_SDF', 'sdf'],
    ['truce_gov_opp', 'regime'],
    ['gov_JaN', 'regime'],
    ['gov', 'regime'],
    ['JaN', 'liberated'],
    ['opp', 'liberated'],
    ['SDF', 'sdf'],
    ['RCA', 'sfa'],
    ['lcl', 'lcl'],
];

/** Marks that are map decoration (passes, road-map icons, overlays), not control. */
const DECORATION = /^(pass_|BSicon|Syria|Mountain|Location|80x80)/;

/**
 * @param {string} mark  mark id without the "m." prefix, or a file name
 * @param {{ lcl?: 'liberated'|'regime'|'sdf' }} [opts]  how to read local-forces marks (default sdf: the only one is Diban, in the SDF zone)
 * @returns {'liberated'|'regime'|'sdf'|'sfa'|null}
 */
export function markToActor(mark, opts = {}) {
    for (const [prefix, actor] of PREFIX_TO_ACTOR) {
        if (mark === prefix || mark.startsWith(`${prefix}_`)) {
            return actor === 'lcl' ? (opts.lcl ?? 'sdf') : actor;
        }
    }
    return null;
}

const LINE = /\{\s*lat\s*=\s*(-?[\d.]+)\s*,\s*long\s*=\s*(-?[\d.]+)\s*,\s*mark\s*=\s*(?:m\.([A-Za-z0-9_]+)|"(?:m\.)?([^"]*)")([^\n]*)/g;
const LABEL = /label\s*=\s*"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]"/;

/**
 * @param {string} lua
 * @param {{ lcl?: 'liberated'|'regime' }} [opts]
 * @returns {Array<{ name: string, lat: number, lon: number, mark: string, actor: string|null, unknown: boolean }>}
 */
export function parseModule(lua, opts = {}) {
    const out = [];
    for (const m of lua.matchAll(LINE)) {
        const mark = m[3] ?? m[4];
        const label = LABEL.exec(m[5]);
        // Local forces: the southern factions (Daraa, Suwayda) were opposition; the one eastern point (Diban) sits in the SDF zone.
        const lat = Number(m[1]);
        const name = label ? label[1] : '';
        // Turkish observation posts sat inside other forces' territory: bases, not control.
        const isPost = /^TSK\b/.test(name);
        const actor = isPost ? null : markToActor(mark, { lcl: lat < 34 ? 'liberated' : 'sdf', ...opts });
        out.push({
            name,
            lat: Number(m[1]),
            lon: Number(m[2]),
            mark,
            actor,
            unknown: actor === null && !isPost && !DECORATION.test(mark),
        });
    }
    return out;
}
