---
name: add-episode
description: Use when a new episode of the army's series «#هكذا_تحررت_سوريا» drops (the owner sends a Telegram video, "a new episode dropped") and the matching day of the ردع العدوان board must follow it. Covers reading the episode, editing days.json and sources.json, tests, the local check, commit, and the deploy that needs the owner's yes.
---

# Add an episode to the board

Each episode covers one day of the battle (episode N = day N, 27 Nov + N-1 days 2024). The episode's
clock cards and maps decide that day's hours and places; Wikipedia comes second
(memory: feedback-uncertain-follow-map). Banned sources stay banned (feedback-banned-sources).

## 1. Read the episode

```sh
mkdir -p <scratchpad>/epN && cd <scratchpad>/epN
ffmpeg -v error -i "<video>" -vf "fps=1/4,scale=480:-1,tile=6x5" -frames:v 3 sheet%d.png
```

Open the sheets. Each tile is 4 s (tile k of sheet s is at `((s-1)*30 + k-1) * 4` s). For every
clock card (the HH:MM box top right), grab the full frame and the top strip, where the statement
card sits (`crop=1920:300:0:0`), and read:
- the clock time and the card's exact words (who: إدارة العمليات العسكرية, or the spokesman);
- which places change colour on the map at that time;
- any area figure ("X كم²"); it goes in the day's `stats` as `كم² دخلت السيطرة`.

## 2. Find the post

The episode post is on `https://t.me/s/SyrArArmy` (fetch it with the web-fetch agent): title, post
number, YouTube link. Post numbers are not always consecutive (706 was a music video). Add to
`pipeline/content/sources.json`, after the previous episode:

```json
{ "id": "series-dN", "title": "<title>: الحلقة N من سلسلة #هكذا_تحررت_سوريا", "publisher": "الجيش العربي السوري", "url": "https://t.me/SyrArArmy/<post>", "date": "<release date>", "video": "<youtube>" }
```

## 3. Edit day N in `pipeline/content/days.json`

Hand-formatted file: change it with exact-string replacements, never by re-serialising it.
- Retime steps to the cards; add a step per card that changes ground; put `series-dN` first in the
  sources of each step it supports.
- Rewrite `narrativeAr` with the episode's hours (arabic-writing + kutaiba-voice rules: no em dash,
  «النظام السابق», Western digits).
- A card that only sums up ("4 cities in 24 hours") goes in the narrative, not a step.
- Where the episode disagrees with the board and the card is not clear, follow the map; list each
  decision for the owner.

## 4. Test and build

```sh
cd pipeline && npm test && npm run diorama     # 107 tests; writes diorama/public/data
cd ../diorama && npx vitest run                # 636 tests
```

Tests count steps and snapshots from the data. If one fails on a fixed number, change the test to
count from `days.json` rather than updating the number.

## 5. Look at it

`npx vite --host 127.0.0.1 --port 5199` in `diorama/`, open `?day=N&step=M` for each changed
step, and wait about 30 s for the camera glide before judging. Check the clock, the card and the
source list.

## 6. Commit, then ask

Commit `pipeline/content`, `pipeline/test` (if changed) and `diorama/public/data`, with a plain
message and no Co-Authored-By line. Never stage `decisions.jsonl`.

Deploy and push need the owner's yes each time. Deploy (NordVPN must be connected) follows the
memory `reference-board-deploy`: site-build → rsync dry run → rsync → `wp cache flush` and
`wp edge-cache purge` → compare live md5s of `data/*.json` with local. Then `git push origin main`.

Also update the project page's «الحال الآن» line (post 7969 on kutaiba-live) if it names the last
day added.
