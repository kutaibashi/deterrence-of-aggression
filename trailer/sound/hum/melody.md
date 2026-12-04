# Trailer hum: composed melody and render plan

**Status:** composed on 2026-12-04, not rendered yet. Generation waits for the owner to sign `audio/contract.json`.
**Label:** a **synthesised** hum (the `layered` vocal-only style). No instrument appears anywhere in the output.
The data the render reads is in `melody.json`, next to this file. That file is the source of truth; the tables below copy it.

## Character
- **Maqam:** **Nahawand on D.**
  - Lower jins: Nahawand, D–E–F–G.
  - Upper jins, rising: Hijaz on A (A–B♭–C♯–D). Its C♯ pulls hard toward the top D, which gives the lift at 52–60 s its weight.
  - Descending: a Kurd colour (C natural). E♭3 gives Hama (27–29 s) a moment of memory.
- **Why not Hijaz or Bayati as the home maqam:**
  - Both are closely tied to adhan and recitation practice.
  - Nahawand serves a dawn release better.
  - It keeps a Levantine colour through its Hijaz upper jins.
  - It needs no quarter tones: 12-TET at A4 = 440 Hz.
- **Tempo:** free, timed in seconds (equivalent to a 60 BPM grid, one beat = 1 s).
  - Long held notes, 90 ms glides between notes.
  - No melisma, trills or free-rhythm ornament. That is deliberate: it keeps the hum away from recitation style.
- **Range:**
  - Lead: D3 (147 Hz) to E4 (330 Hz), a male hum.
  - Lower voice: down to A2 (110 Hz), clear of the 75 Hz floor that `voice-check` checks.
- **Breathing:** every phrase is ≤ 8.6 s, with breaths of at least 0.4 s. `voice-check` flags any unbroken stretch over 9 s.
- **Original line:** the tune is not drawn from any known nasheed or chant. The owner confirms this by ear at the listening step.

## Shape against the beat map
| Time | Picture | Hum |
|---|---|---|
| 0–8 s | frozen dusty board | one voice, pp, D3→E3→F3 and falling back: stillness |
| 8–10.4 s | the swarm cuts the dust | **silent**: the drone pass breaks the stillness |
| 10.4–22 s | live board, M5, Aleppo | re-enters pp; doubles fade in at 14–16 s; climbs to A3 and holds it mf at 20–22 s (Aleppo) |
| 22–30 s | Hama's norias | falls back; the lower voice enters; E♭3 for memory; settles on D3 |
| 30–40 s | Homs, the clock tower | the first big phrase: A3–B♭3–C♯4 (Hijaz tension) → touches D4 f at 35.5 s, then descends and thins |
| 40–46 s | Saydnaya | near silence: a single unlayered D3 at ppp, 42–45.5 s |
| 46–52 s | green spreads south | builds from D3 to B♭3, crescendo; the lower voice returns at 49 s |
| 52–60 s | dawn, «سوريا حرّة» | **the lift:** D4 f, full layers; C♯4→D4; peak E4 ff at 57.4–59 s over the lower A3; lands on D4 |
| 60–68 s | the turn (phone, laptop) | calm, p: A3–G3–F3 under the long VO line |
| 68–70 s | end card | solo E3→D3 resolve, fading to silence by 69.7 s |

## Lead voice (seconds, note, Hz, dynamic)
Gaps between rows are breaths or rests. Dynamics map to the guide's level: ppp −24, pp −18, p −12, mp −8, mf −5, f −2, ff 0 dB.

