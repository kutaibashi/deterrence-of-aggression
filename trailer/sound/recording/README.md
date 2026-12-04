# Sing the choir yourself: recording guide

You are the only singer. You record every part yourself, one at a time, over a guide track on headphones. Afterwards I layer your takes into a male choir for the 70 s trailer bed.

Your voice is already cleared for this project: the owner-1 voice consent is on file, so nothing new needs signing.

**بالعربي باختصار:** ستسجّل كل الأصوات بنفسك، صوتًا بعد صوت، وأنت تسمع ملف الدليل في السماعة. سجّل من ٤ إلى ٦ محاولات لكل صوت، وقل «ها» عند النقرة الخامسة في بداية كل محاولة. ضع الملفات في المجلد `recording/incoming/`. لا تغنِّ أي كلمات: همهمة وحروف علّة فقط (مم، أو، آه). وإن كانت النغمة أعلى أو أخفض من صوتك، فاستعمل الملف البديل.

---

## 1. What you need
- **Two devices:**
  - one plays the guide into your headphones (a laptop or a second phone);
  - your phone records your voice.
- **Closed headphones**, at a moderate volume, so the guide does not leak into the recording. Wired is best. Bluetooth also works, because the sync "ha" (below) corrects its delay.
- **A quiet, soft room:** curtains, a bed, a wardrobe full of clothes. Avoid a bathroom or a bare room, which add echo. I add the hall later.
- **The recording phone:**
  - airplane mode on (no ringing, no buzzing);
  - 20–30 cm from your mouth, at chest height, pointing at your mouth, slightly off to one side so your breath does not hit it;
  - in the same spot for every take.
- **App settings:**
  - iPhone Voice Memos: Settings → Voice Memos → Audio Quality → **Lossless**.
  - Android: the recorder's highest quality, or WAV if it offers it.
  - Switch off any "noise reduction" or "enhance" option.

## 2. The guide tracks
They are in `recording/guides/`, as WAV and MP3 (same audio; use whichever your player handles).

Every guide starts with a **count-in of 8 clicks (5.3 s)**. **Say a short, sharp "ha" exactly on click 5**: you also hear a small noise burst there. This is the sync mark I use to line up all your takes. Then the 70 s piece starts on click 9.

What you hear:
- your own part, as a soft tone;
- the other parts, very quietly, so you can hear the harmony;
- a click on every beat (the louder click is the start of each bar). The tempo is 90 BPM.

| File | Part | Lowest – highest note | If it is out of your range |
|---|---|---|---|
| `1-bass` | Bass drone (the floor of the choir) | F2 – D♯3 | use `1b-bass-octave-up` (F3 – D♯4) |
| `2-baritone-low` | Low baritone chord note | C3 – G3 | — |
| `3-baritone-high` | High baritone chord note | F3 – A♯3 | — |
| `4-tenor-melody` | The tune | F3 – F4 | use `4b-tenor-melody-low` (D♯3 – C♯4): the high notes are dropped an octave |
| `5-chant-hum-ha` | The «هم–ها» march chant | your lowest comfortable note | — |
| `6-breath-hits` | Breath hits ("hah!") | unpitched | — |

**Testing your range before you start:** play the first 20 s of each guide and hum along.
- If the bass sounds like a growl or a croak, or disappears, use the octave-up file. I move it back down an octave and blend it with the coded bass.
- If the top notes of the tune strain, use the low file.
- Low baritone and high baritone sit in a normal male speaking-to-singing range. You should not need a fallback for them.

