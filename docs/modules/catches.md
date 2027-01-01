# Catches and sightings

#architecture #data-model

What goes into the Dex, what it counts for, and how a player finds the next species. See also [[backend-adapter]] (what goes online) and [[species-facts]] (seasons).

## One log

Everything is a `CatchEvent` in the store's `catchLog`. Three kinds of entry:

| Entry | XP | Quests and streak | Online |
|---|---|---|---|
| First catch of a species | yes | on the day it was added | yes, with Network on |
| Seen again (`again`) | no | yes, unless it comes from an older photo | never |
| Named by the player (`source: "manual"`) | in the app, not in the ranking | on the day it was added | never |

- A species counts as seen again **once a day**. Otherwise one ladybird could fill every quest.
- An old photo of a known species counts for its own day only. It doesn't help today's quest, and doesn't stop a real sighting today.
- The store decides what is a repeat (`isRepeat` in `src/lib/streak.ts`), so no screen can get it wrong.

## Photos from the library

A picked photo keeps its own day and place from its EXIF data (`takenAt`, `lat`, `lng`). The place also helps the model ([[../ml-roadmap]]). Without a date, the card says when it was added, not when it was caught.

Several photos at once (up to 30) go to their own screen, `ImportPhotos`:

```mermaid
flowchart LR
  Pick[Pick photos] --> Look[Model looks at each,<br/>oldest first]
  Look --> List[List: sure ones ticked]
  List --> Check[Player checks]
  Check --> Dex[Added with their own<br/>day and place]
```

- `importPlan` says what each photo would do: new, seen again, or nothing (same day, or no date).
- Unsure answers are shown without a tick. The player decides.
- If a pack update loads a new model meanwhile, the list starts over. If the model can't load, the player goes back to Scan, which says what to do.

## Near you this month

`speciesNear` (`src/lib/nearby.ts`) lists species that are likely here **and** in season now. It uses the pack's table of 2.5° squares and the monthly records, both on the phone, so it works offline and sends nothing.

- Around Warsaw: 106 species in May, 187 in July, none in January.
- The Home card and the Dex filter "Near you now" show it. Without a location the Home card stays away.
- When little is out, or the Dex is small, Home offers to add photos from the library instead.

## Bug of the Day

A rare or better species, the same all day, that is in season and that the installed model can recognise. Without enough of those (fewer than 7) the season is ignored.

## Sharing

"Send to friends" sends the photo with a short text and a link to critterboard.app. The photo is re-encoded first, so its place and device details stay on the phone.