| Start | End | Note | Hz | Dyn |
|---|---|---|---|---|
| 1.5 | 5.0 | D3 | 146.83 | pp |
| 5.0 | 6.5 | E3 | 164.81 | p |
| 6.5 | 7.6 | F3 | 174.61 | p |
| 7.6 | 8.0 | E3 | 164.81 | pp |
| 10.4 | 12.0 | D3 | 146.83 | pp |
| 12.0 | 13.0 | F3 | 174.61 | p |
| 13.0 | 14.0 | G3 | 196.00 | p |
| 14.0 | 16.5 | A3 | 220.00 | mp |
| 16.5 | 17.2 | G3 | 196.00 | p |
| 17.8 | 19.0 | A3 | 220.00 | mp |
| 19.0 | 20.0 | B♭3 | 233.08 | mp |
| 20.0 | 22.0 | A3 | 220.00 | mf |
| 22.0 | 23.0 | G3 | 196.00 | mp |
| 23.0 | 24.0 | F3 | 174.61 | p |
| 24.6 | 26.0 | E3 | 164.81 | p |
| 26.0 | 27.0 | F3 | 174.61 | mp |
| 27.0 | 29.0 | E♭3 | 155.56 | p |
| 29.0 | 30.4 | D3 | 146.83 | p |
| 31.0 | 32.0 | A3 | 220.00 | mp |
| 32.0 | 33.0 | B♭3 | 233.08 | mf |
| 33.0 | 35.5 | C♯4 | 277.18 | mf |
| 35.5 | 37.0 | D4 | 293.66 | f |
| 37.0 | 38.0 | C4 | 261.63 | mf |
| 38.0 | 38.8 | B♭3 | 233.08 | mp |
| 38.8 | 39.6 | A3 | 220.00 | p |
| 42.0 | 45.5 | D3 | 146.83 | ppp |
| 46.6 | 48.0 | D3 | 146.83 | p |
| 48.0 | 49.0 | F3 | 174.61 | p |
| 49.0 | 50.0 | G3 | 196.00 | mp |
| 50.0 | 51.0 | A3 | 220.00 | mf |
| 51.0 | 51.6 | B♭3 | 233.08 | mf |
| 52.0 | 54.5 | D4 | 293.66 | f |
| 54.5 | 55.5 | C♯4 | 277.18 | f |
| 55.5 | 57.0 | D4 | 293.66 | f |
| 57.4 | 59.0 | E4 | 329.63 | ff |
| 59.0 | 60.4 | D4 | 293.66 | f |
| 61.0 | 64.0 | A3 | 220.00 | p |
| 64.0 | 65.0 | G3 | 196.00 | p |
| 65.0 | 66.6 | F3 | 174.61 | p |
| 67.0 | 67.6 | E3 | 164.81 | p |
| 67.6 | 69.7 | D3 | 146.83 | pp |

## Lower voice (composed, sung −6 dB under the lead)
The intervals against the lead are fourths, fifths, thirds and sixths, all inside the maqam.

| Start | End | Note | Under the lead's | Dyn |
|---|---|---|---|---|
| 24.6 | 27.0 | A2 | E3, F3 | p |
| 27.0 | 29.0 | B♭2 | E♭3 | p |
| 29.0 | 30.4 | A2 | D3 | p |
| 31.0 | 33.0 | D3 | A3, B♭3 | mp |
| 33.0 | 35.5 | E3 | C♯4 | mp |
| 35.5 | 37.0 | F3 | D4 | mf |
| 37.0 | 38.0 | E3 | C4 | mp |
| 38.0 | 39.6 | D3 | B♭3, A3 | p |
| 49.0 | 51.6 | D3 | G3, A3, B♭3 | mp |
| 52.0 | 54.5 | F3 | D4 | f |
| 54.5 | 55.5 | E3 | C♯4 | f |
| 55.5 | 57.0 | F3 | D4 | f |
| 57.4 | 59.0 | A3 | E4 | f |
| 59.0 | 60.4 | F3 | D4 | f |
| 61.0 | 64.0 | D3 | A3 | p |
| 64.0 | 65.0 | B♭2 | G3 | p |
| 65.0 | 66.6 | D3 | F3 | p |

## How the skill's hum synthesiser sings a composed line
`scripts/hum_synth.py` takes one input only: `from-take HUM.wav`. It tracks the take's pitch with pyin (70–600 Hz) and its loudness every 10 ms, then sings that contour as a modelled "mm" voice: harmonics at −9 dB/octave, a nasal murmur filter, seeded pitch drift, jitter and shimmer, and breath noise in the gaps. It reads no MIDI or note list. So the composed line reaches it as a **guide file**:

1. **Guide render** (phase 2; the script lives in `trailer/sound/hum/`, not yet written). It reads `melody.json` and writes `guide-lead.wav` and `guide-lower.wav`:
   - a plain sine at each note's frequency, 90 ms glides between joined notes, 30 ms fades, each note at its dynamic's level;
   - digital silence for every rest and breath, all ≥ 0.4 s, so pyin's 120 ms bridge does not join phrases.

   The guide is a pitch-and-loudness carrier only. It is never mixed, delivered or handed over.
