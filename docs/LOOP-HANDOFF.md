# Bugle loop handoff (2026-12-31)

## What the loop is

The Bugle loop works the gap matrix in `roadmap.md` top to bottom, every `todo` or `partial` row against Apple News and Ground News, then the Road to v100 bands. The goal is 0 gaps at A+, then v100. The loop prompt lives in `~/.claude/loops/bugle.md`. The loop is not running now. Restart it with the prompt below when Joshua asks. Bugle is one codebase in the labs monorepo: SwiftUI for iPhone, iPad, Mac and Watch, plus the web reader in `web/`.

Rules that bite: deploy the web from the bugle root, never from `web/` (that left out `functions/` and emptied the live Home once). Commit only bugle paths, because the monorepo is shared with other sessions. Tags are `bugle-vX.Y.Z`, never bare `vX.Y.Z`. Keep the Swift, JS and KMP parsers in step. Never cancel a review to swap builds, and check `asc` for an open review before any upload. UI copy stays in plain words, SF in the apps and on the web, no em dashes, no emojis.

## Where things stand

- Main is 7.20.0: the look from the icon (`brand/BRAND.md`), live on the web since 2026-12-31. The apps have not been sent to Apple with it.
- Store: iPhone, iPad and Mac 7.19.0 are WAITING_FOR_REVIEW and release themselves. The iPhone build went out without the Watch app because Apple wants an Apple Watch picture first. Tag `bugle-v7.19.0-ios` is exactly what that build was made from.
- Pictures of every screen on iPhone, iPad, Mac and Watch, light, dark and at the largest text size: `gh workflow run app-shots.yml --ref main`, then download the artifacts. Nothing opens on Joshua's Mac.
- README tour: `scripts/readme-gif.mjs`. Translations: `scripts/gen_i18n.py` after any change to the String Catalog, then `node --test test.mjs`.

## Next, in order

0. Do not touch the 7.19.0 submissions while they are in review.
1. Look at the app pictures, fix what is off, and make the new store pictures from them, the Watch one included.
2. Once 7.19.0 is out, send 7.20.0 with the Watch app in.
3. Row 53 of the gap matrix, then the Road to v100 bands. Writing and subscribers (10 to 29) and Android (30 to 49) wait for Joshua.

## Restart prompt

```
/loop Bugle loop: follow ~/.claude/loops/bugle.md (gap matrix in bugle/roadmap.md) until 0 gaps vs Apple News and Ground News at A+, then on to v100
```
