# ADR 010 — Maywind replaces Sentry, as one opt-in for statistics and errors

`#adr` `#privacy`

> Supersedes the provider choice in [[001-crash-reporting-opt-in]]; its opt-in rule stands. How it's wired: [[../modules/analytics]].

## Context

We want to know which parts of the app are used and what breaks, without weakening the privacy promise. Crash reports went to Sentry behind their own toggle. Maywind is the author's own analytics service and takes both usage events and errors.

## Decision

- One toggle for both, off by default, behind the Network switch. Sentry and its native SDK are removed.
- The earlier crash-report choice is not migrated. Agreeing to crash reports isn't agreeing to statistics.
- Maywind has no React Native SDK, and its web SDK needs `localStorage` and `document`. `src/lib/analytics.ts` speaks the documented HTTP contract instead.
- Turning it off deletes the install id as well as the queue.

## Consequences

- One company fewer receives data, and the app loses a native dependency.
- Native crashes are no longer reported by the app. The stores' own crash reports cover them.
- Deleting the id means we can't find one player's past statistics to erase them. The privacy policy says so.
- The site and app no longer say "no tracking": with an opt-in that counts screens, the absolute claim would be wrong. They say "no ads" and describe the switch.
- A change to Maywind's contract has to be followed by hand.