2. **Synthesise.** For each seed (3 seeds, then pick):
   - `crafting-sound run analysis <plugin>/scripts/hum_synth.py from-take guide-lead.wav --out hum-lead-sN.wav --seed N`
   - the same for the lower guide, with a different seed: a different "singer".
   - Then check each against the composition: median f0 per note within ±25 cents, and phrase breaks where the score has them.
3. **Doubles.** As rendered on 2026-12-04, `hum/mix_bed.py` calls the skill's own `hum_layers.double()` directly, so the doubles can fade in and out by section. That gives two doubles at −3 dB, panned ±60 %. There is no third unison double. The plan as first written was:
   `hum_layers.py layer hum-lead.wav --out hum-lead-layered.wav --harmony 0 --seed 1`.
   - This gives two doubles, left and right, ±5–8 cents, 15–40 ms late. `--harmony 0` turns the built-in harmony into a third, centred unison double.
   - The built-in −5 st harmony is not used: a parallel fourth would put G♯ and B against the maqam. The composed lower voice replaces it.
4. **Section mix** (a small script in `trailer/sound/hum/`): solo lead and layered lead crossfaded by the layer envelope in `melody.json`, plus the lower voice at −6 dB. Trimmed to exactly 70.000 s, 48 kHz / 24-bit stereo. The output sidecar keeps `"synthesised": true`.
5. **Checks:**
   - `brand.py voice-check` on the solo lead and on the final bed: pitch movement ≥ 0.8 cents per 10 ms, breaths, no unbroken stretch over 9 s, nothing heavy below 75 Hz.
   - Then `crafting-sound qc --type music`.
   - Then the owner listens and answers: "does any part sound like an instrument?" and "does it recall a known tune, a nasheed or recitation?" These are mandatory for a vocal-only piece; the check cannot tell a synthesised hum from a person.
6. **Handover:** as role `bed`, `synthesisedVoice: true`, levelled to −23 LUFS by `handover`. The motion skill ducks it about 6–10 dB under the voice. The hum sits in the narrator's range, so it must stay well under him.

## Limits kept
- No instruments and no instrument-like processing. No words, takbir, recitation or melodised du'a or hadith.
- The tune is original.
- Labelled synthesised in the contract, in every sidecar and in the caption disclosure.

## Round 2 render (2026-12-04, after the owner said "it has noise, it feels synthesised")
- **Where the noise came from:** `hum_synth.py` fills every gap with steady band noise at 0.02 × peak. I measured −45 dBFS in every rest of the round-1 lead, and the lower voice is resting 56 % of the time. That is the hiss. The other synthetic tells were white jitter (3 cents per 10 ms), white shimmer (3 %), one fixed "mm" filter for every singer, and a hard harmonic gate at 5 kHz.
- **Round 2** renders straight from `melody.json` with the project-local `hum/synth2.py`. The guide and pyin step are dropped; the docstring lists every value. Changes:
  - natural vibrato with a delayed onset;
  - low-passed drift, jitter and shimmer;
  - spectral tilt that follows loudness;
  - a smooth harmonic taper from 3.5 to 6 kHz;
  - per-singer formants, with the mouth opening from "mm" toward "oo" as notes get louder;
  - shaped inhales only, true silence otherwise;
  - each layer rendered separately, with no pitch-shifting;
  - a small synthetic room.
- **Parade chant:** "hum–ha", 8 synthesised men on a 90 BPM grid from t = 0, at 12–40 s and 46–57.3 s. Wordless, no words, nothing sacred.
- **Outputs:** `hum/bed2/hum2-70s.wav`, `hum/bed2/chant-70s.wav`, `hum/bed2/hum2-chant-70s.wav`. All three carry the same gain, so they stay level-matched.