## 3. What to sing: vowels only, never words
Sing no words at all: only hums and open vowels. All the pitched parts (1–4) change vowel at the same moments. The times below count from the start of the piece, which is click 9 (subtract 5.3 s from your player's clock).

| Piece time (s) | Vowel | Feel |
|---|---|---|
| 0 – 8 | **mm** (lips closed) | very soft, a frozen drone |
| 8 – 9.3 | silence | |
| 9.3 – 30.7 | **oh** (round, like "go") | soft → medium; open to **ah** at 20 – 22.7 |
| 30.7 – 40 | **ah** (open, like "father") | strong (Homs) |
| 40 – 45.3 | **mm** | almost a whisper (Saydnaya) |
| 45.3 – 46 | silence; breathe in | |
| 46 – 60 | **ah** | strong → full voice at 52 – 60 |
| 60 – 68 | **oh** | soft again |
| 68 – 69.7 | **mm** | fade away |

Tips:
- Breathe where the tone breaks or at the end of a bar, never in the middle of a held note.
- Keep each note steady. Do not add vibrato on purpose.
- Medium-strong is plenty. I make it sound big by layering, not by shouting.

**Part 5, «هم–ها» chant (`5-chant-hum-ha`):**
- Inside the chant sections (12 – 40 s and 46 – 57.3 s) there is a high blip and a low blip on alternating beats.
- On the **high blip**, sing a short closed **"hum"** (mm).
- On the **low blip**, sing a short, chest-voiced **"ha"**.
- Both on one low note, the one you speak your lowest words on. Keep it like a march: short, together, no melody.
- Outside the chant sections, stay silent.

**Part 6, breath hits (`6-breath-hits`):** on each high beep (at 9.3, 12.0, 30.7, 46.0, 52.0 and 57.3 s) give one sharp, voiced **"hah!"** from the belly, like a short shout without a word. Stay silent the rest of the time.

## 4. How many takes
Do each take from the very start of the guide, so the sync "ha" is on it.

| Part | Takes |
|---|---|
| 1 bass (or 1b) | 6 – 8 |
| 2 low baritone | 4 – 6 |
| 3 high baritone | 4 – 6 |
| 4 tenor melody (or 4b) | 4 – 6 |
| 5 chant | 6 – 8 |
| 6 breath hits | 4 |

- The minimum is 3 per part. With fewer, the choir sounds like copies of one man.
- That is about 40 takes of 75 s, roughly an hour of singing. Split it over two or three sessions.
- Drink water between parts.
- Vary yourself a little from take to take: stand a bit closer or farther, sing a touch darker or brighter. Small differences between takes are what make one voice sound like many men.

## 5. Naming and sending the files
Name each file `<guide name>-take<number>`, with whatever extension your phone gives (`.m4a`, `.wav`):

```
1-bass-take1.m4a
1b-bass-octave-up-take2.m4a
4-tenor-melody-take5.wav
5-chant-hum-ha-take3.m4a
```

- Put them in `trailer/sound/recording/incoming/`.
- Don't trim, clean or edit anything. Send the raw files, with the count-in.
- A take you didn't like can still go in. Add `-bad` to its name and I'll skip it.

## 6. How I turn your takes into a choir (my side)
1. **Line up.** I find your sync "ha" in each take and line it up to click 5. Then I fine-tune each take against the beat onsets, within about ±40 ms. Takes on the fallback guides are moved back by the octave (Rubber Band, quality mode).
2. **Clean, gently.** A high-pass at 70 Hz, light de-noise only if the room is noisy (ClearerVoice speech enhancer, checked by ear because it is a speech model), and the skill's `polish`. The same voice check as for the narration (`brand.py voice-check`) confirms the takes are owner-1.
3. **Virtual singers.** Each part becomes 6–8 virtual singers. Each singer is built from **a different take**, never the same take twice in one part. Where there are more singers than takes, a take is reused only with all of the following:
   - **timing offsets:** each singer is moved ±10–30 ms;
   - **pitch offsets:** ±5–10 cents (Rubber Band, small shifts only; this tool also moves the voice colour a little, which at a few cents is harmless);
   - **voice colour:** each singer gets a slightly different EQ (±2 dB around 500 Hz, 1.2 kHz and 2.5 kHz) and a different distance (level and a touch of early reflection). This imitates different throats. True formant shifting needs a tool that is not installed (WORLD/pyworld). I will ask you before installing anything.
4. **Seat the choir.** Bass in the centre, baritones spread left and right, the tune slightly wide, the chant centre-wide. One shared hall (about 2.4 s), so it sounds like one room.
5. **The coded choir only if it helps.** The synthesised choir (`choir/out-v2/`) goes underneath only where your takes are thin (most likely the bass), and well under your voice. You will hear both versions and choose.
6. **Checks.**
   - QC (clicks, clipping, loudness);
   - a listening page served from your machine at 127.0.0.1, with the command for you to start it;
   - **your ears for words:** Jais "hears" «الله أكبر» even on our wordless coded choir, so it cannot prove a choir sings no words. If you hear anything that sounds like a word or a sacred phrase, mark the time and I'll cut or re-voice it.
   - Every file is labelled as your own recorded voice, layered.
