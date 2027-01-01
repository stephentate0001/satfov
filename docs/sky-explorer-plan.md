# Sky Explorer: implementation plan

Written 1 January 2027. Phases 1, 2 and 3 are built; phases 1 and 2 are on the
live site and phase 3 is on `feature/sky-explorer-links`. Phase 4 is not started.

## In short

- A new **Sky Explorer** tab: a sky you can drag, zoom and move through time, seen from your location.
- Zooming in shows fainter stars and more objects.
- Hovering over anything says what it is. Clicking keeps the pop-up open, and a button in it opens the object on a target page, for the date you were looking at.
- Most of the data is already on the site. The only large addition is the detail for star pop-ups.
- It is drawn in the browser on a 2D canvas, with no server and no new library.
- The printed star charts stay as they are.
- The hardest part is the link to the target pages: today they cannot be opened at a chosen object, and Visual Targets cannot score about two thirds of the deep-sky catalogue.

## What you will see

```
 Setup  Map  Imaging Targets  Visual Targets  [Sky Explorer]  Star charts ...
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ [date] [time] [Now]  [−month][−day][−hour][+hour][+day][+month]  [Play]  │
 │ [Go to…]           Click opens: [Visual | Imaging]          Show: [▾]    │
 ├──────────────────────────────────────────────────────────────────────────┤
 │                                                                  [+]     │
 │              ✦        ·    ◯ M31        ·                        [−]     │
 │         ·        ANDROMEDA       ┌──────────────────────┐        [Whole] │
 │    ·          ·                  │ M33 · Galaxy         │                │
 │                        ·     ◯ ──│ Mag 5.7 · 71′ × 42′  │                │
 │        ·                         │ 52° up, south-west   │        ·       │
 │  ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁ horizon ▁▁▁└──────────────────────┘▁▁▁▁▁▁▁▁▁▁▁▁▁▁ │
 │           W                          NW                    N             │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ Facing west · 35° up · 60° across · stars to magnitude 7                 │
 └──────────────────────────────────────────────────────────────────────────┘
```

| To do this | Mac | Phone |
| --- | --- | --- |
| Look around | Drag, or arrow keys | Drag |
| Zoom | Wheel, trackpad pinch, `+` and `−` | Pinch, or the buttons |
| See what something is | Hover | Tap |
| Open a deep-sky object on a target page | Click | Tap, then the button in the pop-up |
| Move through time | Date and time boxes, step buttons, Play | Same |
| Jump to something | "Go to" search: object, planet, named star, constellation | Same |
| Keep an object centred as time passes | "Follow" in its pop-up | Same |

The view is the sky as it looks: horizon level, zenith up, compass points along the bottom.
Changing the time keeps you facing the same way, so the sky drifts past. Without a location it
shows north up with no horizon, and asks for one on the Setup tab.

The controls keep their places. Pop-ups float over the chart and move nothing.

Dates run from 1900 to 2100. Times are in the computer's time zone, as on the rest of the site.

## Zoom levels

Zoom is the width of the view in degrees, from 180 (the whole sky) down to 1.

| Degrees across | Stars to magnitude | Deep-sky objects drawn | Names added |
| --- | --- | --- | --- |
| 90 to 180 | 5 to 6 | The bright or large ones from Messier and the target pages' list | Constellations, planets, brightest stars |
| 45 to 90 | 6 to 7.5 | All Messier and target-page objects | Common star names |
| 20 to 45 | 7.5 to 9 | Also to magnitude 9, or 1° wide | Bayer letters (α, β) |
| 10 to 20 | 9 to 10 | Also to magnitude 11, or 30′ wide | Object names |
| 4 to 10 | 10 to 11 | Also to magnitude 13, or 10′ wide | Flamsteed numbers |
| 1 to 4 | 11 | All 12,159 | Everything that fits |

The star limit slides smoothly, so stars fade in rather than appear all at once. A label that
would overlap another is left out, but the object can still be hovered over.

Measured with these rules across the whole sky, at most about 2,200 stars are on screen at any
zoom (in Carina, at 20° across). Deep-sky objects were counted in four areas only: at most
about 70, in the Virgo galaxies at 3° to 7°.

## Pop-ups

| Over | Says |
| --- | --- |
| Star | Name (or catalogue number), magnitude, colour, distance, spectral type, constellation, height and direction. Double or variable, if it is one |
| Deep-sky object | Names, type, constellation, magnitude, size, height and direction, best time that night, and which target pages can score it |
| Planet, Moon, Sun | Name, magnitude, height and direction, rise and set. Phase for the Moon |

Where things overlap, each candidate within about 20 px is scored by its distance from the
pointer, less a bonus for importance (planet, then bright star, then deep-sky object, then faint
star). The lowest score wins. Only what is drawn clearly enough to see can be picked.

