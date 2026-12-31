# Star charts: implementation plan

Written 31 December 2026. Phase 1 is built on the `feature/star-charts` branch and waits for your verdict on a printed chart. The deep-sky symbols and a small legend came forward from phase 2, so the look can be judged.

## In short

- Printable finder charts for the objects you pick on the Imaging Targets and Visual Targets pages.
- Three charts per object: where to look, finder, and eyepiece (or camera frame).
- Each chart has its own tab on the site and its own Letter page in print.
- Drawn in the browser as vector graphics, then printed or saved as PDF from the print dialog. No server.
- One large new dataset is needed: stars. All stars to magnitude 11 pack into about 4.5 MB.
- We also need constellation data (about 120 KB) and two more columns from the deep-sky catalogue we already have.
- Ranking and scoring on the existing pages do not change.
- The hardest parts are placing labels automatically and narrow eyepiece fields in sparse sky.

## The style

Based on the [Leuven Star Atlas article](https://papics.eu/2017/06/the-leuven-star-atlas-making-a-publication-quality-stellar-atlas-from-scratch/) (2017) and its sample page 4, Ursa Minor.

| Feature | Leuven atlas | Our charts |
| --- | --- | --- |
| Projection | Stereographic | Same |
| Stars | Black with a white edge, radius falling evenly with magnitude, bright ones drawn first | Same |
| Deep-sky symbols | A shape for each type, drawn to scale above 6′ | Same shapes. The to-scale cut-off follows each chart's scale |
| Colours | Galaxies blue, open clusters yellow, globulars orange, nebulae green. No red, which vanishes under a red torch | Same, but every symbol must also read in black and white |
| Brightness of objects | Outline weight and fill | Same idea, fewer steps |
| Grid | Thin grey RA/Dec | Same on finder and eyepiece charts, fainter on the wide chart |
| Constellations | Grey-blue figures, dotted boundaries, large pale names | Same |
| Legend | Strip along the bottom | Same, listing only what is on the page |
| Nebula outlines | Drawn by hand (40 to 50 hours of work) | Ellipse or box from the catalogue size |
| Milky Way | Blue contours made from a photograph | Left out at first |
| Variable and double stars | Own symbols | Left out at first: our star data does not flag them |
| Labels | Placed by hand, 20 minutes to 2 hours a page | Automatic |
| Layout | 344 A4 pages at one scale | A set of charts for each object at three scales |

The article and sample state no terms for reuse. We follow the drawing conventions and copy none of the files or artwork, and the charts get our own name.

## What you see and print

The Star charts page shows one object at a time, with a tab for each chart: **Where to look**, **Finder** and **Eyepiece** (**Camera frame** for imaging). Each prints as its own page:

```
┌──────────────────────────────────────┐
│ M1 Crab Nebula · Finder       2 of 3 │
│ Date and time · height · direction   │
│ ┌──────────────────────────────────┐ │
│ │                                  │ │
│ │                                  │ │
│ │              chart               │ │
│ │                                  │ │
│ │                                  │ │
│ └──────────────────────────────────┘ │
│ Legend · scale bar · credit          │
└──────────────────────────────────────┘
```

- Every page names the object and time, so loose pages can be matched up in the dark.
- Page 1 also gives the type, position, magnitude and size.
- Page 3 also gives the eyepiece, power, filter, what to look for, a "Seen" box and room for notes.
- "Print" makes all three pages, and you can leave any chart out.

| Chart | Width | Stars to magnitude | Which way up | Also shows |
| --- | --- | --- | --- | --- |
| Where to look | about 50° | 5.5 | As the sky looks, zenith up | Constellation figures, bright star names, horizon if in view, outline of chart 2 |
| Finder | about 12° | 8 to 9, by finder size | As your finder shows it | Telrad rings (0.5°, 2°, 4°), finder field circle |
| Eyepiece | 2° or more | up to 11 | As your eyepiece shows it | Field circle of the recommended eyepiece |
| Camera frame (imaging, in place of the eyepiece chart) | 1.5 × the frame | up to 11 | North up | Frame outline at your rotation angle |

Every chart has north and east arrows and a scale bar. The chart time is the object's best time on that night, and you can change it.

**Which way up.** This needs two new settings.

- Finder: red dot or Telrad (upright), right-angle correct-image (upright), or straight-through (upside down).
- Telescope view: reflector (turned 180°), star diagonal (mirrored), or upright.

A mirrored view cannot be fixed by turning the paper, so the chart itself is mirrored, with the text left readable. A Newtonian's rotation also depends on where the eyepiece sits, so you turn the page until the stars match.

**How faint the eyepiece chart goes.** The lower of 11 and what the existing eye model ([contrast.js](../web/src/contrast.js)) says your telescope shows, so a small telescope's chart is not full of stars you cannot see. Each page prints the limit used.

**Planets** are plotted where they are at the chart time. **The Moon** gets no chart.

**Session sheet.** For several objects, a first page lists them in observing order (the first to set comes first), with time, height, direction, eyepiece and a tick box, beside a whole-sky chart with the objects numbered. Ten objects make 31 pages with this sheet, so the print choice also works across the whole set (finders only, say).

**Choosing objects.** The pages show one selected object at a time today. Add an "Add to charts" button to the detail panel on both pages, a tick on chosen tiles, and a "Star charts (3)" link to a new page. A "Chart" button opens the charts for that one object. Searched objects work too.

## Data

| Need | Source | Size | Licence | Have it? |
| --- | --- | --- | --- | --- |
| Star positions and magnitudes | [AT-HYG](https://codeberg.org/astronexus/athyg) (built on Tycho-2, Hipparcos and others) | about 4.5 MB | CC BY-SA 4.0 | No |
| Star names, Bayer and Flamsteed | AT-HYG | under 100 KB (estimate) | CC BY-SA 4.0 | No |
| Constellation lines, boundaries, names | [d3-celestial](https://github.com/ofrohn/d3-celestial) data files | about 120 KB | BSD-3 (see below) | No |
| Deep-sky objects | OpenNGC, adding position angle and B magnitude | 0.4 MB more (measured) | CC BY-SA 4.0 | Mostly |
| Milky Way | none yet | 0.5 MB from d3-celestial | Source terms unclear | Not at first |

### Star numbers and size

Measured on AT-HYG v3.2's ready-made magnitude 11 file, leaving out the Sun and the fainter nearby stars it also holds.

| Magnitude limit | Stars |
| --- | --- |
| 5.5 | 2,853 |
| 6.5 | 8,892 |
| 8 | 44,939 |
| 9 | 123,568 |
| 10 | 328,462 |
| 11 | 869,692 |

Packed in 10° sky tiles at 6 bytes a star and gzipped: 0.28 MB to magnitude 8, 1.48 MB more to 10, and 2.74 MB more to 11. The largest tile from 8 to 11 is 34 KB, so a chart downloads very little. The 6 bytes include a colour value that black stars do not need.

How many stars would land on each chart:

| Object | 50° to 5.5 | 12° to 9 | 2° to 11 | 1° to 11 |
| --- | --- | --- | --- | --- |
| M57 (Lyra) | 158 | 562 | 133 | 25 |
| M11 (Scutum star cloud) | 128 | 316 | 108 | 23 |
| M31 | 142 | 358 | 73 | 16 |
| M104 (Virgo) | 88 | 226 | 35 | 20 |
| M51 (far from the Milky Way) | 87 | 172 | 32 | 3 |

So the wide charts are well filled, rich finder fields should stop nearer 8.5, and the eyepiece chart should never be narrower than 2°: a 1° field near M51 holds only 3 stars.

**Version.** AT-HYG is now at v4.0 on Codeberg. Its file listing answered my automated request with a bot check, so I measured v3.2 from the [archived GitHub copy](https://github.com/astronexus/ATHYG-Database). Start with v3.2, and move to v4.0 if you download it in a browser.

### Licences

- **AT-HYG** draws on Hipparcos, which ESA distributes under [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/hipparcos/catalogues). The site is already non-commercial because of the light pollution map. Keep the star files separate, with their own notice.
- **Tycho-2 taken straight from CDS** is not proposed: I found no licence statement for it.
- **d3-celestial** is BSD-3 as a project, but states no terms for each data file. If that is not enough, take boundaries from the original catalogue (VizieR VI/49) and draw our own figures.
- **Each printed page** carries a credit line for OpenNGC, AT-HYG and the constellation data.

## How it fits the code

We write our own SVG drawing in JavaScript. The d3-celestial library draws to a pixel canvas and gives less control over labels. Python and matplotlib, as Leuven used, would need a server. Ready-made atlas pages could not be turned or mirrored for your telescope.

**New**

| File | Job |
| --- | --- |
| `scripts/build_chart_data.py` | Turn the AT-HYG file into tiles and names |
| `web/public/stars/` | Tiles, names, constellations and notices, committed like the light map |
| `web/src/chartData.js` | Load the tiles a chart needs, as [atlas.js](../web/src/atlas.js) does |
| `web/src/chartProjection.js` | Stereographic projection, zenith up, mirroring |
| `web/src/chartLabels.js` | Label placement |
| `web/src/SkyChart.jsx` | Draw one chart |
| `web/src/StarCharts.jsx` | The new page, its chart tabs and print layout |
| `web/src/chartList.js` | The saved list of chosen objects |
| `tests/test_charts.py`, `tests/run_charts.mjs` | Checks |

**Labels.** In order of importance (target, bright stars, deep-sky objects, constellations), try several places round each one and drop a label that fits nowhere.

**Printing.** One page per chart. Letter by default, A4 as a choice.

## Impact on the rest of the site

| Part | Change |
| --- | --- |
| Imaging Targets | "Add to charts" and "Chart" buttons |
| Visual Targets | Same buttons. The chart uses the recommended eyepiece |
| Setup | Finder type and field, telescope view, paper size |
| Tabs | New "Star charts" page |
| Catalogue build | [targets.py](../satfov/targets.py) and [build_static_data.py](../scripts/build_static_data.py) pass on position angle and B magnitude. The satellite search ignores them |
| Repository and deploy | About 4.5 MB of data added (the light map is 16 MB). Add `satfov/web_dist/stars/` to `.gitignore`. Deploy workflow unchanged |
| README | How to use it, and credits |
| Satellites, Check my sub, Target calendar, Worth the drive?, Map, sky score, command line, WordPress plugin | None |

## Phases

Work on a `feature/star-charts` branch and merge to `main` when you say, since `main` deploys.

| Phase | Builds | Done when | Size |
| --- | --- | --- | --- |
| 1 | Star data and one finder chart with labels | You have printed it on Letter and like the look | Medium |
| 2 | All three charts in tabs, deep-sky symbols, legend, orientation settings | The checks pass and a chart matches the view through your telescope | Large |
| 3 | Chart list on both pages, session sheet, whole-sky chart | A night's set prints from either page | Medium |
| 4 | Extras, each on its own: star-hop hints, Milky Way, variable and double stars, one-click PDF | As wanted | Varies |

## How we check it

- Height, direction and which way is up, against Skyfield, at several times.
- Tile loading against a plain search of every star, including across RA 0h and near the pole.
- Polaris, Vega and Sirius land at their catalogue positions, and star counts match the source.
- Mirrored and turned views put a known pair of stars on the correct sides.
- No two labels overlap.
- By eye: print a crowded field, an empty one, one near the pole and one across RA 0h.
- Outdoors: read a page under a red torch, and compare chart 3 with your eyepiece. Only this confirms the orientation settings.

## Risks

- A chart turned the wrong way is worse than none. Test it and check it at the telescope.
- Labels get crowded in rich fields. Limit how many each chart carries.
- Printers can lose tiny dots and pale colours. Set sizes by printing, not on screen.
- Browsers print differently, especially on phones. Test on the ones you use.
- Large ragged objects, such as the Veil, will show only as simple shapes.

## Decisions

Made on 31 December 2026:

- A full page for each chart, with the charts in tabs on the site.
- Stars to magnitude 11. Nothing deeper is planned.
- Letter paper by default.

Still open: should there be a "challenge" version that leaves the target unmarked, so you find it from its position? It is not in the first version unless you want it.