## Choir score (round 3, 2026-12-04): deep male choir, voices only
The owner's references (a WoW: Legion cue and an Elden Ring cue) are used for **style only**. Not one melody, harmony or rhythm is taken from them.
- **Data:** `choir/score.json`, written by `choir/choir.py` from its `SCORE` table.
- **Key and colour:** E minor (Aeolian), with Hijaz colour from the B major chord (D♯) and Kurd colour from the F major chord (♭II, at Homs). It ends on an E major Picardy chord at «سوريا حرّة» and at the end card.
- **Range:** the bass never goes below E2 (82 Hz).
- **Grid:** 90 BPM from t = 0. One bar = 4 beats = 2.667 s = two board cuts. The tenor melody moves every half bar, one cut each.
- **Parts:** 4 parts × 8 singers. Lower three parts: bass, baritone 1, baritone 2. Top part: tenor melody.

| Time (s) | Chord | Dyn | Vowel | Tenor melody |
|---|---|---|---|---|
| 0–8 | Em (E2 B2 E3) | pp | mm | — (frozen drone) |
| 8–9.33 | rest | | | (the swarm) |
| 9.33–10.67 | C/E | p | oh | G3 |
| 10.67–12 | B (B2 D♯3 F♯3) | mf | oh | B3 |
| 12–22.67 | Em, C/E, Am, B | mp–mf | oh, ah on B | G3 B3, C4 G3, A3 C4, D♯4 B3 |
| 22.67–30.67 | Em, Am, B | p–mp | oh | G3 E3, E3 A3, B3 D♯4 (Hama) |
| 30.67–40 | F, C, B, Em | f→mp | ah | C4 A3, E4 C4, D♯4 F♯4, B3 (Homs) |
| 40–45.33 | Em, Am | pp, ppp | mm | — (Saydnaya, hushed) |
| 46–52 | C, D/F♯, B | mf–f | ah | G3 C4, A3 D4, D♯4 |
| 52–60 | C, D/F♯, **E major** | ff | ah | E4 G4, F♯4 D4, E4 **G♯4** (on «حرّة») |
| 60–68 | C, Am, Em | mp–p | oh | E4 C4, C4 A3, B3 G3 |
| 68–69.7 | E major | pp | mm | G♯3 |

**Vocal percussion:**
- "hum–ha": 12 men on E2 and B2, at 12–40 s and 46–57.3 s, 4 dB under the choir.
- Breath hits ("hah!"): 9.33, 12.0, 30.67, 46.0, 52.0 and 57.33 s.
- No stomps or claps.

## What the owner's Suno sketches teach (analysed 2026-12-04; guide only, never shipped)
Measured with `refs/analyse_suno.py` (librosa) on `refs/suno/twelve-days-a.mp3` and `-b.mp3`. Results in `refs/work/analysis-{a,b}.json`. No music stem separator is installed. As a rough vocal stem I used ClearerVoice's speech enhancer (`refs/work/vocal-se-{a,b}.wav`).
- **Tempo:** A has a pulse of about 99 BPM, felt in half time (about 50). B is about 72 BPM (the beat tracker doubles it to 143.6).
- **Key:** the key finder's first pick is the relative major: B♭ major for A, A♭ major for B. Both centre on **F**. A is F minor with a raised 6th (D natural, Dorian). B is plain F Aeolian.
- **Chords** (one guess per 4-beat bar, template match): A loops Fm–E♭–B♭ (i–♭VII–IV). B loops Fm–E♭–D♭–A♭ with Cm (i–♭VII–♭VI). These are the stock epic-minor loops.
- **Melody:** a reliable line could not be transcribed from the full mix. B's opening (about 3.8–8.5 s) reads as a rising call F3–A♭3–B♭3–C4 (scale steps 1–♭3–4–5).
- **Instrument roles the voices must take over:**
  - a steady sub-bass in both sketches → our bass drone singers;
  - drums (the enhancer stem removes about 15–50 dB of percussive energy, so the drums are instruments) → the «هم–ها» chant and the breath hits;
  - pads and strings → the held baritone chords.
  - Stomps are **not** essential: the drive comes from the low pulse, which the chant gives.
- **Arc:**
  - A: quiet start, a build by about 12 s, a dip around 15–25 s, a long loud plateau, a dip at about 125–135 s, a return.
  - B: a slow build, the peak at about 125–145 s, a drop at about 148 s, a quiet outro.
  - Mapped onto our 70 s: intro → first lift at 9–12 s → plateau → hush at 40–46 s → peak at 52–60 s → resolve.
