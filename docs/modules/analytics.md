# Usage statistics and errors

`#architecture` `#privacy` `#observability`

Opt-in usage statistics and error reports, sent to [Maywind](https://maywind.app), the author's own analytics service. Off on first launch. Until the player turns it on, nothing is sent, nothing is stored and no identifier exists.

> See also: [[../decisions/010-maywind-replaces-sentry]] (the *why*), [[../architecture]] (system map), [[backend-adapter]] (the other opt-in network features).

## What is sent

| Event | When |
|---|---|
| `session_start` | The app opens, or comes back after more than 5 minutes in the background |
| `session_end` | The app goes to the background, with the session's length |
| `screen:<route>` | A screen is shown. The route name only, never its parameters |
| `scan:complete` | A scan finished. Never what it found or how sure it was |
| error | An uncaught JavaScript error: scrubbed message and stack, at most 10 per session |

Each batch also carries a random install id, a random session id, `ios` or `android`, and the app version. Maywind adds a two-letter country from the connection. It doesn't store IP addresses.

Never add a species, name, place, photo, file path or typed text. `UsageEvent` in `src/lib/analytics.ts` is the whole list: a new event means changing that type, this table, the settings text and the privacy policy.

## Switch

```mermaid
flowchart LR
  Toggle[Settings toggle<br/>profile.analyticsOn] --> Gate{networkOn<br/>and analyticsOn<br/>and key set?}
  Gate -->|yes| On[create id, queue,<br/>send every 10 s]
  Gate -->|no| Off[cancel request,<br/>delete queue and id]
  On --> M[in.maywind.app/v1/e]
```

- `App.tsx` applies the saved choice after the store has loaded. Applying the default "off" earlier would delete an error saved by the previous launch.
- Switching Network off, wiping the app or restoring a backup with another identity also switches it off.
- Turning it on again creates a new id, so the two periods can't be joined.
- An old "Send crash reports: on" is dropped, not carried over: it was consent to something else.

## Retention

Maywind deletes Critterboard's events after 365 days (the game's Setup page). The install record stays: random id, first day, system, version and country. The privacy policy states both, so change them together.

## Scrubbing

- **Messages:** quoted text, links, file paths, email addresses and decimal numbers (coordinates) become placeholders. Cut to 300 characters.
- **Stacks:** only lines that are stack frames are kept, with file names but no folders. Cut to 4000 characters.

Scrubbing can't recognise an unquoted name, so don't put player data in `Error` messages.

## Setup

`EXPO_PUBLIC_MAYWIND_KEY` is the game's public key (`pk_…`) from the Maywind admin. Put it in `.env` for local runs and in the `env` of the `preview` and `production` profiles in `eas.json` for builds. Without it the toggle is disabled and reads "Not available in this version".

Expo inlines only the literal `process.env.EXPO_PUBLIC_MAYWIND_KEY`. Don't read it through an alias: it works in dev and ships empty.

## Limits

- Native crashes (Swift, Kotlin, the vision model running out of memory) aren't caught. Use the crash reports in App Store Connect and Play Console.
- Unhandled promise rejections aren't caught either, only errors that reach React Native's global handler.
- Stack traces are minified in release builds. Hermes keeps function names; rebuild the source map from the release commit for exact lines.
