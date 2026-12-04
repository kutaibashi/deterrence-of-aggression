# ACE-Step choir bed: log of rounds

Contract signed by the owner on 2026-12-04 ("13c2932e7bb0"). The wrapper is `choir_gen.py`: wordless vocables only, instrumental=False. Never a Suno or game-cue reference.

## Rounds 1–4 (2026-12-04): 42 takes
- **Specs:** `takes1-4.json`.
- **Text-only takes (26):** most add drum- or boom-like hits on the bar lines, every 2.67 s: pitch-swept sub thumps at about 40–45 Hz with broadband attacks. "No drums" in the caption did not stop them.
- **Cover takes (16), guided by our coded choir v2:** clean of hits, and they follow our arc.
- **Screen:** `eval_takes.py` (sub-band bursts, broadband hits, percussive share, high-f0 share), then spectrograms of the survivors.
- **Jais:** it hallucinates «الله أكبر» on any choir, including our coded control. Word checks stay with the owner's ear; the logs give him the times to check.

## Verdict on qa/listen-choir6 (owner, 2026-12-04)
- His words: "the sound of him ha him ha is bad. I is the only one that feel like a real ost".
- He chose **I** = `beds/ace-text-70s.wav`: text-only take `txt-c5-s30` with caption C5, the generic section lyrics, 90 BPM, F minor, planner on.
- The «هم–ها» chant is rejected and dropped from every bed.

## Round 5: 60 takes in the c5-s30 family
- 24 seeds of C5;
- 12 seeds of C5 with ", dark and noble" added;
- 24 seeds of C5 with arc-shaped section tags (drone, break, build, chorus, hushed bridge, final chorus, outro).

## Round 6: 128 takes, one axis at a time (seeds 100-115 each)
- Axes: register, hall, swell words, long notes, tempo 80 / 85 / 95, D minor.
- Screen now also catches steady 4-11 kHz bursts (a clap-like backbeat). Rounds 1-5 re-screened: 14 of 102 pass (10 covers, 4 text). I itself fails it (steady bursts x10).
- Round 6: 19 of 128 pass. One chant-like take (t80-s111, stabs every 1.33 s) was dropped by eye.
- Fitted for an A/B against I: dmin-s112 (D) and hall-s113 (H). Both have a natural arc close to the picture.

## Finding: I's backbeat
- I has a 50 ms broadband burst every 1.305 s from about 29.4 to 64.6 s (original take time), plus low thumps on some phrase starts.
- `dehit.py` (2 passes) removes the 4-12 kHz part. `detump.py` softens the low attacks.
- What remains are accented sung attacks every two beats. That rhythm is I's character.