- **Words:** Jais "heard" «الله أكبر» and other phrases in many windows of both sketches. But it also "heard" «الله أكبر» at 28, 40, 46 and 58 s in our own wordless coded choir (`refs/work/ctrl/asr.json`), so on choral audio Jais cannot tell words from vowels. Only the owner's ears can decide whether a sketch is singing words. Nothing is borrowed from any passage that might be words.

## What the two game cues teach (style only; analysed 2026-12-04)
The owner supplied `refs/ost/redmane.wav` (197.5 s) and `refs/ost/preserver.wav` (242.0 s). They are copyrighted: analysed locally only (`refs/work/ost/analysis-*.json`). Not one melody, chord progression or rhythm is copied. No audio from them goes into a mix, a test, an ACE-Step prompt or a listening page.
- **Pulse:**
  - Redmane is about 72 BPM in half time (the tracker reports 143.6; bars of about 3.3 s).
  - Preserver is about 81 BPM, with 3.0 s bars.
  - Our 90 BPM grid (2.667 s bars) sits a little faster than both, which suits a 70 s cut.
- **Mode:**
  - Redmane centres on E, mostly bare root–fifth (power-chord) sonorities. It has strong ♭2 (F) and ♯4 (A♯) colours: dark, Phrygian, tritone-tinged.
  - Preserver is D minor, with chords on i, v, iv, ♭VI and ♭VII.
  - Lesson: a bare fifth in the low voices sounds bigger than a full triad. A single ♭II or tritone colour, used once, sounds ominous.
- **Harmonic rhythm:** chords change about every 2 bars in both (mean runs 2.1 and 1.8 bars; about 3.5–5.4 s). Long holds of up to 6–9 bars carry the build-ups.
- **Choir register:** the pitch tracker centres on E3/B2 (Redmane) and D3/A2 (Preserver), so the main mass sits in low male unison and fifths, around 100–165 Hz. The vowels could not be measured reliably from the full mix, so I make no claim about them.
- **Drive:**
  - Percussion runs about 10–25 dB under the harmonic layer. The weight comes from the sub-bass and choir mass, not from the drums.
  - Preserver's sub-bass swells and drops in 10–20 s waves.
  - Redmane works in roughly 64 s cycles with a brief drop-out (about 19 s and 25 s) before each re-entry.
- **Dynamics:**
  - Preserver starts loud and grows about 5 dB over its first 30 s, then stays high.
  - Redmane is nearly flat, with peaks at about 17–18, 42, 54 and 81 s, repeating every cycle.
  - Lesson: a short silence before the big entry is the strongest trick in both pieces.

## Score v2 (2026-12-04): what changed after these analyses
`choir/choir.py` v2 (v1 kept at `/tmp/claude-1000/s/457806733874/scratchpad/choir-v1.py`; v1 renders kept in `choir/out/`). Render: `choir/out-v2/choir-70s.wav` and `choir-chant-70s.wav`, 8 singers per part.
- **Key:** written in E minor as before, **sounded a semitone up in F minor** (`TRANSPOSE = 1`). This is the tonal centre of both of the owner's sketches. Every guide track follows it.
- **Build (9–30 s):** the owner's sketch loop i–♭VII–♭VI–♭VII (written Em–D–C–D, sounded Fm–E♭–D♭–E♭) replaces the v1 Em–C–Am–B.
- **Melody:** the heroic entries carry the owner's own rising 1–♭3–4–5 call (written E–G–A–B). The top note is now E4 written (F4 sounded), down from G♯4, so one untrained voice can sing it.
- **Kept:**
  - Homs: the ♭II (F written) and the Hijaz V (B), the one ominous colour, as in the game cues' lesson.
  - The hush at 40–46 s, then a 0.67 s silence before the battle entry at 46 s.
  - The low chant on root and fifth.
  - The E-major Picardy chord on «حرّة».
- **QC (`crafting-sound qc --type music`):**
  - `choir-70s`: pass, I −20.9 LUFS, TP −5.4.
  - `choir-chant-70s`: warn (2 click pointers at 9.45 s), I −19.4 LUFS, TP −2.0. The pointers fall on the first breath hit, a loud onset; v1 showed the same.
