<img src="icon.svg" width="80">

![version](https://img.shields.io/badge/version-7.20.0-blue) ![license](https://img.shields.io/badge/license-MIT-green)

Every feed, one timeline. Bugle puts all your news in one list, with the same story from several newsrooms in one row and the day's biggest stories first. For iPhone, iPad, Mac, Apple Watch and the web. On the App Store it is Bugle News.

Live at [bugle.jaybulb.com](https://bugle.jaybulb.com), reader at [bugle.jaybulb.com/read](https://bugle.jaybulb.com/read), app on the [App Store](https://apps.apple.com/app/id6787759999).

<img src="docs/tour.gif" width="640" alt="A tour of Bugle: the splash, one timeline, the Briefing, a full story, how each side covered it, Saved, Blindspots, search, podcasts, local news, feeds, your reading, text size and dark mode">

## Features
- **Any feed.** Paste a site's address and Bugle finds its feed. Pick from twenty-five newsrooms or your city's papers, or bring your list as OPML.
- **Every side.** See how left, center and right covered a story, and the blindspots only one side is telling you.
- **Briefing.** The day's five biggest stories with their first line, to read or to hear.
- **Whole stories.** Full articles with their photos, even when the feed sends a summary. Save them to read offline, listen to them, or translate them on your device.
- **Podcasts.** Your shows, Up Next, downloads, a sleep timer, and summaries of the newest episodes.
- **Yours.** Follow topics, mute words, turn on alerts for the feeds you choose, and see which way your own reading leans.
- **Everywhere.** Widgets, Siri, Spotlight, Handoff, a Share button in Safari, and keys for everything on the Mac and the web.
- **Nineteen languages**, with Arabic and Hebrew right to left.
- **Private.** No tracking and no ads. An account is optional and only syncs your devices.

Reading is free. Bugle Pro adds the coverage tools in the apps: Blindspots, Popular Left and Right, Both Sides and Your Reading.

## Run
```bash
cd ios && xcodegen generate
xcodebuild -project journal.xcodeproj -scheme Journal-iOS -destination 'generic/platform=iOS Simulator' build
xcodebuild -project journal.xcodeproj -scheme Bugle-macOS build
cd ../watchos && xcodegen generate && xcodebuild -project BugleWatch.xcodeproj -scheme BugleWatch -destination 'generic/platform=watchOS Simulator' build
```

The Watch app compiles the phone's own models and parser from `ios/Sources/Shared`.

## Web
`web/` is static: the landing (`index.html`, which runs the real reader), the reader (`read.html`), and `functions/` for the `/feed` proxy and `/og` preview images. Test with `node --test test.mjs`. Deploy from this folder, not `web/`, or the functions are left out:

```bash
npx wrangler pages deploy --branch=main
```

## Terminal
`swift build && ./.build/debug/bugle-tui <feed-url>`, see [tui/](tui/).

## Docs
[Whitepaper](WHITEPAPER.md) · [Architecture](docs/ARCHITECTURE.md) · [Brand](brand/BRAND.md) · [Roadmap](roadmap.md) · [Changelog](CHANGELOG.md)

The tour above is filmed by `scripts/readme-gif.mjs`.

<img src="architecture.svg" width="600">

## License
MIT 2026 Joshua Trommel
