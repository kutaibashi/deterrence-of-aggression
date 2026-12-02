# غرفة عمليات ردع العدوان — design

Date: 2026-12-02 · Owner: Kutaiba (for handover to the Syrian Zone team) · Status: draft for owner approval

## 1. Intent

A page that commemorates معركة ردع العدوان (27 Nov – 8 Dec 2024) by showing, day by day and hour by hour, how the map of Syria changed until the fall of Damascus. It must be **visually striking** and must read as a **memorial (تخليد)**, not a game. The owner will offer it to Syrian Zone (syrian.zone) as a pull request to their open-source repo, after first showing them a private preview link.

Timing: the second anniversary of liberation is **8 Dec 2026** (6 days from now). The new Syrian Army is publishing one video per battle day (#هكذا_تحررت_سوريا); days 1–6 are in hand, days 7–12 are expected 3–8 Dec.

## 2. Goals, non-goals, anti-goals

**Goals**
- A "war room board" the visitor watches or steps through: 12 days, several timed steps per day, each step changing the control map, with a dispatch (headline, short narrative, time, places) and sources.
- Ends on a memorial frame for 8 Dec 2024.
- Accurate and sourced to the standard Syrian Zone applies to its promises tracker: every change of control traceable to a source; disputed dates marked as disputed.
- Ready to merge: built inside their repo and conventions (tokens, RTL, a11y at 0 axe violations, SSR, their gate).

**Non-goals**
- Not a game: no player choices, scores or turns.
- Not a tactical military history: no unit-by-unit order of battle, casualty counters or weapons.
- No events outside 27 Nov – 8 Dec 2024 (e.g. Manbij on 9 Dec), except a one-line epilogue at most.

**Anti-goals (failure even if it works)**
- Painting all of Syria green on 8 Dec (the SDF held the north-east; that would be false).
- Republishing the army videos' footage or map frames (copyrighted; used only as a source).
- Triumphalism that erases the cost, or sectarian framing.
- Hard-coded colours or a page their gate rejects.

## 3. Constraints (from their repo)

- Laravel 13 + Inertia + React 19 + TS; Arabic RTL; Western digits; product copy Arabic, code/docs English.
- Colour only via tokens (`hsl(var(--…))`); 14 themes; `Lib/theme.test.ts` checks contrast.
- One `<main>`, one `<h1>`, every control named, axe sweep 0 violations (add the path to `scripts/a11y_axe_audit.py`).
- Layering: `Pages/<Feature>` → `Domain/<module>` → shared. No new duplicate primitives.
- SEO record in `resources/data/seo.json`; nav entry in `resources/data/site-modules.json` (group `maps`, "سوريا والخرائط"); OG card in `resources/og/cards.json`.
- Gold accent: `--sz-node` (brand "عقدة ذهبية"). Indigo: `--background/--card` under `nili-night`.
- Local setup: PHP 8.5 OK (needs ^8.3), SQLite default. **Bun is not installed**; npm also works (no new dependencies are added, see §8.5).

## 4. Approaches considered (handover form)

1. **Pull request into their repo — chosen by the owner**, with a **private preview link first** to pitch the idea and gather feedback.
2. Standalone page (HTML + JS + data) they host/embed — rejected: lives outside their shell and theming; they would have to rewrite it.
3. Self-contained React component + data package for them to wire — rejected: nearly the cost of (1) without proof it runs in their site.

## 5. The look (approved in mockups)

Direction **A "situation table" + C's memorial elements** (mockup: `.superpowers/brainstorm/*/content/combined.html`).

- A dark indigo board in every site theme (a deliberate "room you enter"): wrapper with `data-scheme="dark"` + `data-theme="nili-night"`-equivalent tokens for the subtree, still token-only. *Needs the Syrian Zone team's acceptance as an exception.*
- Header: "غرفة عمليات ردع العدوان", date range, controls ▶ تشغيل / ‹ السابق / التالي ›.
- Dispatch column (start side in RTL): huge gold day number "4 · من 12 يوماً", weekday + date, headline, 2–3 line narrative, one short quoted line from that day's narration with credit, small counters (e.g. cities, airports).
- The board: Syria on a hex-grid table with glow; liberated area in green, regime area in dark indigo, SDF area in a third muted colour; gold advance arrows; city markers with Arabic labels; a legend.
- Day rail: 12 segments under the board; past = gold, current = outlined, future = dim; clicking jumps.
- Day 12 closing frame: the board recedes; "اليوم الثاني عشر · 8 كانون الأول 2024 · دمشق حرّة", final map (north-east in SDF colour), a short commemorative line, "أعد المشاهدة من اليوم الأول".

## 6. How it works (proposed — owner can correct)

### 6.1 Map rendering: SVG, not MapLibre (builder's call, reasoned)
The board is a stylised table, not a street map, so a tiled basemap adds weight without adding meaning. Rendering it as **SVG** lets every fill use `hsl(var(--token))` directly (MapLibre needs resolved colours), server-renders with the page, animates with CSS, and follows their `Governorates` page precedent (static SVG). Geometry is pre-projected to SVG paths by a build script (like their `scripts/export-crossings-map.mjs`), so there is no new runtime dependency. Layers: country outline, governorate borders (light), Euphrates, M4/M5 lines, control polygons per step, arrows, city markers. Gentle zoom on the active front by animating the `viewBox`.

### 6.2 Data
`resources/data/war-room/` (or the folder their README dictates):
- `days.json`: 12 days → each `{ day, date, weekday, headline_ar, narrative_ar, quote_ar?, quote_credit?, stats?, steps[] }`; each step `{ time, label_ar, places[{ name_ar, lat, lon, actor }], arrows[], control_ref, sources[], disputed? }`.
- `control/*.json`: one control snapshot per step: polygons per actor (`liberated` = MOC + allied opposition + SOR/local; `sdf`; `regime`; optionally `sfa` and `idf` small areas), pre-projected paths.
- `sources.json`: id → title, publisher, URL, date accessed, licence.
- **How the polygons are made:** point data from Wikipedia's *Module:Syrian Civil War overview map*, one revision per day (IDs in `research/web-chronology.md`, CC BY-SA 4.0), with the Sept-2023 revision as the pre-offensive baseline → Voronoi cells clipped to the Syria boundary (geoBoundaries ADM0, ODbL) → dissolved by controller → simplified. Intra-day steps and corrections are then hand-edited against the transcripts (`research/videos/speech/`) and the web chronology. The data file carries attribution (CC BY-SA 4.0 + ODbL); code stays MIT.
- Days 7–12: built from web sources now, refined when the remaining videos arrive.

### 6.3 Behaviour
- Initial state: day 1, first step, paused (no autoplay on load).
- ▶ تشغيل steps through all steps (~2.5 s per step, pause at each day boundary); pause any time. Keyboard: ←/→ previous/next step (respecting RTL meaning), Space play/pause; the rail is a real tab list (`Lib/useTabList.ts`) or buttons.
- `prefers-reduced-motion`: no animated transitions; steps swap instantly; autoplay still available.
- URL keeps the position (`?day=4&step=2`) so a day can be shared.
- Accessible equivalent: every day's dispatch and its places render as text in the DOM (server-rendered, good for SEO); the SVG gets a `role="img"` label summarising the step; a "الأحداث كنص" section lists all days.
- Mobile: board on top, dispatch below, rail scrolls horizontally.

### 6.4 Wiring in their repo
Route (closure, near `/crossings` in `routes/web.php`) → `Pages/WarRoom/Index.tsx` with `_components/` (Board, Dispatch, DayRail, Controls, ClosingFrame) and `_lib/` (playback). `PageShell` `full`. SEO record, site-modules entry (group `maps`), OG card, a11y route, `resources/data/README.md` row, `docs/modules/war-room.md`. Links out to `/promises`, `/govtcvs`, `/roznama` (عيد التحرير).

### 6.5 Preview link (before the PR)
A private artifact built from the same components and data, bundled standalone with the `nili-night` token values inlined, so the owner can show it to the team before the PR exists.

## 7. Content rules
- Copy in accessible MSA (الفصحى الميسّرة), sober and commemorative; terminology consistent with the site ("النظام السابق", "التحرير"), no sectarian language.
- Every place name checked against the map (machine transcripts contain errors).
- Disputed dates shown honestly (e.g. Daraa night 6/7 Dec; Homs 7/8 Dec; Latakia/Tartus 8/9 Dec).
- Quotes: short lines from the series narration, credited "من سلسلة #هكذا_تحررت_سوريا — الجيش العربي السوري"; no footage, no frames.

## 8. Decisions (2026-12-02)

Owner: "don't worry about the merge, focus only on the building." So the target is a **complete, high-quality build** (preview link, then a merge-ready PR); the team's review and merge timing is out of scope. Days 7–12 are built from web sources and refined as the remaining videos arrive.

Proposed by Claude, standing unless the owner overrides:
1. **Actors and colours.** Green "محرّر" for all opposition forces (MOC, SNA, southern room, local factions), including the north held before 27 Nov (Afrin, Azaz, Ras al-Ain). SDF in its own muted colour. Regime dark indigo. Shown small with labels: ISIS pockets in the Badia, the al-Tanf zone (SFA), and on day 12 the Israeli incursion into the buffer zone. Hmeimim/Tartus Russian bases are not shown. SNA gains from the SDF (Tal Rifaat, 1 Dec) turn green but the dispatch states the fact without a "تحرير" headline.
2. **Video sources.** Cited as «سلسلة #هكذا_تحررت_سوريا — الجيش العربي السوري، اليوم N» with the publication date, linked to the post on the official channels supplied by the owner: Telegram https://t.me/SyrArArmy and X https://x.com/SyrArArmy (per-post URLs found during the build, e.g. via the public preview t.me/s/SyrArArmy). Without a URL, a narration-only intra-day time is still used but its step also cites the nearest agency/Wikipedia source for the day.
3. **Precedence.** Agencies/Wikipedia set the *date* of a control change; the narration sets the *hour* within the day; a conflict between them marks the step `disputed`.
4. **Address** `/liberation`, H1 "غرفة عمليات ردع العدوان".
5. **Pipeline location.** The polygon pipeline (Wikipedia module → Voronoi → clip → dissolve → hand corrections) lives in this project folder, not in their repo. The PR carries only the output JSON with provenance, plus a small vitest that validates its shape. No new dependencies in their repo, so no lockfile change; their gate is run locally with npm without committing a `package-lock.json`.
6. **Theme fallback.** The board is written so that removing the forced `data-scheme="dark"` wrapper yields a theme-following variant; contrast is checked in both.
7. **Wording.** Follow the site: «النظام السابق», not «البائد».

## 9. Left to the builder
Exact step timings, arrow geometry, polygon simplification tolerance, component breakdown, hex-grid density, the counters chosen per day, test coverage beyond their gate.

## 10. Sources on file
- `research/web-chronology.md`: day-by-day chronology with URLs and the open-data inventory.
- `research/videos/`: series days 1–6 (local, not for republication) + transcripts.