## Fit of I (`fit/I-fit.json`, `fit/I-final-70s.wav`)
- **Chain:** de-hit, then Rubber Band stretch 91.95 -> 90 BPM with `channels=together`. Without that flag the stretch decorrelated L/R (side/mid -1.7 dB against the original's -10.5).
- **Joins (picture time):**
  - 8.0: silence to 9.33.
  - 37.85: into the low-passed hush, 0.3 s crossfade.
  - 46.0: the C onset, landing on the entry.
  - 53.97: phrase start to phrase start, repeating one bar of source.
  - 60.25.
- A thump at 59.3 sits in a breath gate.
- **Level:** peak bars 48-58.7 s at -17 to -19 dB; the pre-hush is now -21.
- **Mono:** anti-phase near 21.2 fixed (corr >= 0.17 everywhere outside the gates; side/mid -10).
- **Finish (`finish.py`):** HP 35, -1 dB shelf at 120 Hz, -1.5 dB at 2.5 kHz, a further -3 dB at 1-4 kHz while each VO line speaks, mono below 150 Hz. Result: -19 LUFS, -2.1 dBTP.

## Critic A/B (qa/critics/r7-k1..k6, two per pair, order swapped)
- All six critics preferred whichever file sat in the REFERENCE column: a position bias.
- So every pair is a tie: D vs I-fit, H vs I-fit, I-fit vs I-original.
- By the owner's bar, ties stay internal. D and H do not go on the page.
- The critics agreed on two points:
  - I-fit follows the brief's arc and the original does not.
  - I's peak looks "pulsed" (its accented phrasing).
- The critics judge images and defects only. None can judge OST-likeness.

## Owner verdict on qa/listen-choir7 (relayed, 2026-12-04 15:50)
- His words: "the quality is good, but its not fitting for a military video."
- New direction: an army-choir march with human body percussion. No instruments, no drums.

## Contract
- Old version backed up to `audio/contract-before-march-2026-12-04.json`.
- `bodyPercussion` is now allowed: body sounds only, drums and instruments forbidden. A `style` line was added.
- The signature is stale until the owner signs again.

## Round 7: march (`make_takes7.py` -> takes7/; generated under the still-valid signature, before the contract edit)
- Planned 90 takes; 79 made. Eleven of the 12 covers of I at its own 92 BPM failed with CUDA out-of-memory. They can be re-run only after the new signature.
- **Text takes:** captions m1 (army choir, staccato unison), m2 (with "boots, stomps, claps" and "body percussion") and m3 (soldiers' choir, foot stomps). Each at 100 / 108 / 116 BPM, F minor; m1 and m2 also at 108 in D minor.
- **m2 takes:** heavy sub booms (boomShare 0.5-0.8), i.e. drum-like. All dropped.
- **Covers of I at 108:** they reproduce I almost exactly, and I's claps come out of them.
- **Measured tempo** (`perc/beatfit.py`): m3-108-h-s203 is exactly 108.0; m1-108-h-s201 is 106.05; m3-100-a-s200 is 100.0.

## Body percussion (`perc/bodyperc.py`)
- Synthesised from noise and decaying sines, no samples; provenance is the file plus seed 7.
- Sounds: boots in groups of 18, stomps of 24, claps of 20, chest hits of 20. Each player has his own timing (sigma 11-14 ms), level, pitch and pan, plus a synthetic hall.
- **Grid** (`perc/mkgrid.py`), on each choir's own measured downbeats:
  - distant boots 3-8 s;
  - the march from the choir downbeat just after the 8-9.33 silence, then stomps from 20 s, claps and chest hits from 30 s;
  - a group stomp on the last downbeat before 40, then nothing to 46;
  - a full return on 46.0 with a group stomp, chest and clap hits;
  - a group stomp at the first downbeat after 52, then fading boots to a last group stomp near 66.
- Locked to the choir within about 10 ms after a measured 14-26 ms shift.

## Candidates (`perc/build_march.py`, choir fit + perc + finish)
- M1 = m1-108-h-s201 (106.05 BPM), M3 = m3-108-h-s203 (108), M3b = m3-100-a-s200 (100), MI = cover of I at 108.
- **Defect critics** (qa/critics/r8-j1..j4, images only):
  - M1: a fast 15 ms first attack;
  - M3: top end tops out near 16 kHz (mild);
  - M3b and MI: no defects seen.
- Page: qa/listen-march8.

## Owner verdict on qa/listen-march8 (relayed, 2026-12-04 16:14)
- His words: "bruh this sound nothing like soldiers or march what the flip". All four rejected.
- **Why:** the synthesised boots never sound real, and ACE-Step sings like a church choir.
- **New direction**, his words: "get the sound from the internet, add huming to them". Real recordings of soldiers marching, with a hummed male choir on top.
- Step 1 is research only. Nothing is downloaded without his OK on file name, source and size.

## 2026-12-04 — round 8 hum, real boots, march9 page
- Contract signed by the owner (d9f9f12630de). Round 8: 14 ACE-Step "mm" hum takes (make_takes8.py, captions h1/h2, 60 BPM, F minor, seeds 300-306). **0 of 14 passed** screen.py (ACE added beats, booms, backbeat bursts in every take); harmonic extraction (humclean.py) of the best 6 still failed (0 of 6). None used.
- Real boots (owner-downloaded, see march/PROVENANCE.json): martian squad (CC0), klankbeeld (CC BY 4.0, caption credit "klankbeeld / freesound.org"), BigSoundBank #1/#2 (CC0), stib loop via Pixabay.
- Measured: martian slow 101-105/min (quick time 155-169, own halt at 32.85/33.44); BSB 103-112; klankbeeld 121.2-121.6 (repeats ~6.8 s); stib ~99.
- march/build_bed.py: martian + BSB steps re-placed on a 102/min grid (no stretching; only steps within 5 %); arc per motion contract; martian halt at 38.15/38.75; 40-46 hum only; accent on 46.0. Hum = owner drone + I-fit harmonic band, ~8.5 dB under the boots (C: ~5.5).
- Variants: A one tempo 102, platoon (3 layers) + gravel wash, short room; B to 40 s as A, from 46.0 klankbeeld at its own 121.6 in a hall; C squad only, louder hum.
- Finished (finish.py): A -24.3, B -22.2, C -26.2 LUFS, all -2.05 dBTP (peak-limited, transients). VO over A: audio/preview/epic-over-marchA-70s.wav, PASS, VO over bed 13.9 LU.
- Page qa/listen-march9 (blind, 4 files, duplicate trial).

## 2026-12-04 16:42 — march9 verdict: rejected; new rule
- Owner: "everything feels out of place, sounds going in and out, cuting the resuming, no harmoney, no one soul."
- Diagnosis (coordinator): we kept cutting the music to fit the picture (silences, hush cut, joins, layers from unrelated sources), and that kills it.
- **New rule: the music is one continuous performance and the picture is cut to it.** No internal silences, no hush cut, no joins, no switching sources mid-piece. Only a fade-in, a fade-out and slow level rides.
- Candidate in the new spirit (march/build_I.py): I-clean-90 (take txt-c5-s30, claps removed, 90 BPM) window 1.52-71.52 s, uncut; 2.5 s fade-in, 6 s fade-out over the take's own decay. One boots layer: martian only, its own steps one per beat on I's measured grid (90.05/min, comb fit), from 9.0 s with an 8 s swell, continuous to the end, riding the choir's 3 s level, 11.9 dB under it (20-65 s). No recording paces within 5 % of 90 (martian 96-105, BSB 103-112, klankbeeld 121.6), so steps are re-spaced, never stretched; each step stops 20 ms before the next step's onset (the round-9 regrid let 40 ms of the next attack leak into each slice; fixed here).
- Finished: I-alone -18.0 LUFS / -2.2 dBTP; I+boots -19.4 / -2.05 (1.8 dB peak trim). VO over it: audio/preview/epic-over-Iboots-70s.wav PASS, 14.1 LU (old VO timing).
- I's dynamic shape in trailer time (window start 1.52): calm 0-10; swell 12-18; natural breath 20.3-21.0 (in the take itself); medium 21-33 with dips ~28 and ~33; peak 34.5-46 (strongest 35-39 and 44-45); deep calm 47-51 (lowest ~49); calm 51-62; small lift 62-64; natural decay 65-70.
- Page qa/listen-I-uncut (candidate, I alone, VO over candidate; duplicate trial).

## 2026-12-04 16:52-16:54 — owner: follow the plan; Suno dropped; VO dropped
- On the uncut I: "but this isnt:" + the structure. 120 BPM 4/4 (bar 2.000 s), 72 s: intro 0-8 (low hum, distant boots), verse 8-24 (unison, boots in step), build 24-40 (voices join, stomps, rising), break 40-48 (boots stop, soft hum), climax 48-64 (full choir, boots + stomps, triumphant), outro 64-72 (hum, boots marching away). Vocables mm/oh/ah. Suno dropped ("suno output is bad, isnt following").
- Route: score (choir/march120.py, guide at 120) -> ACE-Step covers + section-tagged text2music at 120/72 s -> keep whole takes that land on the grid (+-0.3 s) and pass the screen -> klankbeeld boots (121.6 -> 120, -1.3 %) as one continuous source. No joins inside the choir; a global +-2 % tempo correction at most.
- 16:54: "drop the voice over, its bad, i will recored it later or drop the idea, no focus on the ost". No VO previews, no VO trial, no VO ducking or 1-4 kHz dip in the finish; the OST is mixed standalone, full range. Contract voice parts left as they are, not worked on.

## 2026-12-04 — round 9: the 120 BPM plan, score -> ACE cover -> klankbeeld
- Score: choir/march120.py (choir.py singer model, its globals replaced; choir.py unchanged). Written E minor, sounded F minor. Verse tune (phrase 1 to V, phrase 2 to i), build on i-bVII-bVI-bVII then the call to E4 ending on V, break pad i-iv-V (mm), climax = the verse tune ff "ah" with a Picardy E major, outro bVI-V-i (mm). Guide choir/out-120/guide-120.wav, measured 119.95 BPM, boundaries 8/40/48/64 on the grid to 0.05 s.
- ACE: 46 takes first (30 covers st 0.4-0.8 x noise 0.2/0.5, 16 section-tagged text2music). Covers stayed 0.94-0.96 mel-correlated with the coded guide (dull, HF -35 dB vs I -12.5); the text takes landed on the grid but had no break (break 0-5 LU under the climax). ACE's doc: cover_noise 0 = pure noise, 1 = closest to src. Sweep: noise 0-0.05 sounds like ACE but loses the break and adds hits; noise >= 0.2 clones the guide; **noise 0.10, strength 0.3** keeps the plan with ACE voice texture (corr 0.89-0.92, HF -27..-33). The steps setting made no difference.
- 8 of 19 middle-ground covers passed screen.py. Kept whole, on the grid: cov-st30-n10p-s4, -s8, -s2.
- Boots: klankbeeld fine-fit 124.1/min (not 121.6), Rubber Band to 120 (-3.3 %), one continuous source; martian stamp as stomps (build every bar, climax beats 1+3); halt = fade over 39.0-39.5 plus a stamp on 39.5; nothing 40-48; back on 48 with a stomp; marching away 64-72. build_120.py, standalone OST: HP 30 Hz, -16 LUFS, <= -1 dBTP. No VO, no dips.
- Measured boundaries of the finished mixes (plan 8/24/40/48/64): s4 +0.15/0.00/+0.05/0.00/+0.05, break 17.4 LU under the climax; s8 -0.05/0.00/0.00/0.00/0.00, break 21.9; s2 -0.05/0.00/+0.05/-0.05/0.00, break 11.8.
- Page qa/listen-march120: s4, s8, s2 (boots -8 dB), s8 with louder boots (-4) in a hall; duplicate trial.

## 2026-12-04 17:15 — OST paused; SFX library
- Owner: "for now, let stop with the ost, until i see the video to really decide." All candidates kept (qa/listen-march120 page stays).
- New task: SFX library (vehicles, tanks, drones, jet, distant artillery/small arms, wind, crowd cheering takbir-free, fireworks, optional bell/gate). Route 1 real recordings (research/list only, downloads need the owner's OK); route 2 generated (moss-sfx / earshot) only where no real recording exists.
- SFX research (3 research agents, every page read for its licence; nothing downloaded): real CC0 candidates exist for tank engine/ride, armoured truck/pickup, motorcycles (incl. a celebratory group with horns), FPV hover and fly-by, jet fly-overs, distant explosions/mortars, distant small arms, wind, crowd cheering, fireworks, clock bell, prison door. Route 2 needed: tracked APC (no CC0 BMP/BTR/M113), isolated tank-track squeal (only film-studio rips), FPV dive. No free Su-24 (real CC0 F-15/F-18 passes instead).
- Route 2 (sfx/gen, moss-sfx, 4 seeds x 5 prompts): kept apc-tracked-pass s12/s11, apc-tracked-idle s13/s14, tank-track-squeal s14/s11, fpv-dive s12 + fpv-dive-pass s11 (sfx/gen/KEEP.json).

## 2026-12-04 18:13 — owner verdict on generated SFX
- Owner listened to all 20 moss-sfx takes (sfx/gen/index.html): "ok they are fine". The kept takes (KEEP.json) are approved as fallbacks for the tracked APC, the track squeal and the FPV dive. No ElevenLabs needed. Recorded in sfx/gen/KEEP.json ownerVerdict.

## 2026-12-04 18:30 — real SFX library (route 1) cut, screened, catalogued
- 20 downloads in refs/sfx (17 Freesound by the owner, 3 BigSoundBank); provenance + sha256 + licence lines + per-file screen field in sfx/PROVENANCE.json.
- Safety screen on all 20 files (Jais + Whisper on 430 two-phase 8 s chunks, Silero VAD, zoomed spectrograms): sfx/screen/SAFETY.json. Jais takbir reads in 455659 (24-32 s) and bsb-0831 (188-196 s): those parts rejected. Crowd clips (637438 0-11.5, 455659 0-15.5) HELD for the owner's ear; convoy, airshow and fireworks barrage carry ear-check times.
- 33 clips in sfx/lib (28 real + 5 approved generated fallbacks, loudness-matched): -23 LUFS, TP <= -1 dBTP, HP 25 Hz, declip on the two clipped crowd files; CATALOGUE.json. Page sfx/lib/index.html (labelled).

## 2026-12-04 18:25 — owner approved the SFX library
- Owner listened to sfx/lib/index.html: "ok approved". Covers the held clips (crowd-parade-held, crowd-applause-held, moto-group-horns, fireworks-barrage, jet-close-pass, jet-pass-2, tank-idle click at 4.64 s). PROVENANCE.json screen.status set to clean (ownerEar) for those files' use ranges; avoid ranges stay rejected. CATALOGUE.json has ownerVerdict and per-clip ownerEar.

## 2026-12-04 19:40 — celebratory gunfire set
- Owner downloaded 7 CC0 Freesound files (184750, 520935, 205588, 855244, 702225, 469895, 706145) -> refs/sfx; licences and screen in sfx/PROVENANCE.json. Screen (Jais, Whisper, VAD 0.3, spectrograms): sfx/screen/SAFETY-guns.json; no speech/takbir; Mexico City bed (gunbed-c) owner-check at 6.0-7.5 and 10.1-11.4 s of the clip.
- 21 clips in sfx/lib (cuts-guns.json): BURST 9 (burst-a..h + burst-far-echo), SINGLE 9 (single-a..f, h..j), BED 3 (gunbed-a..c). Real tails, fades only, declip where the source clipped. Web export (map convention: mono, -1 dBFS peak one-shots, beds -20 dBFS RMS loops, Opus 48k WebM + AAC 48k M4A) in sfx/web/ with PROVENANCE.json and levels.json. Page sfx/lib/index.html section 11.