## Clicking through to the target pages

- A switch, **Click opens: Visual or Imaging**, starts on whichever target page you used last.
- Planets and the Moon always open Visual Targets. Imaging Targets has no planets.
- Clicking a star only keeps its pop-up open. The Sun opens nothing.
- The browser's Back button returns to the same view, time and zoom.

The target page then has to:

1. Select that object, even if it is not in the page's own list.
2. Show the night you were looking at, without changing the dates saved on Setup. A "Back to tonight" button undoes it.
3. Say why when it cannot score the object (never high enough, too faint, no figure to judge by).

None of this works today:

- Neither target page can be opened at a chosen object.
- Both replace a past date with today.
- Both quietly select a different object if the chosen one cannot be ranked.
- Visual Targets cannot score about two thirds of the 12,159 deep-sky objects. It needs a V magnitude, and for an open cluster a figure for its brightest star. Every Messier object has its figures.

Imaging Targets can score all 12,159, whenever the object is up in the dark.

### What the target pages list

Both pages rank a hand-picked list, worked out afresh for the date and place. The date decides
which of those objects are up. Objects off the list never appear in it, in any month. All 110
Messier objects are on it; those too low for the altitude limit are named above the list, with a
button to include them. Other objects are reached by search, or by a click from the Sky Explorer.

Two things already on those pages can look like faults, and a click from the sky would meet both:

- Session start and end times are saved. Times set in winter (18:00 to 21:00) leave the list
  empty in April and July. The pages now say when those hours are not dark.
- A tab left open overnight keeps the previous day's list until it is reloaded.

## Data

| Need | Have it? | Size |
| --- | --- | --- |
| 869,692 stars to magnitude 11, in 412 tiles | Yes | 3.6 MB, loaded only where you look |
| Stars to magnitude 6 in one file | Yes | 21 KB |
| Stars to magnitude 8 in one file, for middle zooms | New, made from the tiles we have | About 0.2 MB (estimate) |
| Star names to magnitude 6.5 (3,076 stars) | Yes | 45 KB zipped |
| Star colour | New, from AT-HYG | 0.7 MB (measured) |
| Distance, spectral type, HD and HIP numbers | New, from AT-HYG | 2.9 MB (measured), loaded on hover |
| Tycho number, so every star has one | New, from AT-HYG | 2.5 MB (measured), loaded on hover |
| Deep-sky objects (`targets.json`) | Yes | 0.75 MB zipped |
| Constellations, Milky Way, double and variable stars | Yes | About 110 KB zipped |
| Sun, Moon and planets | Yes, from astronomy-engine | None |

AT-HYG v3.2's magnitude 11 file (70 MB, CC BY-SA 4.0) already has every column needed. It has a
distance for 98% of stars, colour for 96%, spectral type for 41%, and an HD or HIP number for
only 32%. That is why the Tycho number matters.

## How it is built

**Drawing.** A 2D canvas, redrawn only when something changes. Measured in Safari's engine on the
development Mac (Intel i9), at 2800 × 1700 pixels, stars only:

| Stars drawn | Time per redraw |
| --- | --- |
| 2,000 | 11 ms |
| 5,000 | 17 ms |
| 10,000 | 28 ms |

Smooth movement needs about 16 ms, so the zoom rules above leave room for labels and symbols.
Phones have not been measured. The print charts' SVG would be too slow for this.

**Or use Stellarium's engine.** [Stellarium Web Engine](https://github.com/Stellarium/stellarium-web-engine)
is a maintained WebGL planetarium that can be embedded in a page, with atmosphere, landscapes,
sky surveys and Gaia stars. Much of phases 1 and 2 would come ready made. Against that: it is
AGPL-3.0 (or a paid licence), it adds an Emscripten and SCons build, and our zoom rules, pop-ups
and links would have to fit its design. How its data would be hosted has not been checked. This
plan assumes we build our own, since we already have the data, projection and label code.

**Moving the sky.** Each star is turned into a direction once. Each redraw turns all of them into
your horizon for the chosen time, then into the view, and projects them (stereographic, as on the
print charts).

| File | Job |
| --- | --- |
| `web/src/SkyExplorer.jsx` | The page: controls, mouse and touch, pop-up |
| `web/src/skyView.js` | Sky to screen and back, panning, zooming |
| `web/src/skyDetail.js` | What is shown at each zoom |
| `web/src/skyDraw.js` | Drawing on the canvas |
| `web/src/skyPick.js` | What is under the pointer |
| `web/src/skyInfo.js` | What a pop-up says |
| `web/src/chartSymbols.js` | Symbols, colours and Greek letters, moved out of `SkyChart.jsx` |
| `tests/test_sky.py`, `tests/run_sky.mjs` | Checks |

