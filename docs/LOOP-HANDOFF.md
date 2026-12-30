# Bugle loop handoff (2026-12-30, morning)

## What the loop is

The Bugle loop works the gap matrix in `roadmap.md` top to bottom, every `todo` or `partial` row against Apple News and Ground News, then the Road to v100 bands. The goal is 0 gaps at A+, then v100. The loop prompt lives in `~/.claude/loops/bugle.md`. The loop is not running now. Restart it with the prompt below when Joshua asks. Bugle is one codebase in the labs monorepo: SwiftUI for iPhone, iPad, Mac and Watch, plus the web reader in `web/`.

Rules that bite: deploy the web from the bugle root, never from `web/` (that left out `functions/` and emptied the live Home once). Commit only bugle paths, because the monorepo is shared with other sessions. Tags are `bugle-vX.Y.Z`, never bare `vX.Y.Z`. Keep the Swift, JS and KMP parsers in step. Never cancel a review to swap builds, and check `asc` for an open review before any upload. UI copy stays in plain words, SF in the apps and on the web, no em dashes, no emojis.

## Where things stand

- Repo is at 7.19.0 (tag `bugle-v7.19.0`, pushed). Main is clean and pushed, CI passed on ba5a90c.
- 7.19.0 is the first Bugle Pro release: $1.99 a month or $14.99 a year after 3 free days. Anyone who had Bugle before 7.19.0 keeps the Pro features free (`ProPlan.hadItBefore`). New since the live version: Briefing (the five biggest stories, can be read aloud), on-device summaries of stories and podcast episodes, leaving out stories you describe, two-way sync, fuller article text, and a new icon.
- Store: iPhone and iPad 7.19.0 and Mac 7.19.0 are WAITING_FOR_REVIEW and release themselves on approval. Live now: iPhone 7.18.4 and Mac 2.0.1.
- The iPhone build went out WITHOUT the Watch app, because Apple requires an Apple Watch screenshot and there is none yet. Branch `watch-shot` has a GitHub workflow that takes one (run 52763164153, queued at the time of writing; GitHub's Mac queue is hours long). Branch `release-7.19.0-ios` is exactly what the iPhone build was made from. Main still includes the Watch app.
- Gap matrix: row 53 (key takeaways and where sources agree or differ, on device, the 8.0.0 major) is still marked `todo` in `roadmap.md`. 7.19.0 ships on-device summaries, so check row 53 against them before starting it.
- The store screenshots in `ios/.asc/screenshots` predate the Home redesign and need a retake.

## Next, in order

0. Let 7.19.0 clear review on iPhone, iPad and Mac. Do not touch those submissions while they are in review.
1. Watch app: when run 52763164153 finishes on `watch-shot`, take the Apple Watch screenshot and upload it with `asc`. Then ship the next version from main, which has the Watch app in. Roadmap item is under "Other open asks from Joshua"; it stays open until it ships.
2. Retake the store screenshots so they show the new Home, the mascot, the first-run picker and the Pro plans.
3. Row 53 check, then the rest of the Road to v100 bands. Writing and subscribers (bands 10 to 29) and Android (30 to 49) stay gated on Joshua.

## Restart prompt

```
/loop Bugle loop: follow ~/.claude/loops/bugle.md (gap matrix in bugle/roadmap.md) until 0 gaps vs Apple News and Ground News at A+, then on to v100
```
