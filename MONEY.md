# Bugle Money

How Bugle makes money. The company plan is `REVENUE.md` in the Code root; the ledger is `GTM.md`.

## Price and rail

Free to download (ASC 6787759999), iPhone, iPad and Mac. From 7.19.0, Bugle Pro is $1.99 a month or $14.99 a year after 3 free days, sold through the App Store. Apple keeps 15%. The web reader at bugle.jaybulb.com/read stays free for now and has no Pro yet.

## What is actually sold

The coverage analysis, which is Bugle's own work: Blindspots, Popular Left, Popular Right, Both Sides and Your Reading. The stories belong to the publishers, so reading them is never what Pro sells. Every feed, podcasts, saved stories, topics, sync and the sources on each story stay free.

Anyone who had Bugle before 7.19.0 keeps everything (`ProPlan.hadItBefore`).

## Who pays and why

Someone who wants to see what their usual outlets leave out. Ground News charges for the same thing.

## Cost to serve

No paid API. Feeds are plain HTTP to each publisher. The CMS tables on the shared Supabase project are not wired into the app yet.

## Where we are

- 2026-10-25: renamed Coranto to Bugle. Apple refused the plain name for the store listing, so the listing carries a different name. GTM.md says Bugles, and the repo notes say Bugle News. Reconcile the two before the next submission.
- 2026-12-30: Bugle 7.19.0, the first Pro plans, is WAITING_FOR_REVIEW for iPhone and iPad and for Mac, and releases itself on approval. Live now: iPhone 7.18.4 and Mac 2.0.1. The iPhone build went out without the Watch app (no Apple Watch screenshot yet).
- Revenue: no verified number (the App Store Connect key cannot read sales yet).

## Role in the company plan

Catalogue. GTM.md lists it. It serves Stage 0 as a free app with a small Pro plan. Under Stage 2 it has to earn a place on the grid or be retired.

## Next

Let 7.19.0 clear review. Then the Watch app follow-up from main (see roadmap, "Other open asks"). Then decide whether the web reader gets Pro too, through the shared billing the other apps use.

## Million, billion, trillion

**A million.** Bugle is the reader people pick to keep up with the news in one place, with no feed server to fund.

**A billion.** Bugle is the default way to read the news on every Jaybulb device, and the publishers still get their readers.

**A trillion.** Bugle is the front door to the whole publishing web, and it sends readers back to the publishers instead of keeping them.

## Change it

Plan prices live in App Store Connect and in `ios/UITests/Bugle.storekit`. Only with Joshua's yes in chat.

Anyone who got Bugle before 7.19.0 keeps everything in it free.

*ASC 6787759999. Verified 2026-11-02.*