Reused: star tiles (`chartData.js`), horizon and planets (`chartSky.js`), labels
(`chartLabels.js`), constellations and Milky Way (`chartProjection.js`), object search
(`TargetPicker.jsx`).

Changed: `Root.jsx`, `TabBar.jsx`, `styles.css`, `chartData.js`, `build_chart_data.py`,
`Tonight.jsx`, `Visual.jsx`, `visualCatalog.js`, `visualPlanner.js`, `README.md`.

**Address.** The time, direction and zoom are kept in the page address, so Back and bookmarks work.
Your location is never put in it.

## Ideas taken from Stellarium

Read in the source of [Stellarium](https://github.com/Stellarium/stellarium) (GPL-2.0) and its
web engine (AGPL-3.0). We take ideas only and write our own code: copying their code or data
would bring licence terms with it.

| Idea | What we do | Step |
| --- | --- | --- |
| Very faint stars dim instead of shrinking further | Nothing blinks on or off while zooming | 1.6 |
| A symbol fades in over about a magnitude, and its name waits until it is brighter still | Less clutter at every zoom | 1.5, 2.5 |
| A drag starts only after 4 px, and dragging ends "Follow" | A drag is never taken for a click, which would leave the page | 1.7 |
| Each wheel step zooms by a fixed ratio, eased over 0.2 s | Smooth zooming | 1.7 |
| Nebulae often have no magnitude | Judge them by size, and always draw the large ones | 2.2 |
| A symbol that fills the screen fades away | A huge nebula does not bury the view | 2.2 |
| Pick by distance plus importance | As under Pop-ups | 2.6 |
| Fewer stars show as the sky brightens | Twilight looks like twilight | 2.3 |
| Star colour from a short table of B−V values | Colour without slowing the drawing | 2.9 |
| Space centres on the selection, N E S W face that way | Same keys | 4.3 |

One to avoid: Stellarium uses Ctrl + wheel to change the time, but browsers send a trackpad
pinch that way.

## Action list

Work on `feature/sky-explorer` and merge to `main` only when you say, since `main` deploys. Each
phase ends with something you can try with `uv run satfov-web`.

### Phase 1: a sky you can move (large)

- [x] 1.1 `skyView.js`: sky to screen and back for a time and place; drag; zoom about the pointer.
- [x] 1.2 Tests of it against Skyfield.
- [x] 1.3 Make the magnitude 8 star file.
- [x] 1.4 A star loader that keeps tiles as number arrays and loads only what is in view.
- [x] 1.5 `skyDetail.js`: star limit for each zoom, with a test of the most stars on screen.
- [x] 1.6 Canvas: stars, constellation lines and names, horizon, ground, compass points.
- [x] 1.7 Mouse, trackpad and touch. Safari reports a trackpad pinch differently from Chrome, so handle both.
- [x] 1.8 Time controls: date, time, Now, step buttons, Play.
- [x] 1.9 The new tab, its address, and the view without a location.
- [x] 1.10 Stop the top menu getting worse: it already wraps at about 900 px.

**Done when:** the tests pass, dragging and zooming are smooth in Safari and Chrome, and you have tried it.

**Built 1 January 2027.** The tests pass, and it has been run in Chrome (phone
sizes emulated) and in Safari's engine. Still to do before this phase is done:
try it by hand, with a real trackpad pinch and a real phone.

### Phase 2: objects and pop-ups (large)

- [x] 2.1 Move symbols into `chartSymbols.js`. Print one chart before and after to show nothing changed.
- [x] 2.2 Deep-sky symbols in night colours, following the zoom rules. Messier objects always count, whatever their type.
- [x] 2.3 Planets, the Moon with its phase, and the Sun. Sky colour for twilight and day, with a switch.
- [x] 2.4 Milky Way, and remembered switches for each layer.
- [x] 2.5 Labels, most important first.
- [x] 2.6 `skyPick.js` and its tests.
- [x] 2.7 Pop-ups: hover on a Mac, tap on a phone, kept on screen.
- [x] 2.8 Build the star colour and detail files. Check Sirius, Vega, Betelgeuse and a random sample against the source, and update the notice.
- [x] 2.9 Coloured stars.
- [x] 2.10 "Go to" search and "Follow".

**Done when:** everything drawn has a correct pop-up.

**Built 1 January 2027**, with the suggested answers below: our own engine, its
own tab, and every star numbered.

- The tests pass. They cover picking everything drawn, the pop-ups of all 110
  Messier objects, and the Sun, Moon and planets against dated eclipses, transits
  and a conjunction.
- The star detail of 5,006 stars was checked against AT-HYG, with no mismatches.
  The print charts are unchanged by the symbol move.
- The new star files are 6.5 MB. Only the colours (0.8 MB) are read as you look
  around; the numbers are read for the stars you point at.
- Each star is drawn on its own. Grouping them by colour into shared paths took
  Chrome from about 20 ms a frame to 70 or more.
- Still to do by hand: a real trackpad and a real phone.

### Phase 3: click through to targets (medium) — built

Bring the branch up to date with `main` first: the UI tidy-up changes the same two pages.

- [x] 3.1 The "Opens" switch.
- [x] 3.2 Addresses for a target page with an object and a night.
- [x] 3.3 Imaging Targets: arrive on the object and night, or say why not.
- [x] 3.4 Visual Targets: the same.
- [x] 3.5 Visual Targets: show an object with no figure unscored, with its position.
- [x] 3.6 Back returns to the same view.
- [x] 3.7 "Star charts" in the pop-up, opening the print charts for that time.
- [x] 3.8 Work the target lists out again when the date changes on an open tab.

**Done when:** every Messier object, on both pages, either arrives selected or says why not.

**Built, 1 January 2027**, on `feature/sky-explorer-links`.

**One deliberate change from the plan.** The plan said a click on a deep-sky
object opens a target page. Instead a click or tap pins the pop-up, and the
pinned pop-up carries the buttons: "Open in Visual Targets" (or Imaging) and
"Star charts". The reasons: a phone and a desktop then behave the same way, a
mouse can still reach **Follow**, and nobody is thrown off the page by a click
meant to read a label. The switch is therefore labelled "Opens", not "Click
opens". Flipping it back to an immediate click would be a small change.

**What was added.** `web/src/skyLinks.js` holds the join: the two pages, the
remembered choice, the addresses (`#/tonight?o=M42&night=2027-01-01`,
`#/charts/M42?t=...`) and the reader for them. `planner.js` gained `nightFacts`
and `missReason`, which work out the height and dark hours for a night and turn
them into one plain sentence. `Gallery.jsx` gained the "From the Sky Explorer"
banner and the panel shown when a page cannot plan the object, which gives the
reason, the highest point that night, the dark hours, and a button to list it
anyway from 10° when that is all that stands in the way. Both target pages read
the address, hold the asked-for night and object, and otherwise behave as
before. `tests/test_links.py` checks the addresses, all 110 Messier objects on
both pages, and the rollover at noon.

### Phase 4: finish (small)

- [ ] 4.1 Red night mode for use at the telescope.
- [ ] 4.2 Widths from 360 to 1728 px, and a real phone.
- [ ] 4.3 Keyboard: arrows, `+`, `−`, Escape.
- [ ] 4.4 Credits on the page, README, notice.
- [ ] 4.5 Compare with the real sky or another planetarium program.
- [ ] 4.6 Merge when you say, and watch the deploy.

## How we check it

- Height and direction against Skyfield for several places and dates from 1950 to 2080, including the zenith, the horizon and both poles.
- Screen to sky and back gives the same point.
- No view, anywhere on the sky at any zoom, draws more than 2,500 stars.
- Each star's detail record matches that star.
- Links from every Messier object to both target pages.
- By hand: Safari and Chrome; mouse, trackpad and touch. There are no automated interface tests.

## Risks

- **Slow phones.** Only a Mac has been measured. If needed, draw fewer stars while dragging.
- **Crowding** in galaxy clusters. Labels are dropped, and hovering still works.
- **Clashes** with the UI tidy-up in `Tonight.jsx` and `Visual.jsx`.
- **Repository size** grows for good, by about 6.5 MB with every star detail.
- **Small errors:** refraction is ignored (about half a degree at the horizon), and so is the stars' own motion (noticeable only for a few stars at the ends of the date range).

## Not in this plan

Each could be added later:

- Your eyepiece circle or camera frame under the pointer.
- A sky-survey photograph behind the chart at close zoom.
- Satellites passing at the chosen time, using the site's own search.
- A naked-eye view limited by your light pollution.
- Comets and asteroids.

## Decisions for you

| Question | Options | Suggested |
| --- | --- | --- |
| Which page does a click open? | A switch that remembers your choice; always Visual; or a pop-up with two buttons (one more click) | The switch |
| How much should a star pop-up say? | Basic, no new data; colour, distance and type, with 68% of stars unnumbered (3.9 MB); or the same with every star numbered (6.4 MB) | Every star numbered |
| Build our own, or embed Stellarium's engine? | Our own, with our look, data and rules; or theirs, richer but AGPL | Our own |
| Where does it live? | Its own "Sky Explorer" tab, or inside the Star charts tab | Own tab |
| Should the target lists hold every Messier object? | Add the other 76, so each turns up in its season; or leave the lists hand-picked | Done: all 110 are listed |
